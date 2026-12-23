// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// UI supplements for controls, player behavior, Premium prompts and transcripts.
// Loaded before content.js; startup and event registration stay in that entry point.

'use strict';

const FORCE_ORIGINAL_AUDIO_EVENT = 'less-youtube-mess:force-original-audio';
const ORIGINAL_AUDIO_RETRY_DELAYS_MS = [0, 600, 1500, 3500, 6000];
const TRANSCRIPT_SIDEBAR_MARKER = 'data-lym-transcript-active';
const TRANSCRIPT_OPEN_GRACE_MS = 5000;
const TRANSCRIPT_TRIGGER_SELECTORS = [
    'ytd-video-description-transcript-section-renderer',
    'yt-video-description-transcript-section-renderer',
    'button[aria-label*="transcript" i]',
    'button[aria-label*="transkript" i]',
    '[role="button"][aria-label*="transcript" i]',
    '[role="button"][aria-label*="transkript" i]'
];
const TRANSCRIPT_SURFACE_SELECTORS = [
    '#secondary [target-id*="transcript" i]',
    '#secondary ytd-transcript-renderer',
    '#secondary yt-transcript-renderer',
    '#secondary [class*="transcript" i]'
];
const TRANSCRIPT_NATIVE_ACTIVE_SELECTORS = [
    '#secondary [target-id*="transcript" i][visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]',
    '#secondary [target-id*="transcript" i][visibility="ENGAGEMENT_PANEL_VISIBILITY_VISIBLE"]'
];
const TRANSCRIPT_PANEL_CANDIDATE_SELECTORS = [
    '#secondary [visibility*="EXPANDED"]',
    '#secondary [visibility$="_VISIBLE"]'
];
let transcriptOpenGraceTimer = null;
let transcriptOpenGraceActive = false;
let transcriptPanelCandidate = null;

// --- Force Likes Visibility ---
// Supplements CSS: like-button-view-model re-renders after attribute changes,
// so JS forces visibility immediately without requiring a page reload.
let _lastHideLikes = undefined;
let likesDirty = true;

let _lastHideAutoplay = undefined;
let autoplayDirty = true;

let _lastHidePremiumPopups = undefined;

const LIKE_TEXT_SELECTORS = [
    'ytd-watch-metadata #segmented-like-button .yt-core-attributed-string',
    'ytd-watch-metadata #segmented-like-button .ytCoreAttributedString',
    'ytd-watch-metadata #segmented-like-button .yt-spec-button-shape-next__button-text-content',
    'ytd-watch-metadata #segmented-like-button .ytSpecButtonShapeNextButtonTextContent',
    'ytd-watch-metadata #segmented-like-button [class*="button-text-content" i]',
    'ytd-watch-metadata #segmented-like-button [class*="buttonTextContent" i]',
    'ytd-watch-metadata #segmented-like-button [class*="attributed-string" i]',
    'ytd-watch-metadata #segmented-like-button [class*="AttributedString" i]',
    'ytd-watch-metadata #segmented-like-button span[role="text"]',
    'ytd-watch-metadata like-button-view-model button .yt-core-attributed-string',
    'ytd-watch-metadata like-button-view-model button .ytCoreAttributedString',
    'ytd-watch-metadata like-button-view-model button .yt-spec-button-shape-next__button-text-content',
    'ytd-watch-metadata like-button-view-model button .ytSpecButtonShapeNextButtonTextContent',
    'ytd-watch-metadata like-button-view-model button [class*="button-text-content" i]',
    'ytd-watch-metadata like-button-view-model button [class*="buttonTextContent" i]',
    'ytd-watch-metadata like-button-view-model button [class*="attributed-string" i]',
    'ytd-watch-metadata like-button-view-model button [class*="AttributedString" i]',
    'ytd-watch-metadata like-button-view-model button span[role="text"]',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button .yt-core-attributed-string',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button .ytCoreAttributedString',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button .yt-spec-button-shape-next__button-text-content',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button .ytSpecButtonShapeNextButtonTextContent',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button [class*="button-text-content" i]',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button [class*="buttonTextContent" i]',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button [class*="attributed-string" i]',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button [class*="AttributedString" i]',
    'ytd-watch-metadata segmented-like-dislike-button-view-model button span[role="text"]',
    'like-button-view-model .yt-core-attributed-string',
    'like-button-view-model .ytCoreAttributedString',
    'document-like-button-view-model .yt-core-attributed-string',
    'document-like-button-view-model .ytCoreAttributedString',
    'like-button-view-model .yt-spec-button-shape-next__button-text-content',
    'like-button-view-model .ytSpecButtonShapeNextButtonTextContent',
    'segmented-like-dislike-button-view-model .yt-spec-button-shape-next__button-text-content',
    'segmented-like-dislike-button-view-model .ytSpecButtonShapeNextButtonTextContent'
];

