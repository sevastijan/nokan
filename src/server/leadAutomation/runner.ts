/**
 * Sends the automatic messages of sales funnels. Every minute it takes in new leads of the active
 * scenarios, sends what is due and asks the providers what became of the messages already sent.
 *
 * Nobody may get a message twice, so a message is claimed before it is sent. When the answer never
 * comes it stays claimed; after {@link STUCK_MS} an e-mail is repeated under the same idempotency key
 * and a text message is first looked up at the provider by our own id.
 *
 * @module server/leadAutomation/runner
 */

import type { Prisma } from '@/generated/prisma/client';
import type { Db } from '@/server/db/client';
import { decryptSecret } from '@/server/outreach/crypto';
import { formatFrom, getEmailEvent, ResendError, sendEmail } from '@/server/newsletter/resend';
import { isEmail } from '@/server/newsletter/lists';
import { dealPath } from '@/lib/leads';
import { renderLeadTemplate, toE164, toSmsText } from '@/lib/leadMessages';
import type { LeadMessageChannel } from '@/app/types/leadAutomationTypes';
import { alertOwners, type LeadAlerter } from './alerts';
import { freshLeadsWhere, isContacted, LEAD_INCLUDE, planMessages, type LeadRow } from './leads';
import { fillLeadHtml, openPixelUrl, renderLeadMail } from './mail';
import { insideSmsHours, smsGapMs } from './schedule';
import { sendSms, smsReport, SmsRefusedError } from './sms';

const MINUTE_MS = 60_000;
/** Claimed messages older than this lost their answer. */
const STUCK_MS = 5 * MINUTE_MS;
/** A first message that is this late would only confuse the lead. */
const EXPIRED_MS = 72 * 60 * MINUTE_MS;
/** Providers stop updating reports after three days. */
const REPORT_MS = 72 * 60 * MINUTE_MS;
const REPORT_EVERY_MS = 3 * MINUTE_MS;
const MAX_ATTEMPTS = 4;
const BATCH = 20;
/** Resend allows a few calls per second. */
const PAUSE_MS = 600;

const CHANNELS: readonly LeadMessageChannel[] = ['mail', 'sms'];

/** Path of the scenario settings, for alerts that concern the connection. */
export const AUTOMATION_PATH = '/crm?view=auto';

type Scenario = Prisma.lead_scenariosGetPayload<object>;
type Message = Prisma.lead_messagesGetPayload<object>;

/** What came out of handing a message over. */
type Outcome =
     | { kind: 'sent'; providerId: string }
     /** This message will never get through. */
     | { kind: 'failed'; reason: string }
     /** Try again in a while. */
     | { kind: 'retry'; reason: string }
     /** The connection is broken; the message is fine and waits for a repair. */
     | { kind: 'refused'; reason: string }
     /** No answer: it may have gone out. */
     | { kind: 'unknown' };

/** Text of a message ready to send. */
interface Content {
     recipient: string;
     subject: string | null;
     body: string;
     /** Filled-in ready design, or null for the card layout. */
     body_html: string | null;
}

/** Replaceable parts, for tests. */
export interface LeadAutomationDeps {
     now?: Date;
     alert?: LeadAlerter;
     pauseMs?: number;
}

/** Counters of one tick. */
export interface LeadAutomationTick {
     enrolled: number;
     sent: number;
     failed: number;
}

/**
 * @param message - Message.
 * @returns Id under which the providers know this sending of it.
 */
function sendingId(message: Pick<Message, 'id' | 'round'>): string {
     return `${message.id.replace(/-/g, '')}r${message.round}`;
}

/** One tick; holds what every step needs. */
class Tick {
     readonly result: LeadAutomationTick = { enrolled: 0, sent: 0, failed: 0 };

     constructor(
          private readonly db: Db,
          private readonly now: Date,
          private readonly alert: LeadAlerter,
          private readonly pauseMs: number,
     ) {}

