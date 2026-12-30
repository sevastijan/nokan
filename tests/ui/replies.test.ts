/**
 * Replies tab of a mailing space (NG-113): the tab and its badge, the list,
 * one conversation with the reply shown as text, the three buttons, the hint
 * and the question about the offer campaign, and where a notification leads.
 *
 * @module tests/ui/replies
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RepliesListView, ReplyThreadView, type ReplyThreadViewProps } from '../../src/app/components/Outreach/RepliesTab';
import { consentPlan, newRepliesNote, nextWaiting, parseReplyFilter, repliesHref, splitQuoted } from '../../src/app/components/Outreach/repliesView';
import { attentionView } from '../../src/app/components/Outreach/campaignList';
import { WORKSPACE_TABS, parseWorkspaceTab, visibleWorkspaceTabs } from '../../src/app/components/Outreach/workspaceTabs';
import { appPath } from '../../src/lib/appPath';
import type { OutreachReplyItem, OutreachReplyThread } from '../../src/app/types/outreachTypes';

/** Wednesday 30.12.2026, 09:30 in Warsaw. */
const NOW = new Date('2026-12-30T08:30:00Z');
const ZONE = 'Europe/Warsaw';
const noop = () => undefined;

/**
 * @param id - Conversation id.
 * @param company - Company name.
 * @param over - Fields to override.
 * @returns List entry.
 */
function item(id: string, company: string, over: Partial<OutreachReplyItem> = {}): OutreachReplyItem {
     return { id, company, contact: 'Anna Wrona', email: 'biuro@klimapoludnie.example', snippet: 'tak, proszę przesłać', received_at: '2026-12-30T08:12:00.000Z', handled_at: null, outcome: null, sequence: { id: 'seq1', name: 'Firmy HVAC' }, ...over };
}

const ITEMS = [item('e1', 'Klima Południe'), item('e2', 'Wentylux', { snippet: 'A ile to kosztuje?', received_at: '2026-12-30T07:47:00.000Z' }), item('e3', 'AirDom Tarnów', { received_at: '2026-12-29T07:20:00.000Z' })];

/**
 * @param over - Fields to override.
 * @returns Conversation from the mock-up.
 */
function thread(over: Partial<OutreachReplyThread> = {}): OutreachReplyThread {
     return {
          ...ITEMS[0],
          messages: [
               { id: 'm1', direction: 'out', subject: 'Wycena multisplita', body: 'Dzień dobry,\nczy możemy przesłać ofertę?', at: '2026-12-30T07:14:00.000Z', step: 1 },
               { id: 'm2', direction: 'in', subject: 'Re: Wycena multisplita', body: 'Dzień dobry, tak, proszę przesłać.', at: '2026-12-30T08:12:00.000Z', step: null },
          ],
          gmail_url: 'https://mail.google.com/mail/?authuser=kontakt%40frostbase.pl#all/18c2f0a1b2c3d4e5',
          company_id: 'c1',
          about: 'Montują klimatyzację w domach i biurach',
          consent: 'asked',
          blocked: false,
          offers: [{ id: 'o1', name: 'Oferta po zgodzie', status: 'draft' }],
          ...over,
     };
}

/**
 * @param over - Props to override.
 * @returns Static markup of one conversation.
 */
function renderThread(over: Partial<ReplyThreadViewProps> = {}): string {
     return renderToStaticMarkup(createElement(ReplyThreadView, { thread: thread(), workspaceId: 'ws1', backHref: '/outreach/ws1?tab=replies', canHandle: true, busy: false, offerId: 'o1', position: 1, total: 3, now: NOW, timeZone: ZONE, onOfferChange: noop, onConsent: noop, onQuestion: noop, onRefusal: noop, ...over }));
}

/**
 * @param html - Markup.
 * @returns Its text with tags removed.
 */
