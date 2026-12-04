'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useUpdateWikiPageMutation } from '@/app/store/apiSlice';
import { AutosaveQueue, type AutosaveStatus } from '@/lib/autosave';

/** Fields of a documentation page that the editor autosaves. */
export interface DocPatch {
     title: string;
     content: unknown;
}

/** What {@link useDocAutosave} gives the editor. */
export interface DocAutosave {
     status: AutosaveStatus;
     /** Records a change; it is saved after a pause, at the latest after a few seconds. */
     update: (patch: Partial<DocPatch>) => void;
     /** Saves everything now (before navigating away). Never rejects. */
     flush: () => Promise<void>;
}

/** Keepalive request bodies above this size are refused by browsers. */
const KEEPALIVE_LIMIT = 60_000;

/**
 * Autosave of one documentation page: debounced saves with a maximum wait,
 * retry on failure, a save when the page is left (route change, tab hidden,
 * tab closed) and a browser warning when closing with unsaved changes.
 *
 * @param pageId - Page being edited
 * @returns Status, change recorder and flush
 * @example const { status, update, flush } = useDocAutosave(page.id);
 */
export function useDocAutosave(pageId: string): DocAutosave {
     const [updatePage] = useUpdateWikiPageMutation();
     const [status, setStatus] = useState<AutosaveStatus>('idle');
     const queueRef = useRef<AutosaveQueue<DocPatch> | null>(null);

     useEffect(() => {
          const queue = new AutosaveQueue<DocPatch>({
               save: async (patch) => {
                    await updatePage({ id: pageId, data: patch }).unwrap();
               },
               onStatus: setStatus,
          });
          queueRef.current = queue;
          setStatus('idle');

          /** Last-chance save while the tab goes away: a request that outlives the page. */
          const sendKeepalive = () => {
               if (!queue.hasUnsaved()) return;
               const body = JSON.stringify({ args: { id: pageId, data: queue.peek() } });
               if (body.length > KEEPALIVE_LIMIT) return;
               void fetch('/api/rpc/updateWikiPage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
          };
          const onVisibility = () => {
               if (document.visibilityState === 'hidden') void queue.flush().catch(() => undefined);
          };
          const onBeforeUnload = (e: BeforeUnloadEvent) => {
               if (!queue.hasUnsaved()) return;
               sendKeepalive();
               // Ask the browser to confirm leaving; the keepalive save may still land.
               e.preventDefault();
               e.returnValue = '';
          };
          document.addEventListener('visibilitychange', onVisibility);
          window.addEventListener('beforeunload', onBeforeUnload);
          window.addEventListener('pagehide', sendKeepalive);

          return () => {
               document.removeEventListener('visibilitychange', onVisibility);
               window.removeEventListener('beforeunload', onBeforeUnload);
               window.removeEventListener('pagehide', sendKeepalive);
               // Leaving the page inside the app: save what is left, then stop.
               void queue.flush().catch(() => undefined).finally(() => queue.dispose());
               if (queueRef.current === queue) queueRef.current = null;
          };
     }, [pageId, updatePage]);

     const update = useCallback((patch: Partial<DocPatch>) => queueRef.current?.update(patch), []);
     const flush = useCallback(async () => {
          await queueRef.current?.flush().catch(() => undefined);
     }, []);

     return { status, update, flush };
}
