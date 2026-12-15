/**
 * Brand look of newsletter mails and public pages: logo, accent, background,
 * fallbacks and rejection of unsafe values.
 *
 * @module tests/outreach/newsletter-mail-theme
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmationMail, DEFAULT_THEME, pageLook, resolveTheme } from '../../src/server/newsletter/mails';
import { renderIssue } from '../../src/server/newsletter/issues';
import { optionalHexColor } from '../../src/server/newsletter/lists';

const BRAND = { listName: 'Porady dla par', legalFooter: 'INTR Sp. z o.o.', privacyUrl: 'https://heywesele.pl/prywatnosc' };
const THEME = { logoUrl: 'https://heywesele.pl/email/logo.png', color: '#1F3326', background: '#E9EDE4' };

test('theme: list colours and logo end up in the confirmation mail', () => {
     const mail = confirmationMail({ ...BRAND, theme: THEME }, 'https://nokan.example/n/c/abc', 'HeyWesele');
     assert.match(mail.html, /<img src="https:\/\/heywesele\.pl\/email\/logo\.png" alt="HeyWesele"/);
     assert.match(mail.html, /background:#E9EDE4/);
     assert.match(mail.html, /background:#1F3326"><a href="https:\/\/nokan\.example\/n\/c\/abc"/);
     assert.match(mail.text, /https:\/\/nokan\.example\/n\/c\/abc/);
});

test('theme: without settings the mail keeps the neutral look and no logo', () => {
     const mail = confirmationMail(BRAND, 'https://nokan.example/n/c/abc');
     assert.doesNotMatch(mail.html, /<img/);
     assert.match(mail.html, new RegExp(`background:${DEFAULT_THEME.background}`));
     assert.equal(pageLook(undefined, 'x'), undefined);
     assert.equal(pageLook({ logoUrl: null, color: null, background: null }, 'x'), undefined);
});

test('theme: unsafe values fall back instead of reaching the markup', () => {
     const t = resolveTheme({ logoUrl: 'javascript:alert(1)', color: 'red;background:url(x)', background: '#12345' });
     assert.deepEqual(t, { logoUrl: null, color: DEFAULT_THEME.color, background: DEFAULT_THEME.background });
     assert.equal(resolveTheme({ logoUrl: 'https://x.pl/a.png" onerror="x' }).logoUrl, null);
});

test('theme: issues use the list look too', () => {
     const mail = renderIssue({ subject: 'Hej', preheader: null, body: 'Treść' }, { ...BRAND, theme: THEME }, 'https://nokan.example/n/u/abc');
     assert.match(mail.html, /logo\.png/);
     assert.match(mail.html, /background:#E9EDE4/);
});

test('settings: colours are normalised to #RRGGBB', () => {
     assert.equal(optionalHexColor('1f3326', 'kolor'), '#1F3326');
     assert.equal(optionalHexColor(' #e9ede4 ', 'kolor'), '#E9EDE4');
     assert.equal(optionalHexColor('', 'kolor'), null);
     assert.throws(() => optionalHexColor('green', 'kolor'));
});
