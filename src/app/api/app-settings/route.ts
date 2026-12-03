import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import { getSessionUser, isOwner } from '@/app/lib/server/session-user';

export const dynamic = 'force-dynamic';

/** Keys only owners may read; everyone else only learns whether they are set. */
const SECRET_KEYS = new Set(['slack_client_secret']);

/** Keys that may be written through this endpoint. */
const WRITABLE_KEYS = new Set(['slack_client_id', 'slack_client_secret']);

/**
 * GET: workspace settings as a key/value map.
 * Secret values are returned to owners only; for others they are blanked.
 */
export async function GET() {
     const user = await getSessionUser();
     if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

     const { data, error } = await getSupabaseAdmin().from('app_settings').select('key, value');
     if (error) return NextResponse.json({ error: 'Database error' }, { status: 500 });

     const owner = isOwner(user);
     const settings: Record<string, string> = {};
     for (const row of (data ?? []) as Array<{ key: string; value: string }>) {
          settings[row.key] = SECRET_KEYS.has(row.key) && !owner ? '' : row.value;
     }
     return NextResponse.json({ settings });
}

/**
 * PUT: upsert one setting. Owners only.
 * Body: { key: string, value: string }
 */
export async function PUT(request: NextRequest) {
     const user = await getSessionUser();
     if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
     if (!isOwner(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

     const body = (await request.json().catch(() => null)) as { key?: unknown; value?: unknown } | null;
     const key = typeof body?.key === 'string' ? body.key : '';
     const value = typeof body?.value === 'string' ? body.value : '';
     if (!WRITABLE_KEYS.has(key)) return NextResponse.json({ error: 'Unknown setting' }, { status: 400 });

     const { error } = await getSupabaseAdmin()
          .from('app_settings')
          .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
     if (error) return NextResponse.json({ error: 'Database error' }, { status: 500 });

     return NextResponse.json({ success: true });
}
