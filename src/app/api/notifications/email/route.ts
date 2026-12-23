import { NextRequest, NextResponse } from 'next/server';
import { withUser } from '@/server/http/route';
import { assertRecipientOnBoard, assertTaskAccess } from '@/server/auth/access';
import { badRequest } from '@/server/rpc/errors';
import { sendTaskEmail, type TaskEmailRequest } from '@/server/services/taskEmail';

export const dynamic = 'force-dynamic';

/**
 * POST: sends a task notification e-mail.
 * The caller must be able to open the task and the recipient its board.
 * Respects the recipient's preferences and skips self-notifications.
 *
 * @param request - Body: {@link TaskEmailRequest}
 * @returns `{ success }`, `{ success, skipped, reason }` or an error
 */
export async function POST(request: NextRequest) {
     return withUser('notifications/email', async ({ db, user }) => {
          const body = (await request.json().catch(() => ({}))) as Partial<TaskEmailRequest>;
          if (!body.type || !body.taskId || !body.taskTitle || !body.boardId || !body.recipientId) throw badRequest('Missing required fields');
          if ([body.taskId, body.boardId, body.recipientId].some((v) => typeof v !== 'string')) throw badRequest('Invalid fields');

          const boardId = await assertTaskAccess(db, user, body.taskId);
          if (boardId !== body.boardId) throw badRequest('Task is on another board');
          await assertRecipientOnBoard(db, body.recipientId, boardId);

          const result = await sendTaskEmail(db, body as TaskEmailRequest, user.email);
          switch (result.status) {
               case 'sent':
                    return { success: true };
               case 'skipped':
                    return { success: true, skipped: true, reason: result.reason };
               case 'recipient_not_found':
                    return NextResponse.json({ error: 'Recipient not found' }, { status: 404 });
               default:
                    return NextResponse.json({ error: result.error }, { status: 500 });
          }
     });
}
