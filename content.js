// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Less Youtube Mess - Content Script
// Owns settings, shared DOM helpers, navigation, observers and event registration.
// Feature definitions are loaded first from content/ by manifest.json.

'use strict';

// SETTINGS_KEYS and DEFAULTS are loaded from shared/constants.js

// Cached settings — updated via storage listener
let cachedSettings = { ...DEFAULTS };

// Extension-wide enable/disable state (local storage, default: true)
let extensionEnabled = true;

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
function coerceSettingValue(key, value) {
    return coerceBooleanLike(value, DEFAULTS[key]);
}

function normalizeExtensionEnabled(value) {
    return coerceBooleanLike(value, true);
}

function toSelectorList(selectors) {
    return Array.isArray(selectors) ? selectors : [selectors];
}

function queryOne(root, selectors) {
    if (!root || !root.querySelector) return null;
    for (const selector of toSelectorList(selectors)) {
        const found = root.querySelector(selector);
        if (found) return found;
    }
    return null;
}

function queryAll(root, selectors) {
    if (!root || !root.querySelectorAll) return [];
    const found = [];
    const seen = new Set();
    for (const selector of toSelectorList(selectors)) {
        for (const el of root.querySelectorAll(selector)) {
            if (!seen.has(el)) {
                seen.add(el);
                found.push(el);
            }
        }
    }
    return found;
}

function matchesAny(el, selectors) {
    if (!el || !el.matches) return false;
    return toSelectorList(selectors).some(selector => el.matches(selector));
}

// Returns matching elements that are not nested inside another match.
function getTopLevelItems(root, selectors) {
    const candidates = queryAll(root, selectors);
    const candidateSet = new Set(candidates);

    return candidates.filter(item => {
        for (let parent = item.parentElement; parent; parent = parent.parentElement) {
            if (candidateSet.has(parent)) return false;
        }
        return true;
    });
}

function getSubscriptionItems(root = document) {
    return getTopLevelItems(root, SELECTORS.SUBSCRIPTION_ITEM);
}

function getCanonicalWatchUrl(href) {
    try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== 'https://www.youtube.com') return null;
        if (url.pathname !== '/watch') return null;

        const videoId = url.searchParams.get('v');
        if (!videoId || !YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;

        return `https://www.youtube.com/watch?v=${videoId}`;
    } catch (e) {
        return null;
    }
}

function shouldRedirectToSubscriptions(currentUrl = window.location.href) {
    try {
        const url = new URL(currentUrl);
        return url.pathname === '/';
    } catch (e) {
        return false;
    }
}

let _pageAudioBridgeInjected = false;

function injectPageAudioBridge() {
    if (_pageAudioBridgeInjected || !isExtensionValid()) return;

    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('page-audio-bridge.js');
    script.async = false;
    script.onload = () => script.remove();
    script.onerror = () => {
        _pageAudioBridgeInjected = false;
        script.remove();
    };

    _pageAudioBridgeInjected = true;
    (document.head || document.documentElement).appendChild(script);
}

// ===================== APPLY SETTINGS TO HTML =====================

function applySettings(settings) {
    cachedSettings = normalizeSettings(settings);
    const html = document.documentElement;
    const preserveVisibleTranscript = cachedSettings.hide_sidebar && isTranscriptSurfaceVisible();

    // If extension is disabled, strip all attributes and return early.
    // YouTube reverts to its normal appearance.
    if (!extensionEnabled) {
        for (const key of SETTINGS_KEYS) {
            html.removeAttribute(key);
        }
        clearRuntimeStyles();
        clearOriginalAudioTrackTimers();
        return;
    }

    for (const key of SETTINGS_KEYS) {
        html.setAttribute(key, String(cachedSettings[key]));
    }

    if (preserveVisibleTranscript) {
        html.setAttribute(TRANSCRIPT_SIDEBAR_MARKER, 'true');
    } else if (!cachedSettings.hide_sidebar) {
        clearTranscriptSidebarOverride();
    }
}

