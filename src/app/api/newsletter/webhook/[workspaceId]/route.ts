/**
 * Resend webhook of one outreach space. Register this URL in Resend with the
 * events email.delivered, email.bounced and email.complained, then paste the
 * signing secret in the space's Newsletter tab. Unsigned or stale requests get
 * 401; a space without a secret gets 404.
 *
 * @module app/api/newsletter/webhook/[workspaceId]/route
 */

import { getDb } from '@/server/db/client';
import { decryptSecret } from '@/server/outreach/crypto';
import { applyResendEvent, verifySvixSignature, type ResendEvent } from '@/server/newsletter/webhook';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ workspaceId: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Receives one event. */
export async function POST(req: Request, { params }: Params): Promise<Response> {
     const { workspaceId } = await params;
     if (!UUID_RE.test(workspaceId)) return new Response('Not found', { status: 404 });
     const db = getDb();
     const ws = await db.outreach_workspaces.findUnique({ where: { id: workspaceId }, select: { newsletter_webhook_secret: true } });
     if (!ws?.newsletter_webhook_secret) return new Response('Not found', { status: 404 });
     const body = await req.text();
     const ok = verifySvixSignature(decryptSecret(ws.newsletter_webhook_secret), { id: req.headers.get('svix-id'), timestamp: req.headers.get('svix-timestamp'), signature: req.headers.get('svix-signature') }, body);
     if (!ok) return new Response('Invalid signature', { status: 401 });
     let event: ResendEvent;
     try {
          event = JSON.parse(body) as ResendEvent;
     } catch {
          return new Response('Invalid JSON', { status: 400 });
     }
     const outcome = await applyResendEvent(db, workspaceId, event);
     return Response.json({ ok: true, outcome });
}
