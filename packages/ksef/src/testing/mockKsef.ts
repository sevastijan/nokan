/**
 * In-memory KSeF 2.0 server for tests: a `fetch` implementation that speaks
 * the same protocol as the real API (challenge, token auth, online session,
 * encrypted invoice upload, status, UPO). It decrypts what the client sends
 * with its own RSA key, so tests check the real cryptography end to end.
 *
 * Not exported from the package index: import `@nokan/ksef/src/testing/mockKsef`
 * (or the relative path) in tests only.
 *
 * @module ksef/testing/mockKsef
 */

import { constants, createPrivateKey, privateDecrypt, randomBytes, randomUUID, type KeyObject } from 'node:crypto';
import { aesDecrypt, fileMetadata } from '../crypto';

/** Options of the mock. */
export interface MockKsefOptions {
     /** PEM private key matching `certificateBase64`. */
     privateKeyPem: string;
     /** Base64 DER certificate served by /security/public-key-certificates. */
     certificateBase64: string;
     /** NIP the token belongs to. */
     nip: string;
     /** The only KSeF token the mock accepts. */
     token: string;
     /** Optional check of each invoice XML; return error messages to reject it with 450. */
     validateInvoice?: (xml: string) => Promise<string[]> | string[];
     /** Status polls answered with "in progress" before the final answer (default 1). */
     pendingPolls?: number;
}

/** An invoice the mock received, decrypted. */
export interface MockInvoice {
     sessionReference: string;
     referenceNumber: string;
     xml: string;
     hash: string;
     ksefNumber: string | null;
     status: { code: number; description: string; details?: string[] };
     polls: number;
}

/** The mock and what it saw. */
export interface MockKsef {
     fetch: typeof fetch;
     /** Base URL to pass to the client. */
     baseUrl: string;
     invoices: MockInvoice[];
     /** Sessions closed so far. */
     closedSessions: string[];
     /** Makes the next request fail with this HTTP status (e.g. 429, 503). */
     failNext(status: number, retryAfter?: string): void;
}

const BASE = 'https://ksef.mock/v2';

/**
 * @param body - JSON body.
 * @param status - HTTP status.
 * @returns Response.
 */
