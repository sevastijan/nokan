/**
 * Steps of manual test scenarios: markers, numbering and places for screenshots.
 *
 * @module tests/ui/test-steps
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingShots, normalizeStep, readSteps, splitStep } from '../../src/lib/test-steps';

test('a step splits into text, screen names and values to type', () => {
     assert.deepEqual(splitStep('W pole **Imię** wpisz `Jan`.'), [
          { kind: 'text', text: 'W pole ' },
          { kind: 'name', text: 'Imię' },
          { kind: 'text', text: ' wpisz ' },
          { kind: 'value', text: 'Jan' },
          { kind: 'text', text: '.' },
     ]);
     assert.deepEqual(splitStep('2 ** 3'), [{ kind: 'text', text: '2 ** 3' }]);
});

test('screenshot places do not take step numbers', () => {
     const steps = ['Kliknij A.', normalizeStep('**Zrzut ekranu:** lista'), 'Kliknij B.', normalizeStep('zrzut ekranu: karta')];
     assert.deepEqual(readSteps(steps), [
          { kind: 'do', no: 1, text: 'Kliknij A.' },
          { kind: 'shot', slot: 0, text: 'lista' },
          { kind: 'do', no: 2, text: 'Kliknij B.' },
          { kind: 'shot', slot: 1, text: 'karta' },
     ]);
     assert.deepEqual(missingShots(steps, [{ slot: 0 }, { slot: null }]), [{ slot: 1, text: 'karta' }]);
});
