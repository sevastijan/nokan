/**
 * Recipient list logic of a campaign: fields to fill in, filters, pages (NG-109).
 *
 * @module tests/ui/recipient-fields
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZE, annotateRecipients, campaignFields, fieldLabel, filterCounts, filterRecipients, isBlocked, missingFields, pageOf, recipientFormFields, withField } from '../../src/app/components/Outreach/recipientFields';
import type { OutreachEnrollment } from '../../src/app/types/outreachTypes';

/**
 * Builds a recipient.
 *
 * @param id - Enrollment id, also used in the e-mail.
 * @param over - Overrides of the enrollment and its contact.
 * @returns Enrollment as the API sends it.
 */
function recipient(id: string, over: Partial<Omit<OutreachEnrollment, 'contact'>> & { contact?: Partial<OutreachEnrollment['contact']> } = {}): OutreachEnrollment {
     const { contact, ...rest } = over;
     return {
          id,
          sequence_id: 'seq1',
          status: 'active',
          next_step: 0,
          next_send_at: null,
          last_error: null,
          variables: {},
          mailbox_email: null,
          sent_count: 0,
          created_at: '2026-12-30T08:00:00.000Z',
          ...rest,
          contact: { id: `c-${id}`, first_name: 'Anna', last_name: 'Wrona', email: `${id}@firma.example`, position: null, consent_status: 'none', company: { id: `co-${id}`, name: `Firma ${id}` }, ...contact },
     };
}

const STEPS = [
     { subject: 'Wycena dla {{company}}', body: '{{powitanie}},\n{{first_name|Państwo}} pytali o {{temat}}.' },
     { subject: 'Wracam do tematu', body: 'Link: {{link}}' },
];

test('missing fields: only fields used in the mails count', () => {
     const complete = recipient('a', { variables: { powitanie: 'Dzień dobry', temat: 'serwis', link: 'https://x.example' } });
     assert.deepEqual(missingFields(STEPS, complete), []);

     const unusedEmpty = recipient('b', { variables: { powitanie: 'Dzień dobry', temat: 'serwis', link: 'https://x.example', nawiazanie: '' } });
     assert.deepEqual(missingFields(STEPS, unusedEmpty), [], 'an empty field that no mail uses is not missing');

     const noLink = recipient('c', { variables: { powitanie: 'Dzień dobry', temat: 'serwis', link: '  ' } });
     assert.deepEqual(missingFields(STEPS, noLink), ['link']);

     const none = recipient('d');
     assert.deepEqual(missingFields(STEPS, none), ['powitanie', 'temat', 'link']);
});

test('missing fields: a default value in the mail and contact data are enough', () => {
     const noFirstName = recipient('a', { contact: { first_name: '' }, variables: { powitanie: 'x', temat: 'y', link: 'z' } });
     assert.deepEqual(missingFields(STEPS, noFirstName), [], '{{first_name|Państwo}} has a default');
     assert.deepEqual(missingFields([{ subject: '', body: '{{first_name}} {{position}}' }], noFirstName), ['first_name', 'position']);
     assert.deepEqual(missingFields([{ subject: '', body: '{{position}}' }], recipient('b', { contact: { position: 'Prezes' } })), []);
     assert.deepEqual(missingFields([{ subject: '', body: '{{first_name}}' }], recipient('c', { contact: { first_name: '' }, variables: { first_name: 'Ewa' } })), [], 'a recipient field overrides the contact');
     assert.deepEqual(missingFields([], recipient('e')), []);
});

test('blocked: refusal, unsubscribe and bounce', () => {
     assert.equal(isBlocked(recipient('a')), false);
     assert.equal(isBlocked(recipient('b', { status: 'paused' })), false);
     assert.equal(isBlocked(recipient('c', { status: 'unsubscribed' })), true);
     assert.equal(isBlocked(recipient('d', { status: 'bounced' })), true);
     assert.equal(isBlocked(recipient('e', { contact: { consent_status: 'refused' } })), true);
});

test('filters: counts and lists agree', () => {
     const rows = [
          recipient('a', { variables: { powitanie: 'x', temat: 'y', link: 'z' } }),
          recipient('b', { variables: { powitanie: 'x', temat: 'y' } }),
          recipient('c', { variables: { nawiazanie: '' } }),
          recipient('d', { status: 'unsubscribed', variables: { powitanie: 'x', temat: 'y', link: 'z' } }),
     ];
     const annotated = annotateRecipients(STEPS, rows);
     assert.deepEqual(filterCounts(annotated), { all: 4, missing: 2, blocked: 1 });
     assert.deepEqual(filterRecipients(annotated, 'all', '').map((r) => r.row.id), ['a', 'b', 'c', 'd']);
     assert.deepEqual(filterRecipients(annotated, 'missing', '').map((r) => r.row.id), ['b', 'c']);
     assert.deepEqual(filterRecipients(annotated, 'blocked', '').map((r) => r.row.id), ['d']);
});

