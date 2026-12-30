/**
 * Text of an incoming Gmail message (NG-113): the plain part wins, HTML loses
 * its markup, attachments are ignored, Polish letters survive.
 *
 * @module tests/outreach/gmail-body
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BODY_CHARS, gmailText, htmlToText, tidyText, type GmailPart } from '../../src/server/outreach/drivers/gmailBody';

/**
 * @param mimeType - Type of the part.
 * @param text - Its content.
 * @param extra - Other fields.
 * @returns A leaf part with the content encoded like the Gmail API does.
 */
function leaf(mimeType: string, text: string | Buffer, extra: Partial<GmailPart> = {}): GmailPart {
     return { mimeType, body: { data: Buffer.from(text).toString('base64url') }, ...extra };
}

test('gmail body: the plain part of a nested message is the text, with Polish letters', () => {
     const payload: GmailPart = {
          mimeType: 'multipart/mixed',
          parts: [
               { mimeType: 'multipart/alternative', parts: [leaf('text/plain', 'Dzień dobry,\r\ntak, proszę przesłać ofertę.   \r\n\r\n\r\n\r\nŻaneta'), leaf('text/html', '<p>Dzień dobry</p>')] },
               leaf('text/plain', 'zawartość załącznika', { filename: 'notatka.txt' }),
          ],
     };
     assert.equal(gmailText(payload), 'Dzień dobry,\ntak, proszę przesłać ofertę.\n\nŻaneta');
});

test('gmail body: an HTML-only message comes out as text without markup or scripts', () => {
     const html = '<html><head><style>p{color:red}</style></head><body><p>Tak &amp; proszę<br>o <b>ofertę</b></p><script>alert(1)</script><div>Anna&nbsp;Wrona &lt;anna@sala.pl&gt;</div></body></html>';
     const text = gmailText({ mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } });
     assert.equal(text, 'Tak & proszę\no ofertę\nAnna Wrona <anna@sala.pl>');
     assert.equal(htmlToText('a<img src=x onerror=alert(1)>b'), 'ab');
});

test('gmail body: the charset of the part is honoured, long text is cut, an empty message gives null', () => {
     const latin2 = leaf('text/plain', Buffer.from([0xbf, 0xf3, 0xb3, 0xe6]), { headers: [{ name: 'Content-Type', value: 'text/plain; charset="ISO-8859-2"' }] });
     assert.equal(gmailText(latin2), 'żółć');
     assert.equal(gmailText(leaf('text/plain', 'x'.repeat(MAX_BODY_CHARS + 50)))?.length, MAX_BODY_CHARS);
     assert.equal(gmailText({ mimeType: 'multipart/mixed', parts: [leaf('application/pdf', 'pdf', { filename: 'oferta.pdf' })] }), null);
     assert.equal(gmailText(undefined), null);
});

test('gmail body: an entity outside Unicode stays as written instead of breaking the read', () => {
     assert.equal(htmlToText('a&#1114112;b&#99999999;c&#55357;d&#261;e'), 'a&#1114112;b&#99999999;c&#55357;dąe');
     assert.equal(gmailText(leaf('text/html', '<p>Tak &#1114112; proszę</p>')), 'Tak &#1114112; proszę');
});

test('gmail body: NUL characters never reach the stored text', () => {
     assert.equal(gmailText(leaf('text/html', '<p>Tak&#0;, proszę</p>')), 'Tak&#0;, proszę');
     assert.equal(gmailText(leaf('text/plain', 'Tak\u0000, proszę')), 'Tak, proszę');
     assert.equal(tidyText('a\u0000b'), 'ab');
});

test('gmail body: hostile markup of any size is read in linear time', () => {
     const started = Date.now();
     for (const html of ['<'.repeat(2_000_000), '<script '.repeat(300_000), '<script>x</script'.repeat(200_000), `<a ${'x'.repeat(1_000_000)}`]) {
          const text = gmailText(leaf('text/html', html));
          assert.ok(text === null || text.length <= MAX_BODY_CHARS);
     }
     // Long runs of blanks that never reach a line end, in both kinds of part
     for (const blanks of [' '.repeat(2_000_000), ' \t'.repeat(500_000) + 'x', ('x' + ' '.repeat(999)).repeat(2_000)]) {
          for (const type of ['text/plain', 'text/html']) {
               const text = gmailText(leaf(type, blanks));
               assert.ok(text === null || text.length <= MAX_BODY_CHARS);
          }
     }
     // The quadratic versions of these inputs took 6 to 36 seconds
     assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
});

test('gmail body: a payload that cannot be read gives null, so the snippet is used', () => {
     const broken = { mimeType: 'text/plain', body: { data: 'YQ' }, get headers(): never { throw new Error('boom'); } } as unknown as GmailPart;
     assert.equal(gmailText(broken), null);
});

test('gmail body: only the named elements go; trailing blanks are cut per line', () => {
     assert.equal(htmlToText('<head><title>x</title></head><header>Nagłówek</header><styled-box>Treść</styled-box><style>p{}</style>'), 'NagłówekTreść');
     assert.equal(tidyText('a \t\r\nb  \n\n\n\nc \t'), 'a\nb\n\nc');
});
