/**
 * Encryption of mailbox secrets (OAuth refresh tokens, SMTP passwords, the
 * Google client secret). AES-256-GCM with a key from OUTREACH_ENCRYPTION_KEY
 * (32 bytes, base64) or, when unset, derived from NEXTAUTH_SECRET with HKDF, so
 * the module works without a new server secret. Changing that secret means
 * reconnecting the mailboxes.
 *
 * Format: "v1:<iv b64>:<tag b64>:<ciphertext b64>".
 *
 * @module server/outreach/crypto
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

/**
 * @returns The 32-byte key.
 * @throws When neither OUTREACH_ENCRYPTION_KEY nor NEXTAUTH_SECRET is set.
 */
function key(): Buffer {
     const explicit = process.env.OUTREACH_ENCRYPTION_KEY;
     if (explicit) {
          const buf = Buffer.from(explicit, 'base64');
          if (buf.length !== 32) throw new Error('OUTREACH_ENCRYPTION_KEY must be 32 bytes in base64');
          return buf;
     }
     const secret = process.env.NEXTAUTH_SECRET;
     if (!secret) throw new Error('Set OUTREACH_ENCRYPTION_KEY or NEXTAUTH_SECRET to store mailbox secrets');
     return Buffer.from(hkdfSync('sha256', secret, 'nokan-outreach', 'mailbox-credentials-v1', 32));
}

/**
 * Encrypts a secret.
 *
 * @param plain - Secret text.
 * @returns Encrypted string safe to store.
 */
export function encryptSecret(plain: string): string {
     const iv = randomBytes(12);
     const cipher = createCipheriv('aes-256-gcm', key(), iv);
     const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
     return [PREFIX, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/**
 * Decrypts a value made by {@link encryptSecret}.
 *
 * @param stored - Encrypted string.
 * @returns The secret.
 * @throws When the value is malformed or the key does not match.
 */
export function decryptSecret(stored: string): string {
     const [prefix, iv, tag, data] = stored.split(':');
     if (prefix !== PREFIX || !iv || !tag || !data) throw new Error('Unknown secret format');
     const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
     decipher.setAuthTag(Buffer.from(tag, 'base64'));
     return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
