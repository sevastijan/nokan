/**
 * Fields of a campaign mail (NG-110): what the editor shows (`[firma]`) against
 * what the database keeps (`{{company|Państwa firmy}}`), in both directions,
 * and inserting a field where the cursor is.
 * Run: npm run test:ui
 *
 * @module tests/ui/mail-fields
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftFields, draftProblems, fieldChoices, fieldToken, insertAtCursor, toEditor, toStored, type MailDraft } from '../../src/app/components/Outreach/mailFields';

const KNOWN = ['powitanie', 'nawiazanie', 'link_utm'];

/**
 * @param subject - Subject as the editor shows it.
 * @param body - Body as the editor shows it.
 * @param fallbacks - "When the field is empty" values.
 * @returns Editor draft.
 */
function draft(subject: string, body: string, fallbacks: Record<string, string> = {}): MailDraft {
     return { subject, body, fallbacks, raw: false };
}

test('stored mail to the editor: fields become [labels], defaults move to the table', () => {
     const stored = { subject: 'Wycena dla {{company|Państwa firmy}}', body: '{{powitanie|Dzień dobry}},\n{{nawiazanie}} i {{first_name}}.' };
     const shown = toEditor(stored, KNOWN);
     assert.equal(shown.subject, 'Wycena dla [firma]');
     assert.equal(shown.body, '[powitanie],\n[nawiazanie] i [imię].');
     assert.deepEqual(shown.fallbacks, { company: 'Państwa firmy', powitanie: 'Dzień dobry' });
     assert.equal(shown.raw, false);
});

test('editor to stored mail: the "when empty" value lands in {{field|value}}', () => {
     const stored = toStored(draft('Wycena dla [firma]', '[powitanie],\nczy [imię] ma chwilę? [link_utm]', { company: 'Państwa firmy', powitanie: 'Dzień dobry', link_utm: '' }), KNOWN);
     assert.equal(stored.subject, 'Wycena dla {{company|Państwa firmy}}');
     assert.equal(stored.body, '{{powitanie|Dzień dobry}},\nczy {{first_name}} ma chwilę? {{link_utm}}');
});

test('existing mails survive the trip to the editor and back unchanged', () => {
     const mails = [
          { subject: 'Pytanie o zgodę: {{company}}', body: 'Dzień dobry {{first_name|Państwu}},\nczy możemy przesłać ofertę? {{link}}' },
          { subject: 'Wycena multisplita', body: '{{powitanie|Dzień dobry}},\n\nile zajmuje wycena? {{nawiazanie|zajmują się Państwo klimatyzacją}}' },
          // The same field with two different defaults and once without any
          { subject: '{{first_name|Państwo}}', body: 'Dla {{first_name|Państwa}} i {{first_name}} oraz {{first_name|Państwo}}.' },
          // An empty default is not the same as no default
          { subject: 'Temat', body: 'Link{{link|}} i [pilne] oraz {{position}}' },
          { subject: 'Bez pól', body: 'Zwykły tekst z [nawiasem] i klamrą { }.' },
     ];
     // The editor knows the fields of the campaign: the ones its mails use and the recipients' own
     const known = [...KNOWN, 'link'];
     for (const mail of mails) assert.deepEqual(toStored(toEditor(mail, known), known), mail);
});

test('spaces inside a stored field are the only thing that changes', () => {
     const back = toStored(toEditor({ subject: '{{ company }}', body: '{{ powitanie | Dzień dobry }}' }, KNOWN), KNOWN);
     assert.deepEqual(back, { subject: '{{company}}', body: '{{powitanie|Dzień dobry}}' });
});

test('a default that differs from the table stays written out, so it is not lost', () => {
     const shown = toEditor({ subject: 'x', body: 'Dla {{first_name|Państwa}} od {{first_name|Państwo}} i {{first_name}}' }, KNOWN);
     assert.equal(shown.body, 'Dla [imię] od {{first_name|Państwo}} i {{first_name}}');
     assert.deepEqual(shown.fallbacks, { first_name: 'Państwa' });
});

test('changing the "when empty" value changes every [field] of the mail', () => {
     const shown = toEditor({ subject: 'Dla {{company|firmy}}', body: 'Czy {{company|firmy}} montuje?' }, KNOWN);
     const stored = toStored({ ...shown, fallbacks: { company: 'Państwa firmy' } }, KNOWN);
     assert.deepEqual(stored, { subject: 'Dla {{company|Państwa firmy}}', body: 'Czy {{company|Państwa firmy}} montuje?' });
     const cleared = toStored({ ...shown, fallbacks: {} }, KNOWN);
     assert.deepEqual(cleared, { subject: 'Dla {{company}}', body: 'Czy {{company}} montuje?' });
});

