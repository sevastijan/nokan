/**
 * Public API: attachments of a ticket.
 * GET  /api/public/tickets/:id/attachments - list (read)
 * POST /api/public/tickets/:id/attachments - upload multipart field "file" (write)
 *
 * @module app/api/public/tickets/[id]/attachments
 */

import { NextRequest } from 'next/server';
import { withPublicApi } from '@/server/public-api/handler';
import { listAttachments, addAttachment } from '@/server/public-api/tickets';
import { getStorage } from '@/server/storage/storage';
import { formFile } from '@/server/http/route';
import { badRequest } from '@/server/rpc/errors';

interface RouteParams {
     params: Promise<{ id: string }>;
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns Attachments, newest first
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'read', 'attachments list', ({ db, api }) => listAttachments(db, api.boardId, id));
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns 201 with the attachment
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
     const { id } = await params;
     return withPublicApi(request, 'write', 'attachments add', async ({ db, api }) => {
          const form = await request.formData().catch(() => {
               throw badRequest('Invalid form data. Use multipart/form-data.');
          });
          return addAttachment(db, getStorage(), api.boardId, id, formFile(form));
     });
}
