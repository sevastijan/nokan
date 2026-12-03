/**
 * POST /api/realtime/typing: tells the other members of a chat channel (or
 * thread) that the caller is typing.
 *
 * @module app/api/realtime/typing
 */

import { withUser } from '@/server/http/route';
import { badRequest } from '@/server/rpc/errors';
import { assertMember } from '@/server/rpc/procedures/chat';
import { getHub, channelMembers } from '@/server/realtime/hub';

export const dynamic = 'force-dynamic';

/**
 * @param request - JSON { channelId, name } where channelId may be "thread:<parentId>"
 * @returns { success: true }
 */
export async function POST(request: Request) {
     return withUser('realtime/typing', async ({ db, user }) => {
          const body = (await request.json().catch(() => ({}))) as { channelId?: unknown; name?: unknown };
          const key = typeof body.channelId === 'string' ? body.channelId : '';
          if (!key) throw badRequest('channelId is required');

          // Thread keys carry the parent message; typing goes to its channel's members
          let channelId = key;
          if (key.startsWith('thread:')) {
               const parent = await db.chat_messages.findUnique({ where: { id: key.slice(7) }, select: { channel_id: true } }).catch(() => null);
               if (!parent) throw badRequest('Unknown thread');
               channelId = parent.channel_id;
          }
          await assertMember(db, user, channelId);
          const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : (user.name ?? user.email);
          const others = (await channelMembers(db, channelId)).filter((id) => id !== user.id);
          getHub().deliver(others, { type: 'typing', channelId: key, userId: user.id, name });
          return { success: true };
     });
}
