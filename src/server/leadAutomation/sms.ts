/**
 * Minimal SerwerSMS.pl client (HTTPS API v2, Bearer token): sending one message, its delivery
 * report and the state of the account.
 *
 * @see https://dev.serwersms.pl/en/https-api-v2/introduction
 * @module server/leadAutomation/sms
 */

const API = 'https://api2.serwersms.pl';
const TIMEOUT_MS = 30_000;

/** SerwerSMS refused the request as a whole (token, sender name, credit): no message will get through until it is fixed. */
export class SmsRefusedError extends Error {
     override readonly name = 'SmsRefusedError';
}

/** Delivery report of one message. */
export interface SmsReport {
     id: string;
     /** delivered | undelivered | sent | unsent | in_progress | saved */
     status: string;
     reason: string | null;
}

/** Result of handing a message over. */
export type SmsSendResult = { ok: true; id: string } | { ok: false; reason: string };

/** Part of the answers this module reads. */
interface SmsAnswer {
     success?: boolean;
     error?: { code?: number; type?: string; message?: string };
     items?: Array<Record<string, unknown>>;
}

/**
 * @param token - API token.
 * @param path - Method path, e.g. "messages/send_sms".
 * @param body - Parameters.
 * @returns Parsed answer.
 * @throws SmsRefusedError when SerwerSMS refuses the request; Error when the outcome is unknown (network, 5xx).
 */
async function post(token: string, path: string, body: Record<string, unknown>): Promise<SmsAnswer> {
     const res = await fetch(`${API}/${path}.json`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
     });
     const data = (await res.json().catch(() => null)) as SmsAnswer | null;
     if (data?.error) throw new SmsRefusedError(data.error.message || `SerwerSMS: błąd ${data.error.code ?? ''}`.trim());
     if (res.status >= 400 && res.status < 500) throw new SmsRefusedError(`SerwerSMS odpowiedział ${res.status}`);
     if (!res.ok || !data) throw new Error(`SerwerSMS answered ${res.status}`);
     return data;
}

/**
 * Hands one text message over to SerwerSMS.
 *
 * @param token - API token.
 * @param sms - Number in E.164, text, sender name and our own id of the message.
 * @returns Provider's id, or why this number was refused.
 */
export async function sendSms(token: string, sms: { phone: string; text: string; sender: string | null; uniqueId: string }): Promise<SmsSendResult> {
     const data = await post(token, 'messages/send_sms', { phone: sms.phone, text: sms.text, unique_id: sms.uniqueId, details: true, ...(sms.sender ? { sender: sms.sender } : {}) });
     const item = data.items?.[0];
     if (!data.success || item?.status === 'unsent') return { ok: false, reason: String(item?.error_message || 'SerwerSMS nie przyjął wiadomości') };
     return { ok: true, id: String(item?.id ?? sms.uniqueId) };
}

/**
 * @param token - API token.
 * @param uniqueId - Our id given when sending.
 * @returns The report, or null when SerwerSMS does not know the message.
 */
export async function smsReport(token: string, uniqueId: string): Promise<SmsReport | null> {
     const item = (await post(token, 'messages/reports', { unique_id: [uniqueId] })).items?.[0];
     return item ? { id: String(item.id ?? uniqueId), status: String(item.status ?? ''), reason: item.reason ? String(item.reason) : null } : null;
}

/**
 * Checks the token. Throws when SerwerSMS does not accept it.
 *
 * @param token - API token.
 */
export async function checkSmsAccount(token: string): Promise<void> {
     await post(token, 'account/limits', {});
}

/**
 * @param token - API token.
 * @param sender - Sender name.
 * @returns Why messages cannot go out under this name yet, or null when they can.
 */
export async function smsSenderProblem(token: string, sender: string): Promise<string | null> {
     const senders = (await post(token, 'senders/index', {})).items ?? [];
     const row = senders.find((s) => String(s.name).toLowerCase() === sender.toLowerCase());
     if (!row) return `Nazwa nadawcy ${sender} nie jest dodana w SerwerSMS`;
     if (row.status === 'authorized') return null;
     return row.status === 'pending_authorization' ? `Nazwa nadawcy ${sender} czeka na akceptację SerwerSMS` : `Nazwa nadawcy ${sender} jest odrzucona albo wyłączona w SerwerSMS`;
}