const LIKE_CONTROL_SELECTORS = [
    'ytd-watch-metadata #segmented-like-button',
    'ytd-watch-metadata like-button-view-model',
    'ytd-watch-metadata segmented-like-dislike-button-view-model',
    'ytd-watch-metadata button[aria-label*="like" i]',
    'ytd-watch-metadata button[aria-label*="beğen" i]'
];

const LIKE_TEXT_FALLBACK_SELECTORS = [
    '.yt-core-attributed-string',
    '.ytCoreAttributedString',
    '.yt-spec-button-shape-next__button-text-content',
    '.ytSpecButtonShapeNextButtonTextContent',
    'span[role="text"]',
    'yt-formatted-string',
    '[class*="button-text-content" i]',
    '[class*="buttonTextContent" i]',
    '[class*="attributed-string" i]',
    '[class*="AttributedString" i]'
];

const LIKE_MUTATION_SELECTORS = [
    'like-button-view-model',
    'segmented-like-dislike-button-view-model',
    'document-like-button-view-model',
    ...LIKE_CONTROL_SELECTORS,
    ...LIKE_TEXT_SELECTORS
];

const AUTOPLAY_MUTATION_SELECTORS = [
    '.ytp-autonav-toggle-button',
    'button.ytp-button[data-tooltip-target-id="ytp-autonav-toggle-button"]',
    '.ytp-autonav-toggle-button-container'
];

const CONTROL_HIDE_MARKER = 'data-lym-control-hidden';
const THUMBNAIL_PLAYBACK_MARKER = 'data-lym-thumbnail-playback-disabled';
const PREMIUM_DIALOG_MARKER = 'data-lym-premium-hidden';
const PREMIUM_BACKDROP_MARKER = 'data-lym-premium-backdrop-hidden';
const PREMIUM_PROMO_MARKER = 'data-lym-premium-promo-hidden';

const PREMIUM_DIALOG_CONTENT_SELECTORS = [
    'yt-upsell-dialog-renderer',
    'ytd-upsell-dialog-renderer',
    'yt-premium-upsell-dialog-renderer',
    'ytd-premium-upsell-dialog-renderer'
];

const PREMIUM_PROMO_SURFACE_SELECTORS = [
    'ytd-mealbar-promo-renderer',
    'yt-mealbar-promo-renderer',
    'yt-mealbar-promo-view-model',
    'ytd-enforcement-message-view-model',
    'yt-enforcement-message-view-model',
    'ytd-statement-banner-renderer',
    'yt-statement-banner-renderer',
    'yt-statement-banner-view-model',
    'yt-premium-upsell-renderer',
    'ytd-premium-upsell-renderer',
    ...PREMIUM_DIALOG_CONTENT_SELECTORS
];

const PREMIUM_TEXT_GATED_PROMO_SURFACE_SELECTORS = [
    'ytd-upsell-banner-renderer',
    'yt-upsell-banner-renderer'
];

const PREMIUM_UNMARKED_PROMO_SURFACE_SELECTORS = PREMIUM_PROMO_SURFACE_SELECTORS.map(
    selector => `${selector}:not([${PREMIUM_PROMO_MARKER}])`
);

const PREMIUM_UNMARKED_TEXT_GATED_PROMO_SURFACE_SELECTORS = PREMIUM_TEXT_GATED_PROMO_SURFACE_SELECTORS.map(
    selector => `${selector}:not([${PREMIUM_PROMO_MARKER}])`
);

const PREMIUM_TEXT_RE = /\b(youtube\s*)?premium\b/i;

