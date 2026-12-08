/**
 * Markdown of newsletter issues (NG-95): formatting, links, escaping.
 *
 * @module tests/outreach/newsletter-markdown
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdownToHtml, markdownToText } from '../../src/server/newsletter/markdown';

test('markdown: headings, paragraphs, lists, bold, links', () => {
     const html = markdownToHtml('# Witaj\n\nPierwsza linia\ndruga **ważna** i *lekka*.\n\n- jeden\n- dwa [demo](https://heywesele.pl/demo)\n\n1. a\n2. b\n\nWięcej: https://heywesele.pl/blog.');
     assert.match(html, /<h1 style="[^"]+">Witaj<\/h1>/);
     assert.match(html, /<p style="[^"]+">Pierwsza linia<br>druga <strong>ważna<\/strong> i <em>lekka<\/em>\.<\/p>/);
     assert.match(html, /<ul[^>]*><li[^>]*>jeden<\/li><li[^>]*>dwa <a href="https:\/\/heywesele\.pl\/demo"[^>]*>demo<\/a><\/li><\/ul>/);
     assert.match(html, /<ol[^>]*><li[^>]*>a<\/li><li[^>]*>b<\/li><\/ol>/);
     assert.match(html, /<a href="https:\/\/heywesele\.pl\/blog"[^>]*>https:\/\/heywesele\.pl\/blog<\/a>\./);
});

test('markdown: raw HTML and javascript links are not passed through', () => {
     const html = markdownToHtml('<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror=1>');
     assert.doesNotMatch(html, /<script|<img|href="javascript/);
     assert.match(html, /&lt;script&gt;/);
});

test('markdown: text part writes links out', () => {
     assert.equal(markdownToText('## Hej\n\nZobacz **to**: [demo](https://x.pl/d)'), 'Hej\n\nZobacz to: demo (https://x.pl/d)');
});
