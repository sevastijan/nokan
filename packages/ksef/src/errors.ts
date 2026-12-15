/**
 * Errors of the KSeF client.
 *
 * @module ksef/errors
 */

/** One entry of a KSeF error response. */
export interface KsefErrorDetail {
     code: number | null;
     description: string;
     details: string[];
}

/**
 * HTTP error from the KSeF API, with the codes KSeF returned. Never carries
 * tokens: the message is built from the response body only.
 */
export class KsefApiError extends Error {
     /**
      * @param status - HTTP status.
      * @param details - Parsed error entries.
      * @param retryAfterSeconds - Retry-After of a 429, when sent.
      * @param referenceNumber - KSeF reference of the failed request, when sent.
      */
     constructor(
          readonly status: number,
          readonly details: KsefErrorDetail[],
          readonly retryAfterSeconds: number | null = null,
          readonly referenceNumber: string | null = null,
     ) {
          super(`KSeF HTTP ${status}: ${details.map((d) => (d.code !== null ? `${d.code} ${d.description}` : d.description)).join('; ') || 'no details'}`);
          this.name = 'KsefApiError';
     }

     /** Whether the same request may succeed later (rate limit or server error). */
     get retryable(): boolean {
          return this.status === 429 || this.status >= 500;
     }
}

/**
 * A KSeF operation ended with a status code outside the success range, e.g. an
 * authentication rejected with 450 or an invoice rejected with 450.
 */
export class KsefStatusError extends Error {
     /**
      * @param operation - What was checked, e.g. "authentication".
      * @param code - KSeF status code.
      * @param description - KSeF description.
      * @param details - KSeF details.
      */
     constructor(
          readonly operation: string,
          readonly code: number,
          readonly description: string,
          readonly details: string[] = [],
     ) {
          super(`KSeF ${operation} failed: ${code} ${description}${details.length ? ` (${details.join('; ')})` : ''}`);
          this.name = 'KsefStatusError';
     }
}

/** Polling gave up before KSeF finished. */
export class KsefTimeoutError extends Error {
     /**
      * @param operation - What was awaited.
      * @param waitedMs - How long.
      */
     constructor(
          readonly operation: string,
          readonly waitedMs: number,
     ) {
          super(`KSeF ${operation} not finished after ${waitedMs} ms`);
          this.name = 'KsefTimeoutError';
     }
}

/**
 * Builds a KsefApiError from a response. Understands both the classic
 * `exception.exceptionDetailList` body and RFC 7807 problem details.
 *
 * @param status - HTTP status.
 * @param bodyText - Raw body.
 * @param retryAfter - Retry-After header.
 * @returns The error.
 */
export function apiErrorFromResponse(status: number, bodyText: string, retryAfter: string | null): KsefApiError {
     let details: KsefErrorDetail[] = [];
     let reference: string | null = null;
     try {
          const body = JSON.parse(bodyText) as Record<string, unknown>;
          const exception = body.exception as { exceptionDetailList?: Array<{ exceptionCode?: number; exceptionDescription?: string; details?: string[] }>; referenceNumber?: string } | undefined;
          if (exception?.exceptionDetailList) {
               details = exception.exceptionDetailList.map((d) => ({ code: d.exceptionCode ?? null, description: d.exceptionDescription ?? '', details: d.details ?? [] }));
               reference = exception.referenceNumber ?? null;
          } else if (typeof body.title === 'string' || typeof body.detail === 'string') {
               const code = typeof body.code === 'number' ? body.code : null;
               details = [{ code, description: String(body.detail ?? body.title), details: [] }];
          }
     } catch {
          if (bodyText.trim()) details = [{ code: null, description: bodyText.trim().slice(0, 500), details: [] }];
     }
     const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;
     return new KsefApiError(status, details, seconds, reference);
}
