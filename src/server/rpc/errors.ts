/**
 * Error a procedure throws to answer with a given HTTP status and message.
 */
export class RpcError extends Error {
     /**
      * @param status - HTTP status (401, 403, 404, 400, 409...).
      * @param message - Message shown to the user (the UI displays it as is).
      */
     constructor(
          readonly status: number,
          message: string,
     ) {
          super(message);
          this.name = 'RpcError';
     }
}

/** @returns 401 error for calls without a signed-in user. */
export const unauthorized = () => new RpcError(401, 'Unauthorized');

/**
 * @param message - Reason shown to the caller.
 * @returns 403 error for calls the user may not make.
 */
export const forbidden = (message = 'Forbidden') => new RpcError(403, message);

/**
 * @param what - What was not found, for the message.
 * @returns 404 error.
 */
export const notFound = (what = 'Not found') => new RpcError(404, what);

/**
 * @param message - Validation message.
 * @returns 400 error.
 */
export const badRequest = (message: string) => new RpcError(400, message);

/**
 * @param message - Why the change clashes with the current state.
 * @returns 409 error.
 */
export const conflict = (message: string) => new RpcError(409, message);
