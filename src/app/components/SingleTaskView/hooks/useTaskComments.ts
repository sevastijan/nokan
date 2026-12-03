import { useState, useEffect, useCallback } from 'react';
import { Comment } from '@/app/types/globalTypes';
import { callRpc } from '@/app/store/rpcBaseQuery';

interface UseTaskCommentsResult {
     comments: Comment[];
     fetchComments: () => Promise<void>;
}

export const useTaskComments = (taskId?: string): UseTaskCommentsResult => {
     const [comments, setComments] = useState<Comment[]>([]);

     const fetchComments = useCallback(async () => {
          if (!taskId) {
               setComments([]);
               return;
          }

          try {
               setComments(await callRpc('getTaskComments', taskId));
          } catch (error) {
               console.error('Error fetching comments:', error);
               setComments([]);
          }
     }, [taskId]);

     useEffect(() => {
          fetchComments();
     }, [fetchComments]);

     return { comments, fetchComments };
};