function textOf(html: string): string {
     return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

test('replies tab: second tab of a space for every role, with its address', () => {
     assert.deepEqual(WORKSPACE_TABS.map((t) => t.id).slice(0, 2), ['sequences', 'replies']);
     assert.equal(WORKSPACE_TABS.find((t) => t.id === 'replies')?.label, 'Odpowiedzi');
     assert.ok(visibleWorkspaceTabs('viewer').some((t) => t.id === 'replies'));
     assert.equal(parseWorkspaceTab('replies').tab, 'replies');
     assert.equal(repliesHref('ws1'), '/outreach/ws1?tab=replies');
     assert.equal(repliesHref('ws1', { filter: 'all', reply: 'e1' }), '/outreach/ws1?tab=replies&filter=all&reply=e1');
     assert.equal(parseReplyFilter('all'), 'all');
     assert.equal(parseReplyFilter('cokolwiek'), 'open');
     assert.deepEqual([1, 3, 5, 22].map(newRepliesNote), ['1 nowa', '3 nowe', '5 nowych', '22 nowe']);
     assert.equal(newRepliesNote(0), undefined);
});

test('replies tab: "Czeka na Ciebie" opens the replies tab', () => {
     const view = attentionView({ kind: 'replies', count: 3 }, 'ws1');
     assert.equal(view.text, '3 odpowiedzi do obsłużenia');
     assert.equal(view.href, '/outreach/ws1?tab=replies');
});

test('replies list: both filters with counts, companies as links, the open one marked', () => {
     const html = renderToStaticMarkup(createElement(RepliesListView, { workspaceId: 'ws1', items: ITEMS, counts: { open: 3, all: 6 }, filter: 'open', selectedId: 'e2', now: NOW, timeZone: ZONE }));
     assert.match(html, /<a aria-current="true"[^>]*href="\/outreach\/ws1\?tab=replies"[^>]*>Do obsłużenia<span[^>]*>3<\/span>/);
     assert.match(html, /href="\/outreach\/ws1\?tab=replies&amp;filter=all"[^>]*>Wszystkie<span[^>]*>6<\/span>/);
     const links = [...html.matchAll(/href="(\/outreach\/ws1\?tab=replies&amp;reply=[^"]+)"/g)].map((m) => m[1]);
     assert.deepEqual(links, ['e1', 'e2', 'e3'].map((id) => `/outreach/ws1?tab=replies&amp;reply=${id}`));
     assert.equal(html.match(/aria-current="page"/g)?.length, 1);
     assert.match(html, /Klima Południe[\s\S]*dziś 9:12[\s\S]*tak, proszę przesłać/);
     assert.match(html, /AirDom Tarnów[\s\S]*wczoraj 8:20/);
});

test('replies list: handled conversations show what was decided; empty lists say so', () => {
     const handled = [item('e4', 'Zimny Dom', { handled_at: '2026-12-29T10:00:00.000Z', outcome: 'refusal' }), item('e5', 'Białka Air', { handled_at: '2026-12-29T10:00:00.000Z', outcome: 'consent' })];
     const html = renderToStaticMarkup(createElement(RepliesListView, { workspaceId: 'ws1', items: handled, counts: { open: 0, all: 2 }, filter: 'all', selectedId: null, now: NOW, timeZone: ZONE }));
     assert.match(html, /Zimny Dom[\s\S]*odmowa[\s\S]*Białka Air[\s\S]*zgoda/);
     assert.match(html, /href="\/outreach\/ws1\?tab=replies&amp;filter=all&amp;reply=e4"/);
     const empty = renderToStaticMarkup(createElement(RepliesListView, { workspaceId: 'ws1', items: [], counts: { open: 0, all: 2 }, filter: 'open', selectedId: null, now: NOW, timeZone: ZONE }));
     assert.match(empty, /Wszystko obsłużone/);
     const none = renderToStaticMarkup(createElement(RepliesListView, { workspaceId: 'ws1', items: [], counts: { open: 0, all: 0 }, filter: 'all', selectedId: null, now: NOW, timeZone: ZONE }));
     assert.match(none, /Nikt jeszcze nie odpisał/);
});

test('conversation: the sent mail, the reply, the Gmail link and the three buttons', () => {
     const html = renderThread();
     const text = textOf(html);
     assert.match(text, /Klima Południe/);
     assert.match(text, /Anna Wrona, biuro@klimapoludnie\.example/);
     assert.match(text, /Odpowiedź 1 z 3/);
     assert.match(text, /Mail 1: Wycena multisplita/);
     assert.match(text, /Wysłany w środę 30 grudnia o 8:14/);
     assert.match(text, /dziś 9:12/);
     assert.match(text, /Dzień dobry, tak, proszę przesłać\./);
     assert.match(html, /<a[^>]*href="https:\/\/mail\.google\.com\/mail\/\?authuser=kontakt%40frostbase\.pl#all\/18c2f0a1b2c3d4e5"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>[\s\S]*?Otwórz w Gmailu/);
     assert.match(text, /Co odpisali\?/);
     const buttons = [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => textOf(m[1]).trim());
     assert.deepEqual(buttons, ['Zgoda, dodaj do oferty', 'Pytanie, odpiszę sam', 'Odmowa, nie pisz więcej']);
     assert.match(text, /Zapisze zgodę z datą i doda firmę do kampanii „Oferta po zgodzie”\./);
     assert.match(text, /Otworzy wątek w Gmailu i zdejmie firmę z listy\./);
     assert.match(text, /Adres trafi na listę blokad\./);
     assert.match(text, /O firmie[\s\S]*Montują klimatyzację w domach i biurach/);
});

test('conversation: a reply with HTML tags is shown as text', () => {
     const body = 'Tak <b>proszę</b> <script>alert("x")</script><img src=x onerror=alert(1)> <a href="https://zly.example">kliknij</a>';
     const html = renderThread({ thread: thread({ messages: [{ id: 'm2', direction: 'in', subject: '<i>Re</i>', body, at: '2026-12-30T08:12:00.000Z', step: null }] }) });
     assert.doesNotMatch(html, /<script|<img|<b>|<i>|href="https:\/\/zly\.example"/);
     assert.match(html, /Tak &lt;b&gt;proszę&lt;\/b&gt; &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('conversation: a Gmail address that is not Gmail gives no link', () => {
     for (const gmail_url of [null, 'javascript:alert(1)', 'https://zly.example/mail']) {
          const html = renderThread({ thread: thread({ gmail_url }) });
          assert.doesNotMatch(html, /Otwórz w Gmailu/);
          assert.match(textOf(html), /Zdejmie firmę z listy\. Odpisz ze swojej skrzynki\./);
     }
});

test('conversation: without an offer campaign the consent button proposes a draft; a running one asks first', () => {
     assert.match(textOf(renderThread({ thread: thread({ offers: [] }), offerId: null })), /Zapisze zgodę z datą\. Nie ma jeszcze kampanii z ofertą, więc zaproponuje utworzenie jej szkicu\./);
     assert.deepEqual(consentPlan([], null), { kind: 'create' });
     assert.deepEqual(consentPlan([{ id: 'o1', name: 'Oferta', status: 'draft' }], 'o1'), { kind: 'add', offer: { id: 'o1', name: 'Oferta', status: 'draft' }, confirm: false });
     assert.deepEqual(consentPlan([{ id: 'o1', name: 'Oferta', status: 'paused' }], null), { kind: 'add', offer: { id: 'o1', name: 'Oferta', status: 'paused' }, confirm: false });
     const running = { id: 'o2', name: 'Oferta wysyła', status: 'active' as const };
     assert.deepEqual(consentPlan([{ id: 'o1', name: 'Oferta', status: 'draft' }, running], 'o2'), { kind: 'add', offer: running, confirm: true });
     assert.match(textOf(renderThread({ thread: thread({ offers: [running] }), offerId: 'o2' })), /Ta kampania już wysyła, więc przed dodaniem zapyta o potwierdzenie\./);

     // Several offer campaigns: the person picks one
     const html = renderThread({ thread: thread({ offers: [{ id: 'o1', name: 'Oferta po zgodzie', status: 'draft' }, running] }), offerId: 'o2' });
     assert.match(html, /<select[^>]*aria-label="Kampania z ofertą"[\s\S]*<option value="o1">Oferta po zgodzie \(szkic\)<\/option><option value="o2" selected="">Oferta wysyła \(wysyła\)<\/option>/);
});

test('conversation: handled, blocked and read-only states leave no way to click twice', () => {
     const handled = renderThread({ thread: thread({ handled_at: '2026-12-30T08:20:00.000Z', outcome: 'consent', consent: 'granted' }) });
     assert.doesNotMatch(handled, /<button/);
     assert.match(textOf(handled), /Obsłużone: zgoda, dziś 9:20/);

     const viewer = renderThread({ canHandle: false });
     assert.doesNotMatch(viewer, /<button/);
     assert.match(textOf(viewer), /Twoja rola pozwala tylko czytać odpowiedzi\./);

     const blocked = renderThread({ thread: thread({ blocked: true, consent: 'refused' }) });
     assert.match(blocked, /<button[^>]*disabled=""[^>]*>[\s\S]*?Zgoda, dodaj do oferty/);
     assert.match(textOf(blocked), /Ten adres jest na liście blokad, więc nie dostanie oferty\./);

     const busy = renderThread({ busy: true });
     assert.equal(busy.match(/<button[^>]*disabled=""/g)?.length, 3);
});

test('conversation: the quoted original is folded away from the reply', () => {
     const reply = 'Tak, proszę przesłać.\n\nW dniu śr., 30 gru 2026 o 08:14 Seb <kontakt@frostbase.pl> napisał(a):\n> Dzień dobry,\n> czy możemy przesłać ofertę?';
     assert.deepEqual(splitQuoted(reply), { reply: 'Tak, proszę przesłać.', quoted: 'W dniu śr., 30 gru 2026 o 08:14 Seb <kontakt@frostbase.pl> napisał(a):\n> Dzień dobry,\n> czy możemy przesłać ofertę?' });
     assert.deepEqual(splitQuoted('Tak.\n\nOn Wed, Dec 30, 2026 at 8:14 AM Seb <a@b.pl> wrote:\n> x'), { reply: 'Tak.', quoted: 'On Wed, Dec 30, 2026 at 8:14 AM Seb <a@b.pl> wrote:\n> x' });
     assert.deepEqual(splitQuoted('Tak.\n> cytat\n> dalej'), { reply: 'Tak.', quoted: '> cytat\n> dalej' });
     assert.deepEqual(splitQuoted('Tak, można wysłać.'), { reply: 'Tak, można wysłać.', quoted: null });
     // A reply that is only a quote stays visible
     assert.deepEqual(splitQuoted('> sam cytat'), { reply: '> sam cytat', quoted: null });
     const html = renderThread({ thread: thread({ messages: [{ id: 'm2', direction: 'in', subject: null, body: reply, at: '2026-12-30T08:12:00.000Z', step: null }] }) });
     assert.match(html, /<details[^>]*><summary[^>]*>Pokaż cytowaną wiadomość<\/summary>/);
});

test('after a decision the next waiting conversation opens', () => {
     assert.equal(nextWaiting(ITEMS, 'e1'), 'e2');
     assert.equal(nextWaiting(ITEMS, 'e3'), 'e1');
     assert.equal(nextWaiting([ITEMS[0]], 'e1'), null);
     assert.equal(nextWaiting([ITEMS[0], item('e9', 'X', { handled_at: '2026-12-30T08:20:00.000Z', outcome: 'question' })], 'e1'), null);
});

test('notification link: only a path inside the app is followed', () => {
     assert.equal(appPath('/outreach/ws1?tab=replies&reply=e1'), '/outreach/ws1?tab=replies&reply=e1');
     for (const bad of [null, undefined, '', 'https://zly.example', '//zly.example', '/\\zly.example', 'javascript:alert(1)', 'outreach/ws1']) assert.equal(appPath(bad), null);
});
