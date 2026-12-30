import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchEntries, type SearchEntry } from '../../src/lib/search';

const entries: SearchEntry[] = [
     { id: '1', group: 'Leady', title: 'Marek Żółkiewski', extra: '+48 600 100 200', href: '/a' },
     { id: '2', group: 'Zadania', title: 'Poprawić menu', subtitle: 'NG-119', href: '/b' },
     { id: '3', group: 'Zadania', title: 'Menu na telefonie', href: '/c' },
];

test('Polish marks and word order do not matter', () => {
     assert.equal(searchEntries(entries, 'zolkiewski marek')[0].entries[0].id, '1');
});

test('phone numbers match without spaces, keys match by subtitle', () => {
     assert.equal(searchEntries(entries, '600100200')[0].entries[0].id, '1');
     assert.equal(searchEntries(entries, 'ng-119')[0].entries[0].id, '2');
});

test('titles that start with the word come first and the total counts all matches', () => {
     const [group] = searchEntries(entries, 'menu', 1);
     assert.equal(group.total, 2);
     assert.deepEqual(group.entries.map((e) => e.id), ['3']);
});

test('an empty query finds nothing', () => assert.deepEqual(searchEntries(entries, '  '), []));