// IMPROVE-07: Apply DEFAULTS immediately at document_start to minimise FOUC.
// The async storage callback below will override with the real values shortly after.
applySettings(DEFAULTS);

// ===================== EXTENSION CONTEXT GUARD =====================

function isExtensionValid() {
    try {
        return !!(chrome && chrome.runtime && chrome.runtime.id);
    } catch (e) {
        return false;
    }
}

injectPageAudioBridge();

// ===================== INITIAL LOAD =====================

if (isExtensionValid()) {
    try {
        // Load extension_enabled from local storage first
        chrome.storage.local.get({ extension_enabled: true }, (res) => {
            if (!isExtensionValid()) return;
            if (chrome.runtime.lastError) {
                console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
                return;
            }
            extensionEnabled = normalizeExtensionEnabled(res?.extension_enabled);

            // Now load sync settings and apply
            chrome.storage.sync.get(SETTINGS_STORAGE_KEYS, (settings) => {
                if (!isExtensionValid()) return;
                if (chrome.runtime.lastError) {
                    console.warn('[Less YouTube Mess]', chrome.runtime.lastError.message);
                    return;
                }
                applySettings(settings || {});

                if (extensionEnabled && cachedSettings.default_subscriptions && shouldRedirectToSubscriptions()) {
                    window.location.replace('https://www.youtube.com/feed/subscriptions');
                    return;
                }
                scheduleRunFeatures();
            });
        });
    } catch (e) {
        console.warn('[Less YouTube Mess] Init error:', e.message);
    }
}

// ===================== STORAGE CHANGE LISTENER =====================

if (isExtensionValid()) {
    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            // SEC-03: Guard against extension context invalidation mid-session
            if (!isExtensionValid()) return;

            // React to extension_enabled changes from local storage
            if (area === 'local' && 'extension_enabled' in changes) {
                extensionEnabled = normalizeExtensionEnabled(changes.extension_enabled.newValue);
                if (!extensionEnabled) {
                    resetDescriptionPipeline({ clearDom: true });
                }
                applySettings(cachedSettings);
                if (extensionEnabled) {
                    scheduleRunFeatures();
                }
                return;
            }

            if (area !== 'sync') return;
            let needsUpdate = false;
            for (const key of SETTINGS_KEYS) {
                if (key in changes) {
                    cachedSettings[key] = coerceSettingValue(key, changes[key].newValue);
                    if ((key === 'list_view' && !cachedSettings[key]) || (key === 'hide_list_descriptions' && cachedSettings[key])) {
                        resetDescriptionPipeline({ clearDom: true });
                    }
                    if (key === 'disable_auto_dubbing') {
                        _lastOriginalAudioRequestUrl = null;
                        clearOriginalAudioTrackTimers();
                    }
                    if (key === 'disable_thumbnail_playback' && cachedSettings[key] === false) {
                        clearThumbnailPlaybackMarkers();
                    }
                    needsUpdate = true;
                }
            }
            if (needsUpdate) {
                applySettings(cachedSettings);
                scheduleRunFeatures(); // BUG-E: use scheduler to coalesce with yt-navigate-finish
            }
        });
    } catch (e) {
        console.warn('[Less YouTube Mess] Storage listener error:', e.message);
    }
}

// ===================== DOM MANIPULATION =====================

// Debounce helper. maxWait keeps a page that never stops mutating (live counters,
// chat, equalizer animations) from postponing the call forever.
function debounce(fn, ms, maxWait) {
    let timer = null;
    let firstCallAt = 0;
    return (...args) => {
        const now = Date.now();
        if (timer === null) firstCallAt = now;
        clearTimeout(timer);
        const delay = Math.max(0, Math.min(ms, firstCallAt + maxWait - now));
        timer = setTimeout(() => {
            timer = null;
            fn(...args);
        }, delay);
    };
}

// --- Live / Premiere Marking ---
// Marks feed cards with data-lym-live-kind="live" or "premiere"; CSS hides them per setting.
// Only thumbnail badges, scheduling metadata and reminder buttons are read, so a title
// or channel name containing "live" never hides a normal upload.
const LIVE_KIND_ATTR = 'data-lym-live-kind';
const LIVE_CHECKED_ATTR = 'data-live-checked';
const LIVE_IGNORED_SELECTOR = SELECTORS.LIVE_IGNORED_ANCESTORS.join(', ');

