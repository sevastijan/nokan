import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';

/**
 * What every procedure receives besides its arguments.
 */
export interface RpcContext {
     db: Db;
     /** The signed-in user. Procedures marked `public` may get null. */
     user: CurrentUser;
}

/**
 * A server function the browser calls through POST /api/rpc/<name>.
 */
export interface Procedure<A, R> {
     /** Allow calls without a signed-in user (the handler then passes a null user). */
     public?: boolean;
     /** Open to accounts with the role TESTER; they get 403 from every other procedure. */
     tester?: boolean;
     run(ctx: RpcContext, args: A): Promise<R>;
}

/**
 * Declares a procedure; keeps argument and result types for the client.
 *
 * @param run - Implementation.
 * @param options - `public: true` for calls allowed without a session, `tester: true` for calls open to testers.
 * @returns The procedure.
 */
export function procedure<A, R>(run: (ctx: RpcContext, args: A) => Promise<R>, options: { public?: boolean; tester?: boolean } = {}): Procedure<A, R> {
     return { run, public: options.public, tester: options.tester };
}

/** Argument type of a procedure. */
export type ArgsOf<P> = P extends Procedure<infer A, unknown> ? A : never;
/** Result type of a procedure. */
export type ResultOf<P> = P extends Procedure<unknown, infer R> ? R : never;
