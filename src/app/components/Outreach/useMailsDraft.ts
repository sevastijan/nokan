'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSaveOutreachStepsMutation } from '@/app/store/outreachApi';
import type { OutreachEnrollment, OutreachSequence } from '@/app/types/outreachTypes';
import { campaignFields } from './recipientFields';
import { fromSteps, toSteps, type StepDraft } from './mailFields';
import { MailSaveRejected, MailsAutosave, type MailsSaveState } from './mailsAutosave';
import { errorText } from './shared';

/** The mails of a campaign as they are being edited, with their autosave. */
export interface MailsDraft {
     /** Mails in the editor, in order; empty until the campaign has loaded. */
     drafts: StepDraft[];
     /** Custom fields of the campaign, the ones its mails use first. */
     customFields: string[];
     /** What happened to the text. */
     state: MailsSaveState;
     /** Why the last save failed, or null. */
     error: string | null;
     /** How many mails the server has; a later one cannot be test-sent yet. */
     savedCount: number;
     /** Changes one mail and (re)starts the pause before saving. */
     edit: (index: number, change: Partial<StepDraft>) => void;
     /** Adds a reminder after the last mail. */
     add: () => void;
     /** Removes a mail. */
     remove: (index: number) => void;
     /** Saves now; resolves to whether everything typed is saved. */
     flush: () => Promise<boolean>;
}

/**
 * Holds the mails of one campaign while they are edited and saves them after a
 * 3 s pause in typing. Lives in the campaign view, above its tabs, so the text
 * survives a change of tab; leaving the campaign or hiding the page saves at once.
 * The text is read from the server once per campaign: later reloads never
 * replace what is being typed.
 *
 * @param seq - Campaign, once loaded.
 * @param recipients - Its recipients (their own fields become insertable).
 * @param workspaceId - Space.
 * @returns Drafts, save state and the editing functions.
 */
export function useMailsDraft(seq: OutreachSequence | undefined, recipients: OutreachEnrollment[], workspaceId: string): MailsDraft {
     const [saveSteps] = useSaveOutreachStepsMutation();
     const [drafts, setDrafts] = useState<StepDraft[]>([]);
     const [status, setStatus] = useState<{ state: MailsSaveState; error: string | null }>({ state: 'idle', error: null });
     const [savedCount, setSavedCount] = useState(0);
     const draftsRef = useRef<StepDraft[]>([]);
     const autosaveRef = useRef<MailsAutosave | null>(null);
     // A field stays a field for the whole visit, also after its last use is deleted from the text
     const seenFields = useRef<{ sequenceId: string | null; names: Set<string> }>({ sequenceId: null, names: new Set() });

     const customFields = useMemo(() => {
          const seen = seenFields.current;
          if (seen.sequenceId !== (seq?.id ?? null)) seenFields.current = { sequenceId: seq?.id ?? null, names: new Set() };
          for (const field of campaignFields(seq?.steps ?? [], recipients)) seenFields.current.names.add(field.name);
          return [...seenFields.current.names];
     }, [seq?.id, seq?.steps, recipients]);
     const knownRef = useRef(customFields);
     knownRef.current = customFields;
     const sequenceId = seq?.id;
     const loaded = useRef<OutreachSequence | undefined>(seq);
     loaded.current = seq;

     useEffect(() => {
          const sequence = loaded.current;
          if (!sequenceId || !sequence) return;
          const initial = fromSteps(sequence.steps, knownRef.current);
          draftsRef.current = initial;
          setDrafts(initial);
          setSavedCount(sequence.steps.length);
          setStatus({ state: 'idle', error: null });
          const autosave = new MailsAutosave({
               save: async (steps) => {
                    try {
                         await saveSteps({ sequenceId, workspaceId, steps }).unwrap();
                         setSavedCount(steps.length);
                    } catch (err) {
                         const code = (err as { status?: unknown } | null)?.status;
                         if (typeof code === 'number' && code >= 400 && code < 500) throw new MailSaveRejected(errorText(err));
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
     }, [sequenceId, workspaceId, saveSteps]);

     /** Stores the new drafts and tells the autosave. @param next - All mails after the change. */
     const commit = useCallback((next: StepDraft[]) => {
          draftsRef.current = next;
          setDrafts(next);
          autosaveRef.current?.change(toSteps(next, knownRef.current));
     }, []);

     const edit = useCallback((index: number, change: Partial<StepDraft>) => commit(draftsRef.current.map((d, i) => (i === index ? { ...d, ...change } : d))), [commit]);
     const add = useCallback(() => {
          const list = draftsRef.current;
          commit([...list, { subject: list[0]?.subject ?? '', body: '', fallbacks: { ...(list[0]?.fallbacks ?? {}) }, raw: list[0]?.raw ?? false, delay_days: 5, mode: 'reply' }]);
     }, [commit]);
     const remove = useCallback((index: number) => commit(draftsRef.current.filter((_, i) => i !== index)), [commit]);
     const flush = useCallback(async () => (autosaveRef.current ? autosaveRef.current.flush() : true), []);

     return { drafts, customFields, state: status.state, error: status.error, savedCount, edit, add, remove, flush };
}