function getLiveCandidateItems(root = document) {
    return getTopLevelItems(root, SELECTORS.LIVE_ITEM);
}

function isOutsideAvatar(el) {
    return !el.closest || !el.closest(LIVE_IGNORED_SELECTOR);
}

function matchesLocalized(pattern, text) {
    // RegExp /i alone does not handle Turkish dotted/dotless I case folding.
    return pattern.test(text) || pattern.test(text.toLocaleLowerCase('tr'));
}

// YouTube shows the same "Upcoming" badge on scheduled streams and premieres; only the
// metadata line ("Premieres 12/26/26, 9:00 AM") tells them apart. Each part is tested on
// its own and must carry a date or time (any number on upcoming cards), so an ordinary
// channel name does not match.
function getScheduleTexts(metadata) {
    if (!metadata) return [];
    const parts = queryAll(metadata, 'span').map(el => el.textContent || '');
    return (parts.length > 0 ? parts : [metadata.textContent || '']).filter(text => /\p{Nd}/u.test(text));
}

// Returns 'live' (on air now), 'scheduled', 'premiere' or null, plus whether the card had
// rendered enough to cache.
function classifyLiveItem(item) {
    const badgeTexts = queryAll(item, SELECTORS.LIVE_BADGE_TEXT)
        .filter(isOutsideAvatar)
        .map(el => (el.textContent || '').trim())
        .filter(Boolean);
    const metadata = queryOne(item, SELECTORS.CONTENT_METADATA);
    const scheduleTexts = getScheduleTexts(metadata);
    const hasLiveStructure = queryAll(item, SELECTORS.LIVE_STRUCTURAL).some(isOutsideAvatar);
    const hasReminder = Array.from(item.querySelectorAll('button, yt-button-shape'))
        .some(btn => LIVE_PREMIERE_PATTERNS.reminderButton.test(`${btn.textContent || ''} ${btn.getAttribute?.('aria-label') || ''}`));
    const hasBadge = pattern => badgeTexts.some(text => matchesLocalized(pattern, text));
    const isUpcoming = hasReminder || hasBadge(LIVE_PREMIERE_PATTERNS.upcomingBadge);
    const hasSchedule = pattern => scheduleTexts.some(text => pattern.test(text) &&
        (isUpcoming || LIVE_PREMIERE_PATTERNS.dateOrTime.test(text)));
    // Metadata renders before lazy thumbnail badges, so only a badge makes the card cacheable.
    // An upcoming card also needs its schedule line before a stream and a premiere can be told apart.
    const ready = hasLiveStructure || (badgeTexts.length > 0 && (!isUpcoming || scheduleTexts.length > 0));

    const isPremiere = hasBadge(LIVE_PREMIERE_PATTERNS.premiereBadge) ||
        hasSchedule(LIVE_PREMIERE_PATTERNS.premiereScheduledText);
    if (isPremiere) return { kind: 'premiere', ready };

    // The live badge class is definitive. Badge text is not: "upcoming" can contain the word
    // for live (Hindi "जल्द ही लाइव होने वाला है"), so it is checked before the live text.
    if (!hasLiveStructure && (isUpcoming || hasSchedule(LIVE_PREMIERE_PATTERNS.scheduledText))) {
        return { kind: 'scheduled', ready };
    }

    const isLive = hasLiveStructure || hasBadge(LIVE_PREMIERE_PATTERNS.liveBadge);
    return { kind: isLive ? 'live' : null, ready };
}

