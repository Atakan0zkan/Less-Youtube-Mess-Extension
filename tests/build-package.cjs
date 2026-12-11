// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Usage: node tests/build-package.cjs [outDir]
// Writes the minified store package (default dist/package); zip its contents.
const path = require('node:path');
const { buildPackage } = require('./helpers/minify.cjs');

const root = path.resolve(__dirname, '..');
const outDir = path.resolve(root, process.argv[2] || 'dist/package');
const { before, after } = buildPackage(root, outDir);
console.log(`PASS: minified package written to ${path.relative(root, outDir) || '.'} (${before} -> ${after} bytes, ${Math.round((1 - after / before) * 100)}% smaller)`);
