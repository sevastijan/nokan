/**
 * Pixel in the automatic e-mail to a lead: counts an opening and answers with a
 * transparent GIF. Every answer looks the same, so the address reveals nothing.
 *
 * @module app/l/o/[token]/route
 */

import { getDb } from '@/server/db/client';
import { readOpenToken } from '@/server/leadAutomation/mail';
import { recordOpen } from '@/server/leadAutomation/opens';

export const dynamic = 'force-dynamic';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** Counts the opening and returns the image. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
     const id = readOpenToken((await params).token);
     if (id) await recordOpen(getDb(), id).catch((err) => console.error('[leads] open not recorded', err));
     return new Response(new Uint8Array(GIF), { headers: { 'content-type': 'image/gif', 'content-length': String(GIF.length), 'cache-control': 'no-store, private' } });
}
