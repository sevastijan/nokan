/**
 * Row-to-DTO helpers shared by procedures.
 *
 * @module server/rpc/mappers
 */

import type { User } from '@/app/types/globalTypes';

/** User columns shown next to boards and tasks (avatar card). */
export const USER_CARD = { id: true, name: true, email: true, image: true, custom_name: true, custom_image: true } as const;

/** Row shape selected with {@link USER_CARD}. */
export interface UserCardRow {
     id: string;
     name: string | null;
     email: string;
     image: string | null;
     custom_name: string | null;
     custom_image: string | null;
}

/**
 * Maps a user row to the User the UI expects, dropping nulls to undefined.
 *
 * @param u - User columns.
 * @returns User.
 */
export function toUser(u: UserCardRow): User {
     return {
          id: u.id,
          name: u.name ?? '',
          email: u.email ?? '',
          image: u.image ?? undefined,
          custom_name: u.custom_name ?? undefined,
          custom_image: u.custom_image ?? undefined,
     } as User;
}

/**
 * Users of collaborator rows, skipping rows whose user no longer exists.
 *
 * @param rows - task_collaborators rows with the `users` relation.
 * @returns Users.
 */
export function collaboratorsOf(rows: { users: UserCardRow | null }[]): User[] {
     return rows.flatMap((r) => (r.users ? [toUser(r.users)] : []));
}
