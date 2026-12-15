/**
 * Cryptography KSeF 2.0 requires: RSA-OAEP (SHA-256, MGF1 SHA-256) with the
 * Ministry's public key for the KSeF token and the session key, AES-256-CBC
 * with PKCS#7 padding for invoice files, SHA-256 in Base64 for file hashes.
 *
 * @module ksef/crypto
 */

import { constants, createCipheriv, createDecipheriv, createHash, createPublicKey, publicEncrypt, randomBytes, type KeyObject } from 'node:crypto';

/** Symmetric key and IV of one online session. */
export interface SessionKey {
     /** 32 random bytes. */
     key: Buffer;
     /** 16 random bytes. */
     iv: Buffer;
}

/** Hash and size of a file, as KSeF expects them. */
export interface FileMetadata {
     /** SHA-256 in Base64. */
     hash: string;
     /** Size in bytes. */
     size: number;
}

/**
 * Turns a Base64 DER certificate (as /security/public-key-certificates sends it)
 * into a public key.
 *
 * @param certificateBase64 - DER certificate in Base64.
 * @returns The certificate's public key.
 */
export function publicKeyFromCertificate(certificateBase64: string): KeyObject {
     const body = certificateBase64.replace(/\s/g, '').match(/.{1,64}/g)?.join('\n') ?? '';
     return createPublicKey(`-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`);
}

/**
 * RSA-OAEP with SHA-256 and MGF1 SHA-256.
 *
 * @param publicKey - Ministry key.
 * @param data - Plain bytes.
 * @returns Cipher bytes.
 */
export function rsaOaepEncrypt(publicKey: KeyObject, data: Buffer): Buffer {
     return publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, data);
}

/**
 * Encrypts the KSeF token for POST /auth/ksef-token.
 *
 * @param publicKey - Ministry key for KsefTokenEncryption.
 * @param token - KSeF token.
 * @param timestampMs - `timestampMs` of the auth challenge.
 * @returns Base64 cipher text of "token|timestampMs".
 */
export function encryptKsefToken(publicKey: KeyObject, token: string, timestampMs: number): string {
     return rsaOaepEncrypt(publicKey, Buffer.from(`${token}|${timestampMs}`, 'utf8')).toString('base64');
}

/**
 * @returns A fresh session key (recommended: one per session).
 */
export function generateSessionKey(): SessionKey {
     return { key: randomBytes(32), iv: randomBytes(16) };
}

/**
 * AES-256-CBC with PKCS#7 padding.
 *
 * @param session - Session key.
 * @param data - Plain bytes.
 * @returns Cipher bytes.
 */
export function aesEncrypt(session: SessionKey, data: Buffer): Buffer {
     const cipher = createCipheriv('aes-256-cbc', session.key, session.iv);
     return Buffer.concat([cipher.update(data), cipher.final()]);
}

/**
 * Reverse of {@link aesEncrypt}, used by the mock server and tests.
 *
 * @param session - Session key.
 * @param data - Cipher bytes.
 * @returns Plain bytes.
 */
export function aesDecrypt(session: SessionKey, data: Buffer): Buffer {
     const decipher = createDecipheriv('aes-256-cbc', session.key, session.iv);
     return Buffer.concat([decipher.update(data), decipher.final()]);
}

/**
 * @param data - File bytes.
 * @returns SHA-256 in Base64 and the size.
 */
export function fileMetadata(data: Buffer): FileMetadata {
     return { hash: createHash('sha256').update(data).digest('base64'), size: data.length };
}
