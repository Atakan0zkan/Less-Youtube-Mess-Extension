// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Bounded, lazy subscription descriptions. The entry point owns lifecycle events.

'use strict';

// --- Video Descriptions ---
// Lazily fetches descriptions via IntersectionObserver to limit network requests.
// Watch pages carry their description after ~830 KB of inline data (measured 2026-12), so
// this asks YouTube's same-origin player endpoint for that single field instead (~1-3 KB).
const DESCRIPTION_ENDPOINT = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false&fields=videoDetails.shortDescription';
// YouTube accepts old client versions (one from 2023 still worked in 2026-12).
const DESCRIPTION_CLIENT_VERSION = '2.20261215.01.00';
const MAX_CONCURRENT_FETCHES = 3;
const MAX_DESCRIPTION_QUEUE = 100;
const MAX_DESCRIPTION_CACHE_ENTRIES = 250;
const MAX_DESCRIPTION_BYTES = 15000;
const MAX_DESCRIPTION_CHARACTERS = 1000; // List View shows three lines.
let activeFetches = 0;
const fetchQueue = [];
const queuedDescriptionItems = new Set();
const descriptionCache = new Map();
let descriptionQueueGeneration = 0;

// PERF-04: Track all active AbortControllers so in-flight fetches can be cancelled on navigation.
const activeControllers = new Set();
let descriptionObserver = null;

function shouldShowDescriptions() {
    return extensionEnabled && cachedSettings.list_view && !cachedSettings.hide_list_descriptions && isSubscriptionsPage();
}

function clearDescriptionDom() {
    queryAll(document, '.custom-description').forEach(desc => desc.remove());
    queryAll(document, '[data-desc-done]').forEach(item => item.removeAttribute('data-desc-done'));
}

function resetDescriptionPipeline({ clearDom = false } = {}) {
    descriptionQueueGeneration++;
    activeControllers.forEach(controller => controller.abort());
    activeControllers.clear();
    activeFetches = 0;
    fetchQueue.length = 0;
    queuedDescriptionItems.clear();

    if (descriptionObserver) {
        descriptionObserver.disconnect();
        descriptionObserver = null;
    }

    if (clearDom) {
        clearDescriptionDom();
        return;
    }

    // YouTube keeps visited feeds in the DOM. Cards whose request was dropped above must
    // become eligible again, or they would stay without a description on return.
    queryAll(document, '[data-desc-done]').forEach(item => {
        if (!queryOne(item, '.custom-description')) item.removeAttribute('data-desc-done');
    });
}

function rememberDescription(canonicalHref, content) {
    if (descriptionCache.size >= MAX_DESCRIPTION_CACHE_ENTRIES) {
        const oldestKey = descriptionCache.keys().next().value;
        descriptionCache.delete(oldestKey);
    }
    descriptionCache.set(canonicalHref, content);
}

// Reads the description out of a possibly truncated JSON response. Only complete
// characters and escapes match, so the captured text is always a valid JSON string.
function parseShortDescription(json) {
    const match = /"shortDescription"\s*:\s*"((?:[^"\\]|\\u[\da-f]{4}|\\[^u])*)/i.exec(json);
    if (!match) return null;
    const text = JSON.parse(`"${match[1]}"`).replace(/\s+/g, ' ').trim();
    return Array.from(text).slice(0, MAX_DESCRIPTION_CHARACTERS).join('') || null;
}

// Returns the video's description text, or null.
async function fetchVideoDescription(href) {
    // Security: only allow canonical YouTube watch pages with valid 11-char video IDs.
    const canonicalHref = getCanonicalWatchUrl(href);
    if (!canonicalHref) return null;
    if (descriptionCache.has(canonicalHref)) return descriptionCache.get(canonicalHref);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    activeControllers.add(controller); // PERF-04: Register for potential cancellation
    let reader;

    try {
        // SEC-01: credentials: 'omit' — description fetch does not need auth cookies
        const response = await fetch(DESCRIPTION_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                context: {
                    client: {
                        clientName: 'WEB',
                        clientVersion: DESCRIPTION_CLIENT_VERSION,
                        hl: document.documentElement.getAttribute('lang') || 'en'
                    }
                },
                videoId: new URL(canonicalHref).searchParams.get('v')
            }),
            signal: controller.signal,
            credentials: 'omit',
            mode: 'same-origin',
            redirect: 'error',
            referrerPolicy: 'no-referrer'
        });
        // BUG-08: Check response status before reading body — 4xx/5xx have no description
        if (!response.ok || !response.body) return null;
        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let accumulated = '';
        let bytesRead = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = value.subarray(0, MAX_DESCRIPTION_BYTES - bytesRead);
            bytesRead += chunk.byteLength;
            accumulated += decoder.decode(chunk, { stream: true });
            // A single network chunk may exceed the budget. Bound decoding too.
            if (bytesRead >= MAX_DESCRIPTION_BYTES) break;
        }

        const content = parseShortDescription(accumulated);
        if (content) rememberDescription(canonicalHref, content);
        return content;
    } catch (e) {
        return null;
    } finally {
        // BUG-C FIX: clearTimeout moved to finally block so it ALWAYS runs,
        // even if reader.cancel() throws or an unexpected error occurs.
        clearTimeout(timeoutId);
        if (reader) reader.cancel().catch(() => {});
        controller.abort();
        activeControllers.delete(controller); // PERF-04: Deregister when done
    }
}

