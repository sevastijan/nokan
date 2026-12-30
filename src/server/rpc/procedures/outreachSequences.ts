/**
 * Outreach sequences and their steps: list, create, edit, mailbox pool, status
 * (start / pause / archive) and a per-contact preview. Senders edit, viewers
 * only read.
 *
 * @module server/rpc/procedures/outreachSequences
 */

import type { OutreachEnrollmentStatus, OutreachPreview, OutreachSequence, OutreachSequenceKind, OutreachSequenceStatus, OutreachSequenceSummary, OutreachStep } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { assertOutreachRole, auditOutreach, requireId, type OutreachRole } from '@/server/outreach/access';
import { composeBody, contactVariables, renderTemplate } from '@/server/outreach/template';
import { unsubscribeUrlFor } from '@/server/outreach/unsubscribe';

const KINDS: OutreachSequenceKind[] = ['consent_request', 'offer'];
const MAX_STEPS = 7;

/** Sample contact for previews without a chosen contact. */
const SAMPLE_CONTACT = { first_name: 'Anna', last_name: 'Nowak', email: 'anna@przyklad.pl', position: 'Manager', company: { name: 'Sala Przykładowa' } };

/**
 * Loads a sequence and checks the caller's role in its space.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param id - Sequence id.
 * @param min - Weakest role allowed.
 * @returns The sequence row.
 */
export async function loadSequence(db: Db, user: CurrentUser, id: unknown, min: OutreachRole) {
     const seq = await db.outreach_sequences.findUnique({ where: { id: requireId(id, 'sequence id') } });
     if (!seq) throw notFound('Sequence not found');
     await assertOutreachRole(db, user, seq.workspace_id, min);
     return seq;
}

/**
 * Counts enrollments per status for sequences.
 *
 * @param db - Prisma client.
 * @param ids - Sequence ids.
 * @returns Map of sequence id to counts.
 */
async function enrollmentCounts(db: Db, ids: string[]): Promise<Map<string, Partial<Record<OutreachEnrollmentStatus, number>>>> {
     const rows = await db.outreach_enrollments.groupBy({ by: ['sequence_id', 'status'], where: { sequence_id: { in: ids } }, _count: { _all: true } });
     const out = new Map<string, Partial<Record<OutreachEnrollmentStatus, number>>>();
     for (const r of rows) {
          const entry = out.get(r.sequence_id) ?? {};
          entry[r.status as OutreachEnrollmentStatus] = r._count._all;
          out.set(r.sequence_id, entry);
     }
     return out;
}

/**
 * Validates the steps sent by the editor.
 *
 * @param steps - Steps in order.
 * @returns Normalised steps with positions.
 */
export function validateSteps(steps: unknown): OutreachStep[] {
     if (!Array.isArray(steps) || steps.length === 0) throw badRequest('Kampania potrzebuje co najmniej jednego maila');
     if (steps.length > MAX_STEPS) throw badRequest(`Najwyżej ${MAX_STEPS} maili w kampanii`);
     return steps.map((raw, position) => {
          const s = (raw ?? {}) as Partial<OutreachStep>;
          const subject = String(s.subject ?? '').trim();
          const body = String(s.body ?? '').trim();
          const delay = Number(s.delay_days ?? 0);
          const mode = position === 0 ? 'new_thread' : s.mode === 'new_thread' ? 'new_thread' : 'reply';
          if (!subject) throw badRequest(`Mail ${position + 1}: podaj temat`);
          if (/[\r\n]/.test(subject)) throw badRequest(`Mail ${position + 1}: temat w jednej linii`);
          if (!body) throw badRequest(`Mail ${position + 1}: podaj treść`);
          if (!Number.isInteger(delay) || delay < 0 || delay > 60) throw badRequest(`Mail ${position + 1}: opóźnienie 0-60 dni roboczych`);
          if (position > 0 && delay < 1) throw badRequest(`Mail ${position + 1}: przypomnienie najwcześniej po 1 dniu roboczym`);
          return { position, delay_days: position === 0 ? 0 : delay, subject: subject.slice(0, 200), body: body.slice(0, 10000), mode };
     });
}

