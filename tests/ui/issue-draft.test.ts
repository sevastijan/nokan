/**
 * Draft of a newsletter issue in the editor (NG-115): switching templates
 * keeps the fields, each template shows only its fields, what is saved, which
 * problems stop a save, and the texts of the send confirmation.
 * Run: npm run test:ui
 *
 * @module tests/ui/issue-draft
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE_CHOICES, draftProblems, fieldSummary, fromIssue, issuePrimaryAction, listOptionLabel, sendConfirmation, toInput, visibleFields, withTemplate, type IssueDraft } from '../../src/app/components/Newsletter/issueDraft';

const ISSUE = {
     subject: 'Klient otworzył ofertę trzy razy i milczy',
     preheader: null,
     body: 'Gdy wysyłasz PDF, nie wiesz, czy ktoś go otworzył.',
     template: 'feature' as const,
     content: {
          heading: 'Klient otworzył ofertę trzy razy i milczy.',
          image: { url: 'https://nokan.example/api/files/newsletter-images/l1/a.png', alt: 'Oferta w telefonie klienta' },
          rows: [{ title: 'Oferta dostarczona', note: 'E-mail do klienta', aside: 'pon. 14:12' }, { title: 'Pierwsze otwarcie' }, { title: 'Trzecie otwarcie', aside: 'wt. 19:05', alert: true }],
          closing: 'Trzecie wejście to dobry moment, żeby zadzwonić.',
          button: { label: 'Zobacz, co widzi klient', url: 'https://frostbase.pl/oferta' },
          signature: { name: 'Sebastian', role: 'FrostBase' },
     },
};

/** @returns The editor's draft of {@link ISSUE}. */
const draft = (): IssueDraft => fromIssue(ISSUE);

test('four templates, each with a name and a hint', () => {
     assert.deepEqual(TEMPLATE_CHOICES.map((t) => t.id), ['feature', 'deadline', 'reminder', 'presentation']);
     assert.deepEqual(TEMPLATE_CHOICES.map((t) => t.label), ['Jedna funkcja', 'Termin', 'Przypomnienie', 'Prezentacja']);
     assert.ok(TEMPLATE_CHOICES.every((t) => t.hint.length > 5));
});

test('switching the template there and back keeps every field', () => {
     const start = draft();
     const there = withTemplate(start, 'reminder');
     assert.equal(there.template, 'reminder');
     // "reminder" shows no image and no signature, but they stay in the draft and in what is saved
     assert.deepEqual(there.content, start.content);
     assert.deepEqual(toInput(there).content, ISSUE.content);
     const back = withTemplate(withTemplate(there, 'deadline'), 'feature');
     assert.deepEqual(back, start);
     assert.deepEqual(toInput(back), { subject: ISSUE.subject, preheader: '', body: ISSUE.body, template: 'feature', content: ISSUE.content });
});

test('picking the active template again turns the template off, fields stay', () => {
     const off = withTemplate(draft(), 'feature');
     assert.equal(off.template, null);
     assert.deepEqual(off.content, draft().content);
});

test('only the fields a template uses are shown', () => {
     assert.deepEqual(visibleFields('feature'), ['heading', 'image', 'rows', 'closing', 'button']);
     assert.deepEqual(visibleFields('deadline'), ['kicker', 'heading', 'rows', 'closing', 'button']);
     assert.deepEqual(visibleFields('reminder'), ['heading', 'rows', 'closing', 'button']);
     assert.deepEqual(visibleFields('presentation'), ['heading', 'image', 'rows', 'closing', 'button', 'signature']);
     assert.deepEqual(visibleFields(null), []);
});

test('empty fields are not saved; rows without any text are dropped', () => {
     const empty = fromIssue({ subject: 'Temat', preheader: 'Krótko', body: '', template: null, content: {} });
     assert.deepEqual(toInput(empty), { subject: 'Temat', preheader: 'Krótko', body: '', template: null, content: {} });
     const withBlankRow = { ...empty, content: { ...empty.content, rows: [{ title: ' ', note: '', aside: '', alert: false }, { title: 'Krok', note: '', aside: '', alert: false }] } };
     assert.deepEqual(toInput(withBlankRow).content, { rows: [{ title: 'Krok' }] });
});

test('problems that stop a save: no subject, half-typed button, row without a title, image without a description', () => {
     assert.deepEqual(draftProblems(draft()), []);
     assert.deepEqual(draftProblems({ ...draft(), subject: '  ' }), ['Temat: podaj temat wydania']);
     const d = draft();
     assert.match(draftProblems({ ...d, content: { ...d.content, button: { label: 'Zobacz', url: 'frostbase.pl' } } })[0], /^Przycisk: link musi zaczynać się od https/);
     assert.match(draftProblems({ ...d, content: { ...d.content, rows: [{ title: '', note: 'bez tytułu', aside: '', alert: false }] } })[0], /^Lista: każdy wiersz potrzebuje tytułu/);
     assert.match(draftProblems({ ...d, content: { ...d.content, image: { url: d.content.image!.url, alt: '' } } })[0], /^Zdjęcie: dodaj opis/);
});

test('one line says what a field holds', () => {
     const c = draft().content;
     assert.equal(fieldSummary('heading', c), 'Klient otworzył ofertę trzy razy i milczy.');
     assert.equal(fieldSummary('image', c), 'Oferta w telefonie klienta');
     assert.equal(fieldSummary('rows', c), '3 wiersze: Oferta dostarczona, Pierwsze otwarcie, Trzecie otwarcie');
     assert.equal(fieldSummary('button', c), 'Zobacz, co widzi klient');
     assert.equal(fieldSummary('signature', c), 'Sebastian, FrostBase');
     const none = fromIssue({ subject: 'x', preheader: null, body: '', template: 'feature', content: {} }).content;
     for (const field of ['heading', 'image', 'rows', 'closing', 'button', 'signature', 'kicker'] as const) assert.equal(fieldSummary(field, none), '');
     assert.equal(fieldSummary('rows', { ...none, rows: [{ title: 'Jeden', note: '', aside: '', alert: false }] }), '1 wiersz: Jeden');
});

test('the send confirmation names the number of people', () => {
     assert.equal(sendConfirmation('Grudzień', 24, 'Newsletter FrostBase'), '"Grudzień" trafi do 24 osób z listy Newsletter FrostBase. Wysłanego wydania nie da się cofnąć ani zmienić.');
     assert.match(sendConfirmation('Grudzień', 1, 'Pary'), /trafi do 1 osoby z listy Pary/);
     assert.equal(listOptionLabel({ name: 'Newsletter FrostBase', counts: { subscribed: 24 } }), 'Newsletter FrostBase, 24 osoby');
     assert.equal(listOptionLabel({ name: 'Pary', counts: { subscribed: 1 } }), 'Pary, 1 osoba');
     assert.equal(listOptionLabel({ name: 'Pary', counts: { subscribed: 12 } }), 'Pary, 12 osób');
     assert.equal(listOptionLabel({ name: 'Pary', counts: { subscribed: 5 } }), 'Pary, 5 osób');
});

test('the main button is "Wyślij" for a sender on a draft; a viewer gets none', () => {
     assert.deepEqual(issuePrimaryAction('draft', true), { kind: 'send', label: 'Wyślij' });
     assert.deepEqual(issuePrimaryAction('failed', true), { kind: 'resume', label: 'Wznów wysyłkę' });
     assert.equal(issuePrimaryAction('sending', true), null);
     assert.equal(issuePrimaryAction('sent', true), null);
     for (const status of ['draft', 'failed', 'sending', 'sent'] as const) assert.equal(issuePrimaryAction(status, false), null);
});
