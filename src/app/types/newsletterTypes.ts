/**
 * Types of the newsletter module (lists, subscribers, issues), shared by the
 * RPC procedures and the client.
 *
 * @module app/types/newsletterTypes
 */

/** Subscriber status. */
export type NewsletterSubscriberStatus = 'pending' | 'subscribed' | 'unsubscribed' | 'bounced' | 'complained';

/** How a subscriber got on the list. */
export type NewsletterSource = 'form' | 'import' | 'manual';

/** A list with subscriber counts per status. */
export interface NewsletterList {
     id: string;
     workspace_id: string;
     name: string;
     description: string | null;
     from_name: string | null;
     from_email: string | null;
     reply_to: string | null;
     public_key: string;
     allowed_origins: string[];
     confirm_redirect_url: string | null;
     counts: Record<NewsletterSubscriberStatus, number>;
     created_at: string;
}

/** Editable fields of a list. */
export type NewsletterListInput = Pick<NewsletterList, 'name'> & Partial<Pick<NewsletterList, 'description' | 'from_name' | 'from_email' | 'reply_to' | 'allowed_origins' | 'confirm_redirect_url'>>;

/** One subscriber. */
export interface NewsletterSubscriber {
     id: string;
     email: string;
     name: string | null;
     status: NewsletterSubscriberStatus;
     source: NewsletterSource;
     consent_text: string | null;
     consent_at: string | null;
     confirmed_at: string | null;
     unsubscribed_at: string | null;
     created_at: string;
}

/** A page of subscribers. */
export interface NewsletterSubscriberPage {
     items: NewsletterSubscriber[];
     total: number;
}

/** One row of an import. */
export interface NewsletterImportRow {
     email: string;
     name?: string;
}

/** What an import did. */
export interface NewsletterImportResult {
     added: number;
     existing: number;
     suppressed: number;
     invalid: string[];
}

/** Connection state of a space's newsletter sending; no secrets. */
export interface NewsletterSettings {
     resend_configured: boolean;
     webhook_configured: boolean;
     /** Endpoint for site forms. */
     subscribe_url: string;
     /** Endpoint to register in Resend webhooks. */
     webhook_url: string;
}
