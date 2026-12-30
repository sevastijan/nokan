/**
 * Results tab of a campaign and the start page of a space (NG-112): the
 * sentence before the start, the bar and its groups, "Czeka na Ciebie" that
 * disappears without matters, the campaign table with filters, and the space
 * tabs with the old member and history links.
 *
 * @module tests/ui/campaign-results
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResultsTabView } from '../../src/app/components/Outreach/ResultsTab';
import { AttentionSection, CampaignsTable } from '../../src/app/components/Outreach/CampaignsOverview';
import { barSegments, formatEndDay, formatWhen } from '../../src/app/components/Outreach/resultsView';
import { attentionView, campaignFilterCounts, campaignListState, filterCampaigns } from '../../src/app/components/Outreach/campaignList';
import { SETTINGS_SECTIONS, WORKSPACE_TABS, parseWorkspaceTab, visibleWorkspaceTabs } from '../../src/app/components/Outreach/workspaceTabs';
import type { OutreachCampaignResults, OutreachSequenceResults, OutreachSequenceSummary } from '../../src/app/types/outreachTypes';

/** Wednesday 30.12.2026, 09:30 in Warsaw. */
const NOW = new Date('2026-12-30T08:30:00Z');
const ZONE = 'Europe/Warsaw';

/**
 * @param over - Fields to override.
 * @returns Numbers of the campaign from the mock-up: 43 of 81 sent.
 */
function numbers(over: Partial<OutreachCampaignResults> = {}): OutreachCampaignResults {
     return { total: 81, sent: 43, replies: 6, waiting: 38, groups: { consent: 2, reply: 3, blocked: 4, sent: 34, queued: 38 }, next_send_at: '2026-12-30T08:41:00.000Z', last_date: '2027-01-07', ...over };
}

const RESULTS: OutreachSequenceResults = {
     results: numbers(),
     events: [
          { enrollment_id: 'e1', company: 'Klima Południe', kind: 'reply', snippet: 'tak, proszę przesłać', at: '2026-12-30T08:12:00.000Z' },
          { enrollment_id: 'e2', company: 'Zimny Dom', kind: 'refused', snippet: null, at: '2026-12-24T13:05:00.000Z' },
          { enrollment_id: 'e3', company: 'Eko Chłód', kind: 'bounced', snippet: 'Address not found', at: '2026-12-24T09:31:00.000Z' },
          { enrollment_id: 'e4', company: 'Białka Air', kind: 'consent', snippet: 'Tak', at: '2026-12-29T14:22:00.000Z' },
     ],
     upcoming: [
          { enrollment_id: 'e5', company: 'Termo-Instal Bochnia', at: '2026-12-30T08:41:00.000Z' },
          { enrollment_id: 'e6', company: 'Polar Klimatyzacja', at: null },
     ],
     today: { sent: 3, limit: 20 },
     senders: { addresses: ['kontakt@frostbase.pl'], start_hour: 8, end_hour: 16 },
};

/**
 * @param status - Campaign status.
 * @param data - Results from the server.
 * @returns Static markup of the results tab.
 */
function renderResults(status: 'draft' | 'active', data: OutreachSequenceResults | undefined = RESULTS): string {
     return renderToStaticMarkup(createElement(ResultsTabView, { status, data, now: NOW, timeZone: ZONE }));
}

/**
 * @param id - Campaign id.
 * @param status - Campaign status.
 * @param results - Its numbers.
 * @returns Campaign as the list gets it.
 */
function campaign(id: string, status: OutreachSequenceSummary['status'], results: OutreachCampaignResults, kind: OutreachSequenceSummary['kind'] = 'consent_request'): OutreachSequenceSummary {
     return { id, workspace_id: 'ws1', name: `Kampania ${id}`, kind, status, step_count: 1, mailbox_ids: ['m1'], enrollments: {}, results, created_at: '2026-12-01T08:00:00.000Z', updated_at: '2026-12-01T08:00:00.000Z' };
}

