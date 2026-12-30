/**
 * Pure rules of automatic lead messages: templates, phones, SMS length, status in words.
 *
 * @module tests/ui/lead-messages
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadMessageState, renderLeadTemplate, smsParts, templateProblem, toE164, toSmsText } from '../../src/lib/leadMessages';
import { fillLeadHtml, renderLeadMail } from '../../src/server/leadAutomation/mail';
import type { LeadMessage } from '../../src/app/types/leadAutomationTypes';

const DATA = { imie: 'Jan', firma: 'Klima $& Co', mail: true, nowy: true };

test('template: fields are filled literally, sections kept or dropped', () => {
     const template = 'Cześć {{imie}} z {{firma}}. {{#mail}}Mail poszedł. {{/mail}}Konto.{{#nowy}} Zadzwonię.{{/nowy}}';
     assert.equal(renderLeadTemplate(template, DATA), 'Cześć Jan z Klima $& Co. Mail poszedł. Konto. Zadzwonię.');
     assert.equal(renderLeadTemplate(template, { ...DATA, mail: false, nowy: false }), 'Cześć Jan z Klima $& Co. Konto.');
});

test('template: unknown and unclosed tags are reported', () => {
     assert.equal(templateProblem('Cześć {{imie}}{{#nowy}} x{{/nowy}}'), null);
     assert.match(templateProblem('Cześć {{imię}}') ?? '', /\{\{imię\}\}/);
     assert.match(templateProblem('{{#mail}}bez końca') ?? '', /#mail/);
});

test('phones: Polish and foreign numbers to E.164, the rest refused', () => {
     assert.equal(toE164('+48 600 100 200'), '+48600100200');
     assert.equal(toE164('600-100-200'), '+48600100200');
     assert.equal(toE164('0048600100200'), '+48600100200');
     assert.equal(toE164('48600100200'), '+48600100200');
     assert.equal(toE164('+49 151 23456789'), '+4915123456789');
     for (const bad of ['', null, 'brak', '123', '+481']) assert.equal(toE164(bad), null);
});

test('SMS text is plain ASCII and counted in billed parts', () => {
     assert.equal(toSmsText('Zażółć gęślą jaźń – „tak”… Łódź'), 'Zazolc gesla jazn - "tak"... Lodz');
     assert.equal(smsParts('a'.repeat(160)), 1);
     assert.equal(smsParts('a'.repeat(161)), 2);
     assert.equal(smsParts('a'.repeat(306)), 2);
     assert.equal(smsParts('a'.repeat(307)), 3);
     assert.equal(smsParts(`${'a'.repeat(159)}€`), 2);
});

test('status in words', () => {
     const now = new Date('2026-12-30T12:00:00Z');
     const base: LeadMessage = { id: '1', deal_id: 'd', channel: 'mail', status: 'delivered', due_at: now.toISOString(), recipient: 'a@b.pl', subject: 's', body: 'b', reason: null, sent_at: now.toISOString(), delivered_at: now.toISOString(), opened_at: null, last_opened_at: null, open_count: 0, waiting: null };
     assert.equal(leadMessageState(base, now).label, 'Dostarczony, nieotwarty');
     assert.equal(leadMessageState({ ...base, channel: 'sms' }, now).label, 'Dostarczony');
     const opened = leadMessageState({ ...base, opened_at: now.toISOString(), open_count: 3 }, now);
     assert.equal(opened.label, 'Otwarty');
     assert.match(opened.detail, /razem 3 razy/);
     assert.deepEqual(leadMessageState({ ...base, status: 'planned', waiting: 'Brakuje klucza Resend' }, now), { label: 'Czeka', detail: 'Brakuje klucza Resend', tone: 'bad' });
     assert.equal(leadMessageState({ ...base, status: 'failed', sent_at: null, reason: 'Brak telefonu' }, now).label, 'Nie wysłano');
     assert.equal(leadMessageState({ ...base, status: 'failed', reason: 'odbity' }, now).label, 'Nie dotarł');
});

test('mail: header band, steps, one main button, footer and escaped fields', () => {
     const look = { mail_color: '#3d6bff', mail_brand: 'FrostBase', mail_logo_url: 'https://x.pl/logo.png', mail_heading: 'Od pomiaru <do> oferty', mail_image_url: 'https://x.pl/a.jpg', mail_footer: 'INTR Sp. z o.o.' };
     const body = 'Cześć\n\n1. **Klient.** Dane.\n2. **Instalacja.** Rury.\n\n[Umów się](https://x.pl/a)\n\n[Załóż konto](https://x.pl/b)\n\n---\n\nSebastian';
     const { html, text } = renderLeadMail(body, look, 'https://x.pl/l/o/1');
     assert.match(html, /Od pomiaru &lt;do&gt; oferty/);
     assert.match(html, /src="https:\/\/x\.pl\/a\.jpg"/);
     assert.match(html, />2<\/td>/);
     assert.equal(html.match(/&#8250;/g)?.length, 1);
     assert.match(html, /INTR Sp\. z o\.o\./);
     assert.match(html, /l\/o\/1/);
     assert.match(text, /Załóż konto \(https:\/\/x\.pl\/b\)/);
     assert.doesNotMatch(renderLeadMail('Cześć', { ...look, mail_heading: null, mail_image_url: null }).html, /<h1/);
});

test('mail: a ready HTML design is used as it is, with escaped fields and the pixel inside', () => {
     const look = { mail_color: null, mail_brand: 'FrostBase', mail_logo_url: null, mail_heading: null, mail_image_url: null, mail_footer: null };
     const own = fillLeadHtml('<html><body><p>{{firma}}{{#nowy}} Zadzwonię.{{/nowy}}</p></body></html>', { ...DATA, firma: '<b>A & B</b>' });
     const { html, text } = renderLeadMail('Wersja tekstowa', look, 'https://x.pl/l/o/1', own);
     assert.match(html, /^<html><body><p>&lt;b&gt;A &amp; B&lt;\/b&gt; Zadzwonię\.<\/p><img src="https:\/\/x\.pl\/l\/o\/1"[^>]*><\/body><\/html>$/);
     assert.equal(text, 'Wersja tekstowa');
     assert.equal(fillLeadHtml(null, DATA), null);
});
