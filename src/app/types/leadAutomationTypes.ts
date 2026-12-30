/**
 * Automatic first messages of a sales funnel, as the browser sees them.
 *
 * @module app/types/leadAutomationTypes
 */

/** Way a message goes out. */
export type LeadMessageChannel = 'mail' | 'sms';

/** Life of a message. `skipped` means we chose not to send it; `failed` means it did not get through. */
export type LeadMessageStatus = 'planned' | 'sending' | 'sent' | 'delivered' | 'failed' | 'skipped';

/** One automatic message to a lead. */
export interface LeadMessage {
     id: string;
     deal_id: string;
     channel: LeadMessageChannel;
     status: LeadMessageStatus;
     due_at: string;
     recipient: string | null;
     subject: string | null;
     body: string | null;
     reason: string | null;
     sent_at: string | null;
     delivered_at: string | null;
     opened_at: string | null;
     last_opened_at: string | null;
     open_count: number;
     /** Why a planned message is not going out yet, or null. */
     waiting: string | null;
}

/** Editable part of a scenario. */
export interface LeadScenarioInput {
     name: string;
     source_prefix: string;
     mail_delay_min: number;
     mail_from_name: string | null;
     mail_from: string;
     mail_reply_to: string | null;
     mail_subject: string;
     /** Headline of the header band; without it the mail has no band. */
     mail_heading: string | null;
     /** https address of the picture under the headline. */
     mail_image_url: string | null;
     /** Small print under the card, Markdown. */
     mail_footer: string | null;
     mail_body: string;
     /** Ready HTML design; when set it replaces the card layout and mail_body is the text version. */
     mail_html: string | null;
     sms_delay_min: number;
     sms_sender: string | null;
     sms_body: string;
     sms_from_hour: number;
     sms_to_hour: number;
}

/** How many messages of a channel are in which state. */
export interface LeadChannelStats {
     planned: number;
     sent: number;
     delivered: number;
     opened: number;
     failed: number;
     skipped: number;
}

/** A scenario with its connections and results. Keys never leave the server. */
export interface LeadScenario extends LeadScenarioInput {
     id: string;
     active: boolean;
     activated_at: string | null;
     mail_connected: boolean;
     mail_problem: string | null;
     sms_connected: boolean;
     sms_problem: string | null;
     stats: Record<LeadMessageChannel, LeadChannelStats>;
}

/** An open lead of the funnel that has no messages yet. */
export interface LeadScenarioCandidate {
     deal_id: string;
     person: string;
     company: string;
     created_at: string | null;
     email: string | null;
     phone: string | null;
     /** Somebody has already talked to this lead or noted something about them. */
     contacted: boolean;
}
