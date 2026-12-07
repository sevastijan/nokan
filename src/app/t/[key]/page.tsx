'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import TaskPageView, { TaskNotFound, TaskPageSkeleton } from '@/app/components/TaskPage/TaskPageView';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { parseTaskKey } from '@/lib/task-key';

/** Task found for a key. */
interface ResolvedTask {
     taskId: string;
     boardId: string;
}

/**
 * Short task link: `/t/<key>`, e.g. `/t/NG-12`. Task keys are unique across Nokan,
 * so the key alone finds the task and its board. The server checks board access;
 * a task the user cannot open looks exactly like a missing one.
 */
export default function ShortTaskPage() {
     const params = useParams();
     const raw = decodeURIComponent((Array.isArray(params.key) ? params.key[0] : params.key) ?? '');
     const parsed = parseTaskKey(raw);
     const key = parsed ? `${parsed.boardKey}-${parsed.number}` : null;

     const [resolved, setResolved] = useState<ResolvedTask | null>(null);
     const [notFound, setNotFound] = useState(false);

     useEffect(() => {
          setResolved(null);
          setNotFound(false);
          if (!key) {
               setNotFound(true);
               return;
          }
          let cancelled = false;
          callRpc('resolveTaskKey', { key })
               .then((task) => !cancelled && setResolved(task))
               .catch(() => !cancelled && setNotFound(true));
          return () => {
               cancelled = true;
          };
     }, [key]);

     if (notFound) return <TaskNotFound />;
     if (!resolved) return <TaskPageSkeleton />;
     return <TaskPageView boardId={resolved.boardId} taskId={resolved.taskId} />;
}
