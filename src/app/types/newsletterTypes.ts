/**
 * Types of the newsletter module (lists, subscribers, issues), shared by the
 * RPC procedures and the client.
 *
 * @module app/types/newsletterTypes
 */

/** Subscriber status. */
export type NewsletterSubscriberStatus = 'pending' | 'subscribed' | 'unsubscribed' | 'bounced' | 'complained';

/** How a subscriber got on the list. */
export type NewsletterSource = 'form' | 'import' | 'manual' | 'campaign_consent';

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
     /** Brand look of mails and public pages; null keeps the neutral look. */
     brand_logo_url: string | null;
     brand_color: string | null;
     brand_background: string | null;
     counts: Record<NewsletterSubscriberStatus, number>;
     created_at: string;
}

/** Editable fields of a list. */
export type NewsletterListInput = Pick<NewsletterList, 'name'> & Partial<Pick<NewsletterList, 'description' | 'from_name' | 'from_email' | 'reply_to' | 'allowed_origins' | 'confirm_redirect_url' | 'brand_logo_url' | 'brand_color' | 'brand_background'>>;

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

/** Issue status; "scheduled" waits for its hour and can still be taken back. */
export type NewsletterIssueStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';

/** Who an issue goes to: its list, contacts who agreed in a campaign of the space, or both. */
export type NewsletterAudience = 'list' | 'consents' | 'both';

/** Delivery status. */
export type NewsletterDeliveryStatus = 'queued' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed';

/** An issue as listed, with deliveries per status. */
export interface NewsletterIssueSummary {
     id: string;
     subject: string;
     status: NewsletterIssueStatus;
     last_error: string | null;
     /** When a planned issue starts going out; null unless it is planned. */
     scheduled_at: string | null;
     sent_at: string | null;
     created_at: string;
     deliveries: Record<NewsletterDeliveryStatus, number>;
     /** Recipients who unsubscribed within 7 days of the issue. */
     unsubscribes: number;
}

/** Layouts an issue can use; an issue without one keeps the plain frame. */
export type NewsletterTemplateId = 'feature' | 'deadline' | 'reminder' | 'presentation';

/** One row of the list of an issue (in "presentation": one numbered step). */
export interface NewsletterIssueRow {
     title: string;
     /** Second, quieter line under the title. */
     note?: string;
     /** Short value on the right, e.g. a date. */
     aside?: string;
     /** Shows the value on the right in the warning colour. */
     alert?: boolean;
}

/** Fields a template lays out around the Markdown body; every field is optional. */
export interface NewsletterIssueContent {
     /** Headline (in "deadline": the big date). */
     heading?: string;
     /** Short line above the headline. */
     kicker?: string;
     /** PNG or JPG over https, with its description. */
     image?: { url: string; alt: string };
     rows?: NewsletterIssueRow[];
     /** Markdown shown after the list. */
     closing?: string;
     /** Button with an https link. */
     button?: { label: string; url: string };
     signature?: { name: string; role?: string };
}

/** An issue with its content. */
export interface NewsletterIssue extends NewsletterIssueSummary {
     preheader: string | null;
     body: string;
     /** Layout of the mail; null keeps the plain frame. */
     template: NewsletterTemplateId | null;
     /** Fields of the layout; empty without a template. */
     content: NewsletterIssueContent;
     audience: NewsletterAudience;
}

/** Editable fields of an issue. */
export type NewsletterIssueInput = Partial<Pick<NewsletterIssue, 'subject' | 'preheader' | 'body' | 'template' | 'content'>> & {
     /** Moves the draft to another list of the same space. */
     list_id?: string;
     audience?: NewsletterAudience;
};

/** What the editor holds before it is saved; the preview renders it over the saved issue. */
export type NewsletterIssueDraft = Partial<Pick<NewsletterIssue, 'subject' | 'preheader' | 'body' | 'template' | 'content'>>;

/** Rendered preview of an issue. */
export interface NewsletterIssuePreview {
     subject: string;
     html: string;
     text: string;
     /** Addresses the issue would go to now, with its audience. */
     recipients: number;
     /** The same number for each audience the issue could have. */
     audiences: Record<NewsletterAudience, number>;
}
