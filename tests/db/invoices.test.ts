/**
 * Invoices (NG-50, F2): drafts, issuing with numbering and KSeF queueing,
 * payment, corrections, advances and settlements, KSeF retry and documents,
 * and the whole path through the worker to a KSeF number.
 *
 * @module tests/db/invoices
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { KsefClient, validateFa3 } from '../../packages/ksef/src';
import { createMockKsef } from '../../packages/ksef/src/testing/mockKsef';
import { generateMockKeys } from '../ksef/mockKeys';
import { runKsefTick } from '../../src/server/invoicing/ksefWorker';
import type { InvoiceDetail, InvoiceDraftInput } from '../../src/app/types/invoicingTypes';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-invoicing';
delete process.env.INVOICING_ALLOWED_EMAILS;

useTestDatabase();

const TOKEN = '20261215-EC-0123456789-ABCDEF0123-45|nip-1234563218|0123456789abcdef';
let keys: { privateKeyPem: string; certificateBase64: string };

before(() => {
     keys = generateMockKeys();
});

/**
 * Seller, default series for every kind, and Seb.
 *
 * @returns Seb as a caller.
 */
async function setupSeller() {
     const seb = await createUser({ email: 'seb@nokode.eu', role: 'OWNER' });
     await call('saveInvoiceSeller', { name: 'INTR Sp. z o.o.', nip: '1234563218', address_line1: 'ul. Testowa 1', address_line2: '30-001 Kraków', country_code: 'PL', bank_account: '61109010140000071219812874', default_payment_days: 14, ksef_env: 'test' }, seb);
     for (const [kind, prefix] of [['VAT', 'FV'], ['ZAL', 'FZ'], ['ROZ', 'FR'], ['KOR', 'FK']]) {
          await call('createInvoiceSeries', { name: prefix, kind, pattern: `${prefix}/{n}/{YYYY}`, reset_period: 'year', is_default: true }, seb);
     }
     return seb;
}

const HOURS = { name: 'Usługa programistyczna', quantity: '10', unit: 'h', unit_net: '150', vat_rate: '23' as const };
const BOOK = { name: 'Książka', quantity: '1', unit: 'szt.', unit_net: '100', vat_rate: '8' as const };

/**
 * @param overrides - Fields to change.
 * @returns A VAT draft input.
 */
function vatDraft(overrides: Partial<InvoiceDraftInput> = {}): InvoiceDraftInput {
     return { kind: 'VAT', issue_date: '2026-12-15', buyer_name: 'Acme S.A.', buyer_nip: '526-025-09-95', buyer_address_line1: 'ul. B 2', buyer_address_line2: '00-001 Warszawa', lines: [HOURS], ...overrides };
}

test('invoices: only the invoicing account', async () => {
     await setupSeller();
     const other = await createUser({ email: 'kontakt@bloomity.app', role: 'OWNER' });
     await expectStatus(call('listInvoices', undefined, other), 404);
     await expectStatus(call('createInvoiceDraft', vatDraft(), other), 404);
     await expectStatus(call('listInvoices', undefined, null), 401);
});

