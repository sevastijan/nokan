/**
 * Shared setup of the invoicing database tests: seller, series and drafts.
 *
 * @module tests/db/invoicingFixtures
 */

import { call, createUser } from './harness';
import type { InvoiceDraftInput } from '../../src/app/types/invoicingTypes';

/** KSeF token accepted by the mock for NIP 1234563218. */
export const TOKEN = '20261215-EC-0123456789-ABCDEF0123-45|nip-1234563218|0123456789abcdef';

/**
 * Seller, default series for every kind, and Seb.
 *
 * @returns Seb as a caller.
 */
export async function setupSeller() {
     const seb = await createUser({ email: 'seb@nokode.eu', role: 'OWNER' });
     await call('saveInvoiceSeller', { name: 'INTR Sp. z o.o.', nip: '1234563218', address_line1: 'ul. Testowa 1', address_line2: '30-001 Kraków', country_code: 'PL', bank_account: '61109010140000071219812874', default_payment_days: 14, ksef_env: 'test' }, seb);
     for (const [kind, prefix] of [['VAT', 'FV'], ['ZAL', 'FZ'], ['ROZ', 'FR'], ['KOR', 'FK']]) {
          await call('createInvoiceSeries', { name: prefix, kind, pattern: `${prefix}/{n}/{YYYY}`, reset_period: 'year', is_default: true }, seb);
     }
     return seb;
}

export const HOURS = { name: 'Usługa programistyczna', quantity: '10', unit: 'h', unit_net: '150', vat_rate: '23' as const };
export const BOOK = { name: 'Książka', quantity: '1', unit: 'szt.', unit_net: '100', vat_rate: '8' as const };

/**
 * @param overrides - Fields to change.
 * @returns A VAT draft input.
 */
export function vatDraft(overrides: Partial<InvoiceDraftInput> = {}): InvoiceDraftInput {
     return { kind: 'VAT', issue_date: '2026-12-15', buyer_name: 'Acme S.A.', buyer_nip: '526-025-09-95', buyer_address_line1: 'ul. B 2', buyer_address_line2: '00-001 Warszawa', lines: [HOURS], ...overrides };
}