test('curly brackets in a "when empty" value never break the stored field', () => {
     const stored = toStored(draft('s', 'Dla [firma]', { company: ' a}b{c\n' }), KNOWN);
     assert.equal(stored.body, 'Dla {{company|abc}}');
     assert.deepEqual(toEditor(stored, KNOWN), { subject: 's', body: 'Dla [firma]', fallbacks: { company: 'abc' }, raw: false });
     assert.equal(toStored(draft('s', '[firma]', { company: '}{' }), KNOWN).body, '{{company}}');
});

test('square brackets that are not a field stay plain text', () => {
     const stored = toStored(draft('[Test] oferta', 'Zobacz [tutaj] albo [ firma ] i [Imię]'), KNOWN);
     assert.equal(stored.subject, '[Test] oferta');
     assert.equal(stored.body, 'Zobacz [tutaj] albo {{company}} i {{first_name}}');
});

test('a stored mail that already has [firma] as plain text is edited with {{fields}}', () => {
     const mail = { subject: 'Oferta [firma]', body: 'Dzień dobry {{first_name|Państwu}}' };
     const shown = toEditor(mail, KNOWN);
     assert.equal(shown.raw, true);
     assert.equal(shown.body, mail.body);
     assert.deepEqual(toStored(shown, KNOWN), mail);
     assert.equal(fieldToken('company', shown), '{{company}}');
});

test('a custom field named like a built-in label is never mixed up with it', () => {
     const mail = { subject: 's', body: '{{firma}} i {{company}}' };
     const shown = toEditor(mail, ['firma']);
     assert.equal(shown.body, '{{firma}} i [firma]');
     assert.deepEqual(toStored(shown, ['firma']), mail);
});

test('inserting a field replaces the selection and puts the cursor after it', () => {
     assert.deepEqual(insertAtCursor('Dzień dobry ,', 12, 12, '[imię]'), { text: 'Dzień dobry [imię],', caret: 18 });
     assert.deepEqual(insertAtCursor('Dla XXX od nas', 4, 7, '[firma]'), { text: 'Dla [firma] od nas', caret: 11 });
     assert.deepEqual(insertAtCursor('abc', 99, 99, '[firma]'), { text: 'abc[firma]', caret: 10 });
     assert.deepEqual(insertAtCursor('abc', -1, 1, '[firma]'), { text: '[firma]bc', caret: 7 });
});

test('the inserted token is what the editor shows for that field', () => {
     const empty = draft('', '');
     assert.equal(fieldToken('company', empty), '[firma]');
     assert.equal(fieldToken('first_name', empty), '[imię]');
     assert.equal(fieldToken('powitanie', empty), '[powitanie]');
     const withField = insertAtCursor('', 0, 0, fieldToken('powitanie', empty));
     assert.deepEqual(toStored(draft('s', withField.text, { powitanie: 'Dzień dobry' }), KNOWN), { subject: 's', body: '{{powitanie|Dzień dobry}}' });
});

test('the table lists the fields the mail uses, in the order they appear', () => {
     assert.deepEqual(draftFields(draft('Dla [firma]', '[powitanie], [imię] i znów [firma] oraz [obcy]'), KNOWN), ['company', 'powitanie', 'first_name']);
     assert.deepEqual(draftFields({ subject: '[firma]', body: '', fallbacks: {}, raw: true }, KNOWN), []);
});

test('buttons: company, the campaign fields and the first name; the rest under "Więcej"', () => {
     const { buttons, more } = fieldChoices(['powitanie', 'nawiazanie', 'link_utm']);
     assert.deepEqual(buttons.map((b) => b.label), ['Firma', 'Powitanie', 'Nawiazanie', 'Imię']);
     assert.deepEqual(buttons.map((b) => b.name), ['company', 'powitanie', 'nawiazanie', 'first_name']);
     assert.deepEqual(more.map((b) => b.name), ['link_utm', 'last_name', 'full_name', 'position', 'email']);
     assert.deepEqual(fieldChoices([]).buttons.map((b) => b.label), ['Firma', 'Imię']);
     assert.deepEqual(fieldChoices(['firma', 'miasto']).buttons.map((b) => b.name), ['company', 'miasto', 'first_name']);
});

test('a mail needs a subject and a body, a reminder a delay of 1 to 60 days', () => {
     assert.deepEqual(draftProblems({ subject: ' ', body: '', delay_days: 0 }, 0), { subject: 'Podaj temat', body: 'Podaj treść' });
     assert.deepEqual(draftProblems({ subject: 'Temat', body: 'Treść', delay_days: 0 }, 0), {});
     assert.deepEqual(draftProblems({ subject: 'Temat', body: 'Treść', delay_days: 0 }, 1), { delay: 'Od 1 do 60 dni roboczych' });
     assert.deepEqual(draftProblems({ subject: 'Temat', body: 'Treść', delay_days: 5 }, 1), {});
});
