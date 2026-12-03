import { useState, useEffect, useCallback } from 'react';
import { callRpc } from '@/app/store/rpcBaseQuery';

import type { User } from '@/app/types/globalTypes';

interface UseAvailableUsersResult {
     availableUsers: User[];
     fetchAvailableUsers: () => Promise<void>;
}

/**
 * Users that can be picked on a task: the board's team members, or everybody
 * when no board is given.
 *
 * @param boardId - Board of the task.
 * @returns Users and a refetch function.
 */
export const useAvailableUsers = (boardId?: string): UseAvailableUsersResult => {
     const [availableUsers, setAvailableUsers] = useState<User[]>([]);

     const fetchAvailableUsers = useCallback(async () => {
          try {
               const users = boardId ? await callRpc('getTeamMembersByBoardId', boardId) : await callRpc('getAllUsers', undefined);
               setAvailableUsers(users);
          } catch (error) {
               console.error('Error fetching available users:', error);
               setAvailableUsers([]);
          }
     }, [boardId]);

     useEffect(() => {
          fetchAvailableUsers();
     }, [fetchAvailableUsers]);

     return { availableUsers, fetchAvailableUsers };
};
