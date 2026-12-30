/**
 * Newsletter issue templates (NG-114): four layouts with a shared interface,
 * each with a text part, the legal footer and the unsubscribe link; unsafe
 * field values never reach the markup, and an issue without a template keeps
 * the HTML it had before templates existed.
 *
 * @module tests/outreach/newsletter-templates
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderIssue } from '../../src/server/newsletter/issues';
import { ISSUE_TEMPLATES, readIssueContent, type IssueTemplate } from '../../src/server/newsletter/templates';
import type { NewsletterIssueContent, NewsletterTemplateId } from '../../src/app/types/newsletterTypes';

const IDS: NewsletterTemplateId[] = ['feature', 'deadline', 'reminder', 'presentation'];
const UNSUBSCRIBE = 'https://nokan.example/n/u/token-123';
const CTA = 'https://example.com/cta?a=1&b=2';
const BRAND = { listName: 'Lista testowa', legalFooter: 'Przykład Sp. z o.o., ul. Testowa 1, 00-001 Miasto', privacyUrl: 'https://example.com/prywatnosc' };
const THEME = { logoUrl: 'https://example.com/logo.png', color: '#3D6BFF', background: '#F4F4F5' };

const CONTENT: NewsletterIssueContent = {
     heading: 'Nagłówek wydania',
     kicker: 'Nadtytuł wydania',
     image: { url: 'https://example.com/img/zrzut.png', alt: 'Opis zdjęcia' },
     rows: [
          { title: 'Pierwszy wiersz', note: 'Dopisek pierwszego', aside: 'wartość A' },
          { title: 'Drugi wiersz', note: 'Dopisek drugiego', aside: 'wartość B', alert: true },
          { title: 'Trzeci wiersz' },
     ],
     closing: 'Akapit **po liście** z [linkiem](https://example.com/wiecej).',
     button: { label: 'Zobacz więcej', url: CTA },
     signature: { name: 'Osoba Podpisana', role: 'Rola w firmie' },
};
const ISSUE = { subject: 'Temat', preheader: 'Zapowiedź', body: 'Akapit wstępu.\n\nDrugi akapit z **pogrubieniem**.' };

/**
 * @param template - Template id.
 * @param content - Fields of the issue.
 * @param theme - Look of the list; null for a list without settings.
 * @returns Rendered mail.
 */
function render(template: string | null, content: unknown = CONTENT, theme: typeof THEME | null = THEME) {
     return renderIssue({ ...ISSUE, template, content }, { ...BRAND, theme: theme ?? undefined }, UNSUBSCRIBE);
}

/**
 * WCAG relative luminance, computed here on purpose so the test does not reuse
 * the code it checks.
 *
 * @param hex - "#RRGGBB".
 * @returns Luminance 0..1.
 */
