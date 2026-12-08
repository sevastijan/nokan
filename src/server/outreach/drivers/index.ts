/**
 * Picks the driver for a mailbox row. Tests swap the factory with
 * {@link setMailboxDriverFactory} to avoid network calls.
 *
 * @module server/outreach/drivers
 */

import type { Db } from '@/server/db/client';
import { decryptSecret } from '../crypto';
import { getGoogleClient } from '../googleConfig';
import { GmailApiDriver } from './gmail';
import { MailboxAuthError, type MailboxDriver } from './types';

/** Mailbox fields a driver needs. */
export interface MailboxRow {
     id: string;
     provider: string;
     email: string;
     credentials: string | null;
}

/** Builds a driver for a mailbox. */
export type MailboxDriverFactory = (db: Db, mailbox: MailboxRow) => Promise<MailboxDriver>;

/**
 * Default factory: Gmail API for provider "gmail"; SMTP/IMAP comes in stage 2.
 *
 * @param db - Prisma client.
 * @param mailbox - Mailbox row.
 * @returns The driver.
 */
const defaultFactory: MailboxDriverFactory = async (db, mailbox) => {
     if (!mailbox.credentials) throw new MailboxAuthError('Skrzynka nie ma zapisanego dostępu. Podłącz ją ponownie.');
     if (mailbox.provider === 'gmail') {
          const client = await getGoogleClient(db);
          if (!client) throw new Error('Brak klienta Google OAuth w ustawieniach Outreach');
          return new GmailApiDriver(client, decryptSecret(mailbox.credentials), mailbox.email);
     }
     throw new Error(`Provider ${mailbox.provider} is not supported yet`);
};

let factory: MailboxDriverFactory = defaultFactory;

/**
 * @param db - Prisma client.
 * @param mailbox - Mailbox row.
 * @returns Driver for the mailbox.
 */
export function driverFor(db: Db, mailbox: MailboxRow): Promise<MailboxDriver> {
     return factory(db, mailbox);
}

/**
 * Replaces the factory (tests only). Pass null to restore the default.
 *
 * @param next - New factory.
 */
export function setMailboxDriverFactory(next: MailboxDriverFactory | null): void {
     factory = next ?? defaultFactory;
}

export * from './types';
