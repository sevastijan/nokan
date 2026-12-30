/**
 * Automatic first messages of sales funnels: the messages on a lead's card, and the
 * scenario's texts, connections, switch and the leads it has not written to yet. Owners only.
 *
 * @module server/rpc/procedures/leadAutomation
 */

import type { Prisma } from '@/generated/prisma/client';
import type { LeadChannelStats, LeadMessage, LeadMessageChannel, LeadScenario, LeadScenarioCandidate, LeadScenarioInput } from '@/app/types/leadAutomationTypes';
import type { Db } from '@/server/db/client';
import { serialize } from '@/server/db/serialize';
import { assertOwner } from '@/server/auth/access';
import { decryptSecret, encryptSecret } from '@/server/outreach/crypto';
import { formatFrom, listDomains, ResendError, sendEmail } from '@/server/newsletter/resend';
import { isEmail } from '@/server/newsletter/lists';
import { freshLeadsWhere, isContacted, LEAD_INCLUDE, planMessages } from '@/server/leadAutomation/leads';
import { fillLeadHtml, renderLeadMail } from '@/server/leadAutomation/mail';
import { insideSmsHours } from '@/server/leadAutomation/schedule';
import { checkSmsAccount, sendSms, smsSenderProblem } from '@/server/leadAutomation/sms';
import { renderLeadTemplate, templateProblem, toE164, toSmsText } from '@/lib/leadMessages';
import { procedure, type RpcContext } from '../procedure';
import { badRequest, notFound } from '../errors';

/** Longest text message we send, in characters: three billed parts. */
const MAX_SMS = 459;

/** Longest HTML design: Gmail cuts a message off above about 102 KB. */
const MAX_HTML = 95_000;

type ScenarioRow = Prisma.lead_scenariosGetPayload<object>;

/**
 * @param run - Procedure body.
 * @returns Procedure for workspace owners.
 */
function owner<A, R>(run: (ctx: RpcContext, args: A) => Promise<R>) {
     return procedure<A, R>(async (ctx, args) => {
          assertOwner(ctx.user);
          return run(ctx, args);
     });
}

/**
 * @param db - Prisma client.
 * @param id - Scenario.
 * @returns Its row.
 * @throws 404 when it does not exist.
 */
async function scenarioOr404(db: Db, id: string): Promise<ScenarioRow> {
     const row = await db.lead_scenarios.findUnique({ where: { id } });
     if (!row) throw notFound('Nie ma takiego automatu');
     return row;
}

/**
 * @param value - Text from the form.
 * @param what - Field name for the message.
 * @param max - Longest accepted text.
 * @returns Trimmed text.
 * @throws 400 when it is empty or too long.
 */
function required(value: unknown, what: string, max: number): string {
     const text = typeof value === 'string' ? value.trim() : '';
     if (!text) throw badRequest(`${what}: uzupełnij to pole`);
     if (text.length > max) throw badRequest(`${what}: najwyżej ${max} znaków`);
     return text;
}

/**
 * @param value - Number from the form.
 * @param what - Field name for the message.
 * @param min - Smallest accepted value.
 * @param max - Largest accepted value.
 * @returns The integer.
 * @throws 400 when it is outside the range.
 */
