/**
 * Contract between the outreach engine and a mail provider (Strategy pattern).
 * The scheduler and reply detection only see this interface, so Gmail API and
 * SMTP/IMAP mailboxes are interchangeable.
 *
 * @module server/outreach/drivers/types
 */

import type { OutgoingEmail } from '../mime';

/** What the provider returns after sending. */
export interface SentEmail {
     /** Provider's message id (Gmail message id). */
     providerMessageId: string;
     /** Provider's thread id, used to match replies. */
     threadId: string | null;
     /** RFC Message-ID header, used for In-Reply-To of follow-ups. */
     rfcMessageId: string;
}

/** A message that arrived in the mailbox since the last sync. */
export interface IncomingEmail {
     providerMessageId: string;
     threadId: string | null;
     fromEmail: string;
     subject: string;
     snippet: string;
     /** Whole message as plain text (never HTML); missing when the provider gave no readable body. */
     text?: string | null;
     rfcMessageId: string | null;
     inReplyTo: string | null;
     /** Raw values of headers that tell auto-replies apart. */
     autoSubmitted: string | null;
     precedence: string | null;
     xAutoResponseSuppress: string | null;
     contentType: string | null;
     receivedAt: Date;
}

/** Result of reading new mail. */
export interface SyncResult {
     messages: IncomingEmail[];
     /** Cursor to pass next time (Gmail historyId). */
     cursor: string;
}

/** A "send as" address of a mailbox. */
export interface SendAsAddress {
     email: string;
     name: string | null;
     isPrimary: boolean;
}

/** Provider of one mailbox. */
export interface MailboxDriver {
     /** Sends one message. */
     send(mail: OutgoingEmail): Promise<SentEmail>;
     /**
      * Reads messages that arrived after `cursor`. With a null cursor it returns
      * no messages and a cursor for "now", so old mail is never processed.
      */
     fetchNew(cursor: string | null): Promise<SyncResult>;
     /** Confirms the credentials still work; returns the mailbox address. */
     verify(): Promise<{ email: string }>;
     /** Verified addresses the mailbox may send as (Gmail "Send mail as"); the primary one included. */
     listSendAs(): Promise<SendAsAddress[]>;
}

/** Error that means the mailbox must be reconnected (revoked or expired grant). */
export class MailboxAuthError extends Error {
     constructor(message: string) {
          super(message);
          this.name = 'MailboxAuthError';
     }
}
