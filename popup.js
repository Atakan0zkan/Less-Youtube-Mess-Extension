// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Less Youtube Mess - Popup Settings Manager
// Saves settings to chrome.storage.sync; content script picks up changes via storage.onChanged.

'use strict';

// SETTINGS_KEYS and DEFAULTS are loaded from shared/constants.js
const LANGUAGE_OVERRIDE_KEY = 'popup_language_override';
const ENGLISH_LANGUAGE_OVERRIDE = 'en';

let activeLanguageOverride = '';
let englishMessagesPromise = null;

function normalizeLocalPrefs(raw = {}) {
  const theme = raw.theme === 'light' ? 'light' : 'dark';
  return {
    theme,
    extension_enabled: coerceBooleanLike(raw.extension_enabled, true)
  };
}

// Writes replacement keys seeded from legacy settings, then removes the legacy keys
// so sync storage keeps only the current settings contract.
function migrateStoredLegacySettings(stored, normalizedSettings) {
  const legacyKeys = Object.keys(LEGACY_SETTINGS).filter(key => stored[key] !== undefined);
  if (legacyKeys.length === 0) return;

  const replacements = {};
  for (const legacyKey of legacyKeys) {
    for (const key of LEGACY_SETTINGS[legacyKey]) {
      if (stored[key] === undefined) replacements[key] = normalizedSettings[key];
    }
  }

  const removeLegacy = () => {
    if (chrome.runtime.lastError) {
      console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
      return;
    }
    chrome.storage.sync.remove(legacyKeys, storageWriteSucceeded);
  };

  if (Object.keys(replacements).length > 0) {
    chrome.storage.sync.set(replacements, removeLegacy);
  } else {
    removeLegacy();
  }
}

function loadSettings() {
  chrome.storage.sync.get(SETTINGS_STORAGE_KEYS, (settings) => {
    if (chrome.runtime.lastError) {
      console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
      return;
    }

    const stored = settings || {};
    const normalizedSettings = normalizeSettings(stored);
    migrateStoredLegacySettings(stored, normalizedSettings);
    if (!normalizedSettings.list_view && normalizedSettings.compact_list_view) {
      normalizedSettings.compact_list_view = false;
      saveSetting('compact_list_view', false);
    }

    SETTINGS_KEYS.forEach(key => {
      const el = document.getElementById(key);
      if (el) el.checked = normalizedSettings[key];
    });

    // Initialise the dependent toggles' enabled/disabled state based on loaded list_view
    updateListViewRowStates(normalizedSettings.list_view);
  });

  // BUG-05: Theme is a UI preference — store in local storage, not sync.
  // Previously it was written to sync but never read back (not in DEFAULTS), so
  // it always fell back to 'dark'. Now it is properly persisted locally.
  // extension_enabled is also a local preference (default: true).
  chrome.storage.local.get({ theme: 'dark', extension_enabled: true }, (res) => {
    if (chrome.runtime.lastError) {
      console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
      return;
    }
    const localPrefs = normalizeLocalPrefs(res || {});
    document.body.setAttribute('data-theme', localPrefs.theme);

    // Power toggle state — apply both button state and disabled UI
    applyExtensionDisabledState(localPrefs.extension_enabled);
  });
}

// Reports a failed write; returns true when the last storage call succeeded.
function storageWriteSucceeded() {
  if (!chrome.runtime.lastError) return true;
  console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
  return false;
}

function saveLocal(values) {
  chrome.storage.local.set(values, storageWriteSucceeded);
}

function saveSetting(key, value) {
  if (!SETTINGS_KEYS.includes(key)) return;
  const enabled = Boolean(value); // SEC-02: enforce boolean type
  chrome.storage.sync.set({ [key]: enabled }, () => {
    if (storageWriteSucceeded()) return;
    // Chrome can reject the write (e.g. sync write quota). Show the state that is really
    // stored instead of a switch position the page never received.
    const el = document.getElementById(key);
    if (!el || el.checked !== enabled) return;
    el.checked = !enabled;
    if (key === 'list_view') updateListViewRowStates(el.checked);
  });
}