const EMPTY = numbers({ total: 2, sent: 0, replies: 0, waiting: 2, groups: { consent: 0, reply: 0, blocked: 0, sent: 0, queued: 2 }, next_send_at: null, last_date: null });
const DONE = numbers({ total: 2, sent: 2, replies: 1, waiting: 0, groups: { consent: 1, reply: 0, blocked: 0, sent: 1, queued: 0 }, next_send_at: null, last_date: null });
const CAMPAIGNS = [campaign('hvac', 'active', numbers()), campaign('oferta', 'draft', EMPTY, 'offer'), campaign('test', 'active', DONE), campaign('stara', 'archived', DONE)];

test('results tab: before the start it shows one sentence and no numbers', () => {
     const html = renderResults('draft', { ...RESULTS, results: EMPTY, events: [], upcoming: [], senders: null });
     assert.match(html, /Wyniki pojawią się po starcie kampanii\./);
     const text = html.replace(/<[^>]+>/g, ' ');
     assert.doesNotMatch(text, /\d/);
     assert.doesNotMatch(text, /Wysłane|Co się wydarzyło|Następne maile/);
});

test('results tab: a started campaign shows the bar, every group and the end day', () => {
     const html = renderResults('active');
     assert.match(html, /Wysłane 43 z 81/);
     assert.match(html, /Koniec w czwartek 7 stycznia/);
     for (const [count, label] of [[2, 'Zgoda'], [3, 'Odpowiedź do obsłużenia'], [4, 'Odmowa, wypis, odbicie'], [34, 'Wysłane, bez odpowiedzi'], [38, 'Czeka w kolejce']] as const) {
          assert.match(html, new RegExp(`${label}</dt><dd[^>]*>${count}</dd>`), `${label}: ${count}`);
     }
});

test('results tab: lists what happened and the next mails with their times', () => {
     const html = renderResults('active');
     assert.match(html, /Co się wydarzyło/);
     assert.match(html, /Klima Południe[\s\S]*do obsłużenia[\s\S]*dziś 9:12/);
     assert.match(html, /Zimny Dom[\s\S]*odmowa[\s\S]*zablokowany[\s\S]*czw 14:05/);
     assert.match(html, /Eko Chłód[\s\S]*odbicie/);
     assert.match(html, /Białka Air[\s\S]*zgoda[\s\S]*wczoraj 15:22/);
     assert.match(html, /Następne maile[\s\S]*dziś 3 z 20[\s\S]*9:41[\s\S]*Termo-Instal Bochnia[\s\S]*w kolejce[\s\S]*Polar Klimatyzacja/);
     assert.match(html, /Wychodzą z kontakt@frostbase\.pl w godz\. 8:00–16:00\./);
});

test('results tab: without events and upcoming mails the lists say so', () => {
     const html = renderResults('active', { ...RESULTS, events: [], upcoming: [], results: numbers({ next_send_at: null, last_date: null }) });
     assert.match(html, /Jeszcze nikt nie odpowiedział/);
     assert.match(html, /Nic nie czeka na wysyłkę/);
     assert.doesNotMatch(html, /Koniec w/);
});

test('results tab: a failed sending shows its error, a recipient without an address says so', () => {
     const html = renderResults('active', {
          ...RESULTS,
          events: [
               { enrollment_id: 'f1', company: 'Frigo Beskid', kind: 'failed', snippet: 'Skrzynka pierwszego maila została odpięta', at: '2026-12-30T08:00:00.000Z' },
               { enrollment_id: 'f2', company: 'Polar Klimatyzacja', kind: 'no_email', snippet: null, at: '2026-12-30T07:00:00.000Z' },
               { enrollment_id: 'f3', company: 'Wentylux', kind: 'unsubscribed', snippet: null, at: '2026-12-30T06:00:00.000Z' },
          ],
     });
     assert.match(html, /Frigo Beskid[\s\S]*wysyłka nie powiodła się: Skrzynka pierwszego maila została odpięta[\s\S]*błąd wysyłki/);
     assert.match(html, /Polar Klimatyzacja[\s\S]*kontakt nie ma adresu e-mail[\s\S]*bez maila/);
     assert.match(html, /Wentylux[\s\S]*wypis z listy[\s\S]*wypisany/);
     assert.doesNotMatch(html, /na liście blokad/);
});

