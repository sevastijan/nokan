/**
 * Rendered Mails tab of a campaign (NG-110): the three columns, the field
 * buttons, the "when empty" table, errors at the controls and what a viewer sees.
 * Run: npm run test:ui
 *
 * @module tests/ui/mails-tab
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MailsTabView, type MailsTabViewProps } from '../../src/app/components/Outreach/MailsTab';
import { fieldChoices, fromSteps } from '../../src/app/components/Outreach/mailFields';

const KNOWN = ['powitanie', 'nawiazanie'];
const STEPS = [
     { position: 0, delay_days: 0, mode: 'new_thread' as const, subject: 'Wycena multisplita', body: '{{powitanie|Dzień dobry}},\nile zajmuje wycena w {{company|Państwa firmie}}?' },
     { position: 1, delay_days: 5, mode: 'reply' as const, subject: 'Wycena multisplita', body: 'Przypominam się.' },
];
const noop = () => undefined;

/**
 * Renders the tab.
 *
 * @param over - Props that differ from the default (first mail open, a sender).
 * @returns Static HTML.
 */
function render(over: Partial<MailsTabViewProps> = {}): string {
     return renderToStaticMarkup(
          createElement(MailsTabView, {
               drafts: fromSteps(STEPS, KNOWN),
               selected: 0,
               editable: true,
               canSend: true,
               problems: {},
               saveError: null,
               choices: fieldChoices(KNOWN),
               emptyValues: [
                    { name: 'powitanie', label: 'Powitanie', value: 'Dzień dobry' },
                    { name: 'company', label: 'Firma', value: 'Państwa firmie' },
               ],
               preview: { subject: 'Wycena multisplita', message: 'Dzień dobry Panie Marku,\nile zajmuje wycena w Termo-Instal Bochnia?', body: 'x', missing: [], to: 'biuro@termo.example', from: 'Sebastian Ślęczka <kontakt@frostbase.example>' },
               previewState: 'ready',
               recipientName: 'Termo-Instal Bochnia',
               recipientPosition: 3,
               recipientTotal: 81,
               sending: false,
               onSelect: noop,
               onAdd: noop,
               onRemove: noop,
               onEdit: noop,
               onEmptyValue: noop,
               onInsert: noop,
               onFocusField: noop,
               onPrev: noop,
               onNext: noop,
               onSendTest: noop,
               ...over,
          }),
     );
}

test('list of mails on the left, the open one marked, a reminder with its delay', () => {
     const html = render();
     assert.equal(html.match(/aria-current="step"/g)?.length, 1);
     assert.match(html, /aria-current="step"[^>]*>.*?Mail 1/);
     assert.ok(html.includes('Mail 2'));
     assert.ok(html.includes('Bez odpowiedzi po 5 dniach roboczych:'));
     assert.ok(html.includes('Dodaj przypomnienie'));
     assert.ok(!render({ drafts: Array.from({ length: 7 }, () => fromSteps(STEPS, KNOWN)[0]) }).includes('Dodaj przypomnienie'), 'seven mails is the limit');
});

test('editor shows fields as labels, with buttons to insert them and the "when empty" table', () => {
     const html = render();
     assert.ok(html.includes('value="Wycena multisplita"'));
     assert.ok(html.includes('[powitanie],\nile zajmuje wycena w [firma]?'));
     assert.ok(!html.includes('{{'), 'no curly brackets in the editor');
     const buttons = [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);
     assert.deepEqual(buttons.filter((b) => ['Firma', 'Powitanie', 'Nawiazanie', 'Imię'].includes(b)), ['Firma', 'Powitanie', 'Nawiazanie', 'Imię']);
     assert.ok(html.includes('Więcej'));
     assert.ok(html.includes('Gdy pole jest puste'));
     assert.ok(html.includes('value="Dzień dobry"'));
     assert.ok(html.includes('value="Państwa firmie"'));
});

test('preview for the chosen company: who, sender, mail and the test button', () => {
     const html = render();
     assert.ok(html.includes('Podgląd dla'));
     assert.ok(html.includes('Termo-Instal Bochnia'));
     assert.ok(html.includes('3 z 81'));
     assert.ok(html.includes('aria-label="Poprzedni odbiorca"'));
     assert.ok(html.includes('aria-label="Następny odbiorca"'));
     assert.ok(html.includes('Od: Sebastian Ślęczka, kontakt@frostbase.example'));
     assert.ok(html.includes('Dzień dobry Panie Marku,\nile zajmuje wycena w Termo-Instal Bochnia?'));
     assert.ok(html.includes('Dane firmy, polityka prywatności i link wypisu dodają się same.'));
     assert.ok(html.includes('Wyślij test do siebie'));
});

test('a problem is shown at its control, a failed save at the body', () => {
     const html = render({ problems: { subject: 'Podaj temat' }, saveError: 'Nie udało się zapisać. Ponowię próbę za chwilę.' });
     assert.match(html, /id="mail-subject"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*id="mail-subject"/);
     assert.ok(html.includes('Podaj temat'));
     assert.match(html, /<textarea[^>]*aria-invalid="true"/);
     assert.ok(html.includes('Nie udało się zapisać. Ponowię próbę za chwilę.'));
     assert.ok(!/aria-invalid/.test(render()));
});

test('a reminder has its delay, thread mode and a delete button', () => {
     const html = render({ selected: 1, emptyValues: [] });
     assert.ok(html.includes('aria-label="Opóźnienie maila 2"'));
     assert.ok(html.includes('aria-label="Tryb maila 2"'));
     assert.ok(html.includes('aria-label="Usuń mail 2"'));
     assert.ok(!html.includes('Gdy pole jest puste'));
});

test('a viewer reads everything but cannot edit, insert or send a test', () => {
     const html = render({ editable: false, canSend: false });
     assert.match(html, /<fieldset[^>]*disabled/);
     assert.ok(!html.includes('Wstaw pole'));
     assert.ok(!html.includes('Dodaj przypomnienie'));
     assert.ok(!html.includes('Wyślij test do siebie'));
     assert.ok(html.includes('Podgląd dla'));
});

test('a sending campaign says why the mails are locked; the test mail stays', () => {
     const html = render({ editable: false, lockedReason: 'Kampania teraz wysyła. Wstrzymaj ją, żeby zmienić maile.' });
     assert.ok(html.includes('Kampania teraz wysyła. Wstrzymaj ją, żeby zmienić maile.'));
     assert.ok(html.includes('Wyślij test do siebie'));
});

test('no recipients and no text yet: sample recipient, a hint instead of the mail', () => {
     const html = render({ recipientName: null, recipientTotal: 0, preview: null, previewState: 'empty' });
     assert.ok(html.includes('Przykładowy odbiorca'));
     assert.ok(!html.includes('aria-label="Następny odbiorca"'));
     assert.ok(html.includes('Napisz temat albo treść, żeby zobaczyć podgląd.'));
     assert.ok(render({ preview: null, previewState: 'failed' }).includes('Nie udało się wczytać podglądu.'));
     assert.ok(render({ preview: { subject: 's', message: 'm', body: 'b', missing: ['powitanie'], to: null, from: null }, previewState: 'ready' }).includes('Ta firma nie ma wartości: Powitanie'));
});
