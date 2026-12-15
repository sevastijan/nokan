/**
 * Who may use invoicing. The module issues INTR's own invoices and only the
 * accounts listed in INVOICING_ALLOWED_EMAILS (comma separated, default
 * seb@nokode.eu) may see it; being a workspace OWNER is not enough. Everyone
 * else gets 404, so the module's existence does not leak.
 *
 * @module server/invoicing/access
 */

import type { CurrentUser } from '@/server/auth/current-user';
import { notFound } from '@/server/rpc/errors';

/** The account allowed when INVOICING_ALLOWED_EMAILS is not set. */
const DEFAULT_ALLOWED = 'seb@nokode.eu';

/**
 * @returns Lower-cased e-mails allowed to use invoicing. An empty env value means nobody.
 */
export function allowedInvoicingEmails(): Set<string> {
     const raw = process.env.INVOICING_ALLOWED_EMAILS ?? DEFAULT_ALLOWED;
     return new Set(
          raw
               .split(',')
               .map((e) => e.trim().toLowerCase())
               .filter(Boolean),
     );
}

/**
 * @param user - Caller, or null.
 * @returns Whether the caller may use invoicing.
 */
export function hasInvoicingAccess(user: CurrentUser | null): boolean {
     if (!user?.email) return false;
     return allowedInvoicingEmails().has(user.email.trim().toLowerCase());
}

/**
 * Throws 404 unless the caller may use invoicing.
 *
 * @param user - Caller.
 */
export function assertInvoicingAccess(user: CurrentUser | null): void {
     if (!hasInvoicingAccess(user)) throw notFound('Not found');
}
