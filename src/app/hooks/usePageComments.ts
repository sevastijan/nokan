'use client';

import { useMemo } from 'react';
import { useGetWikiCommentsQuery } from '@/app/store/apiSlice';
import type { WikiComment } from '@/app/types/wikiTypes';

/** How often comments are refreshed (agent replies arrive this way). */
const POLL_MS = 30_000;

/** A thread: its root and the replies, oldest first. */
export interface CommentThreadData {
     root: WikiComment;
     replies: WikiComment[];
}

/**
 * Comments of a page grouped into threads. Every caller shares one cached,
 * polled query.
 *
 * @param pageId - Page id
 * @returns Flat list and threads
 */
export function usePageComments(pageId: string): { comments: WikiComment[]; threads: CommentThreadData[] } {
     const { data: comments = [] } = useGetWikiCommentsQuery(pageId, { pollingInterval: POLL_MS, refetchOnFocus: true, refetchOnMountOrArgChange: true });
     const threads = useMemo(
          () => comments.filter((c) => !c.parent_id).map((root) => ({ root, replies: comments.filter((c) => c.parent_id === root.id) })),
          [comments]
     );
     return { comments, threads };
}
