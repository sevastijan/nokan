/**
 * OAuth client of the outreach Google app. An owner pastes the client id and
 * secret in Outreach (no server env change); the secret is stored encrypted in
 * app_settings. Env OUTREACH_GOOGLE_CLIENT_ID / _SECRET, when set, win.
 *
 * @module server/outreach/googleConfig
 */

import type { Db } from '@/server/db/client';
import { decryptSecret, encryptSecret } from './crypto';
import type { GoogleClient } from './drivers/gmail';

const ID_KEY = 'outreach.google_client_id';
const SECRET_KEY = 'outreach.google_client_secret';

/**
 * @param db - Prisma client.
 * @returns The client, or null when not configured.
 */
export async function getGoogleClient(db: Db): Promise<GoogleClient | null> {
     if (process.env.OUTREACH_GOOGLE_CLIENT_ID && process.env.OUTREACH_GOOGLE_CLIENT_SECRET) {
          return { clientId: process.env.OUTREACH_GOOGLE_CLIENT_ID, clientSecret: process.env.OUTREACH_GOOGLE_CLIENT_SECRET };
     }
     const rows = await db.app_settings.findMany({ where: { key: { in: [ID_KEY, SECRET_KEY] } } });
     const id = rows.find((r) => r.key === ID_KEY)?.value;
     const secret = rows.find((r) => r.key === SECRET_KEY)?.value;
     if (!id || !secret) return null;
     return { clientId: id, clientSecret: decryptSecret(secret) };
}

/**
 * Stores the client (owners only, checked by the caller).
 *
 * @param db - Prisma client.
 * @param client - Id and secret as pasted.
 */
export async function saveGoogleClient(db: Db, client: GoogleClient): Promise<void> {
     const now = new Date();
     await db.$transaction([
          db.app_settings.upsert({ where: { key: ID_KEY }, create: { key: ID_KEY, value: client.clientId, updated_at: now }, update: { value: client.clientId, updated_at: now } }),
          db.app_settings.upsert({ where: { key: SECRET_KEY }, create: { key: SECRET_KEY, value: encryptSecret(client.clientSecret), updated_at: now }, update: { value: encryptSecret(client.clientSecret), updated_at: now } }),
     ]);
}

/**
 * @param db - Prisma client.
 * @returns Whether a client is configured and where it comes from; never the secret.
 */
export async function describeGoogleClient(db: Db): Promise<{ configured: boolean; source: 'env' | 'settings' | null; clientId: string | null }> {
     if (process.env.OUTREACH_GOOGLE_CLIENT_ID && process.env.OUTREACH_GOOGLE_CLIENT_SECRET) return { configured: true, source: 'env', clientId: process.env.OUTREACH_GOOGLE_CLIENT_ID };
     const id = await db.app_settings.findUnique({ where: { key: ID_KEY } });
     const secret = await db.app_settings.findUnique({ where: { key: SECRET_KEY } });
     return { configured: !!(id && secret), source: id && secret ? 'settings' : null, clientId: id?.value ?? null };
}
