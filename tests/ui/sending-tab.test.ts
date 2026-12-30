/**
 * Sending tab of a campaign (NG-111): the "Zanim ruszy" checklist, what blocks
 * the start, the confirmation before the start and the day-by-day plan.
 *
 * @module tests/ui/sending-tab
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { primaryAction, runPrimaryAction } from '../../src/app/components/Outreach/campaignTabs';
import { blockers, buildChecklist, canStart, checklistSummary, gapPreset, planHeadline, planRows, plural, startConfirmation, type ChecklistInput } from '../../src/app/components/Outreach/sendChecklist';
import { ChecklistCard, SendPlanCard } from '../../src/app/components/Outreach/SendingCards';
import { customGapError } from '../../src/app/components/Outreach/SendingTab';
import type { OutreachSendReadiness } from '../../src/app/types/outreachTypes';

const PLAN: OutreachSendReadiness['plan'] = {
     days: [
          { date: '2026-12-30', count: 20, holiday: false },
          { date: '2026-12-31', count: 20, holiday: false },
          { date: '2027-01-01', count: 0, holiday: true },
          { date: '2027-01-04', count: 20, holiday: false },
          { date: '2027-01-05', count: 20, holiday: false },
          { date: '2027-01-06', count: 0, holiday: true },
          { date: '2027-01-07', count: 1, holiday: false },
     ],
     total: 81,
     firstSendAt: '2026-12-30T07:00:00.000Z',
     lastDate: '2027-01-07',
     complete: true,
};

/**
 * Readiness of a campaign that is ready to start.
 *
 * @param over - Fields to override.
 * @returns Readiness as the server sends it.
 */
function readiness(over: Partial<OutreachSendReadiness> = {}): OutreachSendReadiness {
     return {
          recipients: { total: 81, queued: 81, blocked: 0 },
          mailboxes: { pool: 1, active: 1 },
          domains: [{ domain: 'frostbase.pl', dkim: true }],
          test_sent_at: '2026-12-29T10:00:00.000Z',
          footer: { legal_footer: true, privacy_url: true },
          timezone: 'Europe/Warsaw',
          plan: PLAN,
          ...over,
     };
}

/**
 * @param over - Fields to override.
 * @returns Checklist input of a ready campaign.
 */
function input(over: Partial<ChecklistInput> = {}): ChecklistInput {
     return { workspaceId: 'ws1', sequenceId: 'seq1', steps: 1, missing: 0, admin: true, readiness: readiness(), ...over };
}

test('checklist: a ready campaign has only done items and may start', () => {
     const items = buildChecklist(input());
     assert.deepEqual(items.map((i) => [i.id, i.state]), [['fields', 'ok'], ['dkim:frostbase.pl', 'ok'], ['test', 'ok'], ['recipients', 'ok'], ['footer', 'ok']]);
     assert.equal(canStart(items), true);
     assert.equal(checklistSummary(items), 'Wszystko gotowe');
     assert.equal(items.find((i) => i.id === 'recipients')?.title, '81 odbiorców, nikt nie jest na liście blokad');
});

test('checklist: a missing DKIM key is a warning and does not block the start', () => {
     const items = buildChecklist(input({ readiness: readiness({ domains: [{ domain: 'frostbase.pl', dkim: false }] }) }));
     const dkim = items.find((i) => i.id === 'dkim:frostbase.pl');
     assert.equal(dkim?.state, 'warning');
     assert.equal(dkim?.title, 'Domena frostbase.pl nie ma klucza DKIM');
     assert.equal(dkim?.detail, 'Maile wyjdą, ale częściej trafią do spamu.');
     assert.deepEqual(dkim?.action, { kind: 'dkim', label: 'Jak dodać', domain: 'frostbase.pl' });
     assert.equal(canStart(items), true);
     assert.equal(checklistSummary(items), '1 rzecz do sprawdzenia');
});