test('invoices: draft from a CRM company, edit, issue with number, due date and KSeF queue; then immutable', async () => {
     const seb = await setupSeller();
     const company = await getDb().crm_companies.create({ data: { name: 'Klient Sp. z o.o.', nip: '5260250995', billing_address: 'ul. Długa 5\n31-147 Kraków', email: 'faktury@klient.pl' } });
     let inv = await call<InvoiceDetail>('createInvoiceDraft', { kind: 'VAT', crm_company_id: company.id, lines: [HOURS, BOOK] }, seb);
     assert.equal(inv.status, 'draft');
     assert.equal(inv.number, null);
     assert.equal(inv.buyer_name, 'Klient Sp. z o.o.');
     assert.equal(inv.buyer_nip, '5260250995');
     assert.equal(inv.buyer_address_line1, 'ul. Długa 5');
     assert.equal(inv.buyer_address_line2, '31-147 Kraków');
     assert.equal(inv.buyer_email, 'faktury@klient.pl');
     assert.deepEqual([inv.net_total, inv.vat_total, inv.gross_total], ['1600.00', '353.00', '1953.00']);
     assert.equal(inv.lines[1].vat, '8.00');

     await expectStatus(call('updateInvoiceDraft', { id: inv.id, data: vatDraft({ buyer_nip: '1234567890' }) }, seb), 400);
     await expectStatus(call('updateInvoiceDraft', { id: inv.id, data: vatDraft({ lines: [{ ...HOURS, vat_rate: '0' as never }] }) }, seb), 400);
     inv = await call<InvoiceDetail>('updateInvoiceDraft', { id: inv.id, data: vatDraft() }, seb);
     assert.equal(inv.lines.length, 1);
     assert.equal(inv.buyer_nip, '5260250995');

     inv = await call<InvoiceDetail>('issueInvoice', inv.id, seb);
     assert.equal(inv.status, 'issued');
     assert.equal(inv.number, 'FV/1/2026');
     assert.equal(inv.issue_date, '2026-12-15');
     assert.equal(inv.due_date, '2026-12-29');
     assert.equal(inv.ksef_status, 'pending');
     assert.equal(inv.gross_total, '1845.00');

     await expectStatus(call('issueInvoice', inv.id, seb), 409);
     await expectStatus(call('updateInvoiceDraft', { id: inv.id, data: vatDraft() }, seb), 409);
     await expectStatus(call('deleteInvoiceDraft', inv.id, seb), 409);

     inv = await call<InvoiceDetail>('setInvoicePaid', { id: inv.id, paid: true, paid_on: '2026-12-20' }, seb);
     assert.equal(inv.status, 'paid');
     assert.match(inv.paid_at ?? '', /^2026-12-20/);
     inv = await call<InvoiceDetail>('setInvoicePaid', { id: inv.id, paid: false }, seb);
     assert.equal(inv.status, 'issued');

     const second = await call<InvoiceDetail>('issueInvoice', (await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb)).id, seb);
     assert.equal(second.number, 'FV/2/2026');
     const list = await call<Array<{ number: string | null }>>('listInvoices', { q: 'FV/2' }, seb);
     assert.deepEqual(list.map((i) => i.number), ['FV/2/2026']);

     const draft = await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb);
     assert.deepEqual(await call('deleteInvoiceDraft', draft.id, seb), { id: draft.id });
});

test('invoices: correction, advance and settlement totals; references must be issued', async () => {
     const seb = await setupSeller();
     const draftVat = await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb);
     await expectStatus(call('createInvoiceDraft', { ...vatDraft(), kind: 'KOR', corrects_id: draftVat.id }, seb), 400);
     const vat = await call<InvoiceDetail>('issueInvoice', draftVat.id, seb);

     const kor = await call<InvoiceDetail>('createInvoiceDraft', { ...vatDraft(), kind: 'KOR', corrects_id: vat.id, correction_reason: 'Mniej godzin', lines: [{ ...HOURS, quantity: '8' }] }, seb);
     assert.deepEqual([kor.net_total, kor.vat_total, kor.gross_total], ['-300.00', '-69.00', '-369.00']);
     assert.equal(kor.corrects?.number, 'FV/1/2026');
     const korIssued = await call<InvoiceDetail>('issueInvoice', kor.id, seb);
     assert.equal(korIssued.number, 'FK/1/2026');

     await expectStatus(call('createInvoiceDraft', { ...vatDraft({ lines: [HOURS, BOOK] }), kind: 'ZAL', advance_gross: '5000' }, seb), 400);
     const zal = await call<InvoiceDetail>('issueInvoice', (await call<InvoiceDetail>('createInvoiceDraft', { ...vatDraft({ lines: [HOURS, BOOK] }), kind: 'ZAL', advance_gross: '976.50' }, seb)).id, seb);
     assert.deepEqual([zal.number, zal.net_total, zal.vat_total, zal.gross_total], ['FZ/1/2026', '800.00', '176.50', '976.50']);

     await expectStatus(call('createInvoiceDraft', { ...vatDraft({ lines: [HOURS, BOOK] }), kind: 'ROZ', advance_ids: [vat.id] }, seb), 400);
     const roz = await call<InvoiceDetail>('createInvoiceDraft', { ...vatDraft({ lines: [HOURS, BOOK] }), kind: 'ROZ', advance_ids: [zal.id] }, seb);
     assert.deepEqual([roz.net_total, roz.vat_total, roz.gross_total], ['800.00', '176.50', '976.50']);
     assert.deepEqual(roz.advances.map((a) => a.number), ['FZ/1/2026']);
});