test('bar: segments cover the mailed share and skip empty groups and the queue', () => {
     const segments = barSegments(numbers());
     assert.deepEqual(segments.map((s) => [s.group, s.count]), [['consent', 2], ['reply', 3], ['blocked', 4], ['sent', 34]]);
     assert.equal(Math.round(segments.reduce((sum, s) => sum + s.percent, 0)), Math.round((43 / 81) * 100));
     assert.deepEqual(barSegments(EMPTY), []);
     assert.deepEqual(barSegments(numbers({ total: 0 })), []);
});

test('dates: today, tomorrow, yesterday, a weekday and a date', () => {
     assert.equal(formatWhen('2026-12-30T08:12:00Z', NOW, ZONE), 'dziś 9:12');
     assert.equal(formatWhen('2026-12-31T07:00:00Z', NOW, ZONE), 'jutro 8:00');
     assert.equal(formatWhen('2026-12-29T14:22:00Z', NOW, ZONE), 'wczoraj 15:22');
     assert.equal(formatWhen('2026-12-24T13:05:00Z', NOW, ZONE), 'czw 14:05');
     assert.equal(formatWhen('2027-01-07T07:00:00Z', NOW, ZONE), '7 sty 8:00');
     assert.equal(formatWhen(null, NOW, ZONE), '');
     assert.equal(formatEndDay('2027-01-07'), 'w czwartek 7 stycznia');
     assert.equal(formatEndDay('2027-01-05'), 'we wtorek 5 stycznia');
});

test('"Czeka na Ciebie": disappears when nothing waits', () => {
     const noop = () => undefined;
     assert.equal(renderToStaticMarkup(createElement(AttentionSection, { workspaceId: 'ws1', items: [], canCreate: true, onCreateOffer: noop })), '');
});

test('"Czeka na Ciebie": every matter has its text and one button that leads to it', () => {
     const noop = () => undefined;
     const html = renderToStaticMarkup(
          createElement(AttentionSection, {
               workspaceId: 'ws1',
               items: [{ kind: 'replies', count: 3 }, { kind: 'offer', count: 2, sequence_id: 'oferta' }, { kind: 'dkim', domain: 'frostbase.pl' }],
               canCreate: true,
               onCreateOffer: noop,
          }),
     );
     assert.match(html, /Czeka na Ciebie/);
     assert.match(html, /3 odpowiedzi do obsłużenia/);
     assert.match(html, /href="\/outreach\/ws1\?tab=replies"[^>]*>Otwórz/);
     assert.match(html, /2 firmy ze zgodą czekają na ofertę/);
     assert.match(html, /href="\/outreach\/ws1\/sequences\/oferta\?tab=odbiorcy"[^>]*>Dokończ/);
     assert.match(html, /frostbase\.pl bez klucza DKIM/);
     assert.match(html, /href="\/outreach\/ws1\?tab=mailboxes"[^>]*>Popraw/);

     assert.equal(attentionView({ kind: 'replies', count: 1 }, 'ws1').text, '1 odpowiedź do obsłużenia');
     assert.equal(attentionView({ kind: 'offer', count: 5, sequence_id: null }, 'ws1').text, '5 firm ze zgodą czeka na ofertę');
     // Without a draft offer the button opens the new campaign dialog, which only senders may use
     assert.equal(attentionView({ kind: 'offer', count: 1, sequence_id: null }, 'ws1').href, null);
     const viewer = renderToStaticMarkup(createElement(AttentionSection, { workspaceId: 'ws1', items: [{ kind: 'offer', count: 1, sequence_id: null }], canCreate: false, onCreateOffer: noop }));
     assert.match(viewer, /1 firma ze zgodą czeka na ofertę/);
     assert.doesNotMatch(viewer, /<button/);
});