     /** Runs all steps. A scenario in trouble does not stop the others. */
     async run(): Promise<LeadAutomationTick> {
          for (const scenario of await this.db.lead_scenarios.findMany()) {
               try {
                    if (scenario.active) {
                         await this.enroll(scenario);
                         await this.expire(scenario);
                         for (const channel of CHANNELS) await this.sendDue(scenario, channel);
                    }
                    for (const channel of CHANNELS) await this.checkSent(scenario, channel);
               } catch (err) {
                    console.error('[leads] scenario failed', scenario.id, err);
               }
          }
          return this.result;
     }

     /** Takes in the leads that arrived since the scenario was turned on. */
     private async enroll(scenario: Scenario): Promise<void> {
          if (!scenario.activated_at) return;
          const leads = await this.db.crm_deals.findMany({ where: { ...freshLeadsWhere(scenario), created_at: { gte: scenario.activated_at } }, select: { id: true, created_at: true } });
          this.result.enrolled += await planMessages(this.db, scenario, leads.map((l) => ({ id: l.id, from: l.created_at ?? this.now })));
     }

     /** Gives up on messages that waited too long, e.g. for a missing key. */
     private async expire(scenario: Scenario): Promise<void> {
          const late = await this.db.lead_messages.findMany({ where: { scenario_id: scenario.id, status: 'planned', due_at: { lt: new Date(this.now.getTime() - EXPIRED_MS) } }, take: BATCH });
          for (const message of late) await this.fail(message, 'Czekała ponad 3 dni i straciła sens');
     }

     /** Sends due messages of one channel, stopping when the provider refuses to work with us. */
     private async sendDue(scenario: Scenario, channel: LeadMessageChannel): Promise<void> {
          const key = channel === 'mail' ? scenario.mail_key : scenario.sms_key;
          if (!key) return;
          const secret = decryptSecret(key);
          await this.recover(scenario, channel, secret);
          const due = await this.db.lead_messages.findMany({ where: { scenario_id: scenario.id, channel, status: 'planned', due_at: { lte: this.now } }, orderBy: { due_at: 'asc' }, take: BATCH });
          for (const message of due) {
               const lead = await this.db.crm_deals.findUnique({ where: { id: message.deal_id }, include: LEAD_INCLUDE });
               if (!lead) continue;
               const mail = channel === 'sms' ? await this.mailOf(message) : null;
               if (channel === 'sms' && !(await this.isSmsTime(scenario, message, mail))) continue;
               const content = await this.prepare(scenario, message, lead, !!mail && (mail.status === 'sent' || mail.status === 'delivered'));
               if (!content || !(await this.claim(message, content))) continue;
               const outcome = channel === 'mail' ? await this.handOverMail(scenario, message, content, secret) : await this.handOverSms(scenario, message, content, secret);
               if (!(await this.settle(scenario, message, outcome))) return;
               await this.pause();
          }
     }

     /** @returns The e-mail sent to the same lead by the same scenario. */
     private mailOf(message: Message): Promise<Message | null> {
          return this.db.lead_messages.findUnique({ where: { scenario_id_deal_id_channel: { scenario_id: message.scenario_id, deal_id: message.deal_id, channel: 'mail' } } });
     }

     /** The text message refers to the e-mail, so it waits for its fate, and it never goes out at night. */
     private async isSmsTime(scenario: Scenario, message: Message, mail: Message | null): Promise<boolean> {
          if (mail && (mail.status === 'planned' || mail.status === 'sending')) return false;
          const earliest = mail?.sent_at && message.round === 0 ? new Date(Math.max(this.now.getTime(), mail.sent_at.getTime() + smsGapMs(scenario))) : this.now;
          const at = insideSmsHours(earliest, scenario);
          if (at <= this.now) return true;
          await this.db.lead_messages.update({ where: { id: message.id }, data: { due_at: at } });
          return false;
     }

