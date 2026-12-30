/**
 * Automatic e-mail and SMS of a sales funnel: which leads are taken in, order and timing, failures and
 * alerts, no double sending, statuses from the providers, the opening pixel and the owner's procedures.
 *
 * @module tests/db/lead-automation
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { createLead } from '../../src/server/services/crmLeads';
import { runLeadAutomationTick } from '../../src/server/leadAutomation/runner';
import { openPixelUrl } from '../../src/server/leadAutomation/mail';
import { encryptSecret } from '../../src/server/outreach/crypto';
import { GET as pixel } from '../../src/app/l/o/[token]/route';
import type { LeadAlert } from '../../src/server/leadAutomation/alerts';
import type { LeadMessage, LeadScenario, LeadScenarioCandidate } from '../../src/app/types/leadAutomationTypes';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

const SOURCE = 'Reklama na Facebooku - FrostBase - demo 01.2027';
const realFetch = globalThis.fetch;
/** A Wednesday noon in Warsaw. */
const NOON = new Date('2026-12-30T11:00:00Z');
const later = (minutes: number, from = NOON) => new Date(from.getTime() + minutes * 60_000);

/** Answer of a fake provider: JSON body with a status, or 'down' for a lost connection. */
type Reply = { status?: number; body: unknown } | 'down';
let calls: Array<{ url: string; body: any; headers: Record<string, string> }> = [];
let replies: Record<string, Reply> = {};
let alerts: LeadAlert[] = [];