test('campaign table: state, sent, answers, consents and the next mail of every campaign', () => {
     assert.deepEqual(CAMPAIGNS.map(campaignListState), ['sending', 'draft', 'finished', 'archived']);
     assert.equal(campaignListState(campaign('p', 'paused', numbers())), 'paused');
     // A started campaign without recipients is not finished
     assert.equal(campaignListState(campaign('pusta', 'active', numbers({ total: 0, waiting: 0 }))), 'sending');

     const html = renderToStaticMarkup(createElement(CampaignsTable, { workspaceId: 'ws1', sequences: CAMPAIGNS, now: NOW, timeZone: ZONE }));
     assert.match(html, /Kampania hvac[\s\S]*Prośba o zgodę[\s\S]*wysyła[\s\S]*43 z 81[\s\S]*>6<[\s\S]*>2<[\s\S]*dziś 9:41/);
     assert.match(html, /Kampania oferta[\s\S]*szkic[\s\S]*0 z 2/);
     assert.match(html, /Kampania test[\s\S]*zakończona[\s\S]*2 z 2/);
     assert.match(html, /href="\/outreach\/ws1\/sequences\/hvac"/);
});

test('campaign filters: Wszystkie, Wysyła, Szkice, Zakończone with their counts', () => {
     assert.deepEqual(campaignFilterCounts(CAMPAIGNS), { all: 4, sending: 1, drafts: 1, finished: 2 });
     assert.deepEqual(filterCampaigns(CAMPAIGNS, 'finished').map((c) => c.id), ['test', 'stara']);
     assert.deepEqual(filterCampaigns([campaign('p', 'paused', numbers())], 'sending').length, 1);
});

test('space tabs: Kampanie, Odpowiedzi, Skrzynki, Newsletter, Lista blokad, Ustawienia; roles as before', () => {
     assert.deepEqual(WORKSPACE_TABS.map((t) => t.label), ['Kampanie', 'Odpowiedzi', 'Skrzynki', 'Newsletter', 'Lista blokad', 'Ustawienia']);
     assert.deepEqual(visibleWorkspaceTabs('viewer').map((t) => t.id), ['sequences', 'replies', 'mailboxes', 'newsletter']);
     assert.deepEqual(visibleWorkspaceTabs('sender').map((t) => t.id), ['sequences', 'replies', 'mailboxes', 'newsletter', 'suppressions']);
     assert.deepEqual(visibleWorkspaceTabs('admin').map((t) => t.id), ['sequences', 'replies', 'mailboxes', 'newsletter', 'suppressions', 'settings']);
     assert.deepEqual(visibleWorkspaceTabs(undefined), []);
     // Members and the change history are sections of the settings, which only admins open
     assert.deepEqual(SETTINGS_SECTIONS.map((s) => s.label), ['Przestrzeń', 'Członkowie', 'Historia zmian']);
});

test('space tabs: the old member and history links open their sections of the settings', () => {
     assert.deepEqual(parseWorkspaceTab('members'), { tab: 'settings', section: 'members' });
     assert.deepEqual(parseWorkspaceTab('log'), { tab: 'settings', section: 'log' });
     assert.deepEqual(parseWorkspaceTab('settings'), { tab: 'settings', section: 'general' });
     assert.deepEqual(parseWorkspaceTab('settings', 'log'), { tab: 'settings', section: 'log' });
     assert.deepEqual(parseWorkspaceTab('mailboxes'), { tab: 'mailboxes', section: 'general' });
     assert.deepEqual(parseWorkspaceTab(null), { tab: null, section: 'general' });
     assert.deepEqual(parseWorkspaceTab('nieznana'), { tab: null, section: 'general' });
});
