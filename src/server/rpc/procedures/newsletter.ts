/**
 * Newsletter lists and subscribers of an outreach space: list settings
 * (admins), subscriber browsing, CSV import and opt-out (senders), erasure
 * (admins). Every change lands in the space's audit log.
 *
 * @module server/rpc/procedures/newsletter
 */

import { CONSENT_SOURCE } from '@/server/newsletter/audience';
import type { Prisma } from '@/generated/prisma/client';
import type { NewsletterSettings, NewsletterImportResult, NewsletterImportRow, NewsletterList, NewsletterListInput, NewsletterSource, NewsletterSubscriber, NewsletterSubscriberPage, NewsletterSubscriberStatus } from '@/app/types/newsletterTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import { assertOutreachRole, auditOutreach, requireId } from '@/server/outreach/access';
import { assertListRole, newPublicKey, normaliseOrigins, optionalEmail, optionalHexColor, optionalHttpsUrl, optionalText } from '@/server/newsletter/lists';
import { addSubscribers, MAX_IMPORT } from '@/server/newsletter/subscribers';
import { encryptSecret } from '@/server/outreach/crypto';
import { getAppUrl } from '@/app/lib/oauth/config';

/** Every status, for counts and filters. */
const STATUSES: readonly NewsletterSubscriberStatus[] = ['pending', 'subscribed', 'unsubscribed', 'bounced', 'complained'];

/** Subscribers per page. */
const PAGE = 100;

type ListRow = Prisma.newsletter_listsGetPayload<Record<string, never>>;
type SubscriberRow = Prisma.newsletter_subscribersGetPayload<Record<string, never>>;

/**
 * @param row - List row.
 * @param counts - Subscribers per status.
 * @returns List for the client.
 */
function toList(row: ListRow, counts: Partial<Record<NewsletterSubscriberStatus, number>> = {}): NewsletterList {
     return {
          id: row.id,
          workspace_id: row.workspace_id,
          name: row.name,
          description: row.description,
          from_name: row.from_name,
          from_email: row.from_email,
          reply_to: row.reply_to,
          public_key: row.public_key,
          allowed_origins: row.allowed_origins ?? [],
          confirm_redirect_url: row.confirm_redirect_url,
          brand_logo_url: row.brand_logo_url,
          brand_color: row.brand_color,
          brand_background: row.brand_background,
          counts: Object.fromEntries(STATUSES.map((s) => [s, counts[s] ?? 0])) as NewsletterList['counts'],
          created_at: row.created_at.toISOString(),
     };
}

/**
 * @param row - Subscriber row.
 * @returns Subscriber for the client.
 */
function toSubscriber(row: SubscriberRow): NewsletterSubscriber {
     return {
          id: row.id,
          email: row.email,
          name: row.name,
          status: row.status as NewsletterSubscriberStatus,
          source: row.source as NewsletterSource,
          consent_text: row.consent_text,
          consent_at: row.consent_at?.toISOString() ?? null,
          confirmed_at: row.confirmed_at?.toISOString() ?? null,
          unsubscribed_at: row.unsubscribed_at?.toISOString() ?? null,
          created_at: row.created_at.toISOString(),
     };
}

/**
 * Validates list fields from the client.
 *
 * @param data - Fields as sent.
 * @param partial - Whether missing fields stay unchanged (update) or the name is required (create).
 * @returns Data for Prisma.
 */
function listData(data: Partial<NewsletterListInput> | undefined, partial: boolean): Prisma.newsletter_listsUncheckedUpdateInput {
     const input = data ?? {};
     const out: Prisma.newsletter_listsUncheckedUpdateInput = {};
     if (!partial || input.name !== undefined) {
          const name = optionalText(input.name, 120);
          if (!name) throw badRequest('Podaj nazwę listy');
          out.name = name;
     }
     if (input.description !== undefined) out.description = optionalText(input.description, 500);
     if (input.from_name !== undefined) out.from_name = optionalText(input.from_name, 120);
     if (input.from_email !== undefined) out.from_email = optionalEmail(input.from_email, 'nadawca');
     if (input.reply_to !== undefined) out.reply_to = optionalEmail(input.reply_to, 'odpowiedzi do');
     if (input.allowed_origins !== undefined) out.allowed_origins = normaliseOrigins(input.allowed_origins);
     if (input.confirm_redirect_url !== undefined) out.confirm_redirect_url = optionalHttpsUrl(input.confirm_redirect_url);
     if (input.brand_logo_url !== undefined) out.brand_logo_url = optionalHttpsUrl(input.brand_logo_url);
     if (input.brand_color !== undefined) out.brand_color = optionalHexColor(input.brand_color, 'kolor akcentu');
     if (input.brand_background !== undefined) out.brand_background = optionalHexColor(input.brand_background, 'kolor tła');
     return out;
}

