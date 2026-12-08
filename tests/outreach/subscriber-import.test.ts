/**
 * Parsing of pasted newsletter subscribers (NG-93).
 *
 * @module tests/outreach/subscriber-import
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSubscribers } from '../../src/app/components/Newsletter/subscriberImport';

test('subscriber import: header row with Polish names', () => {
     const res = parseSubscribers('Imię;E-mail;Miasto\nAnna;anna@x.pl;Kraków\n;jan@y.pl;Łódź\n');
     assert.deepEqual(res, { rows: [{ email: 'anna@x.pl', name: 'Anna' }, { email: 'jan@y.pl' }], errors: [] });
});

test('subscriber import: plain list without header', () => {
     const res = parseSubscribers('anna@x.pl\nJan Kowalski, jan@y.pl\n\n"ola@z.pl"\tOla');
     assert.deepEqual(res.rows, [{ email: 'anna@x.pl' }, { email: 'jan@y.pl', name: 'Jan Kowalski' }, { email: 'ola@z.pl', name: 'Ola' }]);
});

test('subscriber import: header without an e-mail column is an error', () => {
     assert.deepEqual(parseSubscribers('imie,miasto\nAnna,Kraków').errors, ['Brak kolumny "email"']);
});
