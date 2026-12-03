import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import { getSessionUser, isOwner } from '@/app/lib/server/session-user';
import { NokanRepository } from '@/app/lib/mcp/repository';

export const dynamic = 'force-dynamic';

/** Columns safe to send to the browser; the bot access token never leaves the server. */
const PUBLIC_COLUMNS = 'id, board_id, channel_id, channel_name, workspace_name, team_id, created_by, active, created_at';

/**
 * GET ?boardId=...: the board's Slack integration without its access token,
 * or { integration: null } when the board has none.
 */
export async function GET(request: NextRequest) {
     const user = await getSessionUser();
     if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

     const boardId = request.nextUrl.searchParams.get('boardId');
     if (!boardId) return NextResponse.json({ error: 'Missing boardId' }, { status: 400 });

     const db = getSupabaseAdmin();
     if (!isOwner(user)) {
          try {
               await new NokanRepository(db, user.id).requireBoard(boardId);
          } catch {
               return NextResponse.json({ error: 'Board not found' }, { status: 404 });
          }
     }

     const { data, error } = await db.from('slack_integrations').select(PUBLIC_COLUMNS).eq('board_id', boardId).maybeSingle();
     if (error) return NextResponse.json({ error: 'Database error' }, { status: 500 });

     return NextResponse.json({ integration: data ?? null });
}
