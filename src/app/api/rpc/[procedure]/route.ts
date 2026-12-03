import { NextRequest, NextResponse } from 'next/server';
import { dispatch } from '@/server/rpc/dispatch';

export const dynamic = 'force-dynamic';

/**
 * POST /api/rpc/<procedure> with body { args }: runs a server procedure for the
 * signed-in user. Answers { data } or { error } with the matching HTTP status.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ procedure: string }> }) {
     const { procedure } = await context.params;
     const body = (await request.json().catch(() => ({}))) as { args?: unknown };
     const outcome = await dispatch(procedure, body.args);
     if (outcome.ok) return NextResponse.json({ data: outcome.data });
     return NextResponse.json({ error: outcome.error }, { status: outcome.status });
}
