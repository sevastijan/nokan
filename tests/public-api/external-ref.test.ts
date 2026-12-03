/**
 * Tests of the external ticket reference used for idempotent intake.
 * Run: npm run test:public-api
 *
 * @module tests/public-api/external-ref
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExternalRef } from '../../src/app/lib/public-api/external-ref';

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
