// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { minifyCss, minifyHtml, minifyJs, buildPackage } = require('./helpers/minify.cjs');
const { runtimeFiles } = require('./helpers/release-files.cjs');

const root = path.resolve(__dirname, '..');
const stripCss = css => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '').replaceAll(';}', '}');

test('minify: CSS keeps strings, combinators and every non-whitespace token', () => {
    const css = '/* note */\nhtml[a="true"]  ytd-x :not([aria-label*="Remind  me"]) ,\n a > b { color : red ;\n  margin: 0 auto; }\n';
    const out = minifyCss(css);
    assert.match(out, /aria-label\*="Remind {2}me"/);
    assert.match(out, /ytd-x :not\(/);
    assert.match(out, /a > b\{color : red;margin: 0 auto\}/);
    assert.doesNotMatch(out, /note/);
    const source = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    assert.equal(stripCss(minifyCss(source)), stripCss(source));
});

test('minify: JS and HTML keep code lines and license headers', () => {
    const js = '// SPDX-License-Identifier: AGPL-3.0-only\n// comment\n/* block\n still */\n    const url = "https://x.test//a"; // tail\n\n';
    assert.equal(minifyJs(js), '// SPDX-License-Identifier: AGPL-3.0-only\nconst url = "https://x.test//a"; // tail\n');
    assert.throws(() => minifyJs('const a = `x\ny`;\n'), /Multi-line template literal/);
    assert.equal(minifyHtml('<!-- SPDX-License-Identifier: X -->\n<!-- drop -->\n  <p>a\n   b</p>\n'), '<!-- SPDX-License-Identifier: X -->\n<p>a\nb</p>\n');
});

test('minify: built package mirrors runtime files, parses and is smaller', () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lym-package-'));
    try {
        const { before, after } = buildPackage(root, out);
        assert.ok(after < before);
        for (const file of runtimeFiles(root)) {
            const built = path.join(out, file);
            assert.ok(fs.existsSync(built), file);
            if (file.endsWith('.js')) new vm.Script(fs.readFileSync(built, 'utf8'), { filename: file });
            if (file.endsWith('.json')) assert.deepEqual(JSON.parse(fs.readFileSync(built, 'utf8')), JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')));
            if (file.endsWith('.png')) assert.ok(fs.readFileSync(built).equals(fs.readFileSync(path.join(root, file))));
        }
        assert.deepEqual(runtimeFiles(out), runtimeFiles(root));
    } finally {
        fs.rmSync(out, { recursive: true, force: true });
    }
});
