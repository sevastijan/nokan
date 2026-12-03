/**
 * Public API: tickets of the token's board.
 * GET  /api/public/tickets - list (read permission)
 * POST /api/public/tickets - create (write permission; idempotent by external_source + external_id)
 *
 * @module app/api/public/tickets
 */

import { NextRequest } from 'next/server';
import { withPublicApi, jsonBody } from '@/server/public-api/handler';
import { listTickets, createTicket } from '@/server/public-api/tickets';
import type { CreateTicketInput } from '@/app/lib/public-api/types';

/**
 * @param request - Incoming request
 * @returns Paginated tickets
 */
export async function GET(request: NextRequest) {
     return withPublicApi(request, 'read', 'tickets list', ({ db, api }) => listTickets(db, api.boardId, request.nextUrl.searchParams));
}

/**
 * @param request - Incoming request
 * @returns Created (201) or replayed (200) ticket
 */
export async function POST(request: NextRequest) {
     return withPublicApi(request, 'write', 'tickets create', async ({ db, api }) => createTicket(db, api.boardId, await jsonBody<CreateTicketInput>(request)));
}