test('invoices: issuing needs a series; KSeF retry only after a failure; documents after sending', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu' });
     await call('saveInvoiceSeller', { name: 'INTR Sp. z o.o.', nip: '1234563218', address_line1: 'ul. Testowa 1', country_code: 'PL', default_payment_days: 7, ksef_env: 'test' }, seb);
     const draft = await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb);
     await expectStatus(call('issueInvoice', draft.id, seb), 400);
     await call('createInvoiceSeries', { name: 'FV', kind: 'VAT', pattern: 'FV/{n}/{MM}/{YYYY}', reset_period: 'month', is_default: true }, seb);
     const inv = await call<InvoiceDetail>('issueInvoice', draft.id, seb);
     assert.equal(inv.number, 'FV/1/12/2026');
     await expectStatus(call('retryInvoiceKsef', inv.id, seb), 409);
     await expectStatus(call('getInvoiceKsefDocument', { id: inv.id, document: 'xml' }, seb), 404);

     await getDb().invoices.update({ where: { id: inv.id }, data: { ksef_status: 'error', ksef_error: 'HTTP 503', ksef_attempts: 8 } });
     const retried = await call<InvoiceDetail>('retryInvoiceKsef', inv.id, seb);
     assert.equal(retried.ksef_status, 'pending');
     assert.equal(retried.ksef_error, null);
});

test('invoices: issued invoice goes through the worker to a KSeF number and UPO', async () => {
     const seb = await setupSeller();
     await call('setInvoiceKsefToken', { token: TOKEN }, seb);
     const inv = await call<InvoiceDetail>('issueInvoice', (await call<InvoiceDetail>('createInvoiceDraft', vatDraft({ notes: 'Zamówienie 12/2026' }), seb)).id, seb);

     const mock = createMockKsef({ ...keys, nip: '1234563218', token: TOKEN, pendingPolls: 0, validateInvoice: async (xml) => (await validateFa3(xml)).errors });
     let now = new Date();
     const deps = { clientFor: () => new KsefClient({ environment: 'test' as const, baseUrl: mock.baseUrl, fetch: mock.fetch, sleep: async () => {} }), notify: async () => {}, now: () => now };
     await runKsefTick(getDb(), deps);
     now = new Date(now.getTime() + 11_000);
     await runKsefTick(getDb(), deps);

     const done = await call<InvoiceDetail>('getInvoice', inv.id, seb);
     assert.equal(done.ksef_status, 'accepted', done.ksef_error ?? '');
     assert.match(done.ksef_number ?? '', /^1234563218-/);
     assert.equal(done.has_upo, true);
     const xml = await call<{ fileName: string; content: string }>('getInvoiceKsefDocument', { id: inv.id, document: 'xml' }, seb);
     assert.equal(xml.fileName, 'FV_1_2026.xml');
     assert.match(xml.content, /<P_2>FV\/1\/2026<\/P_2>/);
     assert.match(xml.content, /<Klucz>Uwagi<\/Klucz>\s*<Wartosc>Zamówienie 12\/2026<\/Wartosc>/);
     const upo = await call<{ fileName: string }>('getInvoiceKsefDocument', { id: inv.id, document: 'upo' }, seb);
     assert.equal(upo.fileName, 'FV_1_2026_UPO.xml');
});
