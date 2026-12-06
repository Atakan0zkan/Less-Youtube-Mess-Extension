// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Zero-dependency, conservative minifier for the store package. Source files stay
// readable; only the packaged copy is minified. Every transform is whitespace- or
// comment-only so behavior cannot change, and SPDX license headers are kept.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { runtimeFiles } = require('./release-files.cjs');

const LICENSE_LINE = /SPDX-|See COPYRIGHT and LICENSE/;

// JS: drops indentation, blank lines and whole-line comments. Inline code is never
// rewritten, so strings, regex literals and ASI behave exactly as in the source.
// Runtime JS has no multi-line template literals or strings (asserted below).
function minifyJs(source, file = 'script.js') {
    const out = [];
    let inBlockComment = false;
    for (const rawLine of source.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (inBlockComment) {
            if (line.includes('*/')) {
                inBlockComment = false;
                const rest = line.slice(line.indexOf('*/') + 2).trim();
                if (rest) out.push(rest);
            }
            continue;
        }
        if (!line) continue;
        if (line.startsWith('//')) {
            if (LICENSE_LINE.test(line)) out.push(line);
            continue;
        }
        if (line.startsWith('/*')) {
            const end = line.indexOf('*/', 2);
            if (end === -1) { inBlockComment = true; continue; }
            const rest = line.slice(end + 2).trim();
            if (rest) out.push(rest);
            continue;
        }
        out.push(line);
    }
    const result = out.join('\n') + '\n';
    if ((source.match(/`/g) || []).length % 2 !== 0) throw new Error(`Unbalanced template literal in ${file}`);
    for (const literal of source.match(/`[^`]*`/g) || []) {
        if (literal.includes('\n')) throw new Error(`Multi-line template literal is not supported by the minifier: ${file}`);
    }
    new vm.Script(result, { filename: file });
    return result;
}

// CSS: removes comments (except license headers) and collapses whitespace outside
// strings. Spaces are removed only next to { } ; , where they never carry meaning;
// descendant-combinator spaces (e.g. "a :not(b)") are kept.
function minifyCss(source) {
    let out = '';
    let index = 0;
    const header = [];
    while (index < source.length) {
        const char = source[index];
        if (char === '"' || char === "'") {
            let end = index + 1;
            while (end < source.length && source[end] !== char) end += source[end] === '\\' ? 2 : 1;
            out += source.slice(index, end + 1);
            index = end + 1;
        } else if (char === '/' && source[index + 1] === '*') {
            const end = source.indexOf('*/', index + 2);
            if (end === -1) throw new Error('Unterminated CSS comment');
            const comment = source.slice(index, end + 2);
            if (LICENSE_LINE.test(comment)) header.push(comment);
            out += ' ';
            index = end + 2;
        } else if (/\s/.test(char)) {
            out += ' ';
            while (index < source.length && /\s/.test(source[index])) index++;
        } else {
            out += char;
            index++;
        }
    }
    out = collapseCssSpaces(out);
    return (header.length ? header.join('\n') + '\n' : '') + out.trim() + '\n';
}

function collapseCssSpaces(css) {
    let out = '';
    let quote = null;
    for (let index = 0; index < css.length; index++) {
        const char = css[index];
        if (quote) {
            out += char;
            if (char === '\\') { out += css[++index] ?? ''; continue; }
            if (char === quote) quote = null;
            continue;
        }
        if (char === '"' || char === "'") { quote = char; out += char; continue; }
        if (char === ' ') {
            const previous = out[out.length - 1];
            const next = css[index + 1];
            if (previous === ' ' || '{};,'.includes(previous ?? '{') || '{};,'.includes(next ?? '}')) continue;
        }
        out += char;
    }
    return out.replaceAll(';}', '}');
}

// HTML: drops comments (except license headers), indentation and blank lines.
// Line breaks are kept, so inline whitespace renders exactly as before.
function minifyHtml(source) {
    const withoutComments = source.replace(/<!--[\s\S]*?-->/g, comment => LICENSE_LINE.test(comment) ? comment : '');
    return withoutComments.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n') + '\n';
}

function minifyJson(source) {
    return JSON.stringify(JSON.parse(source));
}

function minifyFile(file, content) {
    const extension = path.extname(file).toLowerCase();
    if (extension === '.js') return minifyJs(content, file);
    if (extension === '.css') return minifyCss(content);
    if (extension === '.html') return minifyHtml(content);
    if (extension === '.json') return minifyJson(content);
    return null;
}

// Writes the minified runtime package to outDir and returns per-file sizes.
function buildPackage(root, outDir) {
    fs.rmSync(outDir, { recursive: true, force: true });
    const sizes = { before: 0, after: 0 };
    for (const file of runtimeFiles(root)) {
        const source = fs.readFileSync(path.join(root, file));
        const target = path.join(outDir, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const minified = minifyFile(file, source.toString('utf8'));
        const output = minified === null ? source : Buffer.from(minified, 'utf8');
        fs.writeFileSync(target, output);
        sizes.before += source.length;
        sizes.after += output.length;
    }
    return sizes;
}

module.exports = { minifyJs, minifyCss, minifyHtml, minifyJson, minifyFile, buildPackage };