function integer(value: unknown, what: string, min: number, max: number): number {
     const n = Number(value);
     if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${what}: liczba od ${min} do ${max}`);
     return n;
}

/**
 * @param value - Address from the form.
 * @param what - Field name for the message.
 * @returns Address in lower case.
 * @throws 400 when it is not an e-mail address.
 */
function address(value: unknown, what: string): string {
     const text = required(value, what, 255).toLowerCase();
     if (!isEmail(text)) throw badRequest(`${what}: nieprawidłowy adres`);
     return text;
}

/**
 * @param value - Template from the form.
 * @param what - Field name for the message.
 * @param max - Longest accepted text.
 * @returns The template.
 * @throws 400 when a tag is unknown or not closed.
 */
function template(value: unknown, what: string, max: number): string {
     const text = required(value, what, max);
     const problem = templateProblem(text);
     if (problem) throw badRequest(`${what}: ${problem}`);
     return text;
}

/**
 * @param value - Address of the picture from the form.
 * @returns The address, or null when the field is empty.
 * @throws 400 when it is not a plain https address.
 */
function imageUrl(value: string | null | undefined): string | null {
     const url = value?.trim();
     if (!url) return null;
     if (url.length > 500 || !/^https:\/\/[^\s"'<>]+$/.test(url)) throw badRequest('Zdjęcie: wklej adres zaczynający się od https://');
     return url;
}

/**
 * Checks everything the form sends.
 *
 * @param data - Form.
 * @returns Columns to save.
 * @throws 400 with the first field that is wrong.
 */
function readScenario(data: LeadScenarioInput) {
     const smsSender = data.sms_sender?.trim() || null;
     if (smsSender && !/^[A-Za-z0-9 .-]{3,11}$/.test(smsSender)) throw badRequest('Nadawca SMS-a: 3-11 liter lub cyfr, bez polskich znaków');
     const smsBody = template(data.sms_body, 'Treść SMS-a', 1000);
     if (toSmsText(renderLeadTemplate(smsBody, { imie: 'Aleksandra', firma: '', mail: true, nowy: true })).length > MAX_SMS) throw badRequest(`Treść SMS-a: najwyżej ${MAX_SMS} znaków`);
     const input = {
          name: required(data.name, 'Nazwa', 120),
          source_prefix: required(data.source_prefix, 'Źródło leada', 200),
          mail_delay_min: integer(data.mail_delay_min, 'Mail po ilu minutach', 0, 1440),
          mail_from_name: data.mail_from_name?.trim().slice(0, 120) || null,
          mail_from: address(data.mail_from, 'Adres nadawcy'),
          mail_reply_to: data.mail_reply_to?.trim() ? address(data.mail_reply_to, 'Adres do odpowiedzi') : null,
          mail_subject: template(data.mail_subject, 'Temat maila', 200),
          mail_heading: data.mail_heading?.trim().slice(0, 120) || null,
          mail_image_url: imageUrl(data.mail_image_url),
          mail_footer: data.mail_footer?.trim().slice(0, 1000) || null,
          mail_body: template(data.mail_body, 'Treść maila', 10_000),
          mail_html: data.mail_html?.trim() ? template(data.mail_html, 'Gotowy HTML maila', MAX_HTML) : null,
          sms_delay_min: integer(data.sms_delay_min, 'SMS po ilu minutach', 0, 1440),
          sms_sender: smsSender,
          sms_body: smsBody,
          sms_from_hour: integer(data.sms_from_hour, 'SMS od godziny', 0, 23),
          sms_to_hour: integer(data.sms_to_hour, 'SMS do godziny', 1, 24),
     };
     if (input.sms_to_hour <= input.sms_from_hour) throw badRequest('Godziny SMS: koniec musi być po początku');
     // A short prefix would catch leads of other funnels
     if (input.source_prefix.length < 5) throw badRequest('Źródło leada: co najmniej 5 znaków');
     return input;
}

/**
 * Checks a Resend key: it must read statuses (full access) and own the sender's domain.
 *
 * @param key - API key.
 * @param from - Sender address.
 * @throws 400 with what to fix.
 */
async function checkResendKey(key: string, from: string): Promise<void> {
     const domains = await listDomains(key).catch((err) => {
          if (err instanceof ResendError && /restricted/i.test(err.message)) throw badRequest('Ten klucz może tylko wysyłać. Potrzebny jest klucz z uprawnieniem Full access, inaczej nie zobaczymy, czy mail dotarł');
          throw badRequest(err instanceof ResendError ? `Resend nie przyjął klucza: ${err.message}` : 'Resend nie odpowiada, spróbuj za chwilę');
     });
     const domain = from.split('@')[1];
     const found = domains.find((d) => d.name.toLowerCase() === domain);
     if (found?.status !== 'verified') throw badRequest(`Domena ${domain} nie jest zweryfikowana na tym koncie Resend`);
}

/**
 * Checks a SerwerSMS token.
 *
 * @param token - API token.
 * @param sender - Sender name, if any.
 * @returns What still blocks this sender name, or null.
 * @throws 400 when the token does not work.
 */
async function checkSmsToken(token: string, sender: string | null): Promise<string | null> {
     await checkSmsAccount(token).catch((err: Error) => {
          throw badRequest(`SerwerSMS nie przyjął tokenu: ${err.message}`);
     });
     // The token may lack the right to read sender names; sending will tell
     return sender ? smsSenderProblem(token, sender).catch(() => null) : null;
}

const NO_STATS: LeadChannelStats = { planned: 0, sent: 0, delivered: 0, opened: 0, failed: 0, skipped: 0 };

/**
 * @param db - Prisma client.
 * @param rows - Scenarios.
 * @returns Scenarios without their keys, with results per channel.
 */
async function toScenarios(db: Db, rows: ScenarioRow[]): Promise<LeadScenario[]> {
     const [byStatus, opened] = await Promise.all([
          db.lead_messages.groupBy({ by: ['scenario_id', 'channel', 'status'], _count: { _all: true } }),
          db.lead_messages.groupBy({ by: ['scenario_id'], where: { opened_at: { not: null } }, _count: { _all: true } }),
     ]);
     return rows.map(({ mail_key, sms_key, ...row }) => {
          const stats = { mail: { ...NO_STATS }, sms: { ...NO_STATS } };
          for (const group of byStatus) {
               if (group.scenario_id !== row.id) continue;
               const status = group.status === 'sending' ? 'planned' : group.status;
               stats[group.channel as LeadMessageChannel][status as keyof LeadChannelStats] += group._count._all;
          }
          stats.mail.opened = opened.find((o) => o.scenario_id === row.id)?._count._all ?? 0;
          return { ...serialize<Omit<LeadScenario, 'mail_connected' | 'sms_connected' | 'stats'>>('lead_scenarios', row), mail_connected: !!mail_key, sms_connected: !!sms_key, stats };
     });
}

/**
 * @param scenario - Scenario of the message.
 * @param channel - Its channel.
 * @returns What keeps a planned message from going out, or null.
 */
function blockedBy(scenario: ScenarioRow, channel: string): string | null {
     if (!scenario.active) return 'Automat jest wyłączony';
     if (channel === 'mail') return scenario.mail_key ? scenario.mail_problem : 'Brakuje klucza Resend';
     return scenario.sms_key ? scenario.sms_problem : 'Brakuje tokenu SerwerSMS';
}

export const leadAutomationProcedures = {
     /** Messages of one lead, the e-mail first. */
     getLeadMessages: owner<string, LeadMessage[]>(async ({ db }, dealId) => {
          const rows = await db.lead_messages.findMany({ where: { deal_id: dealId }, include: { lead_scenarios: true }, orderBy: [{ created_at: 'asc' }, { channel: 'asc' }] });
          return rows.map(({ lead_scenarios, ...row }) => {
               const { id, deal_id, due_at, recipient, subject, body, reason, sent_at, delivered_at, opened_at, last_opened_at, open_count } = row;
               const pending = row.status === 'planned' || row.status === 'sending';
               return serialize<LeadMessage>('lead_messages', { id, deal_id, channel: row.channel, status: row.status, due_at, recipient, subject, body, reason, sent_at, delivered_at, opened_at, last_opened_at, open_count, waiting: pending ? blockedBy(lead_scenarios, row.channel) : null });
          });
     }),

     /** Plans a failed or skipped message again, e.g. after the address was corrected. */
     resendLeadMessage: owner<string, { deal_id: string }>(async ({ db }, id) => {
          const row = await db.lead_messages.findUnique({ where: { id }, include: { lead_scenarios: true } });
          if (!row) throw notFound('Nie ma takiej wiadomości');
          const now = new Date();
          const { count } = await db.lead_messages.updateMany({
               where: { id, status: { in: ['failed', 'skipped'] } },
               data: { status: 'planned', due_at: row.channel === 'sms' ? insideSmsHours(now, row.lead_scenarios) : now, round: { increment: 1 }, attempts: 0, recipient: null, subject: null, body: null, body_html: null, provider_id: null, reason: null, claimed_at: null, sent_at: null, delivered_at: null, opened_at: null, last_opened_at: null, open_count: 0, checked_at: null },
          });
          if (!count) throw badRequest('Ta wiadomość już wyszła albo czeka na wysłanie');
          return { deal_id: row.deal_id };
     }),

     getLeadScenarios: owner<void, LeadScenario[]>(async ({ db }) => toScenarios(db, await db.lead_scenarios.findMany({ orderBy: { created_at: 'asc' } }))),

     updateLeadScenario: owner<{ id: string; data: LeadScenarioInput }, { id: string }>(async ({ db }, { id, data }) => {
          const before = await scenarioOr404(db, id);
          const input = readScenario(data);
          const senderChanged = input.sms_sender !== before.sms_sender;
          const sms_problem = senderChanged && before.sms_key ? await checkSmsToken(decryptSecret(before.sms_key), input.sms_sender) : before.sms_problem;
          if (before.mail_key && input.mail_from !== before.mail_from) await checkResendKey(decryptSecret(before.mail_key), input.mail_from);
          await db.lead_scenarios.update({ where: { id }, data: { ...input, sms_problem, updated_at: new Date() } });
          return { id };
     }),

     /** Checks a key at its provider and stores it encrypted. */
     saveLeadScenarioKey: owner<{ id: string; channel: LeadMessageChannel; key: string }, { problem: string | null }>(async ({ db }, { id, channel, key }) => {
          const scenario = await scenarioOr404(db, id);
          const secret = required(key, 'Klucz', 500);
          if (channel === 'mail') {
               await checkResendKey(secret, scenario.mail_from);
               await db.lead_scenarios.update({ where: { id }, data: { mail_key: encryptSecret(secret), mail_problem: null, updated_at: new Date() } });
               return { problem: null };
          }
          const problem = await checkSmsToken(secret, scenario.sms_sender);
          await db.lead_scenarios.update({ where: { id }, data: { sms_key: encryptSecret(secret), sms_problem: problem, updated_at: new Date() } });
          return { problem };
     }),

     /** Turning on takes in only leads that come from now on; older ones are added by hand. */
     setLeadScenarioActive: owner<{ id: string; active: boolean }, { id: string }>(async ({ db }, { id, active }) => {
          const scenario = await scenarioOr404(db, id);
          if (active && !scenario.mail_key) throw badRequest('Najpierw zapisz klucz Resend, bez niego mail nie wyjdzie');
          if (active !== scenario.active) await db.lead_scenarios.update({ where: { id }, data: { active, ...(active ? { activated_at: new Date() } : {}), updated_at: new Date() } });
          return { id };
     }),

     /** Sends the saved texts to the given address, marked as a test in the subject. */
     testLeadScenario: owner<{ id: string; channel: LeadMessageChannel; to: string }, { to: string }>(async ({ db }, { id, channel, to }) => {
          const scenario = await scenarioOr404(db, id);
          const data = { imie: 'Jan', firma: 'Klima Test', mail: true, nowy: true };
          if (channel === 'mail') {
               if (!scenario.mail_key) throw badRequest('Najpierw zapisz klucz Resend');
               const email = address(to, 'Adres');
               const { html, text } = renderLeadMail(renderLeadTemplate(scenario.mail_body, data), scenario, undefined, fillLeadHtml(scenario.mail_html, data));
               await sendEmail(decryptSecret(scenario.mail_key), { from: formatFrom(scenario.mail_from_name, scenario.mail_from), to: [email], subject: `[Test] ${renderLeadTemplate(scenario.mail_subject, data)}`, html, text, ...(scenario.mail_reply_to ? { reply_to: scenario.mail_reply_to } : {}) }).catch((err: Error) => {
                    throw badRequest(`Resend: ${err.message}`);
               });
               return { to: email };
          }
          if (!scenario.sms_key) throw badRequest('Najpierw zapisz token SerwerSMS');
          const phone = toE164(to);
          if (!phone) throw badRequest('Nieprawidłowy numer telefonu');
          const result = await sendSms(decryptSecret(scenario.sms_key), { phone, text: toSmsText(renderLeadTemplate(scenario.sms_body, data)), sender: scenario.sms_sender, uniqueId: `test${Date.now()}` }).catch((err: Error) => ({ ok: false as const, reason: err.message }));
          if (!result.ok) throw badRequest(`SerwerSMS: ${result.reason}`);
          return { to: phone };
     }),

     /** Open leads of the funnel the scenario has not written to. */
     getLeadScenarioCandidates: owner<string, LeadScenarioCandidate[]>(async ({ db }, id) => {
          const scenario = await scenarioOr404(db, id);
          const leads = await db.crm_deals.findMany({ where: freshLeadsWhere(scenario), include: LEAD_INCLUDE, orderBy: { created_at: 'desc' } });
          return leads.map((lead) => ({
               deal_id: lead.id,
               person: lead.crm_contacts ? `${lead.crm_contacts.first_name} ${lead.crm_contacts.last_name}`.trim() : lead.crm_companies.name,
               company: lead.crm_companies.name,
               created_at: lead.created_at?.toISOString() ?? null,
               email: lead.crm_contacts?.email ?? lead.crm_companies.email,
               phone: lead.crm_contacts?.phone ?? lead.crm_companies.phone,
               contacted: isContacted(lead),
          }));
     }),

     /** Plans both messages for chosen older leads, starting now. */
     addLeadsToScenario: owner<{ id: string; dealIds: string[] }, { planned: number }>(async ({ db }, { id, dealIds }) => {
          const scenario = await scenarioOr404(db, id);
          if (!scenario.active) throw badRequest('Najpierw włącz automat');
          if (!Array.isArray(dealIds) || !dealIds.length) throw badRequest('Zaznacz co najmniej jednego leada');
          const now = new Date();
          const leads = await db.crm_deals.findMany({ where: { ...freshLeadsWhere(scenario), id: { in: dealIds } }, select: { id: true } });
          await planMessages(db, scenario, leads.map((l) => ({ id: l.id, from: now })));
          return { planned: leads.length };
     }),
};