/**
 * @param err - Error from Prisma.
 * @returns Whether it is a unique-constraint violation.
 */
function isUniqueViolation(err: unknown): boolean {
     return !!err && typeof err === 'object' && (err as { code?: string }).code === 'P2002';
}

/** Resend webhook signing secrets start with "whsec_". */
const WEBHOOK_SECRET_RE = /^whsec_[A-Za-z0-9+/=]{16,200}$/;

/** Resend API keys start with "re_". */
const RESEND_KEY_RE = /^re_[A-Za-z0-9_-]{10,200}$/;

export const newsletterProcedures = {
     /** Connection state of the space's newsletter sending (admins). Secrets never leave the server. */
     getNewsletterSettings: procedure<string, NewsletterSettings>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const ws = await db.outreach_workspaces.findUniqueOrThrow({ where: { id: workspaceId }, select: { newsletter_resend_key: true, newsletter_webhook_secret: true } });
          const base = getAppUrl();
          return { resend_configured: !!ws.newsletter_resend_key, webhook_configured: !!ws.newsletter_webhook_secret, subscribe_url: `${base}/api/newsletter/subscribe`, webhook_url: `${base}/api/newsletter/webhook/${workspaceId}` };
     }),

     /** Saves (or with an empty value removes) the space's Resend API key (admins). */
     saveNewsletterResendKey: procedure<{ workspaceId: string; apiKey: string }, { configured: boolean }>(async ({ db, user }, { workspaceId, apiKey }) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const key = typeof apiKey === 'string' ? apiKey.trim() : '';
          if (key && !RESEND_KEY_RE.test(key)) throw badRequest('Klucz Resend zaczyna się od "re_"');
          await db.outreach_workspaces.update({ where: { id: workspaceId }, data: { newsletter_resend_key: key ? encryptSecret(key) : null, updated_at: new Date() } });
          await auditOutreach(db, workspaceId, user.id, key ? 'newsletter.resend_key_saved' : 'newsletter.resend_key_removed');
          return { configured: !!key };
     }),

     /** Saves (or with an empty value removes) the Resend webhook signing secret (admins). */
     saveNewsletterWebhookSecret: procedure<{ workspaceId: string; secret: string }, { configured: boolean }>(async ({ db, user }, { workspaceId, secret }) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const value = typeof secret === 'string' ? secret.trim() : '';
          if (value && !WEBHOOK_SECRET_RE.test(value)) throw badRequest('Sekret webhooka Resend zaczyna się od "whsec_"');
          await db.outreach_workspaces.update({ where: { id: workspaceId }, data: { newsletter_webhook_secret: value ? encryptSecret(value) : null, updated_at: new Date() } });
          await auditOutreach(db, workspaceId, user.id, value ? 'newsletter.webhook_saved' : 'newsletter.webhook_removed');
          return { configured: !!value };
     }),

     /** Lists of a space with subscriber counts (viewers and up). */
     getNewsletterLists: procedure<string, NewsletterList[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'viewer');
          const rows = await db.newsletter_lists.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'asc' } });
          if (!rows.length) return [];
          const grouped = await db.newsletter_subscribers.groupBy({ by: ['list_id', 'status'], where: { list_id: { in: rows.map((r) => r.id) } }, _count: { _all: true } });
          return rows.map((row) => toList(row, Object.fromEntries(grouped.filter((g) => g.list_id === row.id).map((g) => [g.status, g._count._all]))));
     }),

     /** Creates a list (admins). */
     createNewsletterList: procedure<{ workspaceId: string; data: NewsletterListInput }, NewsletterList>(async ({ db, user }, { workspaceId, data }) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          try {
               const row = await db.newsletter_lists.create({ data: { ...(listData(data, false) as Prisma.newsletter_listsUncheckedCreateInput), workspace_id: workspaceId, public_key: newPublicKey(), created_by: user.id } });
               await auditOutreach(db, workspaceId, user.id, 'newsletter.list_created', { list_id: row.id, name: row.name });
               return toList(row);
          } catch (err) {
               if (isUniqueViolation(err)) throw badRequest('Lista o tej nazwie już istnieje');
               throw err;
          }
     }),

     /** Changes list settings (admins). */
     updateNewsletterList: procedure<{ id: string; data: Partial<NewsletterListInput> }, { id: string }>(async ({ db, user }, { id, data }) => {
          const list = await assertListRole(db, user, id, 'admin');
          try {
               await db.newsletter_lists.update({ where: { id: list.id }, data: { ...listData(data, true), updated_at: new Date() } });
          } catch (err) {
               if (isUniqueViolation(err)) throw badRequest('Lista o tej nazwie już istnieje');
               throw err;
          }
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.list_updated', { list_id: list.id, fields: Object.keys(data ?? {}) });
          return { id: list.id };
     }),

     /** Deletes a list with its subscribers and issues (admins). */
     deleteNewsletterList: procedure<string, { id: string }>(async ({ db, user }, id) => {
          const list = await assertListRole(db, user, id, 'admin');
          await db.newsletter_lists.delete({ where: { id: list.id } });
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.list_deleted', { name: list.name });
          return { id: list.id };
     }),

     /** A page of subscribers, newest first, with an optional status and search filter (senders). */
     getNewsletterSubscribers: procedure<{ listId: string; status?: NewsletterSubscriberStatus | null; search?: string; offset?: number }, NewsletterSubscriberPage>(async ({ db, user }, { listId, status, search, offset }) => {
          const list = await assertListRole(db, user, listId, 'sender');
          if (status && !STATUSES.includes(status)) throw badRequest('Unknown status');
          const term = typeof search === 'string' ? search.trim().slice(0, 100) : '';
          const where: Prisma.newsletter_subscribersWhereInput = {
               list_id: list.id,
               ...(status ? { status } : {}),
               ...(term ? { OR: [{ email: { contains: term.toLowerCase() } }, { name: { contains: term, mode: 'insensitive' } }] } : {}),
          };
          const skip = Number.isInteger(offset) && offset! > 0 ? offset! : 0;
          const [items, total] = await Promise.all([db.newsletter_subscribers.findMany({ where, orderBy: [{ created_at: 'desc' }, { email: 'asc' }], skip, take: PAGE }), db.newsletter_subscribers.count({ where })]);
          return { items: items.map(toSubscriber), total };
     }),

     /**
      * Imports addresses that already gave consent elsewhere (senders). The
      * consent text is required and stored on every row as proof.
      */
     importNewsletterSubscribers: procedure<{ listId: string; rows: NewsletterImportRow[]; consentText: string }, NewsletterImportResult>(async ({ db, user }, { listId, rows, consentText }) => {
          const list = await assertListRole(db, user, listId, 'sender');
          if (!Array.isArray(rows) || rows.length === 0) throw badRequest('Brak adresów do importu');
          if (rows.length > MAX_IMPORT) throw badRequest(`Najwyżej ${MAX_IMPORT} adresów naraz`);
          const consent = optionalText(consentText, 500);
          if (!consent || consent.length < 10) throw badRequest('Opisz, skąd pochodzi zgoda (np. "formularz na heywesele.pl, 2025")');
          const result = await addSubscribers(db, { listId: list.id, workspaceId: list.workspace_id, rows, status: 'subscribed', source: 'import', consentText: consent, userId: user.id });
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.imported', { list_id: list.id, added: result.added, consent });
          return result;
     }),

     /** Marks a subscriber as unsubscribed, e.g. after a request by e-mail (senders). */
     unsubscribeNewsletterSubscriber: procedure<{ listId: string; id: string }, { id: string }>(async ({ db, user }, { listId, id }) => {
          const list = await assertListRole(db, user, listId, 'sender');
          const row = await db.newsletter_subscribers.findFirst({ where: { id: requireId(id, 'subscriber id'), list_id: list.id } });
          if (!row) throw notFound('Subscriber not found');
          if (row.status === 'unsubscribed') return { id: row.id };
          const now = new Date();
          await db.newsletter_subscribers.update({ where: { id: row.id }, data: { status: 'unsubscribed', unsubscribed_at: now, updated_at: now } });
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.unsubscribed', { list_id: list.id, subscriber_id: row.id });
          return { id: row.id };
     }),

     /** Erases a subscriber and their delivery history (admins, GDPR erasure requests). */
     deleteNewsletterSubscriber: procedure<{ listId: string; id: string }, { id: string }>(async ({ db, user }, { listId, id }) => {
          const list = await assertListRole(db, user, listId, 'admin');
          const row = await db.newsletter_subscribers.findFirst({ where: { id: requireId(id, 'subscriber id'), list_id: list.id } });
          if (!row) throw notFound('Subscriber not found');
          // A contact who joined through a campaign consent would be added again by the next issue sent to
          // consents, so the row stays as "unsubscribed" instead of disappearing
          if (row.source === CONSENT_SOURCE) await db.newsletter_subscribers.update({ where: { id: row.id }, data: { status: 'unsubscribed', unsubscribed_at: row.unsubscribed_at ?? new Date(), updated_at: new Date() } });
          else await db.newsletter_subscribers.delete({ where: { id: row.id } });
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.subscriber_deleted', { list_id: list.id });
          return { id: row.id };
     }),
};
