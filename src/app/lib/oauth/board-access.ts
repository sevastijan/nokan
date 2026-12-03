/**
 * Board access checks for OAuth grants limited to one board (scope nokan:tickets).
 *
 * @module lib/oauth/board-access
 */

import { getSupabaseAdmin } from '@/app/lib/supabase';
import { NokanRepository, type BoardSummary } from '@/app/lib/mcp/repository';

/**
 * Boards the user can grant access to: owned and shared through a team.
 *
 * @param userId - Signed-in user
 * @returns Boards sorted by title
 */
export async function listGrantableBoards(userId: string): Promise<BoardSummary[]> {
     return new NokanRepository(getSupabaseAdmin(), userId).listBoards();
}

/**
 * @param userId - User to check
 * @param boardId - Board id
 * @returns True when the user owns the board or reaches it through a team
 */
export async function userCanAccessBoard(userId: string, boardId: string): Promise<boolean> {
     const boards = await new NokanRepository(getSupabaseAdmin(), userId).accessibleBoards();
     return boards.has(boardId);
}
