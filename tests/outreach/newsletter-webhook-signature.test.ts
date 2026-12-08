/**
 * Svix-style signature check of Resend webhooks (NG-96).
 *
 * @module tests/outreach/newsletter-webhook-signature
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifySvixSignature } from '../../src/server/newsletter/webhook';

const secret = `whsec_${Buffer.from('a-very-secret-signing-key-123456').toString('base64')}`;

/**
 * @param id - svix-id.
 * @param ts - svix-timestamp.
 * @param body - Body.
 * @returns Signature header value.
 */
function sign(id: string, ts: number, body: string): string {
     return `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64')}`;
}

test('webhook signature: valid, rotated list, tampered, stale', () => {
     const now = 1_800_000_000;
     const body = '{"type":"email.bounced"}';
     assert.equal(verifySvixSignature(secret, { id: 'msg_1', timestamp: String(now), signature: sign('msg_1', now, body) }, body, now), true);
     assert.equal(verifySvixSignature(secret, { id: 'msg_1', timestamp: String(now), signature: `v1,AAAA ${sign('msg_1', now, body)}` }, body, now), true);
     assert.equal(verifySvixSignature(secret, { id: 'msg_1', timestamp: String(now), signature: sign('msg_1', now, body) }, `${body} `, now), false);
     assert.equal(verifySvixSignature(secret, { id: 'msg_1', timestamp: String(now - 600), signature: sign('msg_1', now - 600, body) }, body, now), false);
     assert.equal(verifySvixSignature(secret, { id: null, timestamp: String(now), signature: sign('msg_1', now, body) }, body, now), false);
});
