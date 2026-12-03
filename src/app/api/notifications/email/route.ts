import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { getDb } from '@/server/db/client';
import { sendTaskEmail, type TaskEmailRequest } from '@/server/services/taskEmail';

/**
 * POST: sends a task notification e-mail.
 * Respects the recipient's preferences and skips self-notifications.
 *
 * @param request - Body: {@link TaskEmailRequest}
 * @returns `{ success }`, `{ success, skipped, reason }` or an error
 */
export async function POST(request: NextRequest) {
     try {
          const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
          if (!token?.email) {
               return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
          }

          const body: TaskEmailRequest = await request.json();
          if (!body.type || !body.taskId || !body.taskTitle || !body.boardId || !body.recipientId) {
               return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
          }

          const result = await sendTaskEmail(getDb(), body, token.email);
          switch (result.status) {
               case 'sent':
                    return NextResponse.json({ success: true });
               case 'skipped':
                    return NextResponse.json({ success: true, skipped: true, reason: result.reason });
               case 'recipient_not_found':
                    return NextResponse.json({ error: 'Recipient not found' }, { status: 404 });
               default:
                    return NextResponse.json({ error: result.error }, { status: 500 });
          }
     } catch (error) {
          console.error('Email notification error:', error);
          return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
     }
}
