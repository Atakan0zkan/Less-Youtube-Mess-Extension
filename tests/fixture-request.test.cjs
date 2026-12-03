// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

const test = require('node:test');
const assert = require('node:assert/strict');
const { replyToFixture } = require('./helpers/fixture-request.cjs');

test('only expired fixture replies are diagnostic; other protocol failures remain fatal', async () => {
    const rejecting = message => ({ send: async () => { throw new Error(message); } });
    const diagnostics = [];
    const params = { requestId: 'expired' };
    for (const method of ['Fetch.fulfillRequest', 'Fetch.continueRequest', 'Fetch.failRequest']) {
        await replyToFixture(rejecting('Invalid InterceptionId.'), method, params, diagnostics);
        await assert.rejects(replyToFixture(rejecting('connection closed'), method, params, diagnostics), /connection closed/);
    }
    await assert.rejects(replyToFixture(rejecting('Invalid InterceptionId.'), 'Fetch.enable', {}, diagnostics), /Invalid InterceptionId/);
    assert.equal(diagnostics.length, 3);
});