const CREATE_CONTROL_SELECTORS = [
    'ytd-masthead #buttons ytd-topbar-menu-button-renderer',
    'ytd-masthead #buttons ytd-button-renderer',
    'ytd-masthead #buttons yt-button-view-model',
    'ytd-masthead #buttons button-view-model',
    'ytd-masthead #end ytd-topbar-menu-button-renderer',
    'ytd-masthead #end ytd-button-renderer',
    'ytd-masthead #end yt-button-view-model',
    'ytd-masthead #end button-view-model'
];

const THUMBNAIL_PREVIEW_CONTAINER_SELECTORS = [
    'ytd-video-preview',
    'animated-thumbnail-overlay-view-model',
    'inline-preview-player',
    'ytd-thumbnail ytd-video-preview',
    'yt-thumbnail-view-model inline-preview-player',
    'ytd-thumbnail-overlay-playing-renderer'
];

const THUMBNAIL_PREVIEW_VIDEO_SELECTORS = [
    'ytd-video-preview video',
    'inline-preview-player video',
    'ytd-thumbnail video',
    'yt-thumbnail-view-model video'
];

const CREATE_TEXT_RE = /(\+?\s*create|oluştur|créer|erstellen|crear|criar|crea|maken|maak|utwórz|создать|створити|buat|cipta|tạo|สร้าง|إنشاء|ایجاد|बनाएं|作成|만들기|创建|建立|তৈরি)/i;

let _lastOriginalAudioRequestUrl = null;
let _originalAudioTrackTimers = [];
let _adPlaybackSeen = false;

function getControlText(el) {
    if (!el) return '';
    const attrs = [
        el.getAttribute('aria-label'),
        el.getAttribute('title'),
        el.getAttribute('tooltip'),
        el.getAttribute('data-tooltip-text')
    ].filter(Boolean);
    attrs.push(el.textContent || '');
    return attrs.join(' ');
}

function controlHasCreateTarget(el) {
    if (!el || !el.querySelector) return false;
    if (el.matches?.('a[href*="/upload"], a[href*="studio.youtube.com"]')) return true;
    return !!el.querySelector('a[href*="/upload"], a[href*="studio.youtube.com"]');
}

function clearHiddenControls(markerValue) {
    document.querySelectorAll(`[${CONTROL_HIDE_MARKER}="${markerValue}"]`).forEach(el => {
        el.style.removeProperty('display');
        el.removeAttribute(CONTROL_HIDE_MARKER);
    });
}

function hideMatchedControls(enabled, selectors, markerValue, predicate) {
    if (!enabled) {
        clearHiddenControls(markerValue);
        return;
    }

    for (const el of queryAll(document, selectors)) {
        if (el.getAttribute(CONTROL_HIDE_MARKER) === markerValue) continue;
        if (!predicate(el)) continue;

        el.style.setProperty('display', 'none', 'important');
        el.setAttribute(CONTROL_HIDE_MARKER, markerValue);
    }
}

function hideCreateButtonSupplement() {
    hideMatchedControls(
        cachedSettings.hide_create_button,
        CREATE_CONTROL_SELECTORS,
        'create',
        el => controlHasCreateTarget(el) || CREATE_TEXT_RE.test(getControlText(el))
    );
}

function clearOriginalAudioTrackTimers() {
    _originalAudioTrackTimers.forEach(timer => clearTimeout(timer));
    _originalAudioTrackTimers = [];
    _lastOriginalAudioRequestUrl = null;
}

function scheduleOriginalAudioTrackSelection(force = false) {
    if (!extensionEnabled || !cachedSettings.disable_auto_dubbing) {
        clearOriginalAudioTrackTimers();
        _lastOriginalAudioRequestUrl = null;
        return;
    }

    const canonicalWatchUrl = getCanonicalWatchUrl(window.location.href);
    if (!canonicalWatchUrl) {
        clearOriginalAudioTrackTimers();
        _lastOriginalAudioRequestUrl = null;
        return;
    }

    if (!force && _lastOriginalAudioRequestUrl === canonicalWatchUrl) return;

    clearOriginalAudioTrackTimers();
    _lastOriginalAudioRequestUrl = canonicalWatchUrl;

    for (const delay of ORIGINAL_AUDIO_RETRY_DELAYS_MS) {
        const timer = setTimeout(() => {
            if (!isExtensionValid() || !extensionEnabled || !cachedSettings.disable_auto_dubbing) return;
            if (getCanonicalWatchUrl(window.location.href) !== canonicalWatchUrl) return;
            window.dispatchEvent(new CustomEvent(FORCE_ORIGINAL_AUDIO_EVENT));
        }, delay);
        _originalAudioTrackTimers.push(timer);
    }
}

