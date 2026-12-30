/**
 * Shapes of the outreach (cold mailing) module as the API sends them.
 *
 * @module app/types/outreachTypes
 */

/** Role in an outreach space. */
export type OutreachRole = 'viewer' | 'sender' | 'admin';

/** Outreach space of one product. */
export interface OutreachWorkspace {
     id: string;
     name: string;
     slug: string;
     privacy_url: string | null;
     legal_footer: string | null;
     created_at: string;
     /** The caller's role in this space. */
     my_role: OutreachRole;
     member_count: number;
     mailbox_count: number;
     sequence_count: number;
     /** Conversations in the replies inbox that wait for a person. */
     reply_count: number;
}

/** Member of a space. */
export interface OutreachMember {
     id: string;
     workspace_id: string;
     user_id: string;
     role: OutreachRole;
     created_at: string;
     user: { id: string; email: string; name: string | null };
}

/** Audit log entry. */
export interface OutreachAuditEntry {
     id: string;
     action: string;
     details: Record<string, unknown>;
     created_at: string;
     user: { id: string; email: string; name: string | null } | null;
}

/** Status of a sender mailbox. */
export type OutreachMailboxStatus = 'active' | 'paused' | 'error' | 'disconnected';

/** Sender mailbox (never with its credentials). */
export interface OutreachMailbox {
     id: string;
     workspace_id: string;
     provider: 'gmail' | 'smtp';
     email: string;
     display_name: string | null;
     /** "Send as" alias used as From, or null for the mailbox address. */
     send_as: string | null;
     daily_limit: number;
     window_start_hour: number;
     window_end_hour: number;
     timezone: string;
     signature: string | null;
     status: OutreachMailboxStatus;
     status_reason: string | null;
     last_synced_at: string | null;
     created_at: string;
     /** Messages sent in the last 24 hours. */
     sent_last_24h: number;
}

/** A verified "send as" address of a mailbox. */
export interface OutreachSendAs {
     email: string;
     name: string | null;
     isPrimary: boolean;
}

/** Google OAuth client configuration as owners see it. */
export interface OutreachGoogleClientInfo {
     configured: boolean;
     source: 'env' | 'settings' | null;
     clientId: string | null;
     /** Redirect URI to paste in Google Cloud. */
     redirectUri: string;
}

/** Kind of sequence: a consent question, or an offer (only to contacts who agreed). */
export type OutreachSequenceKind = 'consent_request' | 'offer';
/** Sequence status. */
export type OutreachSequenceStatus = 'draft' | 'active' | 'paused' | 'archived';
/** Enrollment status. */
export type OutreachEnrollmentStatus = 'active' | 'replied' | 'bounced' | 'unsubscribed' | 'finished' | 'paused' | 'failed';

/**
 * State of a recipient in a campaign; every recipient is in exactly one:
 * consent given, an answer waiting to be handled, blocked (refusal,
 * unsubscribe, bounce, block list), mailed without an answer, or still queued.
 */
export type OutreachRecipientGroup = 'consent' | 'reply' | 'blocked' | 'sent' | 'queued';

/** Numbers of a campaign as the list and the results tab show them. */
export interface OutreachCampaignResults {
     /** All recipients; always the sum of {@link groups}. */
     total: number;
     /** Recipients who got at least one e-mail. */
     sent: number;
     /** Recipients who answered at least once. */
     replies: number;
     /** Recipients still due an e-mail. */
     waiting: number;
     groups: Record<OutreachRecipientGroup, number>;
     /** When the next e-mail goes (ISO); null unless the campaign is sending and somebody waits. */
     next_send_at: string | null;
     /** Day of the last planned e-mail (YYYY-MM-DD); null like {@link next_send_at}. */
     last_date: string | null;
}

/** What happened to one recipient, for the "Co się wydarzyło" list. */
export interface OutreachResultEvent {
     enrollment_id: string;
     company: string;
     /**
      * Answered with consent, answered, refused, unsubscribed, bounced, put on the
      * block list by hand, sending failed, or never mailed for lack of an address
      * or (in an offer campaign) of consent.
      */
     kind: 'consent' | 'reply' | 'refused' | 'unsubscribed' | 'bounced' | 'blocked' | 'failed' | 'no_email' | 'no_consent';
     /** Start of the answer or of the bounce notice, or the sending error, if any. */
     snippet: string | null;
     /** When it happened (ISO). */
     at: string;
}

