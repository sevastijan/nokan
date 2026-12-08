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
     created_at: string;
     updated_at: string;
}

/** Sequence with its steps. */
export interface OutreachSequence extends OutreachSequenceSummary {
     min_gap_seconds: number;
     max_gap_seconds: number;
     steps: OutreachStep[];
}

/** Rendered e-mail for a preview. */
export interface OutreachPreview {
     subject: string;
     body: string;
     missing: string[];
     to: string | null;
     from: string | null;
}