function json(body: unknown, status = 200): Response {
     return new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/**
 * @param status - HTTP status.
 * @param code - KSeF exception code.
 * @param description - Description.
 * @returns KSeF-style error response.
 */
function error(status: number, code: number, description: string): Response {
     return json({ exception: { exceptionDetailList: [{ exceptionCode: code, exceptionDescription: description, details: [] }], referenceNumber: randomUUID(), timestamp: new Date().toISOString() } }, status);
}

/**
 * @param n - Byte count.
 * @returns Upper-case hex.
 */
const hex = (n: number) => randomBytes(n).toString('hex').toUpperCase();

/**
 * Creates the mock.
 *
 * @param options - Keys, accepted token and behaviour.
 * @returns Mock server.
 */
export function createMockKsef(options: MockKsefOptions): MockKsef {
     const key: KeyObject = createPrivateKey(options.privateKeyPem);
     const decrypt = (b64: string) => privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(b64, 'base64'));
     const pending = options.pendingPolls ?? 1;
     const challenges = new Map<string, number>();
     const auths = new Map<string, { authToken: string; ok: boolean; polls: number; redeemed: boolean }>();
     const accessTokens = new Set<string>();
     const refreshTokens = new Set<string>();
     const sessions = new Map<string, { key: Buffer; iv: Buffer; closed: boolean }>();
     const invoices: MockInvoice[] = [];
     const closedSessions: string[] = [];
     const generatedTokens = new Map<string, { polls: number }>();
     let forced: { status: number; retryAfter?: string } | null = null;
     const validUntil = () => new Date(Date.now() + 3600_000).toISOString();

     const handler = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
          const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
          const method = (init?.method ?? 'GET').toUpperCase();
          const path = url.pathname.replace(/^\/v2/, '');
          const bearer = new Headers(init?.headers).get('authorization')?.replace(/^Bearer /, '') ?? null;
          const isXml = new Headers(init?.headers).get('content-type') === 'application/xml';
          const rawBody = init?.body ? String(init.body) : '';
          const body = rawBody && !isXml ? JSON.parse(rawBody) : null;

          if (forced) {
               const f = forced;
               forced = null;
               return new Response(JSON.stringify({ title: 'Forced failure', status: f.status }), { status: f.status, headers: f.retryAfter ? { 'retry-after': f.retryAfter } : {} });
          }

          if (method === 'GET' && path === '/security/public-key-certificates') {
               const cert = { certificate: options.certificateBase64, validFrom: '2020-01-01T00:00:00Z', validTo: '2099-01-01T00:00:00Z' };
               return json([
                    { ...cert, certificateId: 'mock-1', publicKeyId: 'A'.repeat(44), usage: ['KsefTokenEncryption'] },
                    { ...cert, certificateId: 'mock-2', publicKeyId: 'B'.repeat(44), usage: ['SymmetricKeyEncryption'] },
               ]);
          }

          if (method === 'POST' && path === '/auth/challenge') {
               const challenge = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-CR-${hex(5)}-${hex(5)}-${hex(1)}`;
               const timestampMs = Date.now();
               challenges.set(challenge, timestampMs);
               return json({ challenge, timestamp: new Date(timestampMs).toISOString(), timestampMs, clientIp: '127.0.0.1' });
          }

          if (method === 'POST' && path === '/auth/ksef-token') {
               const ts = challenges.get(body?.challenge);
               if (ts === undefined) return error(400, 21115, 'Nieprawidłowe wyzwanie autoryzacyjne');
               challenges.delete(body.challenge);
               let ok = false;
               try {
                    ok = decrypt(body.encryptedToken).toString('utf8') === `${options.token}|${ts}` && body.contextIdentifier?.type === 'Nip' && body.contextIdentifier?.value === options.nip;
               } catch {
                    ok = false;
               }
               const referenceNumber = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-AU-${hex(5)}-${hex(5)}-${hex(1)}`;
               const authToken = `auth-${randomUUID()}`;
               auths.set(referenceNumber, { authToken, ok, polls: 0, redeemed: false });
               return json({ referenceNumber, authenticationToken: { token: authToken, validUntil: validUntil() } }, 202);
          }

          if (method === 'POST' && path === '/auth/xades-signature') {
               // The signature itself is checked by the XAdES unit test; the mock checks challenge and context.
               const challenge = /<Challenge>([^<]+)<\/Challenge>/.exec(rawBody)?.[1] ?? '';
               const ok = challenges.delete(challenge) && rawBody.includes(`<Nip>${options.nip}</Nip>`) && rawBody.includes('<ds:SignatureValue>');
               const referenceNumber = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-AU-${hex(5)}-${hex(5)}-${hex(1)}`;
               const authToken = `auth-${randomUUID()}`;
               auths.set(referenceNumber, { authToken, ok, polls: 0, redeemed: false });
               return json({ referenceNumber, authenticationToken: { token: authToken, validUntil: validUntil() } }, 202);
          }

          const authMatch = /^\/auth\/rev2\/([^/]+)$/.exec(path);
          if (method === 'GET' && authMatch) {
               const op = auths.get(decodeURIComponent(authMatch[1]));
               if (!op || bearer !== op.authToken) return error(401, 21301, 'Brak autoryzacji');
               op.polls += 1;
               if (op.polls <= pending) return json({ startDate: new Date().toISOString(), status: { code: 100, description: 'Uwierzytelnianie w toku' } });
               return json({ startDate: new Date().toISOString(), status: op.ok ? { code: 200, description: 'Uwierzytelnianie zakończone sukcesem' } : { code: 450, description: 'Uwierzytelnianie zakończone niepowodzeniem z powodu błędnego tokenu', details: ['Nieprawidłowy token'] } });
          }

          if (method === 'POST' && path === '/auth/token/redeem') {
               const op = [...auths.values()].find((a) => a.authToken === bearer);
               if (!op || !op.ok || op.redeemed) return error(400, 21304, 'Brak uwierzytelnienia');
               op.redeemed = true;
               const access = `access-${randomUUID()}`;
               const refresh = `refresh-${randomUUID()}`;
               accessTokens.add(access);
               refreshTokens.add(refresh);
               return json({ accessToken: { token: access, validUntil: validUntil() }, refreshToken: { token: refresh, validUntil: validUntil() } });
          }

          if (method === 'POST' && path === '/auth/token/refresh') {
               if (!bearer || !refreshTokens.has(bearer)) return error(401, 21301, 'Brak autoryzacji');
               const access = `access-${randomUUID()}`;
               accessTokens.add(access);
               return json({ accessToken: { token: access, validUntil: validUntil() } });
          }

          // Everything below needs an access token
          if (!bearer || !accessTokens.has(bearer)) return error(401, 21301, 'Brak autoryzacji');

          if (method === 'POST' && path === '/tokens') {
               if (!Array.isArray(body?.permissions) || !body.permissions.length || typeof body.description !== 'string' || body.description.length < 5) return error(400, 21405, 'Błąd walidacji danych wejściowych');
               const referenceNumber = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-EC-${hex(5)}-${hex(5)}-${hex(1)}`;
               generatedTokens.set(referenceNumber, { polls: 0 });
               return json({ referenceNumber, token: `${referenceNumber}|nip-${options.nip}|${hex(16)}` }, 202);
          }

          const tokenMatch = /^\/tokens\/([^/]+)$/.exec(path);
          if (method === 'GET' && tokenMatch) {
               const tok = generatedTokens.get(decodeURIComponent(tokenMatch[1]));
               if (!tok) return error(404, 21404, 'Nie znaleziono tokena');
               tok.polls += 1;
               return json({ referenceNumber: decodeURIComponent(tokenMatch[1]), status: tok.polls <= pending ? 'Pending' : 'Active' });
          }

          if (method === 'POST' && path === '/sessions/online') {
               if (body?.formCode?.systemCode !== 'FA (3)' || body?.formCode?.schemaVersion !== '1-0E') return error(400, 21405, 'Nieobsługiwany formularz');
               const referenceNumber = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-SO-${hex(5)}-${hex(5)}-${hex(1)}`;
               sessions.set(referenceNumber, { key: decrypt(body.encryption.encryptedSymmetricKey), iv: Buffer.from(body.encryption.initializationVector, 'base64'), closed: false });
               return json({ referenceNumber, validUntil: validUntil() }, 201);
          }

          const sendMatch = /^\/sessions\/online\/([^/]+)\/invoices$/.exec(path);
          if (method === 'POST' && sendMatch) {
               const sessionReference = decodeURIComponent(sendMatch[1]);
               const session = sessions.get(sessionReference);
               if (!session || session.closed) return error(400, 21180, 'Sesja nie istnieje lub jest zamknięta');
               const encrypted = Buffer.from(body.encryptedInvoiceContent, 'base64');
               const encMeta = fileMetadata(encrypted);
               if (encMeta.hash !== body.encryptedInvoiceHash || encMeta.size !== body.encryptedInvoiceSize) return error(400, 21170, 'Niezgodny skrót zaszyfrowanej faktury');
               const plain = aesDecrypt(session, encrypted);
               const meta = fileMetadata(plain);
               if (meta.hash !== body.invoiceHash || meta.size !== body.invoiceSize) return error(400, 21171, 'Niezgodny skrót faktury');
               const xml = plain.toString('utf8');
               const referenceNumber = `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-EE-${hex(5)}-${hex(5)}-${hex(1)}`;
               const errors = options.validateInvoice ? await options.validateInvoice(xml) : [];
               const duplicate = invoices.find((i) => i.hash === meta.hash && i.ksefNumber);
               const status = duplicate
                    ? { code: 440, description: 'Duplikat faktury' }
                    : errors.length
                      ? { code: 450, description: 'Błąd weryfikacji semantyki dokumentu faktury', details: errors }
                      : { code: 200, description: 'Sukces' };
               const ksefNumber = status.code === 200 ? `${options.nip}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${hex(3)}-${hex(3)}-${hex(1)}` : null;
               invoices.push({ sessionReference, referenceNumber, xml, hash: meta.hash, ksefNumber, status, polls: 0 });
               return json({ referenceNumber }, 202);
          }

          const statusMatch = /^\/sessions\/([^/]+)\/invoices\/([^/]+)(\/upo)?$/.exec(path);
          if (method === 'GET' && statusMatch) {
               const inv = invoices.find((i) => i.sessionReference === decodeURIComponent(statusMatch[1]) && i.referenceNumber === decodeURIComponent(statusMatch[2]));
               if (!inv) return error(404, 21404, 'Nie znaleziono faktury');
               if (statusMatch[3]) {
                    if (!inv.ksefNumber) return error(400, 21405, 'Brak UPO');
                    return new Response(`<?xml version="1.0" encoding="UTF-8"?><Potwierdzenie><NumerKSeFDokumentu>${inv.ksefNumber}</NumerKSeFDokumentu><SkrotDokumentu>${inv.hash}</SkrotDokumentu></Potwierdzenie>`, { status: 200, headers: { 'content-type': 'application/xml' } });
               }
               inv.polls += 1;
               const base = { referenceNumber: inv.referenceNumber, invoiceHash: inv.hash, ordinalNumber: invoices.indexOf(inv) + 1, invoicingDate: new Date().toISOString() };
               if (inv.polls <= pending) return json({ ...base, status: { code: 150, description: 'Trwa przetwarzanie' } });
               return json({ ...base, status: inv.status, ksefNumber: inv.ksefNumber, acquisitionDate: inv.ksefNumber ? new Date().toISOString() : null });
          }

          const closeMatch = /^\/sessions\/online\/([^/]+)\/close$/.exec(path);
          if (method === 'POST' && closeMatch) {
               const ref = decodeURIComponent(closeMatch[1]);
               const session = sessions.get(ref);
               if (!session) return error(400, 21180, 'Sesja nie istnieje');
               session.closed = true;
               closedSessions.push(ref);
               return new Response(null, { status: 204 });
          }

          const sessionMatch = /^\/sessions\/([^/]+)$/.exec(path);
          if (method === 'GET' && sessionMatch) {
               const ref = decodeURIComponent(sessionMatch[1]);
               const session = sessions.get(ref);
               if (!session) return error(404, 21404, 'Nie znaleziono sesji');
               const own = invoices.filter((i) => i.sessionReference === ref);
               return json({
                    status: session.closed ? { code: 200, description: 'Sesja interaktywna przetworzona pomyślnie' } : { code: 100, description: 'Sesja interaktywna otwarta' },
                    invoiceCount: own.length,
                    successfulInvoiceCount: own.filter((i) => i.ksefNumber).length,
                    failedInvoiceCount: own.filter((i) => !i.ksefNumber).length,
                    upo: session.closed ? { pages: [{ referenceNumber: `${ref}-UPO`, downloadUrl: `${BASE}/upo/${ref}`, downloadUrlExpirationDate: validUntil() }] } : null,
               });
          }

          return error(404, 21404, `Mock: no route ${method} ${path}`);
     };

     return {
          fetch: handler as typeof fetch,
          baseUrl: BASE,
          invoices,
          closedSessions,
          failNext(status, retryAfter) {
               forced = { status, retryAfter };
          },
     };
}