test('checklist: no active mailbox blocks the start, as does a campaign without a mail', () => {
     const noActive = buildChecklist(input({ readiness: readiness({ mailboxes: { pool: 1, active: 0 } }) }));
     assert.equal(noActive[0].id, 'mailbox');
     assert.equal(noActive[0].state, 'blocker');
     assert.equal(noActive[0].title, 'Żadna skrzynka z puli nie jest aktywna');
     assert.equal(canStart(noActive), false);
     const empty = buildChecklist(input({ readiness: readiness({ mailboxes: { pool: 0, active: 0 }, domains: [] }) }));
     assert.equal(empty[0].title, 'Wybierz skrzynkę, z której ma iść wysyłka');
     assert.equal(canStart(empty), false);
     const noMail = buildChecklist(input({ steps: 0 }));
     assert.deepEqual([noMail[0].id, noMail[0].state], ['mails', 'blocker']);
     assert.deepEqual(noMail[0].action, { kind: 'goto', label: 'Napisz mail', href: '/outreach/ws1/sequences/seq1?tab=maile' });
     assert.equal(canStart(noMail), false);
});

test('checklist: every open item leads to its fix', () => {
     const items = buildChecklist(
          input({ missing: 2, readiness: readiness({ test_sent_at: null, recipients: { total: 81, queued: 79, blocked: 2 }, footer: { legal_footer: false, privacy_url: true } }) }),
     );
     const byId = Object.fromEntries(items.map((i) => [i.id, i]));
     assert.equal(byId.fields.state, 'warning');
     assert.equal(byId.fields.title, '2 odbiorcy mają puste pola');
     assert.deepEqual(byId.fields.action, { kind: 'goto', label: 'Uzupełnij', href: '/outreach/ws1/sequences/seq1?tab=odbiorcy' });
     assert.equal(byId.test.state, 'todo');
     assert.equal(byId.test.title, 'Test do siebie jeszcze nie wysłany');
     assert.deepEqual(byId.test.action, { kind: 'test', label: 'Wyślij test' });
     assert.equal(byId.recipients.state, 'ok');
     assert.equal(byId.recipients.title, '79 odbiorców dostanie maile, 2 pominiemy');
     assert.equal(byId.footer.state, 'warning');
     assert.deepEqual(byId.footer.action, { kind: 'goto', label: 'Uzupełnij', href: '/outreach/ws1?tab=settings' });
     assert.equal(checklistSummary(items), '3 rzeczy do sprawdzenia');
     assert.equal(canStart(items), true);
     // a sender cannot open the settings of the space, so gets no button there
     const asSender = buildChecklist(input({ admin: false, readiness: readiness({ footer: { legal_footer: false, privacy_url: true } }) }));
     assert.equal(asSender.find((i) => i.id === 'footer')?.action, undefined);
     const nobody = buildChecklist(input({ readiness: readiness({ recipients: { total: 0, queued: 0, blocked: 0 } }) }));
     assert.equal(nobody.find((i) => i.id === 'recipients')?.state, 'warning');
});

test('start: "Uruchom wysyłkę" asks first and changes nothing until confirmed', () => {
     const start = primaryAction('draft', 'wysylka', true);
     assert.ok(start && start.kind === 'status');
     assert.equal(start.confirm, true);
     const calls: string[] = [];
     const handlers = { confirmStart: () => calls.push('confirm'), setStatus: (status: string) => calls.push(`status:${status}`) };
     runPrimaryAction(start, handlers);
     assert.deepEqual(calls, ['confirm']); // the click alone opens the question, no status call
     runPrimaryAction({ ...start, confirm: false }, handlers); // only an action that needs no question reaches the status call
     assert.deepEqual(calls, ['confirm', 'status:active']);
});

test('start: pause and resume need no question', () => {
     for (const status of ['active', 'paused'] as const) {
          const action = primaryAction(status, 'wysylka', true);
          assert.ok(action && action.kind === 'status');
          assert.equal(action.confirm, false);
          const calls: string[] = [];
          runPrimaryAction(action, { confirmStart: () => calls.push('confirm'), setStatus: (s) => calls.push(s) });
          assert.deepEqual(calls, [status === 'active' ? 'paused' : 'active']);
     }
});

test('start: the question names the number of recipients and the start date', () => {
     assert.deepEqual(startConfirmation(readiness()), {
          title: 'Uruchomić wysyłkę do 81 odbiorców?',
          body: 'Pierwsze maile wyjdą w środę 30 grudnia o 8:00, ostatni w czwartek 7 stycznia.',
     });
     assert.equal(startConfirmation(readiness({ recipients: { total: 1, queued: 1, blocked: 0 } })).title, 'Uruchomić wysyłkę do 1 odbiorcy?');
     assert.equal(startConfirmation(undefined).title, 'Uruchomić wysyłkę?');
     assert.equal(startConfirmation(readiness({ recipients: { total: 0, queued: 0, blocked: 0 } })).title, 'Uruchomić wysyłkę?');
});

