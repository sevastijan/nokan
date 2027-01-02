/**
 * Helpers for Next.js route handlers that are not RPC procedures (uploads,
 * downloads, webhooks): the signed-in user, error mapping and form parsing.
 *
 * @module server/http/route
 */

import { getDb, type Db } from '@/server/db/client';
import { getCurrentUser, isTester, type CurrentUser } from '@/server/auth/current-user';
import { RpcError, forbidden, unauthorized, badRequest } from '@/server/rpc/errors';

/** Context handed to a route body. */
export interface RouteContext {
     db: Db;
     user: CurrentUser;
}

/**
 * Converts an error into a JSON response: RpcError keeps its status, anything
 * else is logged and answered with a generic 500 (no internals leak).
 *
 * @param err - Thrown value
 * @param label - Log label of the route
 * @returns JSON error response
 */
export function errorResponse(err: unknown, label: string): Response {
     if (err instanceof RpcError) return Response.json({ error: err.message }, { status: err.status });
     console.error(`[${label}] unexpected error:`, err);
     return Response.json({ error: 'Internal server error' }, { status: 500 });
}

/**
 * Runs a route body for the signed-in user.
 *
 * @param label - Log label of the route
 * @param body - Work to do; returns a Response or data sent as JSON
 * @param options - `tester: true` opens the route to outside testers
 * @returns Response (401 without a session, 403 for a tester elsewhere)
 */
export async function withUser(label: string, body: (ctx: RouteContext) => Promise<Response | unknown>, options: { tester?: boolean } = {}): Promise<Response> {
     try {
          const user = await getCurrentUser();
          if (!user) throw unauthorized();
          if (isTester(user) && !options.tester) throw forbidden();
          const result = await body({ db: getDb(), user });
          return result instanceof Response ? result : Response.json(result);
     } catch (err) {
          return errorResponse(err, label);
     }
}

/**
 * Reads a multipart form, answering 400 for a body that is not one.
 *
 * @param request - Incoming request
 * @returns Parsed form data
 */
export async function readForm(request: Request): Promise<FormData> {
     try {
          return await request.formData();
     } catch {
          throw badRequest('Expected multipart form data');
     }
}

/**
 * @param form - Form data
 * @param field - Field name
 * @returns The uploaded file, or null when the field is missing or not a file
 */
export function formFile(form: FormData, field = 'file'): File | null {
     const value = form.get(field);
     return value && typeof value === 'object' && 'arrayBuffer' in value ? (value as File) : null;
}

/**
 * @param form - Form data
 * @param field - Field name
 * @returns Trimmed string value, or '' when missing
 */
export function formString(form: FormData, field: string): string {
     const value = form.get(field);
     return typeof value === 'string' ? value.trim() : '';
}

/**
 * Builds a file download response.
 *
 * @param data - File contents
 * @param opts - File name, content type and whether to force a download
 * @returns Response with Content-Type and Content-Disposition
 */
export function fileResponse(data: Buffer, opts: { fileName: string; contentType: string; download: boolean }): Response {
     const ascii = opts.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
     const disposition = `${opts.download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(opts.fileName)}`;
     return new Response(new Uint8Array(data), {
          status: 200,
          headers: {
               'Content-Type': opts.contentType,
               'Content-Disposition': disposition,
               'X-Content-Type-Options': 'nosniff',
               // Uploaded HTML/SVG must never run as this origin
               'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
          },
     });
}
