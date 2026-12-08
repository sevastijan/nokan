/**
 * Mail merge and footer composition (NG-88), unsubscribe tokens (NG-92).
 *
 * @module tests/outreach/template
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeBody, contactVariables, renderTemplate, templateVariables } from '../../src/server/outreach/template';
import { readUnsubscribeToken, unsubscribeToken } from '../../src/server/outreach/unsubscribe';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

test('template: values, fallbacks, missing names, whitespace in tokens', () => {
     const vars = contactVariables({ first_name: 'Anna', last_name: 'Nowak', email: 'anna@sala.pl', position: null, company: { name: 'Sala Pod Lipami' } }, { link: 'https://heywesele.pl/?utm_source=lipy', empty: '' });
     const out = renderTemplate('Dzień dobry {{ first_name }}, {{company}} {{position|zespole}} {{link}} {{ unknown }} {{empty|-}}', vars);
     assert.equal(out.text, 'Dzień dobry Anna, Sala Pod Lipami zespole https://heywesele.pl/?utm_source=lipy  -');
     assert.deepEqual(out.missing, ['unknown']);
     assert.deepEqual(templateVariables('{{a}} {{ b|x }} {{a}}'), ['a', 'b']);
     assert.equal(vars.full_name, 'Anna Nowak');
});

test('footer: signature, legal footer, privacy note and unsubscribe line', () => {
     const body = composeBody('Treść\n', { signature: 'Seb\nHeyWesele', legalFooter: 'INTR Sp. z o.o.', privacyUrl: 'https://heywesele.pl/polityka', unsubscribeUrl: 'https://n/u/x' });
     assert.equal(body, 'Treść\n\nSeb\nHeyWesele\n\n--\nINTR Sp. z o.o.\nInformacja o przetwarzaniu danych: https://heywesele.pl/polityka\nNie chcesz więcej wiadomości? https://n/u/x');
     assert.equal(composeBody('A', {}), 'A');
});

test('unsubscribe tokens: round trip, forged and malformed tokens rejected', () => {
     const id = '2f940edc-a70c-43a1-b70e-37911eb30105';
     const token = unsubscribeToken(id);
     assert.equal(readUnsubscribeToken(token), id);
     assert.equal(readUnsubscribeToken(`${id}.AAAAAAAAAAAAAAAAAAAAAA`), null);
     assert.equal(readUnsubscribeToken(`other-id.${token.split('.')[1]}`), null);
     assert.equal(readUnsubscribeToken('garbage'), null);
     assert.equal(readUnsubscribeToken(null), null);
});
