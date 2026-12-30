/**
 * Rendered parts of the campaign view: tab bar, recipient table and the panel
 * of one company, also as a viewer sees them (NG-109).
 *
 * @module tests/ui/campaign-view
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CampaignTabsNav from '../../src/app/components/Outreach/CampaignTabsNav';
import RecipientsTable from '../../src/app/components/Outreach/RecipientsTable';
import { RecipientDetailView, type RecipientDetailViewProps } from '../../src/app/components/Outreach/RecipientDetail';
import { annotateRecipients, campaignFields, recipientFormFields } from '../../src/app/components/Outreach/recipientFields';
import type { OutreachEnrollment } from '../../src/app/types/outreachTypes';

const STEPS = [{ subject: 'Wycena multisplita', body: '{{powitanie}},\nile zajmuje wycena?' }];

/**
 * Builds a recipient of the test campaign.
 *
 * @param id - Enrollment id.
 * @param company - Company name.
 * @param variables - Recipient fields.
 * @returns Enrollment as the API sends it.
 */
function recipient(id: string, company: string, variables: Record<string, string>): OutreachEnrollment {
     return {
          id,
          sequence_id: 'seq1',
          status: 'active',
          next_step: 0,
          next_send_at: null,
          last_error: null,
          variables,
          mailbox_email: null,
          sent_count: 0,
          created_at: '2026-12-30T08:00:00.000Z',
          contact: { id: `c-${id}`, first_name: 'Marek', last_name: 'Zięba', email: `biuro@${id}.example`, position: null, consent_status: 'none', company: { id: `co-${id}`, name: company } },
     };
}

const ROWS = [recipient('termo', 'Termo-Instal Bochnia', { powitanie: 'Dzień dobry Panie Marku', nawiazanie: 'montują Państwo pompy ciepła' }), recipient('frigo', 'Frigo Beskid', { nawiazanie: 'serwis' })];
const ANNOTATED = annotateRecipients(STEPS, ROWS);
const FIELDS = campaignFields(STEPS, ROWS);

/**
 * Renders the panel of the first company.
 *
 * @param over - Props to override.
 * @returns Static markup.
 */
function renderDetail(over: Partial<RecipientDetailViewProps> = {}): string {
     const noop = () => undefined;
     return renderToStaticMarkup(
          createElement(RecipientDetailView, {
               recipient: ANNOTATED[0],
               fields: recipientFormFields(FIELDS, ANNOTATED[0]),
               editable: true,
               preview: { subject: 'Wycena multisplita', message: 'Dzień dobry Panie Marku,\nile zajmuje wycena?', body: 'Dzień dobry Panie Marku,\nile zajmuje wycena?', missing: [], to: 'biuro@termo.example', from: null },
               hasMail: true,
               position: 1,
               total: 2,
               onPrev: noop,
               onNext: noop,
               onClose: noop,
               onFieldCommit: noop,
               onConsentChange: noop,
               onRemove: noop,
               ...over,
          }),
     );
}

test('tab bar: four links with the tab in the address, the open one marked', () => {
     const html = renderToStaticMarkup(createElement(CampaignTabsNav, { workspaceId: 'ws1', sequenceId: 'seq1', active: 'maile', badges: { odbiorcy: { count: 81, warning: '2 do uzupełnienia' }, wyniki: { note: 'po starcie' } } }));
     const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
     assert.deepEqual(hrefs, ['odbiorcy', 'maile', 'wysylka', 'wyniki'].map((tab) => `/outreach/ws1/sequences/seq1?tab=${tab}`));
     assert.equal(html.match(/aria-current="page"/g)?.length, 1);
     assert.match(html, /aria-current="page"[^>]*>Maile/);
     assert.ok(html.includes('>81<'));
     assert.ok(html.includes('aria-label="2 do uzupełnienia"'));
     assert.ok(html.includes('po starcie'));
});

test('recipient table: a row per company, the missing field flagged, the selected row marked', () => {
     const html = renderToStaticMarkup(createElement(RecipientsTable, { rows: ANNOTATED, field: FIELDS[0], selectedId: 'termo', onSelect: () => undefined }));
     assert.equal(html.match(/<tr /g)?.length, 2);
     assert.ok(html.includes('Termo-Instal Bochnia'));
     assert.ok(html.includes('Dzień dobry Panie Marku'));
     assert.equal(html.match(/do uzupełnienia/g)?.length, 1, 'only the company without the greeting used in the mail');
     assert.equal(html.match(/aria-current="true"/g)?.length, 1);
     assert.match(html, />Powitanie<\/th>/);
});

test('company panel: its fields, consent and the mail rendered with its data', () => {
     const html = renderDetail();
     assert.ok(html.includes('Termo-Instal Bochnia'));
     assert.ok(html.includes('Marek Zięba, biuro@termo.example'));
     assert.ok(html.includes('value="Dzień dobry Panie Marku"'));
     assert.ok(html.includes('Obecne maile nie używają tego pola.'), 'the field no mail uses says so');
     assert.ok(html.includes('Zgoda na ofertę'));
     assert.ok(html.includes('Taki mail dostanie ta firma'));
     assert.ok(html.includes('Dzień dobry Panie Marku,\nile zajmuje wycena?'));
     assert.ok(html.includes('Usuń z kampanii'));
     assert.ok(!/<fieldset[^>]*disabled/.test(html));
});

test('company panel: a viewer sees everything but cannot edit', () => {
     const html = renderDetail({ editable: false });
     assert.match(html, /<fieldset[^>]*disabled/);
     assert.ok(html.includes('value="Dzień dobry Panie Marku"'));
     assert.ok(html.includes('Taki mail dostanie ta firma'));
     assert.ok(!html.includes('Usuń z kampanii'));
});

test('company panel: no saved mail and a recipient that already got one', () => {
     assert.ok(renderDetail({ hasMail: false, preview: null }).includes('Najpierw napisz i zapisz maila w zakładce Maile.'));
     assert.ok(!renderDetail({ onRemove: undefined }).includes('Usuń z kampanii'));
});

test('a failed preview says so instead of loading forever', () => {
     const html = renderDetail({ preview: null, previewFailed: true });
     assert.ok(html.includes('Nie udało się wczytać podglądu.'));
     assert.ok(!html.includes('Wczytuję podgląd'));
});
