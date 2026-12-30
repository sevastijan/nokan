import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findApprovalComment, parseApprovalComment } from '../../src/lib/approval-comment';

test('full format is split into three parts', () => {
     const summary = parseApprovalComment('**Do akceptacji:** Panel działa na stage.\n\nSprawdź:\n1. Otwórz [panel](https://stage.example.com).\n2. Usuń komentarz.\n\n**Niesprawdzone:** blokowanie na stage.');
     assert.deepEqual(summary, { ready: 'Panel działa na stage.', checks: ['Otwórz panel.', 'Usuń komentarz.'], gap: 'blokowanie na stage.' });
});

test('old format is shown whole and admits no gap', () => {
     const summary = parseApprovalComment('Do akceptacji: PR 12 zmergowany.\nWszystko działa.');
     assert.deepEqual(summary, { ready: 'PR 12 zmergowany.\nWszystko działa.', checks: [], gap: null });
});

test('the newest approval comment wins; none gives null', () => {
     const comments = [
          { content: 'Do akceptacji: nowe', created_at: '2026-12-30T10:00:00Z' },
          { content: 'Do akceptacji: stare', created_at: '2026-12-01T10:00:00Z' },
          { content: 'Zwykły komentarz', created_at: '2026-12-31T10:00:00Z' },
     ];
     assert.equal(findApprovalComment(comments)?.content, 'Do akceptacji: nowe');
     assert.equal(findApprovalComment([comments[2]]), null);
     assert.equal(findApprovalComment([]), null);
});

test('HTML stays plain text for React to escape', () => {
     assert.equal(parseApprovalComment('Do akceptacji: <img src=x onerror=alert(1)>').ready, '<img src=x onerror=alert(1)>');
});
