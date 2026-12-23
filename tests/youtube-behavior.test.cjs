// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Regressions for behaviour confirmed on real YouTube pages in 2026-12.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { element, environment, descriptionItem, settle } = require('./helpers/runtime.cjs');
const liveTexts = require('./helpers/live-texts.cjs');

const FEED = new URL('https://www.youtube.com/feed/subscriptions');
const AUDIO_EVENT = "dispatchEvent(new CustomEvent('less-youtube-mess:force-original-audio'))";

function card({ badges = [], parts = [] }) {
    const item = element();
    const metadata = element();
    metadata.textContent = parts.join('');
    metadata.querySelectorAll = selector => selector === 'span' ? parts.map(textContent => ({ textContent })) : [];
    item.querySelector = selector => {
        if (selector.includes('/watch')) return { href: 'https://www.youtube.com/watch?v=abcdefghijk' };
        return selector === 'yt-content-metadata-view-model' ? metadata : null;
    };
    item.querySelectorAll = selector => selector === '.ytBadgeShapeText' ? badges.map(textContent => ({ textContent })) : [];
    return item;
}

function classify(options) {
    const env = environment();
    env.context.item = card(options);
    env.run('markLiveAndPremieres([item])');
    return { kind: env.context.item.getAttribute('data-lym-live-kind'), cached: env.context.item.hasAttribute('data-live-checked') };
}

function playerResponse(text) {
    const bytes = new TextEncoder().encode(text);
    let sent = false;
    return { ok: true, body: { getReader: () => ({
        read: async () => sent ? { done: true } : (sent = true, { done: false, value: bytes }),
        cancel: async () => {}
    }) } };
}

for (const [locale, texts] of Object.entries(liveTexts)) {
    test(`live texts: ${locale} separates live, scheduled and premiere cards`, () => {
        assert.equal(classify({ badges: [texts.live], parts: ['Channel', '570'] }).kind, 'live');
        assert.equal(classify({ badges: [texts.upcoming], parts: ['Channel', texts.scheduled] }).kind, 'scheduled');
        assert.equal(classify({ badges: [texts.upcoming], parts: ['Channel', texts.premiere] }).kind, 'premiere');
    });
}

test('live texts: channel names and view counts never classify a normal upload', () => {
    for (const parts of [['Premiere Pro Tips', '2.2K views', '3 days ago'], ['Première', '1M'], ['Estreno TV', '12K'], ['Geplant', '4 days ago']]) {
        assert.equal(classify({ badges: ['12:34'], parts }).kind, null, parts[0]);
    }
    assert.equal(classify({ badges: ['Upcoming'], parts: ['Premiere Pro Tips', 'Scheduled for 12/23/26, 3:00 PM'] }).kind, 'scheduled');
});

test('live texts: an upcoming card is re-read until its schedule line has rendered', () => {
    assert.deepEqual(classify({ badges: ['Upcoming'], parts: [] }), { kind: 'scheduled', cached: false });
    assert.deepEqual(classify({ badges: ['Upcoming'], parts: ['Premieres 12/26/26, 9:00 AM'] }), { kind: 'premiere', cached: false });
});

test('live texts: a scheduled card follows its stream to live and then to a normal upload', () => {
    const env = environment();
    env.context.item = card({ badges: ['Upcoming'], parts: ['Scheduled for 12/23/26, 3:00 PM'] });
    const states = [];
    for (const next of [null, { badges: ['LIVE'], parts: ['570 watching'] }, { badges: ['2:04:00'], parts: ['1K views'] }]) {
        if (next) env.context.item.querySelectorAll = card(next).querySelectorAll;
        if (next) env.context.item.querySelector = card(next).querySelector;
        env.run('markLiveAndPremieres([item])');
        states.push(env.context.item.getAttribute('data-lym-live-kind'));
    }
    assert.deepEqual(states, ['scheduled', 'live', null]);
    assert.ok(env.context.item.hasAttribute('data-live-checked'));
});

test('descriptions: the List View switch stops requests, clears the page and restores on demand', async () => {
    const env = environment();
    env.context.location = FEED;
    const { item } = descriptionItem();
    env.context.item = item;
    item.removeAttribute('data-desc-done');
    let requests = 0;
    env.context.fetch = async () => { requests++; return playerResponse('{"videoDetails":{"shortDescription":"Text"}}'); };
    env.run('cachedSettings.list_view = true; cachedSettings.hide_list_descriptions = true; getSubscriptionItems = () => [item]; runFeatures(); fetchQueue.push(item); processQueue()');
    await settle();
    assert.equal(requests, 0);
    assert.equal(item.hasAttribute('data-desc-done'), false);

    env.run("cachedSettings.hide_list_descriptions = false; resetCalls = []; resetDescriptionPipeline = options => resetCalls.push(options.clearDom)");
    env.change({ hide_list_descriptions: { newValue: true } });
    assert.deepEqual(JSON.parse(env.run('JSON.stringify(resetCalls)')), [true]);
    env.change({ hide_list_descriptions: { newValue: false } });
    env.flushMicrotasks();
    assert.equal(env.run('resetCalls.length'), 1);
    assert.equal(item.hasAttribute('data-desc-done'), true, 'the card is queued again when switched back on');
});

