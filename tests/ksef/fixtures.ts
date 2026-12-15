/**
 * Sample invoices for the KSeF tests. NIPs have valid checksums and belong to
 * nobody in particular.
 *
 * @module tests/ksef/fixtures
 */

import type { Fa3VatInvoice } from '../../packages/ksef/src';

export const SELLER_NIP = '1234563218';

/**
 * @param overrides - Fields to change.
 * @returns A VAT invoice with a 23% and an exempt line.
 */
export function sampleInvoice(overrides: Partial<Fa3VatInvoice> = {}): Fa3VatInvoice {
     return {
          kind: 'VAT',
          number: 'FV/1/12/2026',
          issueDate: '2026-12-15',
          saleDate: '2026-12-14',
          placeOfIssue: 'Kraków',
          seller: { nip: SELLER_NIP, name: 'INTR Sp. z o.o.', address: { countryCode: 'PL', line1: 'ul. Testowa 1', line2: '30-001 Kraków' }, email: 'biuro@example.com' },
          buyer: { id: { type: 'nip', nip: '5260250995' }, name: 'Acme & Synowie <SA>', address: { countryCode: 'PL', line1: 'ul. B 2', line2: '00-001 Warszawa' } },
          lines: [
               { name: 'Usługa programistyczna', unit: 'h', quantity: '10', unitNet: '150', vatRate: '23' },
               { name: 'Szkolenie', quantity: 1, unitNet: 99.99, vatRate: 'zw' },
          ],
          annotations: { exemption: { basis: 'law', text: 'art. 43 ust. 1 pkt 29 lit. c ustawy o VAT' } },
          payment: { dueDate: '2026-12-29', method: 'transfer', bankAccount: '61 1090 1014 0000 0712 1981 2874', bankName: 'Santander' },
          createdAt: new Date('2026-12-15T10:00:00Z'),
          ...overrides,
     };
}
