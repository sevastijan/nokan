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
