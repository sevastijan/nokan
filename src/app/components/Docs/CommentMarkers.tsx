'use client';

import { useEffect, useMemo, useState, type RefObject } from 'react';
import { waitingAgents } from '@/lib/agent-mention';
import { MessageSquare } from 'lucide-react';
import type { CommentThreadData } from '@/app/hooks/usePageComments';

interface CommentMarkersProps {
     /** Positioned container holding the editor. */
     containerRef: RefObject<HTMLElement | null>;
     threads: CommentThreadData[];
     /** Unique scope for the highlight rules (one per mounted editor). */
     scope: string;
     onOpen: (threadId: string) => void;
}

interface Marker {
     blockId: string;
     top: number;
     threadIds: string[];
     waiting: boolean;
}

/** Element of a block inside the container. */
export function findBlockElement(container: HTMLElement | null, blockId: string): HTMLElement | null {
     return container?.querySelector<HTMLElement>(`[data-node-type="blockContainer"][data-id="${CSS.escape(blockId)}"]`) ?? null;
}

/**
 * Marks the blocks that have open comment threads: a tinted background with an
 * accent edge, and a counter in the margin that opens the thread.
 *
 * @param props - Container, threads and callback
 * @returns Highlight rules and margin counters
 */
const CommentMarkers = ({ containerRef, threads, scope, onOpen }: CommentMarkersProps) => {
     const [markers, setMarkers] = useState<Marker[]>([]);
     const pinned = useMemo(() => threads.filter((t) => t.root.block_id && !t.root.resolved_at), [threads]);

     useEffect(() => {
          const container = containerRef.current;
          if (!container) return;
          const measure = () => {
               if (container.offsetParent === null) return; // hidden copy of the page
               const base = container.getBoundingClientRect().top;
               const byBlock = new Map<string, Marker>();
               for (const t of pinned) {
                    const id = t.root.block_id!;
                    const el = findBlockElement(container, id);
                    if (!el) continue;
                    const line = (el.querySelector('.bn-block-content') ?? el).getBoundingClientRect();
                    // Center the 24px counter on the block's first line.
                    const top = line.top - base + Math.max(0, Math.min(line.height, 32) / 2 - 12);
                    const m = byBlock.get(id) ?? { blockId: id, top, threadIds: [], waiting: false };
                    m.threadIds.push(t.root.id);
                    m.waiting ||= [t.root, ...t.replies].some((c) => waitingAgents(c).length > 0);
                    byBlock.set(id, m);
               }
               const next = [...byBlock.values()];
               setMarkers((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
          };
          measure();
          const observer = new ResizeObserver(measure);
          observer.observe(container);
          const timer = setInterval(measure, 1500);
          window.addEventListener('resize', measure);
          return () => {
               observer.disconnect();
               clearInterval(timer);
               window.removeEventListener('resize', measure);
          };
     }, [containerRef, pinned]);

     const css = pinned
          .map((t) => `[data-cscope="${scope}"] [data-node-type="blockContainer"][data-id="${CSS.escape(t.root.block_id!)}"] > .bn-block-content`)
          .join(',\n');

     return (
          <>
               {css && (
                    <style>{`${css} { background: color-mix(in srgb, var(--accent) 9%, transparent); box-shadow: inset 2px 0 0 0 var(--accent); border-radius: 3px; }
[data-cscope="${scope}"] .comment-flash > .bn-block-content { animation: comment-flash 1.6s ease-out; }
@keyframes comment-flash { 0%, 40% { background: color-mix(in srgb, var(--accent) 30%, transparent); } }`}</style>
               )}
               {markers.map((m) => (
                    <button
                         key={m.blockId}
                         type="button"
                         onClick={() => onOpen(m.threadIds[0])}
                         style={{ top: m.top }}
                         title={m.waiting ? 'Komentarz czeka na agenta AI' : 'Pokaż komentarz'}
                         className={`absolute right-0 z-20 flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full border px-1.5 text-caption shadow-sm transition-colors ${
                              m.waiting ? 'border-accent bg-accent text-accent-fg' : 'border-border bg-bg-raised text-fg-muted hover:text-fg hover:border-accent'
                         }`}
                    >
                         <MessageSquare size={11} />
                         {m.threadIds.length > 1 && m.threadIds.length}
                    </button>
               ))}
          </>
     );
};

export default CommentMarkers;