/** A recipient waiting for the next e-mail. */
export interface OutreachUpcomingMail {
     enrollment_id: string;
     company: string;
     /** Planned time (ISO), or null when the recipient only waits for a free slot. */
     at: string | null;
}

/** Everything the results tab of a campaign shows. */
export interface OutreachSequenceResults {
     results: OutreachCampaignResults;
     /** Newest first. */
     events: OutreachResultEvent[];
     /** In sending order. */
     upcoming: OutreachUpcomingMail[];
     /** E-mails of the pool's mailboxes counted against today's limit, and that limit. */
     today: { sent: number; limit: number };
     /** Addresses the campaign sends from and their sending hours (of the first one). */
     senders: { addresses: string[]; start_hour: number; end_hour: number } | null;
}

/** One matter that waits for a person, shown on the start page of a space. */
export type OutreachAttentionItem =
     | { kind: 'replies'; count: number }
     | { kind: 'offer'; count: number; sequence_id: string | null }
     | { kind: 'dkim'; domain: string };

/** One e-mail of a sequence. */
export interface OutreachStep {
     id?: string;
     position: number;
     /** Business days after the previous e-mail (0 for the first). */
     delay_days: number;
     subject: string;
     body: string;
     mode: 'new_thread' | 'reply';
}

/** Sequence as listed. */
export interface OutreachSequenceSummary {
     id: string;
     workspace_id: string;
     name: string;
     kind: OutreachSequenceKind;
     status: OutreachSequenceStatus;
     step_count: number;
     mailbox_ids: string[];
     enrollments: Partial<Record<OutreachEnrollmentStatus, number>>;
     /** Recipient states, counted by the same server function as the results tab. */
     results: OutreachCampaignResults;
     created_at: string;
     updated_at: string;
}

/** Sequence with its steps. */
export interface OutreachSequence extends OutreachSequenceSummary {
     min_gap_seconds: number;
     max_gap_seconds: number;
     /** Whether nothing is sent on Polish public holidays. */
     skip_holidays: boolean;
     steps: OutreachStep[];
}

/** One day of a campaign's sending forecast. */
export interface OutreachSendPlanDay {
     /** YYYY-MM-DD in the mailboxes' zone. */
     date: string;
     count: number;
     /** A public holiday on a weekday: nothing goes out. */
     holiday: boolean;
}

/** Forecast of a campaign's sending: e-mails per weekday, assuming nobody answers. */
export interface OutreachSendPlan {
     days: OutreachSendPlanDay[];
     total: number;
     /** When the first e-mail goes (ISO), or null when nothing is planned. */
     firstSendAt: string | null;
     /** Day of the last e-mail (YYYY-MM-DD), or null. */
     lastDate: string | null;
     /** False when part of the queue could not be planned. */
     complete: boolean;
}

/** State of a campaign shown on its sending tab. */
export interface OutreachSendReadiness {
     /** All recipients, those waiting for e-mails and those who get none (refused, unsubscribed, bounced, on the block list). */
     recipients: { total: number; queued: number; blocked: number };
     /** Mailboxes in the campaign's pool and how many of them can send. */
     mailboxes: { pool: number; active: number };
     /** Sender domains of the pool and whether each has a DKIM key. */
     domains: Array<{ domain: string; dkim: boolean }>;
     /** When the campaign's test e-mail was last sent (ISO), or null. */
     test_sent_at: string | null;
     /** Whether the space has a legal footer and a privacy policy address. */
     footer: { legal_footer: boolean; privacy_url: boolean };
     /** Zone of the plan's dates. */
     timezone: string;
     plan: OutreachSendPlan;
}

/** Rendered e-mail for a preview. */
export interface OutreachPreview {
     subject: string;
     /** Body with the mailbox signature, as typed in the editor plus what the mailbox adds. */
     message: string;
     /** Whole e-mail text: {@link message} plus the legal footer, privacy note and unsubscribe line. */
     body: string;
     missing: string[];
     to: string | null;
     /** Address the mail leaves from (the mailbox's "send as" alias when set), or null without a mailbox. */
     from: string | null;
}

