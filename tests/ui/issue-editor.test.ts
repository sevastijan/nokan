/**
 * Rendered editor of a newsletter issue (NG-115): template picker, the fields
 * of the chosen template, the phone preview in a sandboxed frame, and what a
 * sent issue or a person without the sender role gets.
 * Run: npm run test:ui
 *
 * @module tests/ui/issue-editor
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IssueEditorView, type IssueEditorViewProps } from '../../src/app/components/Newsletter/IssueEditorView';
import { fromIssue, withTemplate } from '../../src/app/components/Newsletter/issueDraft';

const DRAFT = fromIssue({
     subject: 'Klient otworzył ofertę trzy razy i milczy',
     preheader: null,
     body: 'Gdy wysyłasz PDF, nie wiesz, czy ktoś go otworzył.',
     template: 'feature',
     content: { heading: 'Klient milczy.', rows: [{ title: 'Oferta dostarczona', aside: 'pon. 14:12' }], button: { label: 'Zobacz, co widzi klient', url: 'https://frostbase.pl/oferta' } },
});
const noop = () => undefined;

/**
 * Renders the editor.
 *
 * @param over - Props that differ from the default (a sender on a draft).
 * @returns Static HTML.
 */
function render(over: Partial<IssueEditorViewProps> = {}): string {
     return renderToStaticMarkup(
          createElement(IssueEditorView, {
               draft: DRAFT,
               editable: true,
               canSend: true,
               lists: [{ id: 'l1', label: 'Newsletter FrostBase, 24 osoby' }, { id: 'l2', label: 'Pary, 2 osoby' }],
               listId: 'l1',
               audiences: [{ id: 'list', label: 'Lista newslettera, 24 osoby' }, { id: 'consents', label: 'Zgody z kampanii, 2 osoby' }, { id: 'both', label: 'Lista i zgody z kampanii, 25 osób' }],
               audience: 'list',
               brandName: 'FrostBase',
               problems: [],
               saveError: null,
               openField: null,
               preview: { html: '<!DOCTYPE html><html><body><h1>Klient milczy.</h1><script>alert(1)</script></body></html>' },
               previewState: 'ready',
               testing: false,
               uploading: false,
               onTemplate: noop,
               onList: noop,
               onAudience: noop,
               onChange: noop,
               onContent: noop,
               onOpenField: noop,
               onUpload: noop,
               onSendTest: noop,
               onFullPreview: noop,
               ...over,
          }),
     );
}

/**
 * @param html - Rendered editor.
 * @returns Labels of the template field rows, in order.
 */
const fieldRows = (html: string): string[] => [...html.matchAll(/data-field="([a-z]+)"/g)].map((m) => m[1]);

test('four templates on the left, the chosen one marked', () => {
     const html = render();
     for (const label of ['Jedna funkcja', 'Termin', 'Przypomnienie', 'Prezentacja']) assert.ok(html.includes(label), label);
     assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
     assert.match(html, /aria-pressed="true"[^>]*>.*?Jedna funkcja/);
     assert.equal(html.match(/aria-pressed="false"/g)?.length, 3);
});

test('list, subject and body are in the form; the list shows how many people it has', () => {
     const html = render();
     assert.match(html, /<option value="l1" selected="">Newsletter FrostBase, 24 osoby<\/option>/);
     assert.ok(html.includes('Tylko osoby, które potwierdziły zapis albo dały zgodę.'));
     // Recipients (NG-116): the list, the campaign consents or both
     assert.match(html, /<select[^>]*id="nl-audience"/);
     assert.match(html, /<option value="list" selected="">Lista newslettera, 24 osoby<\/option>/);
     assert.match(html, /<option value="consents">Zgody z kampanii, 2 osoby<\/option>/);
     assert.match(render({ audience: 'both' }), /<option value="both" selected="">Lista i zgody z kampanii, 25 osób<\/option>/);
     assert.match(html, /<input[^>]*id="nl-subject"[^>]*value="Klient otworzył ofertę trzy razy i milczy"/);
     assert.match(html, /<textarea[^>]*id="nl-body"[^>]*>Gdy wysyłasz PDF/);
});

