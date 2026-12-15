/**
 * Encryption of the KSeF token. Own key (INVOICING_ENCRYPTION_KEY, 32 bytes
 * base64) or one derived from NEXTAUTH_SECRET with an invoicing-only HKDF info,
 * so a leak of the outreach key does not open the KSeF token.
 *
 * @module server/invoicing/crypto
 */

import { createSecretBox } from '@/server/crypto/secretBox';

const box = createSecretBox({ envKey: 'INVOICING_ENCRYPTION_KEY', salt: 'nokan-invoicing', info: 'ksef-token-v1', purpose: 'the KSeF token' });

/**
 * @param token - KSeF token as generated in the taxpayer app.
 * @returns Encrypted value for invoice_sellers.ksef_token_enc.
 */
export function encryptKsefToken(token: string): string {
     return box.encrypt(token);
}

/**
 * @param stored - invoice_sellers.ksef_token_enc.
 * @returns The KSeF token. Only the KSeF worker should call this.
 */
export function decryptKsefToken(stored: string): string {
     return box.decrypt(stored);
}