beforeEach(() => {
     calls = [];
     alerts = [];
     replies = {
          'POST /emails': { body: { id: 're-1' } },
          'GET /emails': { body: { last_event: 'sent' } },
          'GET /domains': { body: { data: [{ name: 'frostbase.pl', status: 'verified' }] } },
          'messages/send_sms': { body: { success: true, queued: 1, items: [{ id: 'sms-1', status: 'queued' }] } },
          'messages/reports': { body: { items: [] } },
          'account/limits': { body: { items: [] } },
          'senders/index': { body: { items: [{ name: 'FrostBase', status: 'authorized' }] } },
     };
     globalThis.fetch = (async (url: string, init: RequestInit) => {
          const { hostname, pathname } = new URL(String(url));
          const key = hostname === 'api.resend.com' ? `${init.method} /${pathname.split('/')[1]}` : pathname.slice(1).replace('.json', '');
          calls.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : null, headers: init.headers as Record<string, string> });
          const reply = replies[key];
          if (!reply) throw new Error(`Unexpected call ${key}`);
          if (reply === 'down') throw new TypeError('fetch failed');
          return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

const tick = (now: Date) => runLeadAutomationTick(getDb(), { now, pauseMs: 0, alert: async (_db, alert) => void alerts.push(alert) });
const sentTo = (part: string) => calls.filter((c) => c.url.includes(part) && c.body);
const mails = () => sentTo('api.resend.com/emails');
const texts = () => sentTo('send_sms');

/** Creates the scenario, active since before NOON. */
function scenario(data: Record<string, unknown> = {}) {
     return getDb().lead_scenarios.create({
          data: {
               name: 'FrostBase', source_prefix: 'Reklama na Facebooku - FrostBase', active: true, activated_at: later(-60), mail_from_name: 'Sebastian', mail_from: 'kontakt@frostbase.pl', mail_reply_to: 'kontakt@frostbase.pl',
               mail_subject: 'Informacje', mail_body: 'Cześć {{imie}}\n\n[Załóż konto](https://crm.frostbase.pl/register)\n\n{{#nowy}}Zadzwonię.{{/nowy}}',
               sms_sender: 'FrostBase', sms_body: 'Cześć.{{#mail}} Wysłałem maila.{{/mail}} Załóż konto.{{#nowy}} Zadzwonię.{{/nowy}}', mail_key: encryptSecret('re_key'), sms_key: encryptSecret('sms_key'), ...data,
          },
     });
}

/** Creates a lead the way the intake does, with a given arrival time. */
async function lead(data: Record<string, unknown> = {}, at = NOON): Promise<string> {
     const { deal_id } = await createLead(getDb(), { title: 'FrostBase: Klima', first_name: 'Jan', last_name: 'Nowak', email: 'jan@klima.pl', phone: '+48 600 100 200', source: SOURCE, ...data }, async () => {}, async () => {});
     await getDb().crm_deals.update({ where: { id: deal_id }, data: { created_at: at } });
     return deal_id;
}

const messagesOf = async (dealId: string) => {
     const rows = await getDb().lead_messages.findMany({ where: { deal_id: dealId } });
     return { mail: rows.find((r) => r.channel === 'mail')!, sms: rows.find((r) => r.channel === 'sms')! };
};

test('a new lead gets the mail after 2 minutes and the SMS after 10', async () => {
     await scenario();
     const id = await lead();
     await tick(later(1));
     assert.equal(calls.length, 0);

     await tick(later(2));
     assert.equal(mails().length, 1);
     assert.equal(texts().length, 0);
     const mail = mails()[0].body;
     assert.deepEqual(mail.to, ['jan@klima.pl']);
     assert.equal(mail.reply_to, 'kontakt@frostbase.pl');
     assert.match(mail.html, /Cześć Jan/);
     assert.match(mail.html, /Zadzwonię/);
     assert.match(mail.html, /<img src="[^"]+\/l\/o\//);

     await tick(later(9));
     assert.equal(texts().length, 0);
     await tick(later(10));
     assert.equal(texts().length, 1);
     assert.equal(texts()[0].body.phone, '+48600100200');
     assert.equal(texts()[0].body.sender, 'FrostBase');
     assert.equal(texts()[0].body.text, 'Czesc. Wyslalem maila. Zaloz konto. Zadzwonie.');

     await tick(later(11));
     assert.equal(mails().length, 1);
     assert.equal(texts().length, 1);
     const { mail: m, sms } = await messagesOf(id);
     assert.deepEqual([m.status, sms.status], ['sent', 'sent']);
     assert.equal(alerts.length, 0);
});

test('only leads of this funnel, open and newer than the switch, are taken in', async () => {
     await scenario();
     await lead({ source: 'Centrum Automatyki - formularz', email: 'a@a.pl' });
     await lead({ source: 'Reklama na Facebooku - Centrum Automatyki', email: 'b@a.pl' });
     await lead({ source: 'Rezerwacja rozmowy – frostbase.pl/spotkanie (bezpośrednio)', email: 'c@a.pl' });
     await lead({ source: undefined, email: 'd@a.pl' });
     await lead({ email: 'old@a.pl' }, later(-120));
     const lost = await lead({ email: 'lost@a.pl' });
     await getDb().crm_deals.update({ where: { id: lost }, data: { stage: 'lost' } });
     assert.equal((await tick(later(30))).enrolled, 0);
     assert.equal(calls.length, 0);
});

test('a switched-off scenario sends nothing, not even what was planned', async () => {
     const s = await scenario();
     await lead();
     await tick(later(1));
     await getDb().lead_scenarios.update({ where: { id: s.id }, data: { active: false } });
     await tick(later(30));
     assert.equal(calls.length, 0);
});

test('an evening lead gets the mail at once and the SMS in the morning', async () => {
     await scenario();
     const evening = new Date('2026-12-30T20:30:00Z');
     const id = await lead({}, evening);
     await tick(later(12, evening));
     assert.equal(mails().length, 1);
     assert.equal(texts().length, 0);
     assert.equal((await messagesOf(id)).sms.due_at.toISOString(), '2026-12-31T07:00:00.000Z');
     await tick(new Date('2026-12-31T07:00:00Z'));
     assert.equal(texts().length, 1);
});

test('missing or wrong address: marked as failed, owners told, the SMS does not mention a mail', async () => {
     await scenario();
     const id = await lead({ email: undefined });
     await tick(later(2));
     assert.equal(mails().length, 0);
     assert.deepEqual([(await messagesOf(id)).mail.status, (await messagesOf(id)).mail.reason], ['failed', 'Brak adresu e-mail']);
     assert.equal(alerts.length, 1);
     assert.match(alerts[0].body, /Jan Nowak\. Brak adresu e-mail/);
     assert.match(alerts[0].source ?? '', /FrostBase/);
     await tick(later(10));
     assert.equal(texts()[0].body.text, 'Czesc. Zaloz konto. Zadzwonie.');

     const other = await lead({ email: 'x@klima.pl', phone: '123' });
     await tick(later(12));
     await tick(later(30));
     assert.equal((await messagesOf(other)).sms.reason, 'Nieprawidłowy numer telefonu');
});

test('a contacted lead is not promised a call; the same person is not written to twice', async () => {
     await scenario();
     const first = await lead();
     await getDb().crm_deals.update({ where: { id: first }, data: { stage: 'qualification' } });
     const second = await lead();
     await tick(later(2));
     assert.equal(mails().length, 1);
     const rows = [(await messagesOf(first)).mail, (await messagesOf(second)).mail];
     assert.deepEqual(rows.map((r) => r.status).sort(), ['sent', 'skipped']);
     assert.equal(alerts.length, 0);

     const third = await lead({ email: 'trzeci@klima.pl', phone: '600100300' });
     const deal = await getDb().crm_deals.findUniqueOrThrow({ where: { id: third } });
     await getDb().crm_activities.create({ data: { company_id: deal.company_id, deal_id: third, type: 'note', body: 'nie odbiera' } });
     await tick(later(3));
     assert.doesNotMatch(mails()[1].body.text, /Zadzwonię/);
});

test('a refused key stops the channel, alerts once and sends after the repair', async () => {
     await scenario();
     await lead();
     await lead({ email: 'b@klima.pl', phone: '600100300' });
     replies['POST /emails'] = { status: 401, body: { message: 'API key is invalid' } };
     await tick(later(2));
     await tick(later(3));
     assert.equal(mails().length, 2);
     assert.equal(alerts.length, 1);
     assert.match(alerts[0].body, /API key is invalid/);
     replies['POST /emails'] = { body: { id: 're-2' } };
     await tick(later(4));
     assert.equal(await getDb().lead_messages.count({ where: { channel: 'mail', status: 'sent' } }), 2);
     assert.equal((await getDb().lead_scenarios.findFirstOrThrow()).mail_problem, null);
});

test('a temporary mail error is retried under the same key, then reported', async () => {
     await scenario();
     const id = await lead();
     replies['POST /emails'] = { status: 500, body: { message: 'oops' } };
     for (let minute = 2; minute < 60; minute++) await tick(later(minute));
     assert.equal(mails().length, 4);
     assert.equal(new Set(mails().map((c) => c.headers['idempotency-key'])).size, 1);
     assert.equal((await messagesOf(id)).mail.status, 'failed');
     assert.equal(alerts.length, 1);
});

test('a ready HTML design goes out as it is and stays the same on a repeated attempt', async () => {
     await scenario({ mail_html: '<html><body>Projekt {{imie}}{{#nowy}} Zadzwonię.{{/nowy}}</body></html>', mail_open_url: 'https://frostbase.pl/mail/o' });
     const id = await lead();
     replies['POST /emails'] = { status: 500, body: { message: 'oops' } };
     await tick(later(2));
     await getDb().crm_deals.update({ where: { id }, data: { stage: 'proposal' } });
     delete replies['POST /emails'];
     await tick(later(6));
     const [first, second] = mails().map((c) => JSON.stringify(c.body));
     assert.match(first, /Projekt Jan Zadzwonię\./);
     assert.match(first, /https:\/\/frostbase\.pl\/mail\/o\//);
     assert.equal(second, first);
});

test('an SMS without an answer is looked up before it is repeated', async () => {
     await scenario();
     const id = await lead();
     await tick(later(2));
     replies['messages/send_sms'] = 'down';
     await tick(later(10));
     assert.equal((await messagesOf(id)).sms.status, 'sending');
     replies['messages/send_sms'] = { body: { success: true, items: [{ id: 'sms-2', status: 'queued' }] } };
     await tick(later(12));
     assert.equal(texts().length, 1);

     // The provider knows it: it went out after all
     replies['messages/reports'] = { body: { items: [{ id: 'sms-9', status: 'sent' }] } };
     await tick(later(20));
     assert.equal(texts().length, 1);
     assert.deepEqual([(await messagesOf(id)).sms.status, (await messagesOf(id)).sms.provider_id], ['sent', 'sms-9']);
});

test('an SMS the provider does not know is sent again', async () => {
     await scenario();
     await lead();
     await tick(later(2));
     replies['messages/send_sms'] = 'down';
     await tick(later(10));
     replies['messages/send_sms'] = { body: { success: true, items: [{ id: 'sms-2', status: 'queued' }] } };
     await tick(later(20));
     assert.equal(texts().length, 2);
});

test('reports: delivered, bounced and undelivered', async () => {
     await scenario();
     const id = await lead();
     await tick(later(2));
     await tick(later(10));
     replies['GET /emails'] = { body: { last_event: 'delivered' } };
     replies['messages/reports'] = { body: { items: [{ id: 'sms-1', status: 'undelivered', reason: 'wrong_number' }] } };
     await tick(later(15));
     const { mail, sms } = await messagesOf(id);
     assert.equal(mail.status, 'delivered');
     assert.deepEqual([sms.status, sms.reason], ['failed', 'Numer nie istnieje']);
     assert.equal(alerts.length, 1);

     const other = await lead({ email: 'zly@klima.pl', phone: '600100300' }, later(16));
     await tick(later(18));
     replies['GET /emails'] = { body: { last_event: 'bounced' } };
     await tick(later(22));
     assert.equal((await messagesOf(other)).mail.status, 'failed');
     assert.equal(alerts.length, 2);
});

test('pixel: counts openings, ignores forged tokens, always answers with an image', async () => {
     await scenario();
     const id = await lead();
     await tick(later(2));
     const { mail } = await messagesOf(id);
     const open = (token: string) => pixel(new Request('http://x'), { params: Promise.resolve({ token }) });
     const forged = await open(`${mail.id}.aaaaaaaaaaaaaaaaaaaaaa`);
     assert.equal(forged.headers.get('content-type'), 'image/gif');
     assert.equal((await messagesOf(id)).mail.opened_at, null);
     const token = openPixelUrl(mail.id).split('/').pop()!;
     await open(token);
     await open(token);
     const after = (await messagesOf(id)).mail;
     assert.ok(after.opened_at);
     assert.equal(after.open_count, 1);
     assert.equal(after.status, 'delivered');
});

test('older leads: listed, added on request, once', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const s = await scenario();
     const id = await lead({}, later(-300));
     await lead({ source: 'inne' }, later(-300));
     const list = await call<LeadScenarioCandidate[]>('getLeadScenarioCandidates', s.id, owner);
     assert.deepEqual(list.map((l) => [l.deal_id, l.contacted]), [[id, false]]);
     assert.deepEqual(await call('addLeadsToScenario', { id: s.id, dealIds: [id] }, owner), { planned: 1 });
     assert.deepEqual(await call('addLeadsToScenario', { id: s.id, dealIds: [id] }, owner), { planned: 0 });
     assert.equal(await getDb().lead_messages.count(), 2);
     await getDb().lead_scenarios.update({ where: { id: s.id }, data: { active: false } });
     await expectStatus(call('addLeadsToScenario', { id: s.id, dealIds: [id] }, owner), 400);
     const shown = await call<LeadMessage[]>('getLeadMessages', id, owner);
     assert.deepEqual(shown.map((m) => [m.channel, m.waiting]), [['mail', 'Automat jest wyłączony'], ['sms', 'Automat jest wyłączony']]);
});

test('sending again after a correction uses a new id', async () => {
     const owner = await createUser({ role: 'OWNER' });
     await scenario();
     const id = await lead({ email: 'zly' });
     await tick(later(2));
     const { mail } = await messagesOf(id);
     const deal = await getDb().crm_deals.findUniqueOrThrow({ where: { id } });
     await getDb().crm_contacts.update({ where: { id: deal.contact_id! }, data: { email: 'dobry@klima.pl' } });
     await call('resendLeadMessage', mail.id, owner);
     await tick(new Date(Date.now() + 60_000));
     assert.deepEqual(mails()[0].body.to, ['dobry@klima.pl']);
     assert.match(mails()[0].headers['idempotency-key'], /r1$/);
     await expectStatus(call('resendLeadMessage', mail.id, owner), 400);
});

test('settings: owners only, keys checked, stored encrypted and never returned', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const member = await createUser();
     const s = await scenario({ active: false, activated_at: null, mail_key: null, sms_key: null });
     for (const name of ['getLeadScenarios', 'getLeadMessages', 'addLeadsToScenario']) await expectStatus(call(name, s.id, member), 403);
     await expectStatus(call('setLeadScenarioActive', { id: s.id, active: true }, owner), 400);

     replies['GET /domains'] = { status: 401, body: { message: 'This API key is restricted to only send emails' } };
     await expectStatus(call('saveLeadScenarioKey', { id: s.id, channel: 'mail', key: 're_send' }, owner), 400);
     replies['GET /domains'] = { body: { data: [{ name: 'inna.pl', status: 'verified' }] } };
     await expectStatus(call('saveLeadScenarioKey', { id: s.id, channel: 'mail', key: 're_other' }, owner), 400);
     replies['GET /domains'] = { body: { data: [{ name: 'frostbase.pl', status: 'verified' }] } };
     await call('saveLeadScenarioKey', { id: s.id, channel: 'mail', key: 're_secret' }, owner);

     replies['senders/index'] = { body: { items: [{ name: 'FrostBase', status: 'pending_authorization' }] } };
     assert.match((await call<{ problem: string }>('saveLeadScenarioKey', { id: s.id, channel: 'sms', key: 'tok_secret' }, owner)).problem, /czeka na akceptację/);

     await call('setLeadScenarioActive', { id: s.id, active: true }, owner);
     const listed = await call<LeadScenario[]>('getLeadScenarios', undefined, owner);
     assert.equal(listed[0].mail_connected && listed[0].sms_connected && listed[0].active, true);
     assert.doesNotMatch(JSON.stringify(listed), /secret|sms_key|mail_key/);
     const row = await getDb().lead_scenarios.findFirstOrThrow();
     assert.doesNotMatch(`${row.mail_key}${row.sms_key}`, /secret/);

     const { name, source_prefix, mail_delay_min, mail_from_name, mail_from, mail_reply_to, mail_subject, mail_heading, mail_image_url, mail_footer, mail_body, sms_delay_min, sms_sender, sms_body, sms_from_hour, sms_to_hour } = listed[0];
     const data = { name, source_prefix, mail_delay_min, mail_from_name, mail_from, mail_reply_to, mail_subject, mail_heading, mail_image_url, mail_footer, mail_body, sms_delay_min, sms_sender, sms_body, sms_from_hour, sms_to_hour };
     await call('updateLeadScenario', { id: s.id, data: { ...data, sms_delay_min: 15 } }, owner);
     assert.equal((await getDb().lead_scenarios.findFirstOrThrow()).sms_delay_min, 15);
     for (const wrong of [{ mail_body: '{{nieznane}}' }, { sms_sender: 'ZaDługaNazwa1' }, { sms_from_hour: 20, sms_to_hour: 8 }, { source_prefix: 'a' }, { mail_from: 'x' }]) await expectStatus(call('updateLeadScenario', { id: s.id, data: { ...data, ...wrong } }, owner), 400);
});