function luminance(hex: string): number {
     const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
     return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param a - "#RRGGBB".
 * @param b - "#RRGGBB".
 * @returns WCAG contrast ratio.
 */
function contrast(a: string, b: string): number {
     const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
     return (hi + 0.05) / (lo + 0.05);
}

test('templates: the registry holds the four layouts', () => {
     assert.deepEqual(Object.keys(ISSUE_TEMPLATES).sort(), [...IDS].sort());
     for (const id of IDS) assert.ok(ISSUE_TEMPLATES[id].label.length > 0);
});

for (const id of IDS) {
     test(`templates: ${id} has heading, button link, unsubscribe link and footer in HTML and text`, () => {
          const mail = render(id);
          assert.equal(mail.subject, 'Temat');
          assert.ok(mail.html.includes('Nagłówek wydania'), 'heading in html');
          assert.ok(mail.html.includes('href="https://example.com/cta?a=1&amp;b=2"'), 'button link in html');
          assert.ok(mail.html.includes('Zobacz więcej'));
          assert.ok(mail.html.includes(`href="${UNSUBSCRIBE}"`), 'unsubscribe link in html');
          assert.ok(mail.html.includes('href="https://example.com/prywatnosc"'));
          assert.ok(mail.html.includes('Przykład Sp. z o.o., ul. Testowa 1, 00-001 Miasto'), 'legal footer in html');
          assert.ok(mail.html.includes('Akapit wstępu.'));
          assert.ok(mail.html.includes('<strong>pogrubieniem</strong>'), 'body stays Markdown');
          assert.ok(mail.html.includes('Pierwszy wiersz') && mail.html.includes('Trzeci wiersz'), 'rows in html');
          assert.ok(mail.html.includes('Zapowiedź'), 'preheader');

          assert.ok(mail.text.includes('Nagłówek wydania'), 'heading in text');
          assert.ok(mail.text.includes(CTA), 'button link in text');
          assert.ok(mail.text.includes('Zobacz więcej'));
          assert.ok(mail.text.includes(UNSUBSCRIBE), 'unsubscribe link in text');
          assert.ok(mail.text.includes('Przykład Sp. z o.o., ul. Testowa 1, 00-001 Miasto'), 'legal footer in text');
          assert.ok(mail.text.includes('Akapit wstępu.'));
          assert.ok(mail.text.includes('Pierwszy wiersz') && mail.text.includes('Dopisek pierwszego'), 'rows in text');
          assert.ok(mail.text.includes('Akapit po liście z linkiem (https://example.com/wiecej).'), 'closing in text with the link written out');
          assert.doesNotMatch(mail.text, /<[a-z/]/i, 'no markup in text');
     });

     test(`templates: ${id} is mail-client HTML under 100 KB`, () => {
          const { html } = render(id);
          assert.ok(Buffer.byteLength(html, 'utf8') < 100 * 1024, `size ${Buffer.byteLength(html, 'utf8')}`);
          assert.ok(html.startsWith('<!DOCTYPE html>'));
          assert.match(html, /<table role="presentation"/);
          assert.match(html, /max-width:600px/);
          assert.match(html, /Arial,sans-serif/);
          assert.doesNotMatch(html, /<svg|@font-face|fonts\.googleapis|<script|<link/i);
          assert.doesNotMatch(html, /display:\s*(flex|grid)/);
     });

     test(`templates: ${id} keeps < > " and javascript: out of the markup`, () => {
          const evil = '<script>alert(1)</script>"><img src=x onerror=alert(2)>';
          const mail = render(id, {
               heading: evil,
               kicker: evil,
               image: { url: 'javascript:alert(3)', alt: evil },
               rows: [{ title: evil, note: evil, aside: evil }],
               closing: `${evil} [klik](javascript:alert(4))`,
               button: { label: evil, url: 'javascript:alert(5)' },
               signature: { name: evil, role: evil },
          });
          assert.doesNotMatch(mail.html, /<script|<img src=x|onerror=alert\(2\)>/i);
          assert.doesNotMatch(mail.html, /(href|src)\s*=\s*["']?\s*javascript:/i);
          assert.ok(mail.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;&quot;&gt;'), 'text is shown escaped');
          assert.ok(!mail.html.includes('alert(5)'), 'button with an unsafe address is dropped');
          assert.ok(!mail.html.includes('alert(3)'), 'image with an unsafe address is dropped');

          const quoted = render(id, { ...CONTENT, image: { url: 'https://example.com/a.png" onload="x', alt: 'a' }, button: { label: 'b', url: 'https://example.com/" onclick="x' } });
          assert.doesNotMatch(quoted.html, /onload="x|onclick="x/);
     });
}

test('templates: a missing image leaves no tag and no empty block', () => {
     for (const id of ['feature', 'presentation'] as const) {
          const withImage = render(id, CONTENT, null);
          assert.ok(withImage.html.includes('<img src="https://example.com/img/zrzut.png" alt="Opis zdjęcia"'), `${id} shows the image`);
          const { image: _image, ...rest } = CONTENT;
          const without = render(id, rest, null);
          assert.doesNotMatch(without.html, /<img/);
          // The only difference is the image row itself
          const imageRow = /<tr><td[^>]*>\s*<img [^>]+>\s*<\/td><\/tr>/.exec(withImage.html);
          assert.ok(imageRow, 'image sits in its own row');
          assert.equal(withImage.html.replace(imageRow[0], ''), without.html);
     }
});

test('templates: empty optional fields leave no empty elements', () => {
     for (const id of IDS) {
          const { html, text } = render(id, {}, null);
          assert.doesNotMatch(html, /<img|<h1|<a [^>]*border-radius:999px/);
          assert.doesNotMatch(html, /<td[^>]*>\s*<\/td>/, 'no empty cells');
          assert.ok(html.includes('Akapit wstępu.'));
          assert.ok(html.includes(UNSUBSCRIBE) && text.includes(UNSUBSCRIBE));
     }
});

test('templates: text on the accent colour keeps 4.5:1 contrast for any list colour', () => {
     for (const color of ['#3D6BFF', '#FF5A1F', '#1F3326', '#FFFFFF', '#000000', '#777777', '#00D38D', '#FFD400']) {
          for (const id of ['feature', 'deadline'] as const) {
               const { html } = render(id, CONTENT, { ...THEME, color });
               const band = new RegExp(`background:${color};[^"]*"[^>]*>.*?<h1[^>]*style="[^"]*color:(#[0-9a-fA-F]{6})`, 's').exec(html);
               assert.ok(band, `${id} ${color}: heading sits on the accent colour`);
               assert.ok(contrast(color, band[1]) >= 4.5, `${id} ${color} with ${band[1]}: ${contrast(color, band[1]).toFixed(2)}`);
          }
     }
});

test('templates: logo and background come from the list settings', () => {
     const { html } = render('reminder');
     assert.ok(html.includes('<img src="https://example.com/logo.png" alt=""'), 'logo is decorative: the list name stands next to it');
     assert.ok(html.includes('>Lista testowa</td>'));
     assert.ok(html.includes('background:#F4F4F5'));
     const dark = render('reminder', CONTENT, { ...THEME, background: '#101010' });
     const footerColor = /padding:18px 8px 0;[^"]*color:(#[0-9a-fA-F]{6})/.exec(dark.html);
     assert.ok(footerColor && contrast('#101010', footerColor[1]) >= 4.5, 'footer stays readable on a dark page background');
     const neutral = render('reminder', CONTENT, null);
     assert.doesNotMatch(neutral.html, /logo\.png/);
});

test('templates: an issue without a template renders exactly as before', () => {
     const golden = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
     const issue = { subject: 'Wydanie testowe', preheader: 'Zapowiedź', body: '# Tytuł\n\nAkapit z **pogrubieniem** i [linkiem](https://example.com/a?b=1&c=2).\n\n- jeden\n- dwa <b>' };
     const brand = { listName: 'Lista "A" & B', legalFooter: 'Firma Sp. z o.o.', privacyUrl: 'https://example.com/prywatnosc', theme: { logoUrl: 'https://example.com/logo.png', color: '#1F3326', background: '#E9EDE4' } };
     for (const extra of [{}, { template: null, content: null }, { template: null, content: CONTENT }, { template: 'no-such-template', content: CONTENT }]) {
          const mail = renderIssue({ ...issue, ...extra }, brand, 'https://nokan.example/n/u/abc');
          assert.equal(mail.html, golden('newsletter-legacy-issue.html'));
          assert.equal(mail.text, golden('newsletter-legacy-issue.txt'));
     }
});

test('templates: a fifth template needs only a registry entry', () => {
     const registry = ISSUE_TEMPLATES as Record<string, IssueTemplate>;
     registry.fifth = { label: 'Piąty', render: ({ content }) => ({ html: `<p>${content.heading ?? ''}</p>`, text: `fifth ${content.heading ?? ''}` }) };
     try {
          const mail = render('fifth');
          assert.equal(mail.html, '<p>Nagłówek wydania</p>');
          assert.equal(mail.text, 'fifth Nagłówek wydania');
     } finally {
          delete registry.fifth;
     }
});

test('content: valid fields are trimmed and kept', () => {
     const { content, problems } = readIssueContent({ ...CONTENT, heading: '  Nagłówek  ', unknown: 'x' });
     assert.deepEqual(problems, []);
     assert.equal(content.heading, 'Nagłówek');
     assert.equal(content.rows?.length, 3);
     assert.equal(content.rows?.[1].alert, true);
     assert.ok(!('unknown' in content));
     assert.deepEqual(readIssueContent(null), { content: {}, problems: [] });
     assert.deepEqual(readIssueContent('tekst').content, {});
});

test('content: unsafe or incomplete fields are reported and dropped', () => {
     const bad = (raw: unknown) => readIssueContent(raw);
     for (const image of [{ url: 'http://example.com/a.png', alt: 'a' }, { url: 'https://example.com/a.svg', alt: 'a' }, { url: 'https://example.com/a.png', alt: ' ' }, { url: 'javascript:alert(1)', alt: 'a' }, { url: 'https://example.com/a.png"x', alt: 'a' }]) {
          const r = bad({ image });
          assert.equal(r.problems.length, 1, JSON.stringify(image));
          assert.equal(r.content.image, undefined);
     }
     assert.deepEqual(bad({ image: { url: 'https://example.com/a.JPG?w=600', alt: 'a' } }).problems, []);
     for (const button of [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'x', url: 'http://example.com' }, { label: '', url: 'https://example.com' }, { label: 'x', url: 'https://exa mple.com' }, { label: 'x', url: 'https://bank.pl@example.com/a' }]) {
          const r = bad({ button });
          assert.equal(r.problems.length, 1, JSON.stringify(button));
          assert.equal(r.content.button, undefined);
     }
     assert.equal(bad({ rows: Array.from({ length: 13 }, (_, i) => ({ title: `w${i}` })) }).problems.length, 1);
     assert.equal(bad({ rows: [{ title: '' }] }).problems.length, 1);
     assert.equal(bad({ rows: 'x' }).problems.length, 1);
     assert.equal(bad({ heading: 'a'.repeat(201) }).problems.length, 1);
});
