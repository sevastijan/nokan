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
