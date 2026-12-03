/**
 * Workspace settings (Slack app credentials). Everyone signed in may read;
 * secrets are returned to owners only. Owners write.
 *
 * @module app/api/app-settings
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { isOwner } from '@/server/auth/current-user';
import { badRequest, forbidden } from '@/server/rpc/errors';

export const dynamic = 'force-dynamic';

/** Keys only owners may read; everyone else only learns whether they are set. */
const SECRET_KEYS = new Set(['slack_client_secret']);

/** Keys that may be written through this endpoint. */
const WRITABLE_KEYS = new Set(['slack_client_id', 'slack_client_secret']);

/**
 * @returns { settings: { [key]: value } } with secrets blanked for non-owners
 */
export async function GET() {
     return withUser('app-settings', async ({ db, user }) => {
          const rows = await db.app_settings.findMany({ select: { key: true, value: true } });
          const owner = isOwner(user);
          const settings: Record<string, string> = {};
          for (const row of rows) settings[row.key] = SECRET_KEYS.has(row.key) && !owner ? '' : (row.value ?? '');
          return { settings };
     });
}

/**
 * @param request - Incoming request (JSON: { key, value })
 * @returns { success: true }
 */
export async function PUT(request: NextRequest) {
     return withUser('app-settings', async ({ db, user }) => {
          if (!isOwner(user)) throw forbidden();
          const body = (await request.json().catch(() => null)) as { key?: unknown; value?: unknown } | null;
          const key = typeof body?.key === 'string' ? body.key : '';
          const value = typeof body?.value === 'string' ? body.value : '';
          if (!WRITABLE_KEYS.has(key)) throw badRequest('Unknown setting');
          await db.app_settings.upsert({ where: { key }, update: { value, updated_at: new Date() }, create: { key, value } });
          return { success: true };
     });
}
