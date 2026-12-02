/**
 * Posts a task change made in the UI to the board's Slack channel.
 * The sending logic lives in `sendSlackNotification`, shared with MCP and the public API.
 *
 * @module app/api/slack/send
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendSlackNotification } from '@/app/lib/slack/sendSlackNotification';
import type { SlackNotificationPayload } from '@/app/types/slackTypes';

export const dynamic = 'force-dynamic';

/**
 * @returns Supabase client with the service role key
 */
function getServiceSupabase() {
     return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SERVICE_ROLE_KEY!);
}

/**
 * @param req - JSON body: SlackNotificationPayload
 * @returns `{ success, skipped?, reason?, deactivated? }`
 */
export async function POST(req: NextRequest) {
     try {
          const body = (await req.json()) as SlackNotificationPayload;
          const { boardId, taskId, taskTitle, changeType } = body;
          if (!boardId || !taskId || !taskTitle || !changeType) {
               return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
          }

          const result = await sendSlackNotification(getServiceSupabase(), body);
          if (result.sent) return NextResponse.json({ success: true });
          if (result.reason === 'no_integration') return NextResponse.json({ success: true, skipped: true, reason: 'no_integration' });
          if (result.reason === 'deactivated') return NextResponse.json({ success: false, deactivated: true });
          return NextResponse.json({ success: false });
     } catch (error) {
          console.error('[slack/send] error:', error);
          return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
     }
}
