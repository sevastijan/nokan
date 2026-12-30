import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getNavEntries, isNavActive, getSectionKey } from '../../src/lib/navigation';

const ids = (access: Parameters<typeof getNavEntries>[0]) => getNavEntries(access).map((e) => e.id);

test('an owner with every module sees eight tabs in order', () => {
     assert.deepEqual(ids({ isOwner: true, mailing: true, invoicing: true }), ['dashboard', 'leads', 'boards', 'calendar', 'chat', 'mailing', 'invoices', 'docs']);
});

test('tabs without access are hidden and the order stays', () => {
     assert.deepEqual(ids({ isOwner: false, mailing: false, invoicing: false }), ['dashboard', 'boards', 'calendar', 'chat']);
     assert.deepEqual(ids({ isOwner: false, mailing: true, invoicing: false }), ['dashboard', 'boards', 'calendar', 'chat', 'mailing']);
});

test('a board and a short task link belong to "Tablice", similar paths do not match', () => {
     const boards = getNavEntries({ isOwner: false, mailing: false, invoicing: false }).find((e) => e.id === 'boards')!;
     assert.ok(isNavActive(boards, '/board/abc'));
     assert.ok(isNavActive(boards, '/t/NG-1'));
     assert.ok(!isNavActive(boards, '/templates'));
});

test('a screen changes with the section or the board, not with the address of the same card', () => {
     assert.equal(getSectionKey('/crm/companies'), getSectionKey('/crm'));
     assert.notEqual(getSectionKey('/board/a'), getSectionKey('/board/b'));
     assert.notEqual(getSectionKey('/board/a'), getSectionKey('/board/a/docs/1'));
     assert.equal(getSectionKey('/board/a/task/1'), getSectionKey('/t/NG-1'));
     assert.equal(getSectionKey('/'), '');
});
