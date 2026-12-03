/**
 * Public API: one ticket.
 * GET    /api/public/tickets/:id - details with comments and attachments (read)
 * PUT    /api/public/tickets/:id - update (write)
 * DELETE /api/public/tickets/:id - delete (delete)
 *
 * @module app/api/public/tickets/[id]
 */

import { NextRequest } from 'next/server';
import { withPublicApi, jsonBody } from '@/server/public-api/handler';
import { getTicket, updateTicket, deleteTicket } from '@/server/public-api/tickets';
import { getStorage } from '@/server/storage/storage';
import type { UpdateTicketInput } from '@/app/lib/public-api/types';

interface RouteParams {
     params: Promise<{ id: string }>;
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns Ticket detail
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'read', 'ticket get', ({ db, api }) => getTicket(db, api.boardId, id));
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns Updated ticket
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'write', 'ticket update', async ({ db, api }) => updateTicket(db, api.boardId, id, await jsonBody<UpdateTicketInput>(request)));
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns Confirmation
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'delete', 'ticket delete', ({ db, api }) => deleteTicket(db, getStorage(), api.boardId, id));
}
