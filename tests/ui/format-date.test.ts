import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatRelativeDate, getDueState } from '../../src/lib/format-date';

const now = new Date(2026, 11, 3, 10, 0); // Thursday, 3 Dec 2026

test('relative dates within a week', () => {
     assert.equal(formatRelativeDate(new Date(2026, 11, 3, 23, 0), now), 'dziś');
     assert.equal(formatRelativeDate(new Date(2026, 11, 4), now), 'jutro');
     assert.equal(formatRelativeDate(new Date(2026, 11, 2), now), 'wczoraj');
     assert.equal(formatRelativeDate(new Date(2026, 11, 8), now), 'wt');
});

test('absolute dates beyond a week, year only when different', () => {
     assert.equal(formatRelativeDate(new Date(2026, 11, 20), now), '20 gru');
     assert.equal(formatRelativeDate(new Date(2027, 0, 15), now), '15 sty 2027');
     assert.equal(formatRelativeDate('not a date', now), '');
});

test('due state', () => {
     assert.equal(getDueState(new Date(2026, 11, 1), now), 'overdue');
     assert.equal(getDueState(new Date(2026, 11, 4), now), 'soon');
     assert.equal(getDueState(new Date(2026, 11, 10), now), 'later');
});