function markLiveAndPremieres(items) {
    items.forEach(item => {
        const titleLink = queryOne(item, SELECTORS.TITLE_LINK);
        if (!titleLink || !titleLink.href) return;

        const videoId = getCanonicalWatchUrl(titleLink.href);
        if (!videoId) return;

        if (item.getAttribute(LIVE_CHECKED_ATTR) === videoId) return;

        const { kind, ready } = classifyLiveItem(item);
        if (kind) {
            item.setAttribute(LIVE_KIND_ATTR, kind);
        } else {
            item.removeAttribute(LIVE_KIND_ATTR); // Reset in case of recycle
        }
        // Cards render badges lazily; cache only once something classifiable exists. Streams and
        // premieres are read again on every pass: the same video moves from scheduled to live to
        // a normal upload, and YouTube updates its card in place.
        if (ready && !kind) {
            item.setAttribute(LIVE_CHECKED_ATTR, videoId);
        } else {
            item.removeAttribute(LIVE_CHECKED_ATTR);
        }
    });
}

document.addEventListener('click', (event) => {
    if (!extensionEnabled || !cachedSettings.hide_sidebar) return;

    if (eventPathMatches(event, TRANSCRIPT_TRIGGER_SELECTORS)) {
        // Capture phase runs before YouTube's click handler, so the secondary
        // column exists when experiments try to mount the transcript panel.
        beginTranscriptSidebarOverride();
        return;
    }

    if (document.documentElement.hasAttribute(TRANSCRIPT_SIDEBAR_MARKER)) {
        if (eventPathMatches(event, TRANSCRIPT_SURFACE_SELECTORS)) {
            transcriptOpenGraceActive = false;
        }
        setTimeout(syncTranscriptSidebarOverride, 300);
    }
}, true);

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.documentElement.hasAttribute(TRANSCRIPT_SIDEBAR_MARKER)) {
        transcriptOpenGraceActive = false;
        setTimeout(syncTranscriptSidebarOverride, 300);
    }
});

// --- Subscriptions Header ---
// TOMBSTONE (v1.7.0): processSubscriptionsHeader is intentionally DISABLED.
// It previously cloned channel names and wrapped avatars in links for list view.
// This caused persistent layout conflicts because YouTube sets position:relative,
// contain:layout, and isolation:isolate on intermediate wrapper elements.
// Avatar and channel metadata now use YouTube's default layout (flow positioning).
// DO NOT re-enable without completely rethinking the positioning strategy.

// Media events do not bubble, but the capture phase still reaches the document.
for (const type of ['loadedmetadata', 'playing']) {
    document.addEventListener(type, handlePlayerMediaEvent, true);
}

document.addEventListener('visibilitychange', () => {
    if (!document.hidden && extensionEnabled && isExtensionValid()) {
        processQueue();
    }
});

// ===================== SELF-DIAGNOSTICS =====================
// Runs once per page load on /feed/subscriptions. Warns in console if critical
// DOM selectors are missing — indicates YouTube changed its class names.
let _diagnosed = false;
let _outerStructureWarned = false;
let _diagnoseTimer = null;
const DIAGNOSE_OUTER_DELAY_MS = 4000;

function isSubscriptionsPage() {
    return window.location.pathname === '/feed/subscriptions';
}

function clearDiagnoseTimer() {
    if (_diagnoseTimer) {
        clearTimeout(_diagnoseTimer);
        _diagnoseTimer = null;
    }
}

function formatSelectors(selectors) {
    return toSelectorList(selectors).join(' | ');
}

function getCanonicalSubscriptionWatchLinks(root = document) {
    return queryAll(root, [
        'ytd-browse a[href^="/watch"]',
        'ytd-browse a[href*="/watch?v="]'
    ]).filter(link => getCanonicalWatchUrl(link.href));
}

function hasSubscriptionLockupSignal(root = document) {
    return queryAll(root, SELECTORS.LOCKUP).some(el => !!el.closest?.('ytd-browse'));
}

function scheduleOuterStructureDiagnostic() {
    if (_diagnoseTimer || _outerStructureWarned || _diagnosed || !isSubscriptionsPage()) return;

    _diagnoseTimer = setTimeout(() => {
        _diagnoseTimer = null;
        if (!extensionEnabled || _outerStructureWarned || _diagnosed || !isSubscriptionsPage()) return;

        const items = getSubscriptionItems();
        if (items.length > 0 || hasSubscriptionLockupSignal()) return;

        const watchLinks = getCanonicalSubscriptionWatchLinks();
        if (watchLinks.length === 0) return;

        _outerStructureWarned = true;
        console.warn('[Less YouTube Mess] YouTube outer structure changed: watch links exist but no known subscription item or lockup containers were found.');
    }, DIAGNOSE_OUTER_DELAY_MS);
}

