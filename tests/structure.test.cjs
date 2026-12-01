// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { root, environment } = require('./helpers/runtime.cjs');
const { MAX_SOURCE_LINES, physicalLineCount, isAuthoredSource, validateSourceSize, sourceLineReport } = require('./helpers/source-size.cjs');

test('structure: physical lines include comments and blank lines across line endings', () => {
    for (const ending of ['\n', '\r\n', '\r']) {
        const lines = ['// comment', '', 'const example = true;'];
        assert.equal(physicalLineCount(lines.join(ending)), 3);
        assert.equal(physicalLineCount(lines.join(ending) + ending), 3);
    }
    assert.equal(physicalLineCount(''), 0);
    assert.equal(physicalLineCount('\n'), 1);
    assert.equal(physicalLineCount('code\n\n'), 2);
});

test('structure: 800 lines pass and 801 lines fail with the source filename', () => {
    const atLimit = Array.from({ length: MAX_SOURCE_LINES }, () => '// counted line').join('\n');
    assert.equal(validateSourceSize('example.js', atLimit).lines, 800);
    assert.equal(validateSourceSize('example.js', atLimit + '\n').lines, 800);
    assert.throws(() => validateSourceSize('example.js', atLimit + '\n\n'), /example\.js: 801 physical lines/);
    assert.throws(() => validateSourceSize('example.js', atLimit + '\n// extra'), /example\.js: 801 physical lines/);
});

test('structure: source policy covers code and excludes data, dependencies and generated captures', () => {
    for (const file of ['content.js', 'content/controls.js', 'tests/structure.test.cjs', 'popup.css', 'popup.html', 'package.bat', '.github/workflows/daily-test.yml', 'store_assets/capture-popup-assets.cjs']) {
        assert.equal(isAuthoredSource(file), true, file);
    }
    for (const file of ['README.md', 'package-lock.json', '_locales/en/messages.json', 'node_modules/library/index.js', '.agents/skills/tool/script.js', '.codex/local.js', 'test-results/release/run.js', 'dist/bundle.js', 'store_assets/2026-10-12-popup-sources-en/poster.html']) {
        assert.equal(isAuthoredSource(file), false, file);
    }
    assert.equal(isAuthoredSource('content\\controls.js'), true);
});

test('structure: all authored source files, including new content modules, stay within 800 lines', () => {
    const files = sourceLineReport(root);
    for (const file of ['content.js', 'content/controls.js', 'content/descriptions.js', 'tests/structure.test.cjs']) {
        assert.ok(files.some(entry => entry.file === file), `Uninspected source: ${file}`);
    }
    assert.ok(files.length > 0);
    assert.ok(files.every(entry => entry.lines <= MAX_SOURCE_LINES));
});

for (const file of ['content/controls.js', 'content/descriptions.js']) {
    test(`structure: ${file} defines features without starting the extension`, () => {
        const env = environment(file);
        assert.equal(env.pending.local.length, 0);
        assert.equal(env.pending.sync.length, 0);
        assert.equal(env.document.listeners.size, 0);
        assert.equal(env.document.head.children.length, 0);
        assert.equal(env.observers.mutation.length, 0);
        assert.equal(env.observers.intersection.length, 0);
        assert.equal(env.timers.size, 0);
        assert.equal(env.microtasks.length, 0);
        assert.equal(env.errors.length, 0);
    });
}