test('filters: search by company, person and e-mail, without case', () => {
     const rows = [recipient('a', { contact: { company: { id: 'x', name: 'Termo-Instal Bochnia' }, first_name: 'Marek', last_name: 'Zięba' } }), recipient('b', { contact: { email: 'biuro@wentylux.example' } })];
     const annotated = annotateRecipients([], rows);
     assert.deepEqual(filterRecipients(annotated, 'all', 'termo').map((r) => r.row.id), ['a']);
     assert.deepEqual(filterRecipients(annotated, 'all', ' ZIĘBA ').map((r) => r.row.id), ['a']);
     assert.deepEqual(filterRecipients(annotated, 'all', 'wentylux').map((r) => r.row.id), ['b']);
     assert.deepEqual(filterRecipients(annotated, 'all', 'brak').length, 0);
});

test('campaign fields: custom fields used in mails first, then the rest', () => {
     const rows = [recipient('a', { variables: { nawiazanie: 'x', link: 'y' } }), recipient('b', { variables: { uwagi: 'z' } })];
     assert.deepEqual(campaignFields(STEPS, rows), [
          { name: 'powitanie', used: true },
          { name: 'temat', used: true },
          { name: 'link', used: true },
          { name: 'nawiazanie', used: false },
          { name: 'uwagi', used: false },
     ]);
     assert.deepEqual(campaignFields([], []), []);
});

test('recipient form: campaign fields, then contact fields that need a value', () => {
     const steps = [{ subject: '', body: '{{powitanie}} {{position}}' }];
     const rows = [recipient('a', { variables: { powitanie: 'Dzień dobry', nawiazanie: 'x' } }), recipient('b', { contact: { position: 'Prezes' } })];
     const [a, b] = annotateRecipients(steps, rows);
     const fields = campaignFields(steps, rows);
     assert.deepEqual(recipientFormFields(fields, a), [
          { name: 'powitanie', label: 'Powitanie', value: 'Dzień dobry', used: true, missing: false },
          { name: 'nawiazanie', label: 'Nawiazanie', value: 'x', used: false, missing: false },
          { name: 'position', label: 'Stanowisko', value: '', used: true, missing: true },
     ]);
     assert.deepEqual(recipientFormFields(fields, b).map((f) => [f.name, f.missing]), [['powitanie', true], ['nawiazanie', false]]);
});

test('field labels: known contact fields in Polish, others from the name', () => {
     assert.equal(fieldLabel('first_name'), 'Imię');
     assert.equal(fieldLabel('company'), 'Firma');
     assert.equal(fieldLabel('powitanie'), 'Powitanie');
     assert.equal(fieldLabel('link_utm'), 'Link utm');
});

test('pages: 14 rows a page, clamped to the range', () => {
     assert.equal(PAGE_SIZE, 14);
     const rows = Array.from({ length: 81 }, (_, i) => i);
     const first = pageOf(rows, 0);
     assert.deepEqual({ from: first.from, to: first.to, total: first.total, pages: first.pages, size: first.items.length }, { from: 1, to: 14, total: 81, pages: 6, size: 14 });
     const last = pageOf(rows, 5);
     assert.deepEqual({ from: last.from, to: last.to, size: last.items.length }, { from: 71, to: 81, size: 11 });
     assert.equal(pageOf(rows, 99).page, 5);
     assert.equal(pageOf(rows, -3).page, 0);
     assert.deepEqual(pageOf([], 0), { items: [], page: 0, pages: 1, from: 0, to: 0, total: 0 });
});

test('two field edits made one after another both end up in the saved variables', () => {
     const stored = { nawiazanie: 'stare' };
     const first = withField(stored, 'miasto', 'Krakow');
     const second = withField(first, 'liczba_ekip', '4');
     assert.deepEqual(second, { nawiazanie: 'stare', miasto: 'Krakow', liczba_ekip: '4' });
     assert.deepEqual(stored, { nawiazanie: 'stare' });
});

test('clearing a field removes it from the saved variables', () => {
     assert.deepEqual(withField({ nawiazanie: 'stare', miasto: 'Krakow' }, 'miasto', ''), { nawiazanie: 'stare' });
});