test('plan: headline and one row per day, holidays say why nothing goes out', () => {
     assert.equal(planHeadline(PLAN, 'Europe/Warsaw'), 'Start w środę o 8:00, ostatni mail w czwartek 7 stycznia.');
     const rows = planRows(PLAN);
     assert.deepEqual(rows.map((r) => r.label), ['śr 30 gru', 'czw 31 gru', 'pt 1 sty', 'pon 4 sty', 'wt 5 sty', 'śr 6 sty', 'czw 7 sty']);
     assert.deepEqual(rows.map((r) => r.percent), [100, 100, 0, 100, 100, 0, 5]);
     const html = renderToStaticMarkup(createElement(SendPlanCard, { plan: PLAN, timezone: 'Europe/Warsaw', status: 'draft' }));
     assert.match(html, /Kiedy wyjdą maile/);
     assert.match(html, /Start w środę o 8:00, ostatni mail w czwartek 7 stycznia\./);
     assert.equal(html.split('święto, nic nie wychodzi').length - 1, 2);
     assert.match(html, /przewidywanie/i);
     const empty = renderToStaticMarkup(createElement(SendPlanCard, { plan: { days: [], total: 0, firstSendAt: null, lastDate: null, complete: true }, timezone: 'Europe/Warsaw', status: 'draft' }));
     assert.match(empty, /Dodaj odbiorców/);
});

test('checklist card: items with their fix buttons; viewers get no buttons', () => {
     const items = buildChecklist(input({ missing: 2, readiness: readiness({ test_sent_at: null, domains: [{ domain: 'frostbase.pl', dkim: false }] }) }));
     const noop = () => undefined;
     const html = renderToStaticMarkup(createElement(ChecklistCard, { items, editable: true, testing: false, onSendTest: noop, onDkimHelp: noop }));
     assert.match(html, /Zanim ruszy/);
     assert.match(html, /3 rzeczy do sprawdzenia/);
     assert.match(html, /href="\/outreach\/ws1\/sequences\/seq1\?tab=odbiorcy"[^>]*>Uzupełnij/);
     assert.match(html, /<button[^>]*>Jak dodać<\/button>/);
     assert.match(html, /<button[^>]*>Wyślij test<\/button>/);
     const viewer = renderToStaticMarkup(createElement(ChecklistCard, { items, editable: false, testing: false, onSendTest: noop, onDkimHelp: noop }));
     assert.doesNotMatch(viewer, /Wyślij test/);
     assert.match(viewer, /Jak dodać/);
});

test('settings: the gap presets of the mock-up and a custom one', () => {
     assert.equal(gapPreset(120, 480), '2-8');
     assert.equal(gapPreset(300, 900), '5-15');
     assert.equal(gapPreset(60, 300), 'custom');
});

test('settings: a custom gap is saved only as a valid pair', () => {
     assert.equal(customGapError('10', '20'), null);
     assert.equal(customGapError('10', '8'), 'Najkrótszy odstęp nie może być dłuższy niż najdłuższy.'); // 2-8 on its way to 10-20
     assert.equal(customGapError('', '8'), 'Podaj pełne minuty od 1 do 60.');
     assert.equal(customGapError('0', '8'), 'Podaj pełne minuty od 1 do 60.');
     assert.equal(customGapError('2', '61'), 'Podaj pełne minuty od 1 do 60.');
});

test('wording: Polish number forms', () => {
     assert.deepEqual([1, 2, 4, 5, 12, 22, 25, 81].map((n) => plural(n, 'mail', 'maile', 'maili')), ['mail', 'maile', 'maile', 'maili', 'maili', 'maile', 'maili', 'maili']);
     const items = buildChecklist(input({ readiness: readiness({ recipients: { total: 5, queued: 3, blocked: 2 }, mailboxes: { pool: 1, active: 0 } }) }));
     assert.equal(items.find((i) => i.id === 'recipients')?.title, '3 odbiorcy dostaną maile, 2 pominiemy');
     assert.deepEqual(blockers(items), ['Żadna skrzynka z puli nie jest aktywna']);
});
