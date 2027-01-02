import { getDb } from '@/server/db/client';
import { getCurrentUser, isTester, type CurrentUser } from '@/server/auth/current-user';
import { RpcError, forbidden, unauthorized, notFound } from './errors';
import { procedures, type ProcedureName } from './registry';
import type { Procedure } from './procedure';

/**
 * Result of a procedure call, ready to be sent as JSON.
 */
export type RpcOutcome = { ok: true; data: unknown } | { ok: false; status: number; error: string };

/**
 * Runs a procedure by name for the current user.
 *
 * @param name - Procedure name (same as the RTK Query endpoint).
 * @param args - Arguments from the client.
 * @param user - Caller; resolved from the session when omitted.
 * @returns Data, or an error with its HTTP status.
 */
export async function dispatch(name: string, args: unknown, user?: CurrentUser | null): Promise<RpcOutcome> {
     const proc = (procedures as Record<string, Procedure<unknown, unknown>>)[name];
     if (!proc || !Object.prototype.hasOwnProperty.call(procedures, name)) {
          return toOutcome(notFound(`Unknown procedure: ${name}`));
     }

     try {
          const caller = user === undefined ? await getCurrentUser() : user;
          if (!caller && !proc.public) throw unauthorized();
          if (isTester(caller) && !proc.tester) throw forbidden();
          const data = await proc.run({ db: getDb(), user: caller as CurrentUser }, args);
          return { ok: true, data: data === undefined ? null : data };
     } catch (err) {
          return toOutcome(err);
     }
}

/**
 * @param err - Anything thrown by a procedure.
 * @returns The error outcome; unexpected errors are logged and answered with 500.
 */
function toOutcome(err: unknown): RpcOutcome {
     if (err instanceof RpcError) return { ok: false, status: err.status, error: err.message };
     console.error('[rpc] unexpected error:', err);
     const message = err instanceof Error ? err.message : 'Internal error';
     return { ok: false, status: 500, error: message };
}

export type { ProcedureName };
