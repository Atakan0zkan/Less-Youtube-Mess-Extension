// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const MAX_SOURCE_LINES = 800;
const extensions = new Set([
    '.js', '.cjs', '.mjs', '.jsx', '.ts', '.cts', '.mts', '.tsx',
    '.css', '.scss', '.sass', '.less', '.html', '.py', '.sh',
    '.yml', '.yaml', '.bat', '.cmd', '.ps1'
]);

function physicalLineCount(text) {
    if (!text) return 0;
    const lines = text.split(/\r\n|\n|\r/);
    return lines.length - Number(lines.at(-1) === '');
}

function isAuthoredSource(file) {
    const normalized = file.replaceAll('\\', '/');
    if (!extensions.has(path.extname(normalized).toLowerCase())) return false;
    if (/^(?:node_modules|\.git|\.codex|\.agents|test-results|memory-bank|dist)\//.test(normalized)) return false;
    // These folders hold generated store captures/posters, not authored code.
    return !/^store_assets\/(?:\d{4}-\d{2}-\d{2}-[^/]+|selected-store-set)\//.test(normalized);
}

function validateSourceSize(file, text) {
    const lines = physicalLineCount(text);
    if (lines > MAX_SOURCE_LINES) {
        throw new Error(`${file}: ${lines} physical lines exceeds the ${MAX_SOURCE_LINES}-line source limit`);
    }
    return { file, lines };
}

function sourceLineReport(root) {
    const trackedAndNew = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
        cwd: root, encoding: 'utf8'
    }).split('\0').filter(Boolean);
    return [...new Set(trackedAndNew)].filter(isAuthoredSource).sort().flatMap(file => {
        const fullPath = path.join(root, file);
        if (!fs.existsSync(fullPath) || !fs.lstatSync(fullPath).isFile()) return [];
        return [validateSourceSize(file, fs.readFileSync(fullPath, 'utf8'))];
    });
}

module.exports = { MAX_SOURCE_LINES, physicalLineCount, isAuthoredSource, validateSourceSize, sourceLineReport };