function setupCollapsibleGroups() {
  chrome.storage.local.get('collapsed_groups', (res) => {
    if (chrome.runtime.lastError) {
      console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
      return;
    }

    const safeRes = res || {};
    const collapsed = safeRes.collapsed_groups && typeof safeRes.collapsed_groups === 'object'
      ? safeRes.collapsed_groups
      : {};
    
    document.querySelectorAll('.settings-group').forEach(group => {
      const id = group.getAttribute('data-group');
      if (id && collapsed[id]) {
        group.classList.add('collapsed');
      }
      
      const header = group.querySelector('.group-header');
      if (header) {
        // IMPROVE-04: Keep aria-expanded in sync with collapsed state (accessibility)
        header.setAttribute('aria-expanded', collapsed[id] ? 'false' : 'true');
        header.addEventListener('click', () => {
          group.classList.toggle('collapsed');
          const isCollapsed = group.classList.contains('collapsed');
          header.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
          if (id) {
            collapsed[id] = isCollapsed;
            saveLocal({ collapsed_groups: collapsed });
          }
        });
      }
    });
  });
}

function loadEnglishMessages() {
  if (!englishMessagesPromise) {
    englishMessagesPromise = fetch(chrome.runtime.getURL('_locales/en/messages.json'))
      .then(response => {
        if (!response.ok) {
          throw new Error(`English messages failed to load: ${response.status}`);
        }
        return response.json();
      })
      .catch(error => {
        console.warn('[Less YouTube Mess]', error.message);
        return null;
      });
  }

  return englishMessagesPromise;
}

function getLocalizedMessage(key, englishMessages) {
  const englishMessage = englishMessages?.[key]?.message;
  if (typeof englishMessage === 'string' && englishMessage) {
    return englishMessage;
  }

  return chrome.i18n.getMessage(key);
}

function updateLanguageToggleButton(englishMessages = null) {
  const languageBtn = document.getElementById('language-toggle');
  if (!languageBtn) return;

  const useEnglish = activeLanguageOverride === ENGLISH_LANGUAGE_OVERRIDE;
  languageBtn.setAttribute('aria-pressed', String(useEnglish));
  languageBtn.title = getLocalizedMessage(
    useEnglish ? 'languageUseBrowserTitle' : 'languageUseEnglishTitle',
    englishMessages
  );
  languageBtn.setAttribute(
    'aria-label',
    useEnglish
      ? getLocalizedMessage('languageUseBrowserAria', englishMessages)
      : getLocalizedMessage('languageUseEnglishAria', englishMessages)
  );
}

function setupLanguageToggleButton() {
  const languageBtn = document.getElementById('language-toggle');
  if (!languageBtn) return;

  languageBtn.addEventListener('click', async () => {
    const nextOverride = activeLanguageOverride === ENGLISH_LANGUAGE_OVERRIDE
      ? ''
      : ENGLISH_LANGUAGE_OVERRIDE;
    const appliedOverride = await applyI18n(nextOverride);
    saveLocal({ [LANGUAGE_OVERRIDE_KEY]: appliedOverride });
  });
}

