/**
 * The one place that decides what state a recipient of a campaign is in. The
 * sending forecast, the campaign list and the results tab all read it, so the
 * numbers agree everywhere. Pure: no database, no clock.
 *
 * @module server/outreach/recipientState
 */

import type { OutreachRecipientGroup } from '@/app/types/outreachTypes';

/** What the state of a recipient depends on. */
export interface RecipientFacts {
     /** Enrollment status. */
     status: string;
     /** Address of the contact, if any. */
     email: string | null;
     /** Consent stored on the contact: none | asked | granted | refused. */
     consent: string;
     /** Whether the address is on the block list of the space (or the global one). */
     suppressed: boolean;
     /** Mails of this campaign already sent to the recipient. */
     sent: number;
}

/** Groups in display order; every recipient is in exactly one. */
export const RECIPIENT_GROUPS: OutreachRecipientGroup[] = ['consent', 'reply', 'blocked', 'sent', 'queued'];

/**
 * @param status - Enrollment status.
 * @returns Whether the recipient is still due mails (sending or paused).
 */
function isOpen(status: string): boolean {
     return status === 'active' || status === 'paused';
}

/**
 * Whether the campaign will send this recipient nothing (more): unsubscribed,
 * bounced, or still due mails but without an address, refused, on the block
 * list, or without consent in an offer campaign.
 *
 * @param r - Recipient.
 * @param kind - Campaign kind (`consent_request` or `offer`).
 * @returns Whether the recipient gets no mail.
 */
export function getsNoMail(r: Omit<RecipientFacts, 'sent'>, kind: string): boolean {
     if (r.status === 'unsubscribed' || r.status === 'bounced') return true;
     if (!isOpen(r.status)) return false;
     if (!r.email || r.consent === 'refused' || r.suppressed) return true;
     return kind === 'offer' && r.consent !== 'granted';
}

/**
 * @param r - Recipient.
 * @param kind - Campaign kind.
 * @returns Whether the recipient still waits for a mail of this campaign.
 */
export function awaitsMail(r: Omit<RecipientFacts, 'sent'>, kind: string): boolean {
     return isOpen(r.status) && !getsNoMail(r, kind);
}

/**
 * Puts a recipient in exactly one group. A refusal, an unsubscribe, a bounce
 * and the block list win over everything else, also over an earlier answer.
 *
 * @param r - Recipient.
 * @param kind - Campaign kind.
 * @returns The group.
 */
export function recipientGroup(r: RecipientFacts, kind: string): OutreachRecipientGroup {
     if (r.status === 'unsubscribed' || r.status === 'bounced' || r.consent === 'refused' || r.suppressed) return 'blocked';
     const reached = r.sent > 0 || r.status === 'replied';
     // A consent question is answered once the consent is stored, however it came (reply, phone)
     if (kind === 'consent_request' && r.consent === 'granted' && reached) return 'consent';
     if (r.status === 'replied') return 'reply';
     if (getsNoMail(r, kind)) return 'blocked';
     if (r.sent > 0) return 'sent';
     return isOpen(r.status) ? 'queued' : 'blocked';
}