// The timed retries end after six seconds, but a pre-roll ad can last longer and the video's
// own tracks exist only after it. Ask again once, when content playback replaces an ad.
// Other media events are ignored so a dub the viewer picks by hand is never overridden.
function handlePlayerMediaEvent(event) {
    if (!extensionEnabled || !cachedSettings.disable_auto_dubbing || !isExtensionValid()) return;
    const player = event.target?.closest?.('#movie_player');
    if (!player) return;
    if (player.classList.contains('ad-showing')) {
        _adPlaybackSeen = true;
    } else if (_adPlaybackSeen) {
        _adPlaybackSeen = false;
        scheduleOriginalAudioTrackSelection(true);
    }
}

function clearThumbnailPlaybackMarkers() {
    const elementsToClean = new Set(document.querySelectorAll(`[${THUMBNAIL_PLAYBACK_MARKER}]`));
    const previewSelectors = [
        ...THUMBNAIL_PREVIEW_VIDEO_SELECTORS,
        ...THUMBNAIL_PREVIEW_CONTAINER_SELECTORS
    ];

    for (const el of queryAll(document, previewSelectors)) {
        const hasExtensionDisplayNone = el.style.getPropertyValue('display') === 'none' &&
            el.style.getPropertyPriority('display') === 'important';
        if (hasExtensionDisplayNone) {
            elementsToClean.add(el);
        }
    }

    elementsToClean.forEach(el => {
        el.style.removeProperty('display');
        el.removeAttribute(THUMBNAIL_PLAYBACK_MARKER);
    });
}

function disableThumbnailPlayback() {
    const shouldDisable = extensionEnabled &&
        cachedSettings.disable_thumbnail_playback === true &&
        document.documentElement.getAttribute('disable_thumbnail_playback') === 'true';

    if (!shouldDisable) {
        clearThumbnailPlaybackMarkers();
        return;
    }

    for (const video of queryAll(document, THUMBNAIL_PREVIEW_VIDEO_SELECTORS)) {
        try {
            video.pause();
            video.muted = true;
        } catch (e) { /* YouTube may recycle the media element during hover */ }

        video.style.setProperty('display', 'none', 'important');
        video.setAttribute(THUMBNAIL_PLAYBACK_MARKER, 'true');
    }

    for (const el of queryAll(document, THUMBNAIL_PREVIEW_CONTAINER_SELECTORS)) {
        el.style.setProperty('display', 'none', 'important');
        el.setAttribute(THUMBNAIL_PLAYBACK_MARKER, 'true');
    }
}

function clearTranscriptSidebarOverride() {
    transcriptOpenGraceActive = false;
    transcriptPanelCandidate = null;
    if (transcriptOpenGraceTimer !== null) {
        clearTimeout(transcriptOpenGraceTimer);
        transcriptOpenGraceTimer = null;
    }
    document.documentElement.removeAttribute(TRANSCRIPT_SIDEBAR_MARKER);
}

function isVisibleElement(element) {
    if (!element?.isConnected) return false;
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0' &&
        rect.width > 0 &&
        rect.height > 0;
}

function captureTranscriptPanelCandidate() {
    if (transcriptPanelCandidate && isVisibleElement(transcriptPanelCandidate)) return;
    transcriptPanelCandidate = queryAll(document, TRANSCRIPT_PANEL_CANDIDATE_SELECTORS)
        .find(isVisibleElement) || null;
}

function isTranscriptSurfaceVisible() {
    if (transcriptPanelCandidate && isVisibleElement(transcriptPanelCandidate)) return true;

    for (const surface of queryAll(document, TRANSCRIPT_SURFACE_SELECTORS)) {
        if (isVisibleElement(surface)) return true;
    }
    return false;
}