function selfDiagnose() {
    if (_diagnosed) return;
    if (!isSubscriptionsPage()) return;

    const items = getSubscriptionItems();
    if (items.length === 0) {
        scheduleOuterStructureDiagnostic();
        return;
    }

    clearDiagnoseTimer();

    const item = [...items].find(el => nodeMatchesOrContains(el, SELECTORS.LOCKUP)) || items[0];
    _diagnosed = true;

    const checks = [
        ['lockup', SELECTORS.LOCKUP],
        ['title link', SELECTORS.TITLE_LINK],
        ['metadata', SELECTORS.CONTENT_METADATA],
    ];
    const missing = checks.filter(([, sel]) => !nodeMatchesOrContains(item, sel));
    if (missing.length === 0) {
        console.log('[Less YouTube Mess] \u2705 All selectors verified');
    } else {
        missing.forEach(([name, sel]) => {
            console.warn(`[Less YouTube Mess] \u26a0\ufe0f ${name} selector not found (${formatSelectors(sel)}). YouTube may have changed its DOM.`);
        });
    }
}

// ===================== MAIN FEATURE RUNNER =====================

// BUG-E: Coalesce rapid back-to-back runFeatures() calls (e.g. storage.onChanged
// firing at the same time as yt-navigate-finish). JS is single-threaded so these
// can't truly race, but they can cause a redundant DOM pass in the same tick.
// scheduleRunFeatures() ensures only one execution per microtask batch.
let _runFeaturesScheduled = false;
function scheduleRunFeatures() {
    if (_runFeaturesScheduled) return;
    _runFeaturesScheduled = true;
    // queueMicrotask fires after the current synchronous call stack, before the next
    // macrotask — so both callers in the same tick collapse into one runFeatures() call.
    queueMicrotask(() => {
        _runFeaturesScheduled = false;
        runFeatures();
    });
}

function runFeatures() {
    // If extension is disabled, skip all DOM manipulation
    if (!extensionEnabled) return;

    try { // IMPROVE-05: Wrap in try-catch to prevent silent crash from unexpected YouTube DOM changes
        // Query items once, share across functions that need them
        let items = null;
        const getItems = () => {
            if (!items) items = getSubscriptionItems();
            return items;
        };

        if (cachedSettings.hide_ongoing_live || cachedSettings.hide_scheduled_live || cachedSettings.hide_premieres) {
            markLiveAndPremieres(getLiveCandidateItems());
        }

        if (shouldShowDescriptions()) {
            // List View CSS relies on the page-subtype YouTube sets itself. Do not write it here:
            // several ytd-browse pages stay cached and the first one is often a hidden Home.
            // processSubscriptionsHeader disabled — avatar uses YouTube's default layout
            processVideoDescriptions(getItems());
        }

        forceLikesVisibility();
        hideCreateButtonSupplement();
        scheduleOriginalAudioTrackSelection();
        disableThumbnailPlayback();
        dismissPremiumPopups();
        syncTranscriptSidebarOverride();
        applyAutoplay(); // IMPROVE-01
        selfDiagnose();
    } catch (e) {
        console.warn('[Less YouTube Mess] runFeatures error:', e.message);
    }
}

// ===================== NAVIGATION & OBSERVATION =====================

let lastUrl = window.location.href;

