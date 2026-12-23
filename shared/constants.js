// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Less Youtube Mess - Shared Constants
// Single source of truth for settings keys and defaults.
// Used by both content.js and popup.js to avoid duplication.
// Assigned to 'self' explicitly to guarantee global accessibility across Chrome content script files.

// RISK-02 NOTE: chrome.storage.sync stores each key individually (8KB/key limit, 100KB total).
// Current usage is well within the 512-item quota. Consolidation is only needed
// if measured item/byte usage approaches Chrome's limits.
self.SETTINGS_KEYS = [
    'hide_left_nav',
    'list_view',
    'compact_list_view',
    'hide_list_descriptions',
    'hide_ongoing_live',
    'hide_scheduled_live',
    'hide_premieres',
    'hide_shorts',
    'hide_sidebar',
    'hide_comments',
    'hide_search_suggestions',
    'hide_end_suggestions',
    'hide_notif_bell',
    'hide_voice_search',
    'hide_youtube_logo',
    'default_subscriptions',
    'hide_likes',
    'hide_autoplay',
    'disable_auto_dubbing',
    'hide_explore',
    'hide_more_from_youtube',
    'hide_subscriptions_section',
    'hide_you_section',
    'hide_premium_popups',
    'hide_create_button',
    'blur_thumbnails',
    'disable_thumbnail_playback'
];

self.DEFAULTS = {
    hide_left_nav: false,
    list_view: false,
    compact_list_view: false,
    hide_list_descriptions: false,
    hide_ongoing_live: false,
    hide_scheduled_live: false,
    hide_premieres: false,
    hide_shorts: false,
    hide_sidebar: false,
    hide_comments: false,
    hide_search_suggestions: false,
    hide_end_suggestions: false,
    hide_notif_bell: false,
    hide_voice_search: false,
    hide_youtube_logo: false,
    default_subscriptions: false,
    hide_likes: false,
    hide_autoplay: false,
    disable_auto_dubbing: false,
    hide_explore: false,
    hide_more_from_youtube: false,
    hide_subscriptions_section: false,
    hide_you_section: false,
    hide_premium_popups: false,
    hide_create_button: false,
    blur_thumbnails: false,
    disable_thumbnail_playback: false
};

// Centralized DOM selectors — used by content.js.
// Selectors are ordered from more stable tag/structure/attribute forms to class fallbacks.
// When YouTube renames classes, update ONLY this section.
self.SELECTORS = {
    // Visited pages stay in the DOM as ytd-browse[hidden], and the previous page is still visible
    // while YouTube switches routes, so match both the page type and visibility.
    SUBSCRIPTION_ITEM: [
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer > #contents > ytd-rich-grid-media',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer > #contents > yt-lockup-view-model',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) #contents > yt-lockup-view-model',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-grid-video-renderer',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-video-renderer',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer yt-lockup-view-model',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) #contents yt-lockup-view-model',
        'ytd-browse[page-subtype="subscriptions"]:not([hidden]) yt-lockup-view-model'
    ],
    TITLE_LINK: [
        'yt-lockup-metadata-view-model h3 > a[href*="/watch"]',
        'a#video-title-link[href*="/watch"]',
        'a[href^="/watch"][id="video-title-link"]',
        'a.ytLockupMetadataViewModelTitle[href*="/watch"]',
        'a#video-title[href*="/watch"]'
    ],
    LOCKUP: [
        'yt-lockup-view-model',
        '.ytLockupViewModelHost'
    ],
    AVATAR: [
        'yt-decorated-avatar-view-model',
        'yt-avatar-shape',
        '.ytLockupMetadataViewModelAvatar'
    ],
    CONTENT_METADATA: [
        'yt-content-metadata-view-model',
        '#metadata'
    ],
    // Feed cards that can be a live stream or premiere (home, subscriptions, search, watch).
    LIVE_ITEM: [
        'ytd-rich-item-renderer',
        'ytd-video-renderer',
        'ytd-grid-video-renderer',
        'ytd-compact-video-renderer',
        'yt-lockup-view-model'
    ],
    // Thumbnail badge text nodes (2026-12 lockups use .ytBadgeShapeText).
    LIVE_BADGE_TEXT: [
        '.ytBadgeShapeText',
        '.yt-badge-shape__text',
        '.badge-shape-wiz__text',
        '[overlay-style] .yt-core-attributed-string',
        'ytd-thumbnail-overlay-time-status-renderer',
        'ytd-badge-supported-renderer badge-shape'
    ],
    LIVE_STRUCTURAL: [
        '.ytBadgeShapeThumbnailLive',
        '.ytBadgeShapeLive',
        '[overlay-style="LIVE"]'
    ],
    // A channel avatar shows a live ring while the channel streams; it says nothing about the card.
    LIVE_IGNORED_ANCESTORS: [
        'yt-decorated-avatar-view-model',
        'yt-avatar-shape',
        '#avatar',
        '#avatar-link',
        'ytd-channel-name'
    ],
};

