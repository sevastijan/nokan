/**
 * Subscribe form snippet shown in list settings (NG-94).
 *
 * @module tests/outreach/newsletter-snippet
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formSnippet } from '../../src/app/components/Newsletter/formSnippet';

test('form snippet posts to Nokan with the list key, consent and honeypot', () => {
     const html = formSnippet({ name: 'Pary "młode"', public_key: 'nl_abc' }, 'https://nokan.nkdlab.space');
     assert.match(html, /action="https:\/\/nokan\.nkdlab\.space\/api\/newsletter\/subscribe" method="post"/);
     assert.match(html, /name="key" value="nl_abc"/);
     assert.match(html, /name="consent" value="Chcę dostawać newsletter Pary &quot;młode&quot;\./);
     assert.match(html, /name="website"[^>]*hidden/);
});
