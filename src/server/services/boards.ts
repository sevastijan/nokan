/**
 * Board creation shared by "new board" and "board from template".
 *
 * @module server/services/boards
 */

import type { Prisma } from '@/generated/prisma/client';

/**
 * Creates a board plus a team named after it holding the creator and members.
 * Run inside a transaction.
 *
 * @param tx - Prisma transaction client.
 * @param input - Title, owner and extra members.
 * @returns The new board row.
 */
export async function createBoardWithTeam(tx: Prisma.TransactionClient, input: { title: string; userId: string; memberIds?: string[] }) {
     const board = await tx.boards.create({ data: { title: input.title, user_id: input.userId } });
     const team = await tx.teams.create({ data: { board_id: board.id, name: input.title }, select: { id: true } });
     const members = Array.from(new Set([input.userId, ...(input.memberIds ?? [])]));
     await tx.team_members.createMany({ data: members.map((uid) => ({ team_id: team.id, user_id: uid })) });
     return board;
}