// Settings replaced in 1.8.7 and 1.8.8. Their stored values seed the new keys once, then
// the popup removes them from sync storage. A removed feature maps to [].
// Newer keys come first: the first stored value found for a replacement wins.
self.LEGACY_SETTINGS = {
    hide_live: ['hide_ongoing_live', 'hide_scheduled_live'],
    hide_live_premiere: ['hide_ongoing_live', 'hide_scheduled_live', 'hide_premieres'],
    hide_hype_button: []
};
self.SETTINGS_STORAGE_KEYS = [...self.SETTINGS_KEYS, ...Object.keys(self.LEGACY_SETTINGS)];

// Live and premiere detection. Structural badge classes run first in content.js;
// these locale fallbacks are matched only against thumbnail badges, scheduling
// metadata and reminder buttons, never against titles or channel names. Badge and schedule
// texts were read from YouTube in all supported languages (2026-12); see
// tests/helpers/live-texts.cjs. Scheduled streams and premieres share the upcoming badge.
self.LIVE_PREMIERE_PATTERNS = {
    reminderButton: /(remind me|notify me|bana hatırlat|recuérdame|rappelle-moi|erinnere mich|ricordami|リマインダー|알림 설정|मुझे याद दिलाएं)/i,
    premiereBadge: /(premiere|première|premieren|premiering|ilk gösterim|i̇lk gösterim|estreno|estreia|anteprima|prima visione|premiera|프리미어|プレミア公開|премьера|прем'єра|прем’єра|tayang perdana|tayangan perdana|العرض الأول|首播|công chiếu|พรีเมียร์|نمایش برتر|প্রিমি)/i,
    liveBadge: /(live|canlı|en vivo|en directo|ao vivo|em direto|en direct|in diretta|na żywo|прямой эфир|в эфире|наживо|ライブ|라이브|लाइव|siaran langsung|langsung|مباشر|بث مباشر|直播|trực tiếp|สด|زنده|پخش زنده|লাইভ)/i,
    upcomingBadge: /(upcoming|yakında|próximamente|em breve|bald|demnächst|prossimamente|à venir|bientôt|скоро|незабаром|قريبًا|即将开始|即將開始|wkrótce|sắp diễn ra|เร็วๆ นี้|binnenkort|به‌زودی|শীঘ্রই|akan datang|segera|anstehend|in programma|gepland|mendatang|brevemente|القادمة|আসন্ন|آتی|जल्द ही|配信予定|예정|即將直播)/i,
    scheduledText: /(planlandı|scheduled for|programado|programmé|planifié|geplant|programmato|予定|예정|निर्धारित|शेड्यूल|سيتم بث|তারিখে লাইভ|زمان‌بندی|^tayang \d|dijadualkan|gepland|zaplanowan|agendado|планируем|กำหนดเผยแพร่|заплановано|lên lịch|预定|預定)/i,
    premiereScheduledText: /(premier|première|premiera|estren|estreia|prima visione|العرض الأول|প্রিমি|اولین نمایش|प्रीमियर|tayang(an)? perdana|プレミア公開|최초 공개|премьер|прем['’]єр|แสดงครั้งแรก|tarihinde yayında|ilk gösterim|công chiếu|首播)/i,
    dateOrTime: /\p{Nd}{1,2}[:.]\p{Nd}{2}|\p{Nd}+[/.-]\p{Nd}+[/.-]\p{Nd}+/u
};

const TRUE_SETTING_VALUES = new Set(['true', '1', 'yes', 'on']);
const FALSE_SETTING_VALUES = new Set(['false', '0', 'no', 'off']);

function coerceBooleanLike(value, fallback) {
    if (typeof value === 'boolean') return value;

    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (TRUE_SETTING_VALUES.has(normalized)) return true;
        if (FALSE_SETTING_VALUES.has(normalized)) return false;
    }

    return fallback;
}

function migrateLegacySettings(raw = {}) {
    const migrated = { ...raw };
    for (const [legacyKey, replacements] of Object.entries(LEGACY_SETTINGS)) {
        if (raw[legacyKey] === undefined) continue;
        for (const key of replacements) {
            if (migrated[key] === undefined) migrated[key] = raw[legacyKey];
        }
    }
    return migrated;
}

function normalizeSettings(raw = {}) {
    const source = migrateLegacySettings(raw || {});
    const normalized = {};
    for (const key of SETTINGS_KEYS) {
        normalized[key] = coerceBooleanLike(source[key], DEFAULTS[key]);
    }
    return normalized;
}
