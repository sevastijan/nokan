/**
 * Autosave of the campaign mails: the shared {@link DraftAutosave} (one save
 * after a 3 s pause in typing) with all mails of a campaign as its draft.
 *
 * @module app/components/Outreach/mailsAutosave
 */

import { DRAFT_AUTOSAVE_TIMINGS, DraftAutosave, SaveRejected, saveStateLabel, type DraftAutosaveOptions, type DraftSaveState } from '@/lib/draftAutosave';
import type { OutreachStep } from '@/app/types/outreachTypes';

/** A save waits for a 3 s pause, at the latest 30 s of typing without one. */
export const MAIL_AUTOSAVE_TIMINGS = DRAFT_AUTOSAVE_TIMINGS;

/** What happened to the text, shown in the top bar. */
export type MailsSaveState = DraftSaveState;

/** Options of {@link MailsAutosave}. */
export type MailsAutosaveOptions = DraftAutosaveOptions<OutreachStep[]>;

/** The server understood the save and refused it; trying again would not help. */
export const MailSaveRejected = SaveRejected;

/** Debounced save of all mails of one campaign. */
export class MailsAutosave extends DraftAutosave<OutreachStep[]> {}

export { saveStateLabel };