test('only the fields of the chosen template are listed, each with what it holds', () => {
     assert.deepEqual(fieldRows(render()), ['heading', 'image', 'rows', 'closing', 'button']);
     assert.deepEqual(fieldRows(render({ draft: withTemplate(DRAFT, 'deadline') })), ['kicker', 'heading', 'rows', 'closing', 'button']);
     assert.deepEqual(fieldRows(render({ draft: withTemplate(DRAFT, 'reminder') })), ['heading', 'rows', 'closing', 'button']);
     assert.deepEqual(fieldRows(render({ draft: withTemplate(DRAFT, 'presentation') })), ['heading', 'image', 'rows', 'closing', 'button', 'signature']);
     const html = render();
     assert.ok(html.includes('Klient milczy.'));
     assert.ok(html.includes('1 wiersz: Oferta dostarczona'));
     assert.ok(html.includes('Zobacz, co widzi klient'));
     assert.equal(html.match(/>Zmień</g)?.length, 3);
     assert.equal(html.match(/>Dodaj</g)?.length, 2);
});

test('without a template there are no template fields, only a hint', () => {
     const html = render({ draft: withTemplate(DRAFT, 'feature') });
     assert.deepEqual(fieldRows(html), []);
     assert.equal(html.match(/aria-pressed="true"/g), null);
     assert.ok(html.includes('Wybierz szablon'));
});

test('an open image field asks for a PNG or JPG and its description', () => {
     const html = render({ openField: 'image' });
     assert.match(html, /<input[^>]*type="file"[^>]*accept="image\/png,image\/jpeg"/);
     assert.ok(html.includes('Opis zdjęcia'));
     assert.ok(html.includes('PNG albo JPG, do 2 MB'));
});

test('the preview is the server HTML in a frame that runs no scripts', () => {
     const html = render();
     const frame = /<iframe[^>]*>/.exec(html)![0];
     assert.match(frame, /sandbox=""/);
     assert.ok(!frame.includes('allow-scripts'));
     assert.match(frame, /srcDoc="&lt;!DOCTYPE html&gt;&lt;html&gt;&lt;body&gt;&lt;h1&gt;Klient milczy\.&lt;\/h1&gt;/);
     assert.ok(html.includes('Podgląd w telefonie'));
     assert.ok(html.includes('Pełny podgląd'));
     assert.ok(html.includes('Wyślij test do siebie'));
});

test('problems that stop the autosave are listed', () => {
     const html = render({ problems: ['Przycisk: link musi zaczynać się od https://'], saveError: null });
     assert.match(html, /role="alert"[^>]*>.*Przycisk: link musi zaczynać się od https:\/\//);
     assert.match(render({ saveError: 'Wysłanego wydania nie można zmieniać' }), /role="alert"[^>]*>.*Wysłanego wydania nie można zmieniać/);
});

test('a sent issue is read-only: no template change, no field edits, no test mail', () => {
     const html = render({ editable: false });
     assert.match(html, /<input[^>]*id="nl-subject"[^>]*disabled=""/);
     assert.match(html, /<textarea[^>]*id="nl-body"[^>]*disabled=""/);
     assert.equal(html.match(/<select[^>]*disabled=""/g)?.length, 2);
     assert.equal(html.match(/<button[^>]*aria-pressed="(true|false)"[^>]*disabled=""/g)?.length, 4);
     assert.ok(!html.includes('>Zmień<'));
     assert.ok(!html.includes('>Dodaj<'));
     assert.ok(!html.includes('Wyślij test do siebie'));
     // The preview of what was sent stays
     assert.ok(html.includes('<iframe'));
     assert.ok(html.includes('Pełny podgląd'));
});

// The main "Wyślij" button lives in the top bar: issuePrimaryAction in issue-draft.test.ts covers it
test('a person without the sender role sees no test button', () => {
     const html = render({ canSend: false, editable: false });
     assert.ok(!html.includes('Wyślij test do siebie'));
});
