'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useUpdateNewsletterIssueMutation } from '@/app/store/newsletterApi';
import type { NewsletterIssue, NewsletterIssueDraft, NewsletterTemplateId } from '@/app/types/newsletterTypes';
import { DraftAutosave, SaveRejected, type DraftSaveState } from '@/lib/draftAutosave';
import { errorText } from '@/app/components/Outreach/shared';
import { draftProblems, fromIssue, toInput, withTemplate, type DraftContent, type IssueDraft } from './issueDraft';

/** An issue as it is being edited, with its autosave. */
export interface IssueDraftState {
     /** Draft in the editor; null until the issue has loaded. */
     draft: IssueDraft | null;
     /** What happened to the text. */
     state: DraftSaveState;
     /** Why the server refused the last save, or why it failed; null otherwise. */
     error: string | null;
     /** Changes the subject, the preheader or the body. */
     change: (change: Partial<Pick<IssueDraft, 'subject' | 'preheader' | 'body'>>) => void;
     /** Changes template fields. */
     changeContent: (change: Partial<DraftContent>) => void;
     /** Picks a layout; the fields stay. */
     pickTemplate: (id: NewsletterTemplateId) => void;
     /** Saves now; resolves to whether everything typed is saved. */
     flush: () => Promise<boolean>;
}

/**
 * Holds one issue while it is edited and saves it with the autosave of the
 * campaign mails: after a 3 s pause in typing, and at once when the page is
 * hidden or the editor is left. The text is read from the server once per
 * issue: later reloads never replace what is being typed. A draft with a
 * problem (see {@link draftProblems}) is kept here and not sent.
 *
 * @param listId - List of the issue.
 * @param issue - Issue, once loaded.
 * @param editable - Whether the caller may change it now (a draft, and a sender).
 * @returns Draft, save state and the editing functions.
 */
export function useIssueDraft(listId: string, issue: NewsletterIssue | undefined, editable: boolean): IssueDraftState {
     const [save] = useUpdateNewsletterIssueMutation();
     const [draft, setDraft] = useState<IssueDraft | null>(null);
     const [status, setStatus] = useState<{ state: DraftSaveState; error: string | null }>({ state: 'idle', error: null });
     const draftRef = useRef<IssueDraft | null>(null);
     const autosaveRef = useRef<DraftAutosave<Required<NewsletterIssueDraft>> | null>(null);
     const issueId = issue?.id;
     const loaded = useRef(issue);
     loaded.current = issue;

     useEffect(() => {
          const current = loaded.current;
          if (!issueId || !current) return;
          const initial = fromIssue(current);
          draftRef.current = initial;
          setDraft(initial);
          setStatus({ state: 'idle', error: null });
          if (!editable) return;
          const autosave = new DraftAutosave<Required<NewsletterIssueDraft>>({
               save: async (data) => {
                    try {
                         await save({ listId, id: issueId, data }).unwrap();
                    } catch (err) {
                         const code = (err as { status?: unknown } | null)?.status;
                         if (typeof code === 'number' && code >= 400 && code < 500) throw new SaveRejected(errorText(err));
                         throw err;
                    }
               },
               onChange: () => setStatus({ state: autosave.getState(), error: autosave.getError() }),
          });
          autosaveRef.current = autosave;
          /** Saves at once when the page is hidden (tab switch in the browser, closing it). */
          const onHide = () => {
               if (document.visibilityState === 'hidden') void autosave.flush();
          };
          document.addEventListener('visibilitychange', onHide);
          return () => {
               document.removeEventListener('visibilitychange', onHide);
               if (autosaveRef.current === autosave) autosaveRef.current = null;
               void autosave.close();
          };
     }, [issueId, listId, editable, save]);

     /** Stores the new draft and tells the autosave. @param next - Draft after the change. */
     const commit = useCallback((next: IssueDraft) => {
          draftRef.current = next;
          setDraft(next);
          autosaveRef.current?.change(draftProblems(next).length ? null : toInput(next));
     }, []);

     const change = useCallback((part: Partial<Pick<IssueDraft, 'subject' | 'preheader' | 'body'>>) => draftRef.current && commit({ ...draftRef.current, ...part }), [commit]);
     const changeContent = useCallback((part: Partial<DraftContent>) => draftRef.current && commit({ ...draftRef.current, content: { ...draftRef.current.content, ...part } }), [commit]);
     const pickTemplate = useCallback((id: NewsletterTemplateId) => draftRef.current && commit(withTemplate(draftRef.current, id)), [commit]);
     const flush = useCallback(async () => (autosaveRef.current ? autosaveRef.current.flush() : true), []);

     return { draft, state: status.state, error: status.error, change, changeContent, pickTemplate, flush };
}
