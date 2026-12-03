import type { BaseQueryFn } from '@reduxjs/toolkit/query';
import type { ProcedureName, ProcedureMap } from '@/server/rpc/registry';
import type { ArgsOf } from '@/server/rpc/procedure';

/**
 * What an RTK Query endpoint returns from `query`: the procedure and its arguments.
 */
export interface RpcRequest {
     procedure: string;
     args: unknown;
}

/**
 * Error shape the UI already handles (it used to come from the Supabase queryFns).
 */
export interface RpcErrorShape {
     status: number | 'FETCH_ERROR';
     error: string;
}

/**
 * Builds the request for a procedure, type-checking its arguments.
 *
 * @param procedure - Procedure name.
 * @param args - Its arguments.
 * @returns The RTK Query request.
 */
export function rpc<N extends ProcedureName>(procedure: N, args: ArgsOf<ProcedureMap[N]>): RpcRequest {
     return { procedure, args };
}

/**
 * Calls a procedure outside RTK Query (components, hooks).
 *
 * @param procedure - Procedure name.
 * @param args - Its arguments.
 * @returns The procedure's data.
 * @throws Error with the server's message when the call fails.
 */
export async function callRpc<N extends ProcedureName>(procedure: N, args: ArgsOf<ProcedureMap[N]>): Promise<import('@/server/rpc/procedure').ResultOf<ProcedureMap[N]>> {
     const res = await fetch(`/api/rpc/${procedure}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ args }),
     });
     const body = await res.json().catch(() => ({ error: res.statusText }));
     if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
     return body.data;
}

/**
 * RTK Query base query: POST /api/rpc/<procedure>.
 *
 * @param request - Procedure and arguments.
 * @returns { data } or { error }.
 */
export const rpcBaseQuery: BaseQueryFn<RpcRequest, unknown, RpcErrorShape> = async ({ procedure, args }) => {
     try {
          const res = await fetch(`/api/rpc/${procedure}`, {
               method: 'POST',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({ args }),
          });
          const body = await res.json().catch(() => ({ error: res.statusText }));
          if (!res.ok) return { error: { status: res.status, error: body.error || 'Request failed' } };
          return { data: body.data };
     } catch (err) {
          return { error: { status: 'FETCH_ERROR', error: err instanceof Error ? err.message : 'Network error' } };
     }
};
