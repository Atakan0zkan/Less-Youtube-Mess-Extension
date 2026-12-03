// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.
//
// Collects Chrome Web Store analytics (read-only) for the publisher's items
// into one JSON file for the local ops dashboard.
// Needs CWS_TOKEN (chromewebstore.readonly), CWS_PUBLISHER_ID and CWS_ITEMS
// (JSON array of {id, name}). Writes to argv[2] (default: cws-metrics.json).
// With CWS_PUBLIC_KEY_FILE set, the JSON is sealed (AES-256-GCM, key wrapped
// with RSA-OAEP-256) so only the dashboard's local private key can read it.
import { readFileSync, writeFileSync } from 'node:fs';
import { constants, createCipheriv, publicEncrypt, randomBytes } from 'node:crypto';

const API = 'https://chromewebstore.googleapis.com/v2';
const { CWS_TOKEN, CWS_PUBLISHER_ID, CWS_ITEMS } = process.env;
if (!CWS_TOKEN || !CWS_PUBLISHER_ID || !CWS_ITEMS) {
    throw new Error('CWS_TOKEN, CWS_PUBLISHER_ID and CWS_ITEMS are required');
}
const out = process.argv[2] || 'cws-metrics.json';
const DAYS = 180;
const METRICS = ['users', 'users-7d', 'installs', 'uninstalls', 'impressions', 'page-views'];
const DIMENSIONS = ['country', 'os', 'app-version', 'language'];

async function get(path, params = []) {
    const url = new URL(`${API}/${path}`);
    for (const [k, v] of params) url.searchParams.append(k, String(v));
    const res = await fetch(url, { headers: { Authorization: `Bearer ${CWS_TOKEN}` } });
    const text = await res.text();
    if (!res.ok) throw new Error(`GET ${url.pathname} -> HTTP ${res.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text || '{}');
}

const ymd = (d) => [['year', d.getUTCFullYear()], ['month', d.getUTCMonth() + 1], ['day', d.getUTCDate()]];
const isoDate = (d) => d && `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

async function queryMetrics(item, metrics, { days, dimension } = {}) {
    const last = new Date();
    const first = new Date(last.getTime() - days * 86400000);
    const base = [
        ...ymd(first).map(([k, v]) => [`timeSpec.firstDate.${k}`, v]),
        ...ymd(last).map(([k, v]) => [`timeSpec.lastDate.${k}`, v]),
        ...metrics.map((m) => ['metrics', m]),
        ['pageSize', 1000],
    ];
    if (dimension) base.push(['dimensions', dimension]);
    const rows = [];
    let pageToken;
    do {
        const page = await get(`publishers/${CWS_PUBLISHER_ID}/items/${item}:queryMetrics`,
            pageToken ? [...base, ['pageToken', pageToken]] : base);
        rows.push(...(page.metricRows || []));
        pageToken = page.nextPageToken;
    } while (pageToken);
    return rows.map((r) => {
        const row = { date: isoDate(r.date) };
        if (dimension) row.key = (r.dimensionValues || [])[0] ?? 'unknown';
        for (const mv of r.metricValues || []) row[mv.metric] = Number(mv.value ?? mv.uniqueUserCount ?? 0);
        return row;
    }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Keep only the latest date of a dimension breakdown (the current split).
function latestSplit(rows, metric) {
    const dates = rows.filter((r) => r[metric] != null).map((r) => r.date).sort();
    const latest = dates.at(-1);
    return {
        date: latest ?? null,
        rows: rows.filter((r) => r.date === latest)
            .map((r) => ({ key: r.key, value: r[metric] ?? 0 }))
            .sort((a, b) => b.value - a.value),
    };
}

async function safe(label, fn, errors) {
    try { return await fn(); } catch (e) { errors.push(`${label}: ${e.message}`); return null; }
}

const items = [];
for (const { id, name } of JSON.parse(CWS_ITEMS)) {
    const errors = [];
    const base = `publishers/${CWS_PUBLISHER_ID}/items/${id}`;
    const daily = await safe('metrics', () => queryMetrics(id, METRICS, { days: DAYS }), errors) || [];
    const breakdowns = {};
    for (const dim of DIMENSIONS) {
        const rows = await safe(`dimension ${dim}`, () => queryMetrics(id, ['users-7d'], { days: 10, dimension: dim }), errors);
        if (rows) breakdowns[dim] = latestSplit(rows, 'users-7d');
    }
    const rating = await safe('rating', () => get(`${base}/ratingSummary`), errors);
    const reviews = await safe('reviews', () => get(`${base}:fetchReviews`, [['pageSize', 20]]), errors);
    const status = await safe('status', () => get(`${base}:fetchStatus`), errors);
    items.push({
        id, name, daily, breakdowns, errors,
        rating: rating && {
            average: rating.rating ?? null,
            count: Number(rating.ratingCount ?? 0),
            stars: [1, 2, 3, 4, 5].map((n) => Number(rating[`${['one', 'two', 'three', 'four', 'five'][n - 1]}StarRatingCount`] ?? 0)),
        },
        reviews: (reviews?.reviews || []).map((r) => ({
            rating: r.rating, comment: r.comment || '', createTime: r.createTime,
        })),
        store: status && {
            state: status.publishedItemRevisionStatus?.state ?? null,
            version: status.publishedItemRevisionStatus?.distributionChannels?.[0]?.crxVersion ?? null,
            submitted: status.submittedItemRevisionStatus?.state ?? null,
        },
    });
    console.log(`${name}: ${daily.length} daily rows, errors: ${errors.length ? errors.join(' | ') : 'none'}`);
}

const payload = JSON.stringify({ generatedAt: new Date().toISOString(), items });
const keyFile = process.env.CWS_PUBLIC_KEY_FILE;
if (keyFile) {
    const key = randomBytes(32);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const wrapped = publicEncrypt({
        key: readFileSync(keyFile, 'utf8'),
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
    }, key);
    writeFileSync(out, JSON.stringify({
        v: 1, alg: 'RSA-OAEP-256+A256GCM', generatedAt: new Date().toISOString(),
        key: wrapped.toString('base64'), iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64'),
    }));
} else {
    writeFileSync(out, payload);
}
console.log(`Wrote ${out}`);
