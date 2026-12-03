import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criteriaProgress, parseCriteria, setCriterionDone } from '../../src/lib/criteria';

const text = 'Testy przechodzą\n- [x] Build zielony\n\n* PR zmergowany\n1. [ ] Notatka w Nokanie';

test('parses plain lines, bullets and task-list items', () => {
     assert.deepEqual(parseCriteria(text), [
          { text: 'Testy przechodzą', done: false, line: 0 },
          { text: 'Build zielony', done: true, line: 1 },
          { text: 'PR zmergowany', done: false, line: 3 },
          { text: 'Notatka w Nokanie', done: false, line: 4 },
     ]);
     assert.deepEqual(parseCriteria(null), []);
});

test('toggles a line in place and keeps the others', () => {
     const ticked = setCriterionDone(text, 3, true);
     assert.equal(ticked.split('\n')[3], '- [x] PR zmergowany');
     assert.equal(ticked.split('\n')[0], 'Testy przechodzą');
     assert.equal(setCriterionDone(ticked, 1, false).split('\n')[1], '- [ ] Build zielony');
});

test('progress is the share of met criteria', () => {
     assert.equal(criteriaProgress(parseCriteria(text)), 0.25);
     assert.equal(criteriaProgress([]), 0);
});