// i18n: Apply translations from _locales/ to all elements with data-i18n attributes.
// data-i18n="key"       → sets textContent
// data-i18n-title="key" → sets title attribute
// data-i18n-aria="key"  → sets aria-label attribute
async function applyI18n(languageOverride = '') {
  const useEnglish = languageOverride === ENGLISH_LANGUAGE_OVERRIDE;
  const englishMessages = useEnglish ? await loadEnglishMessages() : null;
  activeLanguageOverride = useEnglish && englishMessages ? ENGLISH_LANGUAGE_OVERRIDE : '';

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const msg = getLocalizedMessage(el.getAttribute('data-i18n'), englishMessages);
    if (msg) el.textContent = msg;
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const msg = getLocalizedMessage(el.getAttribute('data-i18n-title'), englishMessages);
    if (msg) el.title = msg;
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    const msg = getLocalizedMessage(el.getAttribute('data-i18n-aria'), englishMessages);
    if (msg) el.setAttribute('aria-label', msg);
  });

  const browserLanguage = typeof chrome.i18n.getUILanguage === 'function'
    ? chrome.i18n.getUILanguage()
    : 'en';
  document.documentElement.lang = activeLanguageOverride || browserLanguage || 'en';
  const languageCode = document.documentElement.lang.split(/[-_]/)[0].toLowerCase();
  document.documentElement.dir = ['ar', 'fa'].includes(languageCode) ? 'rtl' : 'ltr';
  updateLanguageToggleButton(englishMessages);

  return activeLanguageOverride;
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get({ [LANGUAGE_OVERRIDE_KEY]: '' }, async (res) => {
    if (chrome.runtime.lastError) {
      console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
    }

    const safeRes = res || {};
    const storedLanguageOverride = safeRes[LANGUAGE_OVERRIDE_KEY] === ENGLISH_LANGUAGE_OVERRIDE
      ? ENGLISH_LANGUAGE_OVERRIDE
      : '';

    await applyI18n(storedLanguageOverride);
    setupLanguageToggleButton();
    loadSettings();
    setupCollapsibleGroups();

    // IMPROVE-08: Read version from manifest so only manifest.json needs updating per release.
    const versionEl = document.getElementById('version-display');
    if (versionEl) {
      versionEl.textContent = 'v' + chrome.runtime.getManifest().version;
    }

    SETTINGS_KEYS.forEach(key => {
      const el = document.getElementById(key);
      if (el) {
        el.addEventListener('change', (e) => {
          saveSetting(key, e.target.checked);
          // Compact list view and the description switch depend on list_view being enabled.
          // Update their visual state whenever list_view changes.
          if (key === 'list_view') {
            updateListViewRowStates(e.target.checked);
            // OPT-3: If list_view is turned off, also clear compact_list_view in storage
            // so it doesn't silently remain true while the CSS guard (html[list_view="true"])
            // prevents it from taking effect. Keeps storage consistent with UI state.
            if (!e.target.checked) {
              const compactEl = document.getElementById('compact_list_view');
              if (compactEl && compactEl.checked) {
                compactEl.checked = false;
                saveSetting('compact_list_view', false);
              }
            }
          }
        });
      }
    });

    // --- Power toggle: enable/disable the entire extension ---
    const powerToggle = document.getElementById('power-toggle');
    if (powerToggle) {
      powerToggle.addEventListener('click', () => {
        const currentlyEnabled = powerToggle.getAttribute('aria-pressed') === 'true';
        const newState = !currentlyEnabled;
        applyExtensionDisabledState(newState);
        // Persist to local storage — content script reacts via storage.onChanged
        chrome.storage.local.set({ extension_enabled: newState }, () => {
          if (!storageWriteSucceeded()) applyExtensionDisabledState(!newState);
        });
      });
    }

    // --- Theme toggle ---
    const themeToggle = document.getElementById('theme-toggle');
    if (themeToggle) {
      themeToggle.addEventListener('click', () => {
        const current = document.body.getAttribute('data-theme') || 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.body.setAttribute('data-theme', next);
        // BUG-05: Theme stored in local storage (UI preference, not a sync setting)
        saveLocal({ theme: next });
      });
    }
  });
});

// These settings only work when list_view is also enabled.
// Visually disable their rows when list_view is off.
function updateListViewRowStates(listViewEnabled) {
  for (const key of ['compact_list_view', 'hide_list_descriptions']) {
    const item = document.getElementById(`${key}_item`);
    const input = document.getElementById(key);
    if (!item || !input) continue;
    if (listViewEnabled) {
      item.removeAttribute('data-disabled');
      input.disabled = document.body.hasAttribute('data-extension-disabled');
    } else {
      item.setAttribute('data-disabled', 'true');
      input.disabled = true;
    }
  }
}

// Apply extension enabled/disabled visual state to the popup.
// When disabled: body gets data-extension-disabled (CSS greys out text),
// all setting toggle inputs are locked (disabled), power button stays functional.
function applyExtensionDisabledState(enabled) {
  const powerBtn = document.getElementById('power-toggle');
  if (powerBtn) {
    powerBtn.setAttribute('aria-pressed', String(enabled));
  }

  if (enabled) {
    document.body.removeAttribute('data-extension-disabled');
  } else {
    document.body.setAttribute('data-extension-disabled', '');
  }

  // Lock/unlock all setting toggles (but NOT the power button)
  SETTINGS_KEYS.forEach(key => {
    const el = document.getElementById(key);
    if (el) {
      el.disabled = !enabled;
    }
  });

  // Re-apply the List View dependency state when enabling
  if (enabled) {
    const listViewEl = document.getElementById('list_view');
    if (listViewEl) updateListViewRowStates(listViewEl.checked);
  }
}
