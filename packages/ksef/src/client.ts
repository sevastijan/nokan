/**
 * KSeF 2.0 API client: authentication with a KSeF token, online (interactive)
 * sessions, invoice status and UPO. Stateless apart from a cache of the
 * Ministry's public keys; callers keep tokens and session keys.
 *
 * Flow: authenticateWithToken -> openOnlineSession -> sendInvoice ->
 * waitForInvoice (KSeF number) -> closeOnlineSession -> UPO.
 *
 * @module ksef/client
 */

import type { KeyObject } from 'node:crypto';
import { KSEF_API_URLS, type KsefEnvironment } from './environments';
import { aesEncrypt, encryptKsefToken, fileMetadata, generateSessionKey, publicKeyFromCertificate, rsaOaepEncrypt, type SessionKey } from './crypto';
import { apiErrorFromResponse, KsefStatusError, KsefTimeoutError } from './errors';

/** Form code of FA(3) for opening a session. */
export const FA3_FORM_CODE = { systemCode: 'FA (3)', schemaVersion: '1-0E', value: 'FA' } as const;

/** What the Ministry's public key is used for. */
export type PublicKeyUsage = 'KsefTokenEncryption' | 'SymmetricKeyEncryption';

/** A JWT with its expiry. */
export interface KsefToken {
     token: string;
     validUntil: string;
}

/** Tokens after a successful authentication. */
export interface KsefAuthTokens {
     accessToken: KsefToken;
     refreshToken: KsefToken;
     /** Reference of the authentication operation. */
     referenceNumber: string;
}

/** An open online session. Keep the key with it: every invoice of the session uses it. */
export interface OnlineSession {
     referenceNumber: string;
     validUntil: string;
     key: SessionKey;
}

/** KSeF status entry. */
export interface KsefStatus {
     code: number;
     description: string;
     details?: string[] | null;
}

/** Status of one invoice of a session. */
export interface InvoiceStatus {
     referenceNumber: string;
     status: KsefStatus;
     ksefNumber?: string | null;
     invoiceNumber?: string | null;
     invoiceHash?: string;
     acquisitionDate?: string | null;
     permanentStorageDate?: string | null;
     upoDownloadUrl?: string | null;
}

/** Status of a session. */
export interface SessionStatus {
     status: KsefStatus;
     invoiceCount?: number | null;
     successfulInvoiceCount?: number | null;
     failedInvoiceCount?: number | null;
     upo?: { pages: Array<{ referenceNumber: string; downloadUrl: string; downloadUrlExpirationDate: string }> } | null;
}

/** Result of sending an invoice. */
export interface SentInvoice {
     /** Reference of the invoice within the session. */
     referenceNumber: string;
     /** SHA-256 of the plain XML, Base64 (stored as xml_sha256, used in the QR code). */
     invoiceHash: string;
     invoiceSize: number;
}

/** Options of the client. */
export interface KsefClientOptions {
     environment: KsefEnvironment;
     /** Overrides the environment's base URL (mock server, proxy). */
     baseUrl?: string;
     /** fetch implementation; defaults to the global one. */
     fetch?: typeof fetch;
     /** Waiting between polls; tests pass a no-op. */
     sleep?: (ms: number) => Promise<void>;
     /** Clock for certificate validity. */
     now?: () => Date;
}

/** Polling options. */
export interface PollOptions {
     intervalMs?: number;
     timeoutMs?: number;
}

/** Raw public key certificate entry. */
interface PublicKeyCertificate {
     certificate: string;
     publicKeyId: string;
     validFrom: string;
     validTo: string;
     usage: PublicKeyUsage[];
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Status codes that mean "still working". */
const IN_PROGRESS = new Set([100, 150]);

/**
 * KSeF 2.0 client for one environment.
 */
export class KsefClient {
     readonly environment: KsefEnvironment;
     private readonly baseUrl: string;
     private readonly fetchFn: typeof fetch;
     private readonly sleep: (ms: number) => Promise<void>;
     private readonly now: () => Date;
     private certificates: PublicKeyCertificate[] | null = null;

     /**
      * @param options - Environment and injectable dependencies.
      */
     constructor(options: KsefClientOptions) {
          this.environment = options.environment;
          this.baseUrl = (options.baseUrl ?? KSEF_API_URLS[options.environment]).replace(/\/$/, '');
          this.fetchFn = options.fetch ?? fetch;
          this.sleep = options.sleep ?? defaultSleep;
          this.now = options.now ?? (() => new Date());
     }