     /**
      * Decides whether and what to send. Settles the message itself when it must not go out.
      *
      * @returns Content, or null when there is nothing to send.
      */
     private async prepare(scenario: Scenario, message: Message, lead: LeadRow, mailArrived: boolean): Promise<Content | null> {
          const isMail = message.channel === 'mail';
          if (lead.stage === 'won' || lead.stage === 'lost') return this.skip(message, 'Lead był już zamknięty');
          if (isMail && lead.crm_contacts?.consent_status === 'refused') return this.skip(message, 'Kontakt nie chce dostawać maili');
          const email = (lead.crm_contacts?.email ?? lead.crm_companies.email)?.trim().toLowerCase();
          const phone = lead.crm_contacts?.phone ?? lead.crm_companies.phone;
          const recipient = isMail ? (isEmail(email) ? email! : null) : toE164(phone);
          if (!recipient) {
               const [given, missing, wrong] = isMail ? [email, 'Brak adresu e-mail', 'Nieprawidłowy adres e-mail'] : [phone, 'Brak telefonu', 'Nieprawidłowy numer telefonu'];
               await this.fail(message, given ? wrong : missing);
               return null;
          }
          const twin = await this.db.lead_messages.findFirst({ where: { id: { not: message.id }, scenario_id: scenario.id, channel: message.channel, recipient, status: { in: ['sending', 'sent', 'delivered'] } }, select: { id: true } });
          if (twin) return this.skip(message, isMail ? 'Ten adres dostał już tego maila' : 'Ten numer dostał już tego SMS-a');
          // A repeated attempt must carry the same text, or the idempotency key is refused
          if (message.body && message.recipient === recipient) return { recipient, subject: message.subject, body: message.body, body_html: message.body_html };
          const data = { imie: lead.crm_contacts?.first_name ?? '', firma: lead.crm_companies.name, mail: mailArrived, nowy: !isContacted(lead) };
          if (!isMail) return { recipient, subject: null, body: toSmsText(renderLeadTemplate(scenario.sms_body, data)), body_html: null };
          return { recipient, subject: renderLeadTemplate(scenario.mail_subject, data).replace(/\s+/g, ' '), body: renderLeadTemplate(scenario.mail_body, data), body_html: fillLeadHtml(scenario.mail_html, data) };
     }

     /** @returns Whether this tick got the message; false when another process was faster. */
     private async claim(message: Message, content: Content): Promise<boolean> {
          const { count } = await this.db.lead_messages.updateMany({ where: { id: message.id, status: 'planned' }, data: { ...content, status: 'sending', claimed_at: this.now, attempts: { increment: 1 }, reason: null } });
          message.attempts += count;
          return count === 1;
     }

     private async handOverMail(scenario: Scenario, message: Message, content: Content, key: string): Promise<Outcome> {
          const { html, text } = renderLeadMail(content.body, scenario, openPixelUrl(message.id, scenario.mail_open_url), content.body_html);
          try {
               const email = { from: formatFrom(scenario.mail_from_name, scenario.mail_from), to: [content.recipient], subject: content.subject ?? '', html, text, ...(scenario.mail_reply_to ? { reply_to: scenario.mail_reply_to } : {}) };
               return { kind: 'sent', providerId: await sendEmail(key, email, sendingId(message)) };
          } catch (err) {
               if (!(err instanceof ResendError)) return { kind: 'unknown' };
               if (err.status === 401 || err.status === 403) return { kind: 'refused', reason: `Resend: ${err.message}` };
               if (err.status === 409 || err.status === 429 || err.status >= 500) return { kind: 'retry', reason: `Resend: ${err.message}` };
               return { kind: 'failed', reason: `Resend: ${err.message}` };
          }
     }

     private async handOverSms(scenario: Scenario, message: Message, content: Content, token: string): Promise<Outcome> {
          try {
               const result = await sendSms(token, { phone: content.recipient, text: content.body, sender: scenario.sms_sender, uniqueId: sendingId(message) });
               return result.ok ? { kind: 'sent', providerId: result.id } : { kind: 'failed', reason: `SerwerSMS: ${result.reason}` };
          } catch (err) {
               return err instanceof SmsRefusedError ? { kind: 'refused', reason: err.message } : { kind: 'unknown' };
          }
     }