test('descriptions: request one field from the same-origin player endpoint without credentials', async () => {
    const env = environment();
    env.document.documentElement.setAttribute('lang', 'tr-TR');
    let request;
    env.context.fetch = async (url, options) => {
        request = { url, options };
        return playerResponse(JSON.stringify({ videoDetails: { shortDescription: 'First line\n\nSecond "line" <b>é</b> 📚' } }));
    };
    assert.equal(await env.context.fetchVideoDescription('/watch?v=abcdefghijk&list=private'), 'First line Second "line" <b>é</b> 📚');
    assert.equal(request.url, 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false&fields=videoDetails.shortDescription');
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.credentials, 'omit');
    const body = JSON.parse(request.options.body);
    assert.equal(body.videoId, 'abcdefghijk');
    assert.equal(body.context.client.hl, 'tr-TR');
    assert.deepEqual(Object.keys(body).sort(), ['context', 'videoId']);
});

test('descriptions: truncated, empty and unexpected responses are handled', () => {
    const env = environment();
    const parse = text => { env.context.text = text; return env.run('parseShortDescription(text)'); };
    assert.equal(parse('{"videoDetails":{"shortDescription":"Cut in an escape \\u00'), 'Cut in an escape');
    assert.equal(parse('{"videoDetails":{"shortDescription":"Cut after a backslash\\'), 'Cut after a backslash');
    assert.equal(parse('{"videoDetails":{"shortDescription":"\\u00e9 \\"quoted\\" \\\\ end"}}'), 'é "quoted" \\ end');
    assert.equal(parse('{"videoDetails":{"shortDescription":""}}'), null);
    assert.equal(parse('<!doctype html><title>Sign in</title>'), null);
    assert.equal(parse(`{"shortDescription":"${'a'.repeat(14000)}"}`).length, 1000);
});

test('descriptions: a single resume fills every free request slot', () => {
    const env = environment();
    env.context.location = FEED;
    let started = 0;
    env.context.fetchVideoDescription = () => { started++; return new Promise(() => {}); };
    env.context.items = Array.from({ length: 10 }, (_, index) => descriptionItem(index).item);
    env.run('cachedSettings.list_view = true; fetchQueue.push(...items); processQueue()');
    assert.equal(started, 3);
});

test('descriptions: cards dropped by navigation become eligible again, finished ones stay done', () => {
    const env = environment();
    const dropped = descriptionItem(1).item;
    const finished = descriptionItem(2).item;
    finished.querySelector = selector => selector === '.custom-description' ? element() : null;
    env.document.querySelectorAll = selector => selector === '[data-desc-done]' ? [dropped, finished] : [];
    env.run('resetDescriptionPipeline()');
    assert.equal(dropped.hasAttribute('data-desc-done'), false);
    assert.equal(finished.hasAttribute('data-desc-done'), true);
});

test('descriptions: text removed by a metadata re-render returns from the cache', async () => {
    const env = environment();
    env.context.location = FEED;
    const { item, metadata, link } = descriptionItem(3);
    env.context.item = item;
    env.context.href = link.href;
    env.context.fetch = async () => { throw new Error('Unexpected request'); };
    env.run('rememberDescription(href, "Cached text"); processVideoDescriptions([item])');
    await settle();
    assert.equal(metadata.children.length, 1);
    assert.equal(metadata.children[0].textContent, 'Cached text');
});

test('runner: constant mutations cannot postpone features longer than one second', () => {
    const env = environment();
    env.flushMicrotasks();
    let now = 0;
    env.context.clock = () => now;
    env.run('Date.now = () => clock()');
    const mutate = () => env.observers.mutation[0].callback([{ addedNodes: [] }]);
    const delays = [];
    for (now = 0; now <= 1000; now += 100) {
        mutate();
        delays.push([...env.timerDelays.values()][0]);
    }
    assert.equal(delays[0], 150);
    assert.equal(delays.at(-1), 0);
    assert.equal(env.timers.size, 1);
    env.fireTimer([...env.timers.keys()][0]);
    mutate();
    assert.equal([...env.timerDelays.values()][0], 150, 'a new burst starts a new window');
});

test('runner: a homepage redirect found by the observer skips the feature pass', () => {
    const env = environment();
    env.flushMicrotasks();
    let runs = 0;
    let target = '';
    env.context.runFeatures = () => runs++;
    env.context.location = { href: 'https://www.youtube.com/', pathname: '/', replace: url => { target = url; } };
    env.run('cachedSettings.default_subscriptions = true');
    env.observers.mutation[0].callback([{ addedNodes: [] }]);
    env.fireTimer([...env.timers.keys()].at(-1));
    assert.equal(target, FEED.href);
    assert.equal(runs, 0);
});