function syncTranscriptSidebarOverride() {
    if (!extensionEnabled || !cachedSettings.hide_sidebar) {
        clearTranscriptSidebarOverride();
        return;
    }

    if (transcriptOpenGraceActive) {
        // The click itself identifies the feature. Remember only the panel that
        // opens during this short window so unrelated secondary panels stay hidden.
        captureTranscriptPanelCandidate();
    }

    if (queryOne(document, TRANSCRIPT_NATIVE_ACTIVE_SELECTORS)) {
        // CSS can now preserve the panel from YouTube's own expanded state.
        clearTranscriptSidebarOverride();
        return;
    }

    if (isTranscriptSurfaceVisible()) {
        document.documentElement.setAttribute(TRANSCRIPT_SIDEBAR_MARKER, 'true');
        return;
    }

    if (!transcriptOpenGraceActive) {
        clearTranscriptSidebarOverride();
    }
}

function beginTranscriptSidebarOverride() {
    if (!extensionEnabled || !cachedSettings.hide_sidebar) return;

    transcriptOpenGraceActive = true;
    transcriptPanelCandidate = null;
    document.documentElement.setAttribute(TRANSCRIPT_SIDEBAR_MARKER, 'true');

    if (transcriptOpenGraceTimer !== null) {
        clearTimeout(transcriptOpenGraceTimer);
    }
    transcriptOpenGraceTimer = setTimeout(() => {
        transcriptOpenGraceTimer = null;
        captureTranscriptPanelCandidate();
        transcriptOpenGraceActive = false;
        syncTranscriptSidebarOverride();
    }, TRANSCRIPT_OPEN_GRACE_MS);
}

function eventPathMatches(event, selectors) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    return path.some(node => node?.nodeType === Node.ELEMENT_NODE && matchesAny(node, selectors));
}

function clearRuntimeStyles() {
    document.querySelectorAll('[data-lym-likes-applied="hidden"]').forEach(el => {
        el.style.removeProperty('display');
        el.removeAttribute('data-lym-likes-applied');
    });
    clearHiddenControls('create');
    clearThumbnailPlaybackMarkers();
    clearPremiumPopupMarkers();
    clearTranscriptSidebarOverride();
}

function hideLikeTextElement(el) {
    if (!el || el.getAttribute('data-lym-likes-applied') === 'hidden') return;

    const visibleText = (el.textContent || '').trim();
    if (!visibleText && el.children.length === 0) return;

    el.style.setProperty('display', 'none', 'important');
    el.setAttribute('data-lym-likes-applied', 'hidden');
}

function hideLikeTextFallbacks() {
    for (const control of queryAll(document, LIKE_CONTROL_SELECTORS)) {
        for (const el of queryAll(control, LIKE_TEXT_FALLBACK_SELECTORS)) {
            hideLikeTextElement(el);
        }
    }
}

function forceLikesVisibility() {
    const shouldHide = cachedSettings.hide_likes;

    if (shouldHide !== _lastHideLikes) {
        likesDirty = true;
        _lastHideLikes = shouldHide;
    }

    if (!likesDirty && !shouldHide) return;

    if (shouldHide) {
        for (const el of queryAll(document, LIKE_TEXT_SELECTORS)) {
            hideLikeTextElement(el);
        }
        hideLikeTextFallbacks();
    } else {
        for (const el of document.querySelectorAll('[data-lym-likes-applied="hidden"]')) {
            el.style.removeProperty('display');
            el.removeAttribute('data-lym-likes-applied');
        }
    }

    likesDirty = false;
}

// --- Dismiss Premium Popups ---
// CSS hides premium dialogs; JS cleans up the shared backdrop (tp-yt-iron-overlay-backdrop)
// that would otherwise remain and block the page.
function isVisibleDialog(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.opacity !== '0' &&
        el.getClientRects().length > 0;
}

function hasPremiumPromoSignal(el) {
    if (!el || !el.querySelector) return false;
    if (PREMIUM_TEXT_RE.test(el.textContent || '')) return true;
    return !!el.querySelector('a[href*="/premium" i], a[href*="youtube.com/premium" i]');
}

function hidePremiumPromoSurface(surface) {
    surface.setAttribute(PREMIUM_PROMO_MARKER, 'true');
    surface.style.setProperty('display', 'none', 'important');
}

