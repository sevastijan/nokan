/**
 * What "a reply waits for a person" means, in one place: the filter, the count
 * per space and the address of a conversation. Kept apart from the rest of the
 * replies inbox so reply detection and the space lists can use it without
 * pulling in the procedures.
 *
 * @module server/outreach/replyQueue
 */

import type { Db } from '@/server/db/client';

/** A reply nobody handled yet. Auto-replies and bounces never count. */
export const WAITING_REPLY = { direction: 'in', kind: 'reply', handled_at: null } as const;

/**
 * @param workspaceId - Space.
 * @param enrollmentId - Conversation (the recipient's enrollment).
 * @returns Path of the conversation in the replies tab.
 */
export function replyPath(workspaceId: string, enrollmentId: string): string {
     return `/outreach/${workspaceId}?tab=replies&reply=${enrollmentId}`;
}

/**
 * Conversations waiting in each space.
 *
 * @param db - Prisma client.
 * @param workspaceIds - Spaces to count.
 * @returns Number of waiting conversations per space (spaces with none are missing).
 */
export async function waitingReplyCounts(db: Db, workspaceIds: string[]): Promise<Map<string, number>> {
     const counts = new Map<string, number>();
     if (!workspaceIds.length) return counts;
     const rows = await db.outreach_messages.findMany({
          where: { ...WAITING_REPLY, outreach_enrollments: { outreach_sequences: { workspace_id: { in: workspaceIds } } } },
          distinct: ['enrollment_id'],
          select: { outreach_enrollments: { select: { outreach_sequences: { select: { workspace_id: true } } } } },
     });
     for (const r of rows) {
          const id = r.outreach_enrollments.outreach_sequences.workspace_id;
          counts.set(id, (counts.get(id) ?? 0) + 1);
     }
     return counts;
}
