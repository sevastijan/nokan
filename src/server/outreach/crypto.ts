/**
 * Encryption of mailbox secrets (OAuth refresh tokens, SMTP passwords, the
 * Google client secret). AES-256-GCM with a key from OUTREACH_ENCRYPTION_KEY
 * (32 bytes, base64) or, when unset, derived from NEXTAUTH_SECRET with HKDF, so
 * the module works without a new server secret. Changing that secret means
 * reconnecting the mailboxes.
 *
 * @module server/outreach/crypto
 */

import { createSecretBox } from '@/server/crypto/secretBox';

/** Salt and info are unchanged since NG-87, so stored secrets stay readable. */
const box = createSecretBox({ envKey: 'OUTREACH_ENCRYPTION_KEY', salt: 'nokan-outreach', info: 'mailbox-credentials-v1', purpose: 'mailbox secrets' });

/**
 * Encrypts a secret.
 *
 * @param plain - Secret text.
 * @returns Encrypted string safe to store.
 */
export function encryptSecret(plain: string): string {
     return box.encrypt(plain);
}

/**
 * Decrypts a value made by {@link encryptSecret}.
 *
 * @param stored - Encrypted string.
 * @returns The secret.
 * @throws When the value is malformed or the key does not match.
 */
export function decryptSecret(stored: string): string {
     return box.decrypt(stored);
}
