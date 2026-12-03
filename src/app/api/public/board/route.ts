/**
 * GET /api/public/board: board info, columns, statuses, priorities and token permissions.
 * Requires: read permission.
 *
 * @module app/api/public/board
 */

import { NextRequest } from 'next/server';
import { withPublicApi } from '@/server/public-api/handler';
import { getBoardInfo } from '@/server/public-api/tickets';

/**
 * @param request - Incoming request
 * @returns Board info
 */
export async function GET(request: NextRequest) {
     return withPublicApi(request, 'read', 'board', ({ db, api }) => getBoardInfo(db, api));
}
