/**
 * Tests of the external ticket reference used for idempotent intake.
 * Run: npm run test:public-api
 *
 * @module tests/public-api/external-ref
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTicketIdByExternalRef, parseExternalRef } from '../../src/app/lib/public-api/external-ref';
import { FakeSupabase } from '../mcp/fake-supabase';

test('no reference is valid', () => {
    assert.deepEqual(parseExternalRef(undefined, undefined), { ok: true, ref: null });
    assert.deepEqual(parseExternalRef(null, ''), { ok: true, ref: null });
});

test('valid pair is returned as a reference', () => {
    assert.deepEqual(parseExternalRef('frostbase', 'c0ffee00-0000-4000-8000-000000000001'), {
        ok: true,
        ref: { source: 'frostbase', id: 'c0ffee00-0000-4000-8000-000000000001' },
    });
});

test('half a pair is rejected', () => {
    assert.equal(parseExternalRef('frostbase', undefined).ok, false);
    assert.equal(parseExternalRef(undefined, 'abc').ok, false);
});

test('malformed source or id is rejected', () => {
    assert.equal(parseExternalRef('FrostBase', 'abc').ok, false);
    assert.equal(parseExternalRef('frost base', 'abc').ok, false);
    assert.equal(parseExternalRef('frostbase', 'has space').ok, false);
    assert.equal(parseExternalRef('frostbase', 'x'.repeat(201)).ok, false);
    assert.equal(parseExternalRef('frostbase', 42).ok, false);
});

test('lookup finds a ticket only on the same board and source', async () => {
    const db = new FakeSupabase({
        tasks: [
            { id: 't1', board_id: 'b1', external_source: 'frostbase', external_id: 'x1' },
            { id: 't2', board_id: 'b2', external_source: 'frostbase', external_id: 'x2' },
            { id: 't3', board_id: 'b1', external_source: 'other', external_id: 'x3' },
        ],
    });
    const supabase = db as never;
    assert.equal(await findTicketIdByExternalRef(supabase, 'b1', { source: 'frostbase', id: 'x1' }), 't1');
    assert.equal(await findTicketIdByExternalRef(supabase, 'b1', { source: 'frostbase', id: 'x2' }), null);
    assert.equal(await findTicketIdByExternalRef(supabase, 'b1', { source: 'frostbase', id: 'x3' }), null);
});
