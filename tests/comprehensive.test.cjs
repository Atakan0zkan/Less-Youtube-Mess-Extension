// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Less Youtube Mess — Comprehensive AI-less static + unit suite.
// Zero dependencies. Runs with: node --test tests/comprehensive.test.cjs
// Complements tests/regression.test.cjs (13 focused lifecycle tests) with
// contract/policy/normalization coverage for all 27 settings. No network,
// no browser, no AI, no tokens — pure dumb assertions for CI blocking job.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { element, environment } = require('./helpers/runtime.cjs');

const root = join(__dirname, '..');
const source = (file) => readFileSync(join(root, file), 'utf8');

// ================= STATIC / CONTRACT =================

test('static: manifest least-privilege contract', () => {
  const m = JSON.parse(source('manifest.json'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['storage']);
  assert.deepEqual(m.content_scripts[0].matches, ['https://www.youtube.com/*']);
  assert.deepEqual(m.web_accessible_resources[0].matches, ['https://www.youtube.com/*']);
  assert.deepEqual(m.web_accessible_resources[0].resources, ['page-audio-bridge.js']);
  assert.deepEqual(m.content_scripts[0].js, [
    'shared/constants.js', 'content/controls.js', 'content/descriptions.js', 'content.js'
  ]);
  assert.ok(m.content_scripts[0].css.includes('styles.css'));
  assert.equal(m.content_scripts[0].run_at, 'document_start');
  assert.equal(m.minimum_chrome_version, '105');
  assert.equal(m.default_locale, 'en');
  assert.equal(m.action.default_popup, 'popup.html');
  assert.match(m.content_security_policy.extension_pages, /script-src 'self'/);
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
});

test('static: package version matches manifest', () => {
  const pkg = JSON.parse(source('package.json'));
  const m = JSON.parse(source('manifest.json'));
  const lock = JSON.parse(source('package-lock.json'));
  assert.equal(pkg.version, m.version);
  assert.equal(lock.version, m.version);
  assert.equal(lock.packages[''].version, m.version);
  assert.ok(pkg.engines.node.includes('22'));
  assert.equal(pkg.scripts.test, 'node --test');
});

test('static: 27 settings contract — keys, defaults, popup inputs', () => {
  const env = environment('popup.js');
  const keys = env.context.SETTINGS_KEYS;
  assert.equal(keys.length, 27);
  assert.ok(Object.values(env.context.DEFAULTS).every((v) => v === false));
  const inputs = [...source('popup.html').matchAll(/<input[^>]*id="([^"]+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual(inputs, Array.from(keys).sort());
  // UI-only prefs must NOT leak into sync keys
  assert.ok(!keys.includes('theme'));
  assert.ok(!keys.includes('extension_enabled'));
  assert.ok(!keys.includes('popup_language_override'));
  assert.ok(!keys.includes('collapsed_groups'));
});

test('static: popup wiring — ENG, power, List View group and dependencies', () => {
  const html = source('popup.html');
  const js = source('popup.js');
  assert.ok(html.includes('id="language-toggle"'));
  assert.ok(html.includes('id="power-toggle"'));
  assert.ok(html.includes('id="compact_list_view"'));
  assert.ok(js.includes('popup_language_override'));
  assert.ok(js.includes('applyExtensionDisabledState'));
  assert.ok(js.includes('updateListViewRowStates'));
  const group = html.match(/data-group="list_view">[\s\S]*?(?=<div class="settings-group"|<div class="popup-footer")/)[0];
  assert.deepEqual([...group.matchAll(/<input[^>]*id="([^"]+)"/g)].map(match => match[1]), ['list_view', 'compact_list_view', 'hide_list_descriptions']);
  assert.ok(html.includes('aria-pressed'));
});

test('static: locales — 24 folders, 68 keys, same set, no empty', () => {
  const locales = readdirSync(join(root, '_locales'));
  assert.equal(locales.length, 24);
  const enKeys = Object.keys(JSON.parse(source('_locales/en/messages.json'))).sort();
  assert.equal(enKeys.length, 68);
  assert.ok(enKeys.includes('extDescription'));
  for (const locale of locales) {
    const data = JSON.parse(source(`_locales/${locale}/messages.json`));
    assert.deepEqual(Object.keys(data).sort(), enKeys, locale);
    for (const [k, v] of Object.entries(data)) {
      assert.ok(v.message && v.message.trim().length > 0, `${locale}/${k} empty`);
    }
  }
});

test('static: CSS policy — no dub-menu hiding, no global overflow, scoped clip', () => {
  const css = source('styles.css');
  assert.doesNotMatch(css, /html\[disable_auto_dubbing/);
  assert.doesNotMatch(css, /body[^{]*\{[^}]*overflow-x\s*:\s*hidden/);
  assert.doesNotMatch(css, /position\s*:\s*absolute/);
  assert.ok(css.includes(':has('));
  assert.ok(css.includes('ENGAGEMENT_PANEL_VISIBILITY_EXPANDED'));
  assert.ok(css.includes('ENGAGEMENT_PANEL_VISIBILITY_VISIBLE'));
  assert.ok(css.includes('overflow-x: clip'));
  // blur must use Shadow-DOM-safe container filter + clip-path
  assert.ok(css.includes('blur_thumbnails'));
  assert.ok(css.includes('clip-path: inset(0)'));
});

test('static: selector centralization — no hardcoded item selectors in content scripts', () => {
  const scripts = JSON.parse(source('manifest.json')).content_scripts[0].js;
  const content = scripts.filter(file => file !== 'shared/constants.js').map(source).join('\n');
  const constants = source('shared/constants.js');
  assert.ok(constants.includes('ytd-rich-item-renderer'));
  assert.ok(!content.includes('ytd-rich-item-renderer'));
  assert.ok(content.includes('queryOne('));
  assert.ok(content.includes('queryAll('));
  assert.ok(content.includes('matchesAny('));
  assert.ok(content.includes('SELECTORS.SUBSCRIPTION_ITEM'));
  assert.ok(content.includes('getSubscriptionItems'));
});

test('static: packaging — zip helper and required files exist', () => {
  const bat = source('package.bat');
  for (const f of ['page-audio-bridge.js', 'shared', 'content', 'icons', '_locales', 'manifest.json', 'content.js', 'styles.css', 'popup.html']) {
    assert.ok(bat.includes(f), `package.bat missing ${f}`);
  }
  for (const f of ['manifest.json', 'content.js', 'content/controls.js', 'content/descriptions.js', 'styles.css', 'popup.html', 'popup.js', 'page-audio-bridge.js', 'shared/constants.js']) {
    assert.ok(existsSync(join(root, f)), `missing ${f}`);
  }
  const bridge = source('page-audio-bridge.js');
  assert.doesNotMatch(bridge, /chrome\.storage/);
  assert.doesNotMatch(bridge, /fetch\s*\(/);
});

// ================= UNIT (vm) =================

test('unit: boolean normalization matrix (legacy strings safe)', () => {
  const env = environment('content.js');
  const { coerceBooleanLike } = env.context;
  for (const v of [true, 'true', ' TRUE ', '1', 'yes', 'YES', 'on', 'ON']) assert.equal(coerceBooleanLike(v, false), true);
  for (const v of [false, 'false', ' FALSE ', '0', 'no', 'NO', 'off', 'OFF']) assert.equal(coerceBooleanLike(v, true), false);
  assert.equal(coerceBooleanLike('maybe', true), true);
  assert.equal(coerceBooleanLike('maybe', false), false);
  assert.equal(coerceBooleanLike(undefined, true), true);
  assert.equal(coerceBooleanLike(null, false), false);
  assert.equal(coerceBooleanLike(1, false), false); // only boolean+string accepted
});

test('unit: normalizeSettings — legacy "false" never enables', () => {
  const env = environment('content.js');
  const out = env.run('normalizeSettings({ hide_shorts: "false", hide_sidebar: "1", list_view: true })');
  assert.equal(out.hide_shorts, false);
  assert.equal(out.hide_sidebar, true);
  assert.equal(out.list_view, true);
  assert.equal(out.hide_comments, false);
});

test('unit: shouldRedirectToSubscriptions — homepage only', () => {
  const env = environment('content.js');
  assert.equal(env.run('shouldRedirectToSubscriptions("https://www.youtube.com/")'), true);
  assert.equal(env.run('shouldRedirectToSubscriptions("https://www.youtube.com/?themeRefresh=1")'), true);
  assert.equal(env.run('shouldRedirectToSubscriptions("https://www.youtube.com/feed/subscriptions")'), false);
  assert.equal(env.run('shouldRedirectToSubscriptions("https://www.youtube.com/watch?v=abcdefghijk")'), false);
  assert.equal(env.run('shouldRedirectToSubscriptions("not a url")'), false);
});

test('unit: applySettings maps all 27 keys, strips when disabled', () => {
  const env = environment('content.js');
  env.run('extensionEnabled = true; applySettings({ hide_shorts: true })');
  assert.equal(env.document.documentElement.getAttribute('hide_shorts'), 'true');
  assert.equal(env.document.documentElement.getAttribute('hide_comments'), 'false');
  assert.equal(env.run('SETTINGS_KEYS.length'), 27);
  env.run('extensionEnabled = false; applySettings(cachedSettings)');
  for (const k of env.run('SETTINGS_KEYS')) {
    assert.equal(env.document.documentElement.getAttribute(k), null, k);
  }
  assert.equal(env.timers.size, 0);
});

test('unit: description pipeline budgets', () => {
  const env = environment('content.js');
  assert.equal(env.run('MAX_CONCURRENT_FETCHES'), 3);
  assert.equal(env.run('MAX_DESCRIPTION_QUEUE'), 100);
  assert.equal(env.run('MAX_DESCRIPTION_CACHE_ENTRIES'), 250);
  assert.equal(env.run('MAX_DESCRIPTION_BYTES'), 15000);
});

test('unit: transcript override constants cover both native states', () => {
  const env = environment('content.js');
  assert.equal(env.run('TRANSCRIPT_SIDEBAR_MARKER'), 'data-lym-transcript-active');
  assert.equal(env.run('TRANSCRIPT_OPEN_GRACE_MS'), 5000);
  const natives = env.run('TRANSCRIPT_NATIVE_ACTIVE_SELECTORS.join("\\n")');
  assert.ok(natives.includes('ENGAGEMENT_PANEL_VISIBILITY_EXPANDED'));
  assert.ok(natives.includes('ENGAGEMENT_PANEL_VISIBILITY_VISIBLE'));
});

test('unit: audio retry schedule is exactly 5 content-owned attempts', () => {
  const env = environment('content.js');
  assert.equal(JSON.stringify(env.run('ORIGINAL_AUDIO_RETRY_DELAYS_MS')), JSON.stringify([0, 600, 1500, 3500, 6000]));
});

test('unit: audio bridge multilingual originals beat dubbed labels', () => {
  const cases = [
    ['Orijinal ses', true],
    ['Originalton', true],
    ['オリジナル', true],
    ['원본 오디오', true],
    ['English (dubbed)', false],
    ['Otomatik dublaj', false],
    ['Doblaje automático', false],
  ];
  for (const [label, isOriginal] of cases) {
    const env = environment('page-audio-bridge.js');
    const other = { name: isOriginal ? 'English (dubbed)' : 'Original audio' };
    const target = { name: label };
    const tracks = isOriginal ? [other, target] : [target, other];
    let selected;
    env.document.getElementById = () => ({ getAvailableAudioTracks: () => tracks, setAudioTrack: (t) => { selected = t; } });
    env.run("dispatchEvent(new CustomEvent('less-youtube-mess:force-original-audio'))");
    assert.equal(selected && selected.name, isOriginal ? label : 'Original audio', label);
  }
});

test('unit: extension-owned markers are namespaced for reversible cleanup', () => {
  const env = environment('content.js');
  for (const name of ['CONTROL_HIDE_MARKER', 'THUMBNAIL_PLAYBACK_MARKER', 'PREMIUM_DIALOG_MARKER', 'PREMIUM_BACKDROP_MARKER', 'PREMIUM_PROMO_MARKER']) {
    const v = env.run(name);
    assert.ok(String(v).startsWith('data-lym-'), `${name}=${v}`);
  }
});

// ---------- subscription item + control fakes for supplement tests ----------
function subItem({ href = null, overlay = false, badge = '', button = '', meta = '' } = {}) {
  const attrs = new Map();
  const link = href ? { href } : null;
  const overlayEl = overlay ? {} : null;
  const badgeEls = badge ? [{ textContent: badge }] : [];
  const buttonEls = button ? [{ textContent: button }] : [];
  const metaEl = meta ? { textContent: meta } : null;
  return {
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    querySelector: (sel) => {
      if (sel.includes('/watch')) return link;
      if (sel.includes('overlay-style')) return overlayEl;
      if (sel.includes('metadata')) return metaEl;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel.includes('overlay-style="LIVE"')) return overlayEl ? [overlayEl] : [];
      if (sel.includes('button')) return buttonEls;
      if (sel.includes('badge-shape') || sel.includes('attributed-string')) return badgeEls;
      return [];
    },
  };
}

function controlFake({ text = '', labelled = '', upload = false } = {}) {
  const attrs = new Map();
  if (labelled) attrs.set('aria-label', labelled);
  return {
    nodeType: 1, textContent: text, children: [{},],
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    matches: (sel) => upload && sel.includes('/upload'),
    querySelector: (sel) => (upload && sel.includes('/upload') ? {} : null),
    style: {
      _props: new Map(),
      setProperty: function (k, v) { this._props.set(k, v); },
      removeProperty: function (k) { this._props.delete(k); },
      getPropertyValue: function (k) { return this._props.get(k) || ''; },
      getPropertyPriority: () => '',
    },
  };
}

test('unit: live/premiere marking — structural, badge, reminder, schedule, recycle, skip', () => {
  const env = environment('content.js');
  const kind = (name) => env.run(`${name}.getAttribute('data-lym-live-kind')`);
  env.context.item = subItem({ href: '/watch?v=abcdefghijk', overlay: true });
  env.run('markLiveAndPremieres([item])');
  assert.equal(kind('item'), 'live');
  assert.equal(env.run(`item.getAttribute('data-live-checked')`), null, 'a stream is read again because its state changes');

  // Uppercase Turkish I/İ cases also have a dedicated lifecycle regression test.
  for (const [badge, expected] of [['Canlı', 'live'], ['Upcoming', 'scheduled'], ['Premiere', 'premiere'], ['İlk gösterim', 'premiere'], ['12:34', null]]) {
    env.context.badgeItem = subItem({ href: '/watch?v=abcdefghijk', badge });
    env.run('markLiveAndPremieres([badgeItem])');
    assert.equal(kind('badgeItem'), expected, badge);
  }

  env.context.item3 = subItem({ href: '/watch?v=abcdefghijk', button: 'Remind me' });
  env.run('markLiveAndPremieres([item3])');
  assert.equal(kind('item3'), 'scheduled');

  env.context.scheduled = subItem({ href: '/watch?v=abcdefghijk', meta: '2 waiting Scheduled for 12/6/26' });
  env.run('markLiveAndPremieres([scheduled])');
  assert.equal(kind('scheduled'), 'scheduled');

  env.context.premiereMeta = subItem({ href: '/watch?v=abcdefghijk', meta: 'Premieres 12/6/26, 8:00 PM' });
  env.run('markLiveAndPremieres([premiereMeta])');
  assert.equal(kind('premiereMeta'), 'premiere');

  // A premiere badge wins over a structural live badge so the settings stay independent.
  env.context.premiering = subItem({ href: '/watch?v=abcdefghijk', overlay: true, badge: 'PREMIERING NOW' });
  env.run('markLiveAndPremieres([premiering])');
  assert.equal(kind('premiering'), 'premiere');

  // Normal uploads are cached once a thumbnail badge (duration) rendered; metadata alone is
  // not enough because badges render lazily after it, so those cards are retried later.
  env.context.metaOnly = subItem({ href: '/watch?v=abcdefghijk', meta: 'Uploaded yesterday' });
  env.run('markLiveAndPremieres([metaOnly])');
  assert.equal(kind('metaOnly'), null);
  assert.equal(env.run(`metaOnly.getAttribute('data-live-checked')`), null);
  env.context.item4 = subItem({ href: '/watch?v=abcdefghijk', meta: 'Uploaded yesterday', badge: '12:34' });
  env.run('markLiveAndPremieres([item4])');
  assert.equal(kind('item4'), null);
  assert.ok(env.run(`item4.getAttribute('data-live-checked')`));
  env.context.blank = subItem({ href: '/watch?v=abcdefghijk' });
  env.run('markLiveAndPremieres([blank])');
  assert.equal(env.run(`blank.getAttribute('data-live-checked')`), null);

  // Recycled card: same item, new video, no live signal -> old mark removed.
  env.run(`item.querySelector = (sel) => sel.includes('/watch') ? { href: '/watch?v=12345678901' } : null`);
  env.run(`item.querySelectorAll = () => []`);
  env.run('markLiveAndPremieres([item])');
  assert.equal(kind('item'), null);

  // Shorts / malformed hrefs are skipped entirely.
  env.context.item5 = subItem({ href: '/shorts/abcdefghijk', overlay: true });
  env.run('markLiveAndPremieres([item5])');
  assert.equal(env.run(`item5.getAttribute('data-live-checked')`), null);
});

test('unit: legacy live/premiere and hype settings migrate without overriding new keys', () => {
  const env = environment('content.js');
  const migrated = raw => JSON.parse(env.run(`JSON.stringify((({ hide_ongoing_live, hide_scheduled_live, hide_premieres }) =>
    [hide_ongoing_live, hide_scheduled_live, hide_premieres])(normalizeSettings(${JSON.stringify(raw)})))`));
  assert.deepEqual(migrated({ hide_live_premiere: true }), [true, true, true]);
  assert.deepEqual(migrated({ hide_live: true }), [true, true, false]);
  assert.deepEqual(migrated({ hide_live: true, hide_ongoing_live: false }), [false, true, false], 'a stored new key wins');
  assert.deepEqual(migrated({ hide_live: false, hide_live_premiere: true }), [false, false, true], 'the newer legacy key wins');
  assert.equal(env.run('normalizeSettings({ hide_live_premiere: true, hide_premieres: false }).hide_premieres'), false);
  assert.equal(env.run("'hide_live' in normalizeSettings({ hide_live: true })"), false);
  assert.equal(env.run(`'hide_hype_button' in normalizeSettings({ hide_hype_button: true })`), false);
  for (const key of ['hide_live', 'hide_live_premiere']) assert.ok(env.run(`SETTINGS_STORAGE_KEYS.includes('${key}')`), key);
});

test('unit: like text supplement hides, skips empties, cleans on off', () => {
  const env = environment('content.js');
  const text = element();
  text.textContent = '12K';
  env.document.querySelectorAll = () => [text];
  env.run('cachedSettings.hide_likes = true; likesDirty = true; forceLikesVisibility()');
  assert.equal(text.getAttribute('data-lym-likes-applied'), 'hidden');
  assert.equal(text.style.getPropertyValue('display'), 'none');

  const empty = element();
  env.context.emptyEl = empty;
  env.run('hideLikeTextElement(emptyEl)');
  assert.equal(env.run(`emptyEl.getAttribute('data-lym-likes-applied')`), null);

  env.run('cachedSettings.hide_likes = false; forceLikesVisibility()');
  assert.equal(text.getAttribute('data-lym-likes-applied'), null);
  assert.equal(text.style.getPropertyValue('display'), '');
});

test('unit: create supplement matches targets, ignores others, cleans on off', () => {
  const env = environment('content.js');
  const upload = controlFake({ upload: true });
  const named = controlFake({ text: '+Create' });
  const plain = controlFake({ text: 'Share' });
  env.document.querySelectorAll = (sel) => (
    String(sel).includes('control-hidden') ? [upload, named].filter((el) => el.getAttribute('data-lym-control-hidden')) : [upload, named, plain]
  );
  env.run('cachedSettings.hide_create_button = true; hideCreateButtonSupplement()');
  assert.equal(upload.getAttribute('data-lym-control-hidden'), 'create');
  assert.equal(named.getAttribute('data-lym-control-hidden'), 'create');
  assert.equal(plain.getAttribute('data-lym-control-hidden'), null);
  env.run('cachedSettings.hide_create_button = false; hideCreateButtonSupplement()');
  assert.equal(upload.getAttribute('data-lym-control-hidden'), null);
});

test('unit: control text regexes cover locales without matching plain actions', () => {
  const env = environment('content.js');
  for (const label of ['+Create', 'Oluştur', 'Créer', 'Utwórz']) {
    assert.ok(env.run(`CREATE_TEXT_RE.test(${JSON.stringify(label)})`), label);
  }
  assert.equal(env.run(`CREATE_TEXT_RE.test('Share')`), false);
  const el = controlFake({ labelled: 'Thanks', text: 'ignored' });
  env.context.ctrl = el;
  assert.ok(env.run(`getControlText(ctrl).includes('Thanks')`));
});

test('unit: autoplay persists localStorage and clicks an active toggle', () => {
  const env = environment('content.js');
  const writes = [];
  env.context.localStorage = { setItem: (k, v) => writes.push([k, v]) };
  let clicked = 0;
  const toggle = { click: () => { clicked++; } };
  env.document.querySelector = (sel) => (sel.includes('autonav') ? toggle : null);
  env.run('cachedSettings.hide_autoplay = true; applyAutoplay()');
  assert.ok(writes.some(([k, v]) => k === 'yt-autoplay' && v === '0'));
  assert.equal(clicked, 1);
  env.run('cachedSettings.hide_autoplay = false; applyAutoplay()');
  assert.equal(clicked, 1);
});

test('unit: premium promo signal requires premium text or link', () => {
  const env = environment('content.js');
  env.context.p1 = { textContent: 'Try YouTube Premium free', querySelector: () => null };
  env.context.p2 = { textContent: 'Share this video', querySelector: () => null };
  env.context.p3 = { textContent: 'Offer', querySelector: (sel) => (sel.includes('/premium') ? {} : null) };
  assert.equal(env.run('hasPremiumPromoSignal(p1)'), true);
  assert.equal(env.run('hasPremiumPromoSignal(p2)'), false);
  assert.equal(env.run('hasPremiumPromoSignal(p3)'), true);
});

test('unit: thumbnail playback supplement pauses, marks, and cleans on off', () => {
  const env = environment('content.js');
  let paused = 0;
  const video = {
    pause: () => { paused++; }, muted: false,
    style: {
      _props: new Map(),
      setProperty: function (k, v) { this._props.set(k, v); },
      removeProperty: function (k) { this._props.delete(k); },
      getPropertyValue: function (k) { return this._props.get(k) || ''; },
      getPropertyPriority: () => 'important',
    },
    setAttribute: (k, v) => video.attrs.set(k, v),
    getAttribute: (k) => video.attrs.get(k) ?? null,
    removeAttribute: (k) => video.attrs.delete(k),
    attrs: new Map(),
  };
  env.document.querySelectorAll = () => [video];
  env.document.documentElement.setAttribute('disable_thumbnail_playback', 'true');
  env.run('cachedSettings.disable_thumbnail_playback = true; disableThumbnailPlayback()');
  assert.equal(paused, 1);
  assert.equal(video.attrs.get('data-lym-thumbnail-playback-disabled'), 'true');
  env.run('cachedSettings.disable_thumbnail_playback = false; disableThumbnailPlayback()');
  assert.equal(video.attrs.get('data-lym-thumbnail-playback-disabled'), undefined);
  assert.equal(video.style.getPropertyValue('display'), '');
});
