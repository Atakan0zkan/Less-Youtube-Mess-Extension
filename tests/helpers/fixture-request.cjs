// SPDX-FileCopyrightText: 2026 Atakan Özkan
// SPDX-License-Identifier: AGPL-3.0-only
// See COPYRIGHT and LICENSE in the project root.

// Chromium can discard a paused request during navigation before receiving our reply.
async function replyToFixture(client, method, params, diagnostics) {
    try {
        await client.send(method, params);
    } catch (error) {
        if (error.message !== 'Invalid InterceptionId.' ||
            !['Fetch.fulfillRequest', 'Fetch.continueRequest', 'Fetch.failRequest'].includes(method)) throw error;
        diagnostics.push(`Expired fixture request: ${method}`);
    }
}

module.exports = { replyToFixture };