     /**
      * Writes down what came of a sending.
      *
      * @returns Whether to go on with the channel.
      */
     private async settle(scenario: Scenario, message: Message, outcome: Outcome): Promise<boolean> {
          const channel = message.channel as LeadMessageChannel;
          switch (outcome.kind) {
               case 'sent':
                    await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'sent', provider_id: outcome.providerId, sent_at: this.now, reason: null } });
                    this.result.sent += 1;
                    await this.setProblem(scenario, channel, null);
                    return true;
               case 'failed':
                    await this.fail(message, outcome.reason);
                    return true;
               case 'retry':
                    if (message.attempts >= MAX_ATTEMPTS) await this.fail(message, outcome.reason);
                    else await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'planned', due_at: new Date(this.now.getTime() + 2 ** message.attempts * MINUTE_MS), reason: outcome.reason } });
                    return true;
               case 'refused':
                    // Text cleared: it may be corrected before the connection works again
                    await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'planned', attempts: { decrement: 1 }, recipient: null, subject: null, body: null, body_html: null } });
                    await this.setProblem(scenario, channel, outcome.reason);
                    return false;
               case 'unknown':
                    return false;
          }
     }

     /** Settles messages whose answer never came. */
     private async recover(scenario: Scenario, channel: LeadMessageChannel, secret: string): Promise<void> {
          const stuck = await this.db.lead_messages.findMany({ where: { scenario_id: scenario.id, channel, status: 'sending', claimed_at: { lt: new Date(this.now.getTime() - STUCK_MS) } }, take: BATCH });
          for (const message of stuck) {
               if (channel === 'sms') {
                    // Without an answer from the provider it stays claimed: silence is better than a second SMS
                    const report = await smsReport(secret, sendingId(message)).catch(() => undefined);
                    if (report === undefined) continue;
                    if (report) {
                         await this.settle(scenario, message, { kind: 'sent', providerId: report.id });
                         continue;
                    }
               }
               if (message.attempts >= MAX_ATTEMPTS) await this.fail(message, channel === 'mail' ? 'Resend nie odpowiada' : 'SerwerSMS nie odpowiada');
               else await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'planned' } });
          }
     }

     /** Asks the provider about messages that were sent but not yet confirmed. */
     private async checkSent(scenario: Scenario, channel: LeadMessageChannel): Promise<void> {
          const key = channel === 'mail' ? scenario.mail_key : scenario.sms_key;
          if (!key) return;
          const waiting = await this.db.lead_messages.findMany({
               where: {
                    scenario_id: scenario.id,
                    channel,
                    status: 'sent',
                    sent_at: { gte: new Date(this.now.getTime() - REPORT_MS), lt: this.now },
                    OR: [{ checked_at: null }, { checked_at: { lt: new Date(this.now.getTime() - REPORT_EVERY_MS) } }],
               },
               orderBy: { checked_at: { sort: 'asc', nulls: 'first' } },
               take: BATCH,
          });
          const secret = waiting.length ? decryptSecret(key) : '';
          for (const message of waiting) {
               try {
                    const fate = channel === 'mail' ? await mailFate(secret, message) : await smsFate(secret, sendingId(message));
                    await this.db.lead_messages.updateMany({ where: { id: message.id, status: 'sent' }, data: { checked_at: this.now, ...(fate === 'delivered' ? { status: 'delivered', delivered_at: this.now } : {}) } });
                    if (fate && fate !== 'delivered') await this.fail(message, fate.reason);
               } catch (err) {
                    console.error('[leads] status check failed', channel, err);
                    return;
               }
               await this.pause();
          }
     }

     /** Marks a message as not sent and tells the owners. */
     private async fail(message: Message, reason: string): Promise<void> {
          await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'failed', reason } });
          this.result.failed += 1;
          const deal = await this.db.crm_deals.findUnique({ where: { id: message.deal_id }, select: { source: true, crm_contacts: { select: { first_name: true, last_name: true } }, crm_companies: { select: { name: true } } } });
          const person = deal?.crm_contacts ? `${deal.crm_contacts.first_name} ${deal.crm_contacts.last_name}`.trim() : deal?.crm_companies.name;
          await this.alert(this.db, { title: message.channel === 'mail' ? 'Mail do leada nie dotarł' : 'SMS do leada nie dotarł', body: `${person ?? 'Lead'}. ${reason}`, link: dealPath(message.deal_id), source: deal?.source });
     }

     private async skip(message: Message, reason: string): Promise<null> {
          await this.db.lead_messages.update({ where: { id: message.id }, data: { status: 'skipped', reason } });
          return null;
     }

     /** Remembers why a provider refuses to work; the owners hear about it once, not every minute. */
     private async setProblem(scenario: Scenario, channel: LeadMessageChannel, problem: string | null): Promise<void> {
          const field = channel === 'mail' ? 'mail_problem' : 'sms_problem';
          if (scenario[field] === problem) return;
          scenario[field] = problem;
          await this.db.lead_scenarios.update({ where: { id: scenario.id }, data: { [field]: problem } });
          if (problem) await this.alert(this.db, { title: channel === 'mail' ? 'Maile do leadów stoją' : 'SMS-y do leadów stoją', body: `${scenario.name}. ${problem}`, link: AUTOMATION_PATH, source: scenario.source_prefix });
     }

     private pause(): Promise<void> {
          return this.pauseMs ? new Promise((resolve) => setTimeout(resolve, this.pauseMs)) : Promise.resolve();
     }
}

