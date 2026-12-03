import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { getDb } from '@/server/db/client';
import { sendPush, type PushPayload } from '@/server/services/push';

/**
 * POST: sends a push notification to a user's devices.
 * Requires a signed-in caller.
 *
 * @param req - Body: {@link PushPayload}
 * @returns `{ success, sent }` or `{ success, skipped, reason }`
 */
export async function POST(req: NextRequest) {
     const token = await getToken({ req });
     if (!token?.email) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
     }

     const payload: PushPayload = await req.json();
     if (!payload.userId || !payload.title) {
          return NextResponse.json({ error: 'Missing userId or title' }, { status: 400 });
     }

     const result = await sendPush(getDb(), payload);
     if ('skipped' in result) return NextResponse.json({ success: true, skipped: true, reason: result.skipped });
     return NextResponse.json({ success: true, sent: result.sent });
}