/**
 * Sequence rows to the summary shape.
 *
 * @param seq - Row with pool and step count.
 * @param counts - Enrollment counts.
 * @returns Summary.
 */
function toSummary(
     seq: { id: string; workspace_id: string; name: string; kind: string; status: string; created_at: Date; updated_at: Date; sequence_mailboxes: Array<{ mailbox_id: string }>; _count: { outreach_steps: number } },
     counts: Partial<Record<OutreachEnrollmentStatus, number>> = {},
): OutreachSequenceSummary {
     return {
          id: seq.id,
          workspace_id: seq.workspace_id,
          name: seq.name,
          kind: seq.kind as OutreachSequenceKind,
          status: seq.status as OutreachSequenceStatus,
          step_count: seq._count.outreach_steps,
          mailbox_ids: seq.sequence_mailboxes.map((m) => m.mailbox_id),
          enrollments: counts,
          created_at: seq.created_at.toISOString(),
          updated_at: seq.updated_at.toISOString(),
     };
}

const SUMMARY_INCLUDE = { sequence_mailboxes: { select: { mailbox_id: true } }, _count: { select: { outreach_steps: true } } } as const;

export const outreachSequenceProcedures = {
     /** Sequences of a space with enrollment counts (viewers and up). */
     getOutreachSequences: procedure<string, OutreachSequenceSummary[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'viewer');
          const rows = await db.outreach_sequences.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'desc' }, include: SUMMARY_INCLUDE });
          const counts = await enrollmentCounts(db, rows.map((r) => r.id));
          return rows.map((r) => toSummary(r, counts.get(r.id)));
     }),

     /** One sequence with its steps (viewers and up). */
     getOutreachSequence: procedure<string, OutreachSequence>(async ({ db, user }, id) => {
          const seq = await loadSequence(db, user, id, 'viewer');
          const full = await db.outreach_sequences.findUniqueOrThrow({ where: { id: seq.id }, include: { ...SUMMARY_INCLUDE, outreach_steps: { orderBy: { position: 'asc' } } } });
          const counts = await enrollmentCounts(db, [seq.id]);
          return {
               ...toSummary(full, counts.get(seq.id)),
               min_gap_seconds: full.min_gap_seconds,
               max_gap_seconds: full.max_gap_seconds,
               skip_holidays: full.skip_holidays,
               steps: full.outreach_steps.map((s) => ({ id: s.id, position: s.position, delay_days: s.delay_days, subject: s.subject, body: s.body, mode: s.mode as OutreachStep['mode'] })),
          };
     }),

     /** Creates a draft sequence (senders). */
     createOutreachSequence: procedure<{ workspaceId: string; name: string; kind?: OutreachSequenceKind }, { id: string }>(async ({ db, user }, { workspaceId, name, kind }) => {
          await assertOutreachRole(db, user, workspaceId, 'sender');
          const title = String(name ?? '').trim();
          if (!title) throw badRequest('Podaj nazwę kampanii');
          if (kind !== undefined && !KINDS.includes(kind)) throw badRequest('Nieznany typ kampanii');
          const row = await db.outreach_sequences.create({ data: { workspace_id: workspaceId, name: title.slice(0, 120), kind: kind ?? 'consent_request', created_by: user.id } });
          return { id: row.id };
     }),

     /** Renames, changes kind, spacing, the holidays switch or the mailbox pool (senders). */
     updateOutreachSequence: procedure<{ id: string; data: { name?: string; kind?: OutreachSequenceKind; min_gap_seconds?: number; max_gap_seconds?: number; skip_holidays?: boolean; mailbox_ids?: string[] } }, { id: string }>(
          async ({ db, user }, { id, data }) => {
               const seq = await loadSequence(db, user, id, 'sender');
               const d = data ?? {};
               const changes: Record<string, unknown> = {};
               if (d.name !== undefined) {
                    const title = String(d.name).trim();
                    if (!title) throw badRequest('Podaj nazwę kampanii');
                    changes.name = title.slice(0, 120);
               }
               if (d.kind !== undefined) {
                    if (!KINDS.includes(d.kind)) throw badRequest('Nieznany typ kampanii');
                    changes.kind = d.kind;
               }
               if (d.min_gap_seconds !== undefined || d.max_gap_seconds !== undefined) {
                    const min = Number(d.min_gap_seconds ?? seq.min_gap_seconds);
                    const max = Number(d.max_gap_seconds ?? seq.max_gap_seconds);
                    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 30 || max < min || max > 3600) throw badRequest('Odstęp między mailami: od 30 s do 1 h, minimum nie większe niż maksimum');
                    changes.min_gap_seconds = min;
                    changes.max_gap_seconds = max;
               }
               if (d.skip_holidays !== undefined) {
                    if (typeof d.skip_holidays !== 'boolean') throw badRequest('Pomijanie świąt: włączone albo wyłączone');
                    changes.skip_holidays = d.skip_holidays;
               }
               await db.$transaction(async (tx) => {
                    if (d.mailbox_ids !== undefined) {
                         const ids = [...new Set((Array.isArray(d.mailbox_ids) ? d.mailbox_ids : []).map((m) => requireId(m, 'mailbox id')))];
                         const owned = await tx.outreach_mailboxes.count({ where: { id: { in: ids }, workspace_id: seq.workspace_id } });
                         if (owned !== ids.length) throw badRequest('Skrzynka spoza tej przestrzeni');
                         await tx.outreach_sequence_mailboxes.deleteMany({ where: { sequence_id: seq.id } });
                         if (ids.length) await tx.outreach_sequence_mailboxes.createMany({ data: ids.map((mailbox_id) => ({ sequence_id: seq.id, mailbox_id })) });
                    }
                    await tx.outreach_sequences.update({ where: { id: seq.id }, data: { ...changes, updated_at: new Date() } });
               });
               return { id: seq.id };
          },
     ),

     /** Replaces all steps of a sequence (senders). */
     saveOutreachSteps: procedure<{ sequenceId: string; steps: OutreachStep[] }, { count: number }>(async ({ db, user }, { sequenceId, steps }) => {
          const seq = await loadSequence(db, user, sequenceId, 'sender');
          if (seq.status === 'archived') throw badRequest('Kampania jest zarchiwizowana');
          const valid = validateSteps(steps);
          await db.$transaction(async (tx) => {
               // Keep step rows (and their message links) where a position still exists
               const existing = await tx.outreach_steps.findMany({ where: { sequence_id: seq.id } });
               for (const step of valid) {
                    const row = existing.find((e) => e.position === step.position);
                    if (row) await tx.outreach_steps.update({ where: { id: row.id }, data: step });
                    else await tx.outreach_steps.create({ data: { ...step, sequence_id: seq.id } });
               }
               await tx.outreach_steps.deleteMany({ where: { sequence_id: seq.id, position: { gte: valid.length } } });
               await tx.outreach_sequences.update({ where: { id: seq.id }, data: { updated_at: new Date() } });
          });
          return { count: valid.length };
     }),

     /**
      * Starts, pauses or archives a sequence (senders). Starting needs at least one
      * step and one usable mailbox in the pool.
      */
     setOutreachSequenceStatus: procedure<{ id: string; status: Exclude<OutreachSequenceStatus, 'draft'> }, { id: string; status: OutreachSequenceStatus }>(async ({ db, user }, { id, status }) => {
          const seq = await loadSequence(db, user, id, 'sender');
          if (!['active', 'paused', 'archived'].includes(status)) throw badRequest('Nieznany status');
          if (status === 'active') {
               const steps = await db.outreach_steps.count({ where: { sequence_id: seq.id } });
               if (steps === 0) throw badRequest('Dodaj co najmniej jeden mail');
               const pool = await db.outreach_sequence_mailboxes.findMany({ where: { sequence_id: seq.id }, include: { outreach_mailboxes: { select: { status: true } } } });
               if (pool.length === 0) throw badRequest('Wybierz skrzynki, z których ma iść wysyłka');
               if (!pool.some((p) => p.outreach_mailboxes.status === 'active')) throw badRequest('Żadna skrzynka z puli nie jest aktywna');
          }
          await db.outreach_sequences.update({ where: { id: seq.id }, data: { status, updated_at: new Date() } });
          await auditOutreach(db, seq.workspace_id, user.id, status === 'active' ? 'sequence.started' : status === 'paused' ? 'sequence.paused' : 'sequence.archived', { name: seq.name, sequence_id: seq.id });
          return { id: seq.id, status };
     }),

     /** Deletes a sequence that has sent nothing yet (senders); otherwise archive it. */
     deleteOutreachSequence: procedure<string, { id: string }>(async ({ db, user }, id) => {
          const seq = await loadSequence(db, user, id, 'sender');
          const sent = await db.outreach_messages.count({ where: { outreach_enrollments: { sequence_id: seq.id } } });
          if (sent > 0) throw badRequest('Kampania ma już wysłane maile: zarchiwizuj ją zamiast usuwać');
          await db.outreach_sequences.delete({ where: { id: seq.id } });
          return { id: seq.id };
     }),

     /**
      * Renders one step as the contact would get it, with signature, footer and
      * unsubscribe link (viewers and up). Without a contact uses a sample one.
      */
     previewOutreachStep: procedure<{ sequenceId: string; position: number; contactId?: string | null; variables?: Record<string, string> }, OutreachPreview>(
          async ({ db, user }, { sequenceId, position, contactId, variables }) => {
               const seq = await loadSequence(db, user, sequenceId, 'viewer');
               const step = await db.outreach_steps.findUnique({ where: { sequence_id_position: { sequence_id: seq.id, position: Number(position) || 0 } } });
               if (!step) throw notFound('Step not found');
               const ws = await db.outreach_workspaces.findUniqueOrThrow({ where: { id: seq.workspace_id } });
               const firstMailbox = await db.outreach_sequence_mailboxes.findFirst({ where: { sequence_id: seq.id }, include: { outreach_mailboxes: true } });
               const mailbox = firstMailbox?.outreach_mailboxes ?? null;

               let contact: Parameters<typeof contactVariables>[0] = SAMPLE_CONTACT;
               let extra: Record<string, unknown> = variables ?? {};
               if (contactId) {
                    const row = await db.crm_contacts.findUnique({ where: { id: requireId(contactId, 'contact id') }, include: { crm_companies: { select: { name: true } } } });
                    if (!row) throw notFound('Contact not found');
                    contact = { ...row, company: row.crm_companies };
                    const enrollment = await db.outreach_enrollments.findUnique({ where: { sequence_id_contact_id: { sequence_id: seq.id, contact_id: row.id } } });
                    if (enrollment) extra = { ...(enrollment.variables as Record<string, unknown>), ...extra };
               }
               const vars = contactVariables(contact, extra);
               const subject = renderTemplate(step.subject, vars);
               const body = renderTemplate(step.body, vars);
               return {
                    subject: subject.text,
                    body: composeBody(body.text, { signature: mailbox?.signature, legalFooter: ws.legal_footer, privacyUrl: ws.privacy_url, unsubscribeUrl: unsubscribeUrlFor('preview') }),
                    missing: [...new Set([...subject.missing, ...body.missing])],
                    to: contact.email,
                    from: mailbox ? (mailbox.display_name ? `${mailbox.display_name} <${mailbox.email}>` : mailbox.email) : null,
               };
          },
     ),
};
