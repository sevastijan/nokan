'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import TaskPageView, { TaskPageSkeleton } from '@/app/components/TaskPage/TaskPageView';
import { shortTaskPath } from '@/lib/task-url';

/** First path segment value of a dynamic route parameter. */
function param(value: string | string[] | undefined): string {
     return decodeURIComponent((Array.isArray(value) ? value[0] : value) ?? '');
}

/**
 * Board-scoped task address: `/board/<boardId>/task/<key or id>`. Kept so that old
 * links keep working. A key moves straight to the short link `/t/<key>`; an id opens
 * the task, and {@link TaskPageView} then switches the address to the short link.
 */
export default function BoardTaskPage() {
     const router = useRouter();
     const params = useParams();
     const boardId = param(params.id);
     const taskRef = param(params.taskRef);
     const shortPath = shortTaskPath(taskRef);

     useEffect(() => {
          if (shortPath) router.replace(shortPath);
     }, [shortPath, router]);

     if (shortPath) return <TaskPageSkeleton />;
     return <TaskPageView boardId={boardId} taskId={taskRef} />;
}