function appendDescription(metadataContainer, content) {
    // BUG-09: Prevent duplicate descriptions if processQueue races
    if (metadataContainer.querySelector('.custom-description')) return;
    const descDiv = document.createElement('div');
    descDiv.className = 'custom-description';
    descDiv.textContent = content; // textContent prevents XSS
    metadataContainer.appendChild(descDiv);
}

// OPT-2: Iterative processQueue to avoid call stack overflow when the queue contains
// many consecutive stale items (e.g. after rapid scroll + SPA navigation).
function processQueue() {
    if (!shouldShowDescriptions()) return;

    // Avoid starting new description requests while the tab is hidden.
    // Active requests are allowed to finish; visibilitychange resumes the queue.
    if (document.hidden) return;

    // Drain stale items inline, then kick off one fetch per available slot.
    while (activeFetches < MAX_CONCURRENT_FETCHES && fetchQueue.length > 0) {
        const item = fetchQueue.shift();
        queuedDescriptionItems.delete(item);
        const linkEl = queryOne(item, SELECTORS.TITLE_LINK);
        const metadataContainer = queryOne(item, SELECTORS.CONTENT_METADATA);

        if (!linkEl || !linkEl.href || !metadataContainer) continue;

        // BUG-07: Verify the item hasn't been recycled since it was queued.
        // YouTube's subscription item reuse is async; the href may have changed by the time
        // we dequeue. If the current href no longer matches our mark, skip this stale entry.
        const currentVideoId = getCanonicalWatchUrl(linkEl.href);
        if (!currentVideoId) continue;
        if (item.getAttribute('data-desc-done') !== currentVideoId) continue; // Stale — skip

        const generation = descriptionQueueGeneration;
        activeFetches++;
        fetchVideoDescription(linkEl.href)
            .then(content => {
                if (generation !== descriptionQueueGeneration) return;
                if (!shouldShowDescriptions()) return;
                if (!item.isConnected || !metadataContainer.isConnected) return;
                if (item.getAttribute('data-desc-done') !== currentVideoId) return;
                if (getCanonicalWatchUrl(queryOne(item, SELECTORS.TITLE_LINK)?.href) !== currentVideoId) return;
                if (content) appendDescription(metadataContainer, content);
            })
            .finally(() => {
                if (generation !== descriptionQueueGeneration) return;
                activeFetches = Math.max(0, activeFetches - 1);
                processQueue(); // Re-enter to fill the freed slot
            });
    }
}

// Lazy-initialized IntersectionObserver for video descriptions
function getDescriptionObserver() {
    if (!descriptionObserver) {
        descriptionObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const item = entry.target;
                    observer.unobserve(item);
                    if (queuedDescriptionItems.has(item)) return;
                    if (fetchQueue.length >= MAX_DESCRIPTION_QUEUE) {
                        item.removeAttribute('data-desc-done');
                        return;
                    }
                    queuedDescriptionItems.add(item);
                    fetchQueue.push(item);
                    processQueue();
                }
            });
        }, {
            rootMargin: '500px 0px 500px 0px'
        });
    }
    return descriptionObserver;
}

function processVideoDescriptions(items) {
    const observer = getDescriptionObserver();

    items.forEach(item => {
        const metadataContainer = queryOne(item, SELECTORS.CONTENT_METADATA);
        const linkEl = queryOne(item, SELECTORS.TITLE_LINK);

        if (!metadataContainer || !linkEl || !linkEl.href) return;

        const videoId = getCanonicalWatchUrl(linkEl.href);
        if (!videoId) return;

        if (item.getAttribute('data-desc-done') === videoId) {
            // YouTube re-renders metadata in place, which drops our element.
            const cached = descriptionCache.get(videoId);
            if (cached) appendDescription(metadataContainer, cached);
            return;
        }

        item.setAttribute('data-desc-done', videoId);

        const oldDesc = item.querySelectorAll('.custom-description');
        oldDesc.forEach(d => d.remove());

        observer.observe(item);
    });
}