     /**
      * Sends a request and parses the JSON answer.
      *
      * @param method - HTTP method.
      * @param path - Path below the base URL.
      * @param options - Bearer token and JSON body.
      * @returns Parsed body (null for an empty one).
      * @throws KsefApiError for a non-2xx answer.
      */
     private async request<T>(method: 'GET' | 'POST', path: string, options: { bearer?: string; body?: unknown; accept?: string } = {}): Promise<T> {
          const headers: Record<string, string> = { Accept: options.accept ?? 'application/json' };
          if (options.bearer) headers.Authorization = `Bearer ${options.bearer}`;
          if (options.body !== undefined) headers['Content-Type'] = 'application/json';
          const res = await this.fetchFn(`${this.baseUrl}${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
          const text = await res.text();
          if (!res.ok) throw apiErrorFromResponse(res.status, text, res.headers.get('retry-after'));
          if (options.accept && options.accept !== 'application/json') return text as T;
          return (text ? JSON.parse(text) : null) as T;
     }

     /**
      * The Ministry's key for a purpose, valid now. Certificates are fetched once per client.
      *
      * @param usage - Purpose.
      * @returns Key and its id.
      */
     async publicKey(usage: PublicKeyUsage): Promise<{ key: KeyObject; publicKeyId: string }> {
          if (!this.certificates) this.certificates = await this.request<PublicKeyCertificate[]>('GET', '/security/public-key-certificates');
          const now = this.now().getTime();
          const cert = this.certificates
               .filter((c) => c.usage.includes(usage) && Date.parse(c.validFrom) <= now && now < Date.parse(c.validTo))
               .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom))[0];
          if (!cert) throw new Error(`No valid KSeF public key for ${usage}`);
          return { key: publicKeyFromCertificate(cert.certificate), publicKeyId: cert.publicKeyId };
     }

     /**
      * Polls `check` until its status leaves 100/150.
      *
      * @param operation - Name for errors.
      * @param check - Reads the current status.
      * @param poll - Interval and timeout.
      * @returns The last answer, with a 200 status.
      * @throws KsefStatusError for any other final status, KsefTimeoutError when time runs out.
      */
     private async poll<T extends { status: KsefStatus }>(operation: string, check: () => Promise<T>, poll: PollOptions = {}): Promise<T> {
          const interval = poll.intervalMs ?? 1000;
          const timeout = poll.timeoutMs ?? 60_000;
          let waited = 0;
          for (;;) {
               const result = await check();
               if (!IN_PROGRESS.has(result.status.code)) {
                    if (result.status.code === 200) return result;
                    throw new KsefStatusError(operation, result.status.code, result.status.description, result.status.details ?? []);
               }
               if (waited >= timeout) throw new KsefTimeoutError(operation, waited);
               await this.sleep(interval);
               waited += interval;
          }
     }

     /**
      * Authenticates with a KSeF token in the context of a NIP.
      *
      * @param params.nip - Seller NIP (context).
      * @param params.token - KSeF token generated in the taxpayer app.
      * @param poll - Polling of the authentication status.
      * @returns Access and refresh tokens.
      */
     async authenticateWithToken(params: { nip: string; token: string }, poll?: PollOptions): Promise<KsefAuthTokens> {
          const { key, publicKeyId } = await this.publicKey('KsefTokenEncryption');
          const challenge = await this.request<{ challenge: string; timestampMs: number }>('POST', '/auth/challenge');
          const init = await this.request<{ referenceNumber: string; authenticationToken: KsefToken }>('POST', '/auth/ksef-token', {
               body: {
                    challenge: challenge.challenge,
                    contextIdentifier: { type: 'Nip', value: params.nip },
                    encryptedToken: encryptKsefToken(key, params.token, challenge.timestampMs),
                    publicKeyId,
               },
          });
          const authToken = init.authenticationToken.token;
          await this.poll('authentication', () => this.request<{ status: KsefStatus }>('GET', `/auth/rev2/${encodeURIComponent(init.referenceNumber)}`, { bearer: authToken }), poll);
          const tokens = await this.request<{ accessToken: KsefToken; refreshToken: KsefToken }>('POST', '/auth/token/redeem', { bearer: authToken });
          return { ...tokens, referenceNumber: init.referenceNumber };
     }

     /**
      * @param refreshToken - Refresh token from authentication.
      * @returns A new access token.
      */
     async refreshAccessToken(refreshToken: string): Promise<KsefToken> {
          const res = await this.request<{ accessToken: KsefToken }>('POST', '/auth/token/refresh', { bearer: refreshToken });
          return res.accessToken;
     }

     /**
      * Opens an online session for FA(3) with a fresh symmetric key.
      *
      * @param accessToken - Access token.
      * @returns The session and its key.
      */
     async openOnlineSession(accessToken: string): Promise<OnlineSession> {
          const { key, publicKeyId } = await this.publicKey('SymmetricKeyEncryption');
          const session = generateSessionKey();
          const res = await this.request<{ referenceNumber: string; validUntil: string }>('POST', '/sessions/online', {
               bearer: accessToken,
               body: {
                    formCode: FA3_FORM_CODE,
                    encryption: {
                         encryptedSymmetricKey: rsaOaepEncrypt(key, session.key).toString('base64'),
                         initializationVector: session.iv.toString('base64'),
                         publicKeyId,
                    },
               },
          });
          return { referenceNumber: res.referenceNumber, validUntil: res.validUntil, key: session };
     }

     /**
      * Encrypts and sends one invoice XML in an open session.
      *
      * @param accessToken - Access token.
      * @param session - Open session.
      * @param xml - FA(3) XML, already validated.
      * @returns Invoice reference and hash.
      */
     async sendInvoice(accessToken: string, session: OnlineSession, xml: string | Buffer): Promise<SentInvoice> {
          const plain = Buffer.isBuffer(xml) ? xml : Buffer.from(xml, 'utf8');
          const encrypted = aesEncrypt(session.key, plain);
          const plainMeta = fileMetadata(plain);
          const encMeta = fileMetadata(encrypted);
          const res = await this.request<{ referenceNumber: string }>('POST', `/sessions/online/${encodeURIComponent(session.referenceNumber)}/invoices`, {
               bearer: accessToken,
               body: {
                    invoiceHash: plainMeta.hash,
                    invoiceSize: plainMeta.size,
                    encryptedInvoiceHash: encMeta.hash,
                    encryptedInvoiceSize: encMeta.size,
                    encryptedInvoiceContent: encrypted.toString('base64'),
               },
          });
          return { referenceNumber: res.referenceNumber, invoiceHash: plainMeta.hash, invoiceSize: plainMeta.size };
     }

     /**
      * @param accessToken - Access token.
      * @param sessionReference - Session.
      * @param invoiceReference - Invoice within the session.
      * @returns Current status; `ksefNumber` is set once code is 200.
      */
     async getInvoiceStatus(accessToken: string, sessionReference: string, invoiceReference: string): Promise<InvoiceStatus> {
          return this.request<InvoiceStatus>('GET', `/sessions/${encodeURIComponent(sessionReference)}/invoices/${encodeURIComponent(invoiceReference)}`, { bearer: accessToken });
     }

     /**
      * Waits until KSeF accepts or rejects an invoice.
      *
      * @param accessToken - Access token.
      * @param sessionReference - Session.
      * @param invoiceReference - Invoice.
      * @param poll - Interval and timeout.
      * @returns Final status with the KSeF number.
      * @throws KsefStatusError when KSeF rejects the invoice (e.g. 450 semantic error, 440 duplicate).
      */
     async waitForInvoice(accessToken: string, sessionReference: string, invoiceReference: string, poll?: PollOptions): Promise<InvoiceStatus> {
          return this.poll('invoice', () => this.getInvoiceStatus(accessToken, sessionReference, invoiceReference), poll);
     }

     /**
      * Closes an online session; KSeF then builds the collective UPO.
      *
      * @param accessToken - Access token.
      * @param sessionReference - Session.
      */
     async closeOnlineSession(accessToken: string, sessionReference: string): Promise<void> {
          await this.request<null>('POST', `/sessions/online/${encodeURIComponent(sessionReference)}/close`, { bearer: accessToken });
     }

     /**
      * @param accessToken - Access token.
      * @param sessionReference - Session.
      * @returns Session status with UPO pages after closing.
      */
     async getSessionStatus(accessToken: string, sessionReference: string): Promise<SessionStatus> {
          return this.request<SessionStatus>('GET', `/sessions/${encodeURIComponent(sessionReference)}`, { bearer: accessToken });
     }

     /**
      * Official receipt (UPO) of one invoice.
      *
      * @param accessToken - Access token.
      * @param sessionReference - Session.
      * @param invoiceReference - Invoice.
      * @returns UPO XML.
      */
     async getInvoiceUpo(accessToken: string, sessionReference: string, invoiceReference: string): Promise<string> {
          return this.request<string>('GET', `/sessions/${encodeURIComponent(sessionReference)}/invoices/${encodeURIComponent(invoiceReference)}/upo`, { bearer: accessToken, accept: 'application/xml' });
     }
}