// Shared navigation handler — used by both yt-navigate-finish and MutationObserver.
// Returns true if a redirect was triggered (callers should skip runFeatures).
function handleNavigation(currentUrl) {
    if (currentUrl === lastUrl) return false;
    lastUrl = currentUrl;

    // Cancel the current description pipeline. The generation token prevents stale
    // fetch finally() handlers from mutating the new page's queue accounting.
    resetDescriptionPipeline();

    // PERF-01: Reset likes-tracking so the new page re-applies the setting.
    _lastHideLikes = undefined;
    likesDirty = true;
    // OPT-1: Reset autoplay-tracking so the new page re-applies the setting.
    _lastHideAutoplay = undefined;
    autoplayDirty = true;
    _lastOriginalAudioRequestUrl = null;
    clearOriginalAudioTrackTimers();
    clearTranscriptSidebarOverride();
    _diagnosed = false; // Reset diagnostic for new page
    _outerStructureWarned = false;
    clearDiagnoseTimer();

    // Skip redirect when extension is disabled
    if (!extensionEnabled) return false;

    // Redirect on SPA navigation (only fires on URL change, not every mutation)
    if (cachedSettings.default_subscriptions && shouldRedirectToSubscriptions(currentUrl)) {
        window.location.replace('https://www.youtube.com/feed/subscriptions');
        return true;
    }

    return false;
}

// --- YouTube SPA Navigation Event ---
// More efficient than detecting URL changes via MutationObserver alone.
// Fires reliably on YouTube's internal SPA route changes.
document.addEventListener('yt-navigate-finish', () => {
    // SEC-03: Guard against extension context invalidation mid-session
    if (!isExtensionValid()) return;
    ensureObserverConnected();
    const redirected = handleNavigation(window.location.href);
    if (!redirected) scheduleRunFeatures(); // BUG-E: coalesce with storage.onChanged
});

// --- MutationObserver ---
// Still needed for lazy-loaded content (new videos appearing on scroll).
// OPT-D: Only call handleNavigation when the URL has actually changed.
function nodeMatchesOrContains(node, selectors) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    return matchesAny(node, selectors) || !!queryOne(node, selectors);
}

function markFeatureDirtyFromMutations(mutations) {
    if (!mutations) return;

    for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
            if (!likesDirty && nodeMatchesOrContains(node, LIKE_MUTATION_SELECTORS)) {
                likesDirty = true;
            }
            if (!autoplayDirty && nodeMatchesOrContains(node, AUTOPLAY_MUTATION_SELECTORS)) {
                autoplayDirty = true;
            }
            if (likesDirty && autoplayDirty) return;
        }
    }
}

const debouncedRun = debounce(() => {
    // SEC-03: Guard against extension context invalidation mid-session
    if (!isExtensionValid()) return;
    ensureObserverConnected();
    const currentUrl = window.location.href;
    if (handleNavigation(currentUrl)) return; // Redirecting to subscriptions
    // MutationObserver path: debounce already coalesces rapid DOM changes
    if (extensionEnabled) {
        runFeatures();
    }
}, 150, 1000);

const observer = new MutationObserver((mutations) => {
    markFeatureDirtyFromMutations(mutations);
    debouncedRun();
});

let observerTarget = null;

function getObserverTarget() {
    return document.querySelector('ytd-app') || document.body;
}

function observeMutations(target) {
    if (!target) return false;
    if (observerTarget === target && target.isConnected) return true;

    observer.disconnect();
    // Paper dialogs/backdrops can open or close without adding any children.
    // Do not observe style/class changes or our own data markers.
    observer.observe(target, { childList: true, subtree: true, attributeFilter: ['opened'] });
    observerTarget = target;
    return true;
}

function ensureObserverConnected() {
    const target = getObserverTarget();
    if (!target) return false;
    if (observerTarget === target && observerTarget.isConnected) return true;
    return observeMutations(target);
}

function startObserver() {
    // PERF-03: Prefer ytd-app over document.body for a tighter subtree —
    // avoids triggering on browser-chrome or extension mutations outside the YT app root.
    if (ensureObserverConnected()) {
        // OPT-A: Use scheduleRunFeatures() instead of direct runFeatures() to coalesce
        // with the yt-navigate-finish event that fires shortly after page load.
        scheduleRunFeatures();
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            if (ensureObserverConnected()) {
                scheduleRunFeatures(); // OPT-A
            }
        }, { once: true });
    }
}

startObserver();
