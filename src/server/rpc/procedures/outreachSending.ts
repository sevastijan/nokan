/**
 * Sending tab of a campaign: what is ready before the start (with the
 * day-by-day forecast) and a test e-mail of the campaign to the caller.
 *
 * @module server/rpc/procedures/outreachSending
 */

import type { OutreachSendReadiness } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest } from '../errors';
import { auditOutreach } from '@/server/outreach/access';
import { driverFor, MailboxAuthError } from '@/server/outreach/drivers';
import { senderAddress } from '@/server/outreach/mailboxes';
import { sendReadiness, TEST_SENT_ACTION } from '@/server/outreach/readiness';
import { composeBody, contactVariables, renderTemplate } from '@/server/outreach/template';
import { unsubscribeUrlFor } from '@/server/outreach/unsubscribe';
import { loadSequence } from './outreachSequences';

/** Contact used for the test when the campaign has no recipient yet. */
const SAMPLE_CONTACT = { first_name: 'Anna', last_name: 'Nowak', email: 'anna@przyklad.pl', position: 'Manager', company: { name: 'Firma Przykładowa' } };

export const outreachSendingProcedures = {
     /** Readiness and forecast of a campaign (viewers and up). Read-only. */
     getOutreachSendReadiness: procedure<string, OutreachSendReadiness>(async ({ db, user }, sequenceId) => {
          const seq = await loadSequence(db, user, sequenceId, 'viewer');
          return sendReadiness(db, seq);
     }),

     /**
      * Sends the campaign's first e-mail to the caller, filled in with the first
      * recipient's data, from the first active mailbox of the pool (senders).
      * Nothing is recorded as sent to a recipient and the campaign does not move.
      */
     sendOutreachSequenceTest: procedure<string, { sentTo: string }>(async ({ db, user }, sequenceId) => {
          const seq = await loadSequence(db, user, sequenceId, 'sender');
          const step = await db.outreach_steps.findFirst({ where: { sequence_id: seq.id }, orderBy: { position: 'asc' } });
          if (!step) throw badRequest('Dodaj co najmniej jeden mail');
          const pool = await db.outreach_sequence_mailboxes.findMany({ where: { sequence_id: seq.id }, include: { outreach_mailboxes: true } });
          const mailbox = pool.map((p) => p.outreach_mailboxes).find((m) => m.status === 'active');
          if (!mailbox) throw badRequest('Żadna skrzynka z puli nie jest aktywna');
          const ws = await db.outreach_workspaces.findUniqueOrThrow({ where: { id: seq.workspace_id } });
          const first = await db.outreach_enrollments.findFirst({ where: { sequence_id: seq.id, status: 'active' }, orderBy: { created_at: 'asc' }, include: { crm_contacts: { include: { crm_companies: { select: { name: true } } } } } });
          const vars = first ? contactVariables({ ...first.crm_contacts, company: first.crm_contacts.crm_companies }, first.variables as Record<string, unknown>) : contactVariables(SAMPLE_CONTACT, {});
          const subject = renderTemplate(step.subject, vars);
          const body = renderTemplate(step.body, vars);
          try {
               const driver = await driverFor(db, mailbox);
               await driver.send({
                    from: senderAddress(mailbox),
                    to: { email: user.email, name: user.name },
                    subject: `[Test] ${subject.text}`,
                    text: composeBody(body.text, { signature: mailbox.signature, legalFooter: ws.legal_footer, privacyUrl: ws.privacy_url, unsubscribeUrl: unsubscribeUrlFor('preview') }),
               });
          } catch (err) {
               if (err instanceof MailboxAuthError) {
                    await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected', status_reason: err.message.slice(0, 500), updated_at: new Date() } });
               }
               throw badRequest(err instanceof Error ? err.message : 'Nie udało się wysłać');
          }
          await auditOutreach(db, seq.workspace_id, user.id, TEST_SENT_ACTION, { name: seq.name, sequence_id: seq.id, to: user.email });
          return { sentTo: user.email };
     }),
};
