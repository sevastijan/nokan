/**
 * Public subscribe endpoint for newsletter forms on product sites.
 *
 * POST with JSON or a regular form: `key` (list public key), `email`, optional
 * `name` and `consent` (the consent sentence shown next to the form). A hidden
 * `website` field is a honeypot. Calls from a browser must come from one of the
 * list's allowed origins; calls without an Origin header (a site's own server)
 * are accepted. Every success answers the same, so the endpoint does not reveal
 * who is on a list.
 *
 * @module app/api/newsletter/subscribe/route
 */

import { getDb } from '@/server/db/client';
import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { subscribe, type SubscribeOutcome } from '@/server/newsletter/subscribe';
import { ResendError } from '@/server/newsletter/resend';
import { esc, publicPage } from '@/server/outreach/publicPage';

export const dynamic = 'force-dynamic';

/** Requests per minute from one IP. */
const PER_MINUTE = 10;

const OK_MESSAGE = 'Sprawdź skrzynkę i kliknij link w mailu, żeby potwierdzić zapis.';

/** Answers per outcome other than "ok". */
const ERRORS: Record<Exclude<SubscribeOutcome['kind'], 'ok'>, { status: number; message: string }> = {
     unknown_list: { status: 404, message: 'Nieznana lista' },
     origin_not_allowed: { status: 403, message: 'Ta strona nie może zapisywać na tę listę' },
     invalid_email: { status: 400, message: 'Podaj poprawny adres e-mail' },
     not_configured: { status: 503, message: 'Zapis chwilowo niedostępny' },
};

/**
 * @param origin - Request origin.
 * @returns CORS headers echoing the origin (the list check happens in POST).
 */
function cors(origin: string | null): Record<string, string> {
     return origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' } : {};
}

/**
 * @param req - Request.
 * @returns Fields from a JSON or form body.
 */
async function readFields(req: Request): Promise<Record<string, string>> {
     const type = req.headers.get('content-type') ?? '';
     if (type.includes('application/json')) {
          const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
          return Object.fromEntries(Object.entries(body ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v : v == null ? '' : String(v)]));
     }
     const form = await req.formData().catch(() => null);
     if (!form) return {};
     return Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

/**
 * @param req - Request.
 * @returns Client IP from the proxy headers.
 */
function clientIp(req: Request): string {
     return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

/** CORS preflight. */
export async function OPTIONS(req: Request): Promise<Response> {
     return new Response(null, { status: 204, headers: cors(req.headers.get('origin')) });
}

/** Form submission. */
export async function POST(req: Request): Promise<Response> {
     const origin = req.headers.get('origin');
     const wantsHtml = !(req.headers.get('content-type') ?? '').includes('application/json') && (req.headers.get('accept') ?? '').includes('text/html');
     const answer = (status: number, message: string) =>
          wantsHtml
               ? publicPage(status < 300 ? 'Prawie gotowe' : 'Nie udało się zapisać', `<p>${esc(message)}</p>`, status)
               : Response.json(status < 300 ? { ok: true, message } : { ok: false, error: message }, { status, headers: cors(origin) });

     if (!checkRateLimit(`newsletter:${clientIp(req)}`, PER_MINUTE).allowed) return answer(429, 'Za dużo prób. Spróbuj za minutę.');
     const fields = await readFields(req);
     if (fields.website) return answer(200, OK_MESSAGE);
     try {
          const outcome = await subscribe(getDb(), { publicKey: fields.key ?? '', email: fields.email ?? '', name: fields.name, consentText: fields.consent, origin });
          if (outcome.kind === 'ok') return answer(200, OK_MESSAGE);
          return answer(ERRORS[outcome.kind].status, ERRORS[outcome.kind].message);
     } catch (err) {
          if (err instanceof ResendError) {
               console.error('[newsletter] confirmation e-mail failed', err.status, err.message);
               return answer(502, 'Nie udało się wysłać maila z potwierdzeniem. Spróbuj ponownie później.');
          }
          throw err;
     }
}
