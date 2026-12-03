/**
 * Public API: comments of a ticket.
 * GET  /api/public/tickets/:id/comments - list (read)
 * POST /api/public/tickets/:id/comments - add as an outside author (write)
 *
 * @module app/api/public/tickets/[id]/comments
 */

import { NextRequest } from 'next/server';
import { withPublicApi, jsonBody } from '@/server/public-api/handler';
import { listComments, addComment } from '@/server/public-api/tickets';
import type { CreateCommentInput } from '@/app/lib/public-api/types';

interface RouteParams {
     params: Promise<{ id: string }>;
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns Comments, newest first
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'read', 'comments list', ({ db, api }) => listComments(db, api.boardId, id));
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns 201 with the comment
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'write', 'comments add', async ({ db, api }) => addComment(db, api.boardId, id, await jsonBody<CreateCommentInput>(request)));
}