/** Consent to commercial e-mail stored on a CRM contact. */
export type OutreachConsent = 'none' | 'asked' | 'granted' | 'refused';

/** CRM contact as offered for enrollment. */
export interface OutreachContactOption {
     id: string;
     first_name: string;
     last_name: string;
     email: string | null;
     position: string | null;
     company: { id: string; name: string };
     consent_status: OutreachConsent;
     suppressed: boolean;
     /** Already in the given sequence. */
     enrolled: boolean;
}

/** A recipient of a sequence. */
export interface OutreachEnrollment {
     id: string;
     sequence_id: string;
     status: OutreachEnrollmentStatus;
     next_step: number;
     next_send_at: string | null;
     last_error: string | null;
     variables: Record<string, string>;
     mailbox_email: string | null;
     sent_count: number;
     created_at: string;
     contact: { id: string; first_name: string; last_name: string; email: string | null; position: string | null; consent_status: OutreachConsent; company: { id: string; name: string } };
}

/** Why a contact was not added to a sequence. */
export type OutreachSkipReason = 'no_email' | 'suppressed' | 'already_enrolled' | 'no_consent' | 'not_found';

/** Result of adding recipients. */
export interface OutreachEnrollResult {
     added: number;
     skipped: Array<{ contactId: string | null; email: string | null; reason: OutreachSkipReason }>;
}

/** One row of a pasted recipient list. */
export interface OutreachImportRow {
     company: string;
     first_name?: string;
     last_name?: string;
     email: string;
     variables?: Record<string, string>;
}

/** An address or domain that gets no outreach e-mail. */
export interface OutreachSuppression {
     id: string;
     value: string;
     kind: 'email' | 'domain';
     reason: 'unsubscribed' | 'refused' | 'bounced' | 'manual';
     created_at: string;
}

/** What a person decided about a reply. */
export type OutreachReplyOutcome = 'consent' | 'question' | 'refusal';

/** One conversation in the replies inbox: a recipient of a campaign who answered. */
export interface OutreachReplyItem {
     /** Id of the conversation (the recipient's enrollment). */
     id: string;
     company: string;
     /** First and last name of the contact; empty when unknown. */
     contact: string;
     email: string | null;
     /** One line of the newest reply. */
     snippet: string;
     /** When the newest reply came (ISO). */
     received_at: string;
     /** When the conversation was handled (ISO); null while it waits. */
     handled_at: string | null;
     outcome: OutreachReplyOutcome | null;
     sequence: { id: string; name: string };
}

/** Conversations of a space with the size of both lists. */
export interface OutreachReplyList {
     items: OutreachReplyItem[];
     counts: { open: number; all: number };
}

/** One mail of a conversation. Its text comes from outside and is shown as text only. */
export interface OutreachReplyMessage {
     id: string;
     direction: 'out' | 'in';
     subject: string | null;
     body: string;
     at: string;
     /** Number of the campaign mail (1 for the first); null for replies. */
     step: number | null;
}

/** A conversation with everything the replies screen shows. */
export interface OutreachReplyThread extends OutreachReplyItem {
     messages: OutreachReplyMessage[];
     /** The thread in Gmail, when the mailbox is a Gmail one. */
     gmail_url: string | null;
     company_id: string;
     /** What the company does (CRM industry), when known. */
     about: string | null;
     consent: OutreachConsent;
     /** Whether the address may not get mail from this space (refusal or block list). */
     blocked: boolean;
     /** Offer campaigns of the space a consenting company can be added to. */
     offers: Array<{ id: string; name: string; status: OutreachSequenceStatus }>;
}

/** Result of handling a reply. */
export interface OutreachHandleReplyResult {
     id: string;
     /** The outcome now stored. */
     outcome: OutreachReplyOutcome;
     /** True when the conversation was handled before this call; nothing changed then. */
     already: boolean;
     /** Offer campaign the company was added to. */
     sequence_id: string | null;
}