function clearPremiumPopupMarkers() {
    document.querySelectorAll(`[${PREMIUM_DIALOG_MARKER}], [${PREMIUM_PROMO_MARKER}], [data-premium-hidden]`).forEach(el => {
        el.style.removeProperty('display');
        el.removeAttribute(PREMIUM_DIALOG_MARKER);
        el.removeAttribute(PREMIUM_PROMO_MARKER);
        el.removeAttribute('data-premium-hidden');
    });

    document.querySelectorAll(`[${PREMIUM_BACKDROP_MARKER}]`).forEach(el => {
        el.style.removeProperty('display');
        el.removeAttribute(PREMIUM_BACKDROP_MARKER);
    });
}

function dismissPremiumPopups() {
    const shouldHide = cachedSettings.hide_premium_popups;

    if (shouldHide !== _lastHidePremiumPopups) {
        if (!shouldHide) clearPremiumPopupMarkers();
        _lastHidePremiumPopups = shouldHide;
    }

    if (!shouldHide) {
        return;
    }

    for (const surface of queryAll(document, PREMIUM_UNMARKED_PROMO_SURFACE_SELECTORS)) {
        hidePremiumPromoSurface(surface);
    }

    for (const surface of queryAll(document, PREMIUM_UNMARKED_TEXT_GATED_PROMO_SURFACE_SELECTORS)) {
        if (hasPremiumPromoSignal(surface)) {
            hidePremiumPromoSurface(surface);
        }
    }

    // YouTube reuses both dialog hosts and backdrops. Re-evaluate ownership
    // when content changes, including hosts we previously hid.
    const dialogs = document.querySelectorAll('tp-yt-paper-dialog');
    let hasOpenPremiumDialog = false;
    let hasFunctionalDialog = false;
    for (const dialog of dialogs) {
        const isUpsell = queryOne(dialog, PREMIUM_DIALOG_CONTENT_SELECTORS);
        if (isUpsell) {
            dialog.setAttribute(PREMIUM_DIALOG_MARKER, 'true');
            dialog.style.setProperty('display', 'none', 'important');
            if (dialog.hasAttribute('opened')) hasOpenPremiumDialog = true;
        } else {
            if (dialog.hasAttribute(PREMIUM_DIALOG_MARKER) || dialog.hasAttribute('data-premium-hidden')) {
                dialog.style.removeProperty('display');
                dialog.removeAttribute(PREMIUM_DIALOG_MARKER);
                dialog.removeAttribute('data-premium-hidden');
            }
            if (isVisibleDialog(dialog)) hasFunctionalDialog = true;
        }
    }

    const hideBackdrop = hasOpenPremiumDialog && !hasFunctionalDialog;
    document.querySelectorAll(`[${PREMIUM_BACKDROP_MARKER}]`).forEach(backdrop => {
        if (hideBackdrop && backdrop.hasAttribute('opened')) return;
        backdrop.style.removeProperty('display');
        backdrop.removeAttribute(PREMIUM_BACKDROP_MARKER);
    });
    if (hideBackdrop) {
        document.querySelectorAll('tp-yt-iron-overlay-backdrop[opened]').forEach(backdrop => {
            backdrop.style.setProperty('display', 'none', 'important');
            backdrop.setAttribute(PREMIUM_BACKDROP_MARKER, 'true');
        });
    }
}

// --- Apply Autoplay Setting ---
// IMPROVE-01: Disables YouTube autoplay when hide_autoplay is enabled.
// CSS handles hiding the overlay panel; JS turns the toggle off if it is currently active.
function applyAutoplay() {
    const shouldHide = cachedSettings.hide_autoplay;

    if (shouldHide !== _lastHideAutoplay) {
        autoplayDirty = true;
        _lastHideAutoplay = shouldHide;
    }

    if (!shouldHide) {
        autoplayDirty = false;
        return;
    }

    // Persist preference via localStorage (YouTube reads this key for autoplay state)
    // RISK: 'yt-autoplay' is a YouTube-internal key; collision is unlikely but possible.
    try {
        localStorage.setItem('yt-autoplay', '0');
    } catch (e) { /* storage may be blocked */ }

    // Click the in-player autoplay toggle if it is currently active
    const autonavToggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
    if (autonavToggle) {
        autonavToggle.click();
    }

    autoplayDirty = false;
}
