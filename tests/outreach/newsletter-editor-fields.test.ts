/**
 * The editor lists for every template exactly the fields the server template
 * renders (NG-115): a field shown in the editor always reaches the mail, and
 * no field the template uses is missing from the editor.
 * Run: npm run test:outreach
 *
 * @module tests/outreach/newsletter-editor-fields
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ISSUE_TEMPLATES } from '../../src/server/newsletter/templates';
import { TEMPLATE_CHOICES, type IssueFieldId } from '../../src/app/components/Newsletter/issueDraft';
import type { NewsletterIssueContent } from '../../src/app/types/newsletterTypes';

/** Every field filled with a text that appears nowhere else. */
const CONTENT: NewsletterIssueContent = {
     heading: 'MARK-HEADING',
     kicker: 'MARK-KICKER',
     image: { url: 'https://nokan.example/MARK-IMAGE.png', alt: 'opis' },
     rows: [{ title: 'MARK-ROWS' }],
     closing: 'MARK-CLOSING',
     button: { label: 'MARK-BUTTON', url: 'https://nokan.example/' },
     signature: { name: 'MARK-SIGNATURE' },
};
const FIELDS: IssueFieldId[] = ['heading', 'kicker', 'image', 'rows', 'closing', 'button', 'signature'];

test('editor fields of every template match what the template renders', () => {
     assert.deepEqual(TEMPLATE_CHOICES.map((t) => t.id).sort(), Object.keys(ISSUE_TEMPLATES).sort());
     for (const choice of TEMPLATE_CHOICES) {
          const template = ISSUE_TEMPLATES[choice.id];
          assert.equal(choice.label, template.label);
          const { html } = template.render({ issue: { preheader: null, body: 'Treść' }, content: CONTENT, brand: { listName: 'Lista', legalFooter: null, privacyUrl: null, theme: { logoUrl: null, color: null, background: null } }, unsubscribeUrl: 'https://nokan.example/n/u/x' });
          const rendered = FIELDS.filter((field) => html.includes(`MARK-${field.toUpperCase()}`));
          assert.deepEqual([...choice.fields].sort(), rendered.sort(), choice.id);
     }
});
