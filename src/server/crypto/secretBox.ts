/**
 * AES-256-GCM encryption of secrets stored in the database. Each module gets
 * its own box: the key comes from the module's env variable (32 bytes, base64)
 * or, when unset, is derived from NEXTAUTH_SECRET with HKDF under the module's
 * own salt and info, so two modules never share a key.
 *
 * Format: "v1:<iv b64>:<tag b64>:<ciphertext b64>".
 *
 * @module server/crypto/secretBox
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

/** Where a box takes its key from. */
export interface SecretBoxOptions {
     /** Env variable with an explicit 32-byte base64 key, e.g. OUTREACH_ENCRYPTION_KEY. */
     envKey: string;
     /** HKDF salt used when the key is derived from NEXTAUTH_SECRET. */
     salt: string;
     /** HKDF info used when the key is derived from NEXTAUTH_SECRET. */
     info: string;
     /** What the secrets are, for the error when no key is configured. */
     purpose: string;
}

/** Encrypts and decrypts secrets with one key. */
export interface SecretBox {
     /**
      * @param plain - Secret text.
      * @returns Encrypted string safe to store.
      */
     encrypt(plain: string): string;
     /**
      * @param stored - Value made by `encrypt`.
      * @returns The secret.
      * @throws When the value is malformed or the key does not match.
      */
     decrypt(stored: string): string;
}

/**
 * Creates a secret box. The key is read on every call, so tests can change env.
 *
 * @param options - Key source.
 * @returns The box.
 */
export function createSecretBox(options: SecretBoxOptions): SecretBox {
     const key = (): Buffer => {
          const explicit = process.env[options.envKey];
          if (explicit) {
               const buf = Buffer.from(explicit, 'base64');
               if (buf.length !== 32) throw new Error(`${options.envKey} must be 32 bytes in base64`);
               return buf;
          }
          const secret = process.env.NEXTAUTH_SECRET;
          if (!secret) throw new Error(`Set ${options.envKey} or NEXTAUTH_SECRET to store ${options.purpose}`);
          return Buffer.from(hkdfSync('sha256', secret, options.salt, options.info, 32));
     };

     return {
          encrypt(plain) {
               const iv = randomBytes(12);
               const cipher = createCipheriv('aes-256-gcm', key(), iv);
               const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
               return [PREFIX, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
          },
          decrypt(stored) {
               const [prefix, iv, tag, data] = stored.split(':');
               if (prefix !== PREFIX || !iv || !tag || !data) throw new Error('Unknown secret format');
               const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
               decipher.setAuthTag(Buffer.from(tag, 'base64'));
               return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
          },
     };
}
