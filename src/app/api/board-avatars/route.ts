/**
 * Avatars of several boards (POST JSON { boardIds }).
 *
 * @module app/api/board-avatars
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { boardAvatars } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * @param req - Incoming request
 * @returns { avatars: { [boardId]: url } }
 */
export async function POST(req: NextRequest) {
     return withUser('board-avatars', async () => {
          const body = (await req.json().catch(() => ({}))) as { boardIds?: unknown };
          const ids = Array.isArray(body.boardIds) ? body.boardIds.filter((id): id is string => typeof id === 'string').slice(0, 500) : [];
          return { avatars: await boardAvatars(getStorage(), ids) };
     });
}