/** Final fate of a message, or null while it is still on its way. */
type Fate = 'delivered' | { reason: string } | null;

/** Reasons of the events that mean an e-mail will not arrive. */
const LOST_MAIL: Record<string, string> = {
     bounced: 'Serwer odbiorcy odrzucił maila, adres może być błędny',
     failed: 'Resend nie zdołał wysłać maila',
     suppressed: 'Resend blokuje ten adres po wcześniejszym odbiciu',
     canceled: 'Wysyłka anulowana w Resend',
};

/**
 * @param key - Resend key.
 * @param message - Sent e-mail.
 * @returns What became of it.
 */
async function mailFate(key: string, message: Message): Promise<Fate> {
     if (!message.provider_id) return null;
     const event = await getEmailEvent(key, message.provider_id);
     if (['delivered', 'opened', 'clicked', 'complained'].includes(event)) return 'delivered';
     return LOST_MAIL[event] ? { reason: LOST_MAIL[event] } : null;
}

/** Reasons SerwerSMS gives as codes. */
const LOST_SMS: Record<string, string> = { wrong_number: 'Numer nie istnieje', message_expired: 'Telefon był zbyt długo poza zasięgiem' };

/**
 * @param token - SerwerSMS token.
 * @param uniqueId - Our id of the message.
 * @returns What became of it.
 */
async function smsFate(token: string, uniqueId: string): Promise<Fate> {
     const report = await smsReport(token, uniqueId);
     if (report?.status === 'delivered') return 'delivered';
     if (report?.status !== 'undelivered' && report?.status !== 'unsent') return null;
     return { reason: report.reason ? (LOST_SMS[report.reason] ?? `SerwerSMS: ${report.reason}`) : 'Operator nie dostarczył wiadomości' };
}

/**
 * One tick of the automatic lead messages.
 *
 * @param db - Prisma client.
 * @param deps - Clock, alerter and pause, replaceable in tests.
 * @returns What happened.
 */
export function runLeadAutomationTick(db: Db, deps: LeadAutomationDeps = {}): Promise<LeadAutomationTick> {
     return new Tick(db, deps.now ?? new Date(), deps.alert ?? alertOwners, deps.pauseMs ?? PAUSE_MS).run();
}
