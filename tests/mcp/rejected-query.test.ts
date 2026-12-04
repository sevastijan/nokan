/**
 * The reserved `rejected:<ISO time>` form of the list_tasks `query`.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/rejected-query
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitRejectedQuery } from '../../src/app/lib/mcp/tools/fields';
import { McpToolError } from '../../src/app/lib/mcp/errors';

test('a plain query passes through untouched', () => {
     assert.deepEqual(splitRejectedQuery('NG-12', undefined), { query: 'NG-12', rejectedSince: undefined });
     assert.deepEqual(splitRejectedQuery(undefined, '2026-12-04T10:00:00.000Z'), { query: undefined, rejectedSince: '2026-12-04T10:00:00.000Z' });
});

test('rejected:<time> becomes rejectedSince (normalised to UTC) and drops the title query', () => {
     assert.deepEqual(splitRejectedQuery('rejected:2026-12-04T11:20:00+01:00', undefined), { rejectedSince: '2026-12-04T10:20:00.000Z' });
     assert.deepEqual(splitRejectedQuery('Rejected: 2026-12-04T10:20:00Z', undefined), { rejectedSince: '2026-12-04T10:20:00.000Z' });
});

test('an explicit rejected_since wins; a bad time is an error', () => {
     assert.deepEqual(splitRejectedQuery('rejected:2026-12-04T10:20:00Z', '2026-12-01T00:00:00.000Z'), { rejectedSince: '2026-12-01T00:00:00.000Z' });
     assert.throws(() => splitRejectedQuery('rejected:wczoraj', undefined), McpToolError);
     assert.throws(() => splitRejectedQuery('rejected:2026-12-04', undefined), McpToolError);
});