test('runner: List View never rewrites the page type of a cached ytd-browse', () => {
    const env = environment();
    const home = element();
    home.setAttribute('page-subtype', 'home');
    env.document.querySelector = selector => selector === 'ytd-browse' ? home : null;
    for (const url of [FEED.href, 'https://www.youtube.com/gaming', 'https://www.youtube.com/']) {
        env.context.location = new URL(url);
        env.run('cachedSettings.list_view = true; runFeatures()');
        assert.equal(home.getAttribute('page-subtype'), 'home', url);
    }
});

function audioTrack(id, name) {
    return { getLanguageInfo: () => ({ id, name, isDefault: false }), toString: () => name };
}

function selectAudio(player, extra = {}) {
    const env = environment('page-audio-bridge.js');
    let selected = null;
    env.document.getElementById = () => ({ setAudioTrack: track => { selected = track; }, ...player });
    env.document.querySelector = selector => extra[selector] || null;
    env.run(AUDIO_EVENT);
    return selected;
}

test('audio: the track id identifies the original in any interface language', () => {
    const dub = audioTrack('es.3', 'Испанский');
    const misleading = audioTrack('fr.3', 'Français original');
    const original = audioTrack('en-US.4', 'Английский');
    assert.equal(selectAudio({ getAvailableAudioTracks: () => [dub, misleading, original] }), original);
});

test('audio: the default track is resolved by id because the two lists are ordered differently', () => {
    const tracks = [audioTrack('ar', 'Arabic'), audioTrack('en', 'English'), audioTrack('tr', 'Turkish')];
    const captions = { defaultAudioTrackIndex: 0, audioTracks: [{ audioTrackId: 'tr' }, { audioTrackId: 'ar' }, { audioTrackId: 'en' }] };
    const getPlayerResponse = () => ({ captions: { playerCaptionsTracklistRenderer: captions } });
    assert.equal(selectAudio({ getAvailableAudioTracks: () => tracks, getPlayerResponse }), tracks[2]);
    assert.equal(selectAudio({
        getAvailableAudioTracks: () => tracks,
        getPlayerResponse: () => ({ captions: { playerCaptionsTracklistRenderer: { defaultAudioTrackIndex: 0 } } })
    }), null, 'an index without ids proves nothing');
});

test('audio: a wrapper without the audio API does not hide the real player', () => {
    const original = audioTrack('en.4', 'English original');
    const player = { getAvailableAudioTracks: () => [audioTrack('de.3', 'German'), original] };
    assert.equal(selectAudio(player, { 'ytd-player': { player_: {} } }), original);
});

test('audio: selection is requested again once content replaces an ad, and only then', () => {
    const env = environment();
    env.run('cachedSettings.disable_auto_dubbing = true; scheduleOriginalAudioTrackSelection()');
    const player = element();
    const fire = type => env.document.dispatchEvent({ type, target: { closest: () => player } });
    const drain = () => { for (const id of [...env.timers.keys()]) env.fireTimer(id); env.run('_originalAudioTrackTimers = []'); };
    drain();
    fire('playing');
    assert.equal(env.timers.size, 0, 'normal playback keeps the viewer\'s own choice');
    player.classList.add('ad-showing');
    fire('playing');
    assert.equal(env.timers.size, 0);
    player.classList.remove('ad-showing');
    fire('loadedmetadata');
    assert.equal(env.timers.size, 5);
    drain();
    fire('playing');
    assert.equal(env.timers.size, 0);
});

test('popup: a rejected write restores the switch and the compact dependency', () => {
    const env = environment('popup.js');
    for (const id of ['list_view', 'compact_list_view', 'compact_list_view_item', 'hide_list_descriptions', 'hide_list_descriptions_item', 'hide_shorts']) env.nodes.set(id, element());
    const callbacks = [];
    env.context.chrome.storage.sync.set = (value, callback) => callbacks.push(callback);
    const settleWrite = error => {
        env.context.chrome.runtime.lastError = error;
        callbacks.shift()();
        env.context.chrome.runtime.lastError = undefined;
    };
    env.nodes.get('list_view').checked = true;
    env.run("saveSetting('list_view', true); updateListViewRowStates(true)");
    settleWrite({ message: 'MAX_WRITE_OPERATIONS_PER_MINUTE' });
    assert.equal(env.nodes.get('list_view').checked, false);
    assert.equal(env.nodes.get('compact_list_view').disabled, true);
    assert.equal(env.nodes.get('hide_list_descriptions').disabled, true);
    assert.equal(env.warnings.length, 1);

    env.nodes.get('hide_shorts').checked = true;
    env.run("saveSetting('hide_shorts', true)");
    settleWrite(undefined);
    assert.equal(env.nodes.get('hide_shorts').checked, true);
});
