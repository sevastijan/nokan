/**
 * Invoice PDF with the KSeF QR code and the buyer e-mail (NG-50, F2 part 3).
 *
 * @module tests/db/invoice-pdf-mail
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { setupSeller, TOKEN, vatDraft } from './invoicingFixtures';
import { invoiceVerificationUrl, KsefClient, validateFa3 } from '../../packages/ksef/src';
import { createMockKsef } from '../../packages/ksef/src/testing/mockKsef';
import { generateMockKeys } from '../ksef/mockKeys';
import { runKsefTick } from '../../src/server/invoicing/ksefWorker';
import { loadInvoicePdfData } from '../../src/server/invoicing/pdf/data';
import { composeInvoiceMail, mailAcceptedInvoices, type InvoiceMail } from '../../src/server/invoicing/mail';
import { setInvoiceMailer } from '../../src/server/rpc/procedures/invoices';
import type { InvoiceDetail } from '../../src/app/types/invoicingTypes';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-invoicing';
delete process.env.INVOICING_ALLOWED_EMAILS;

useTestDatabase();

let keys: { privateKeyPem: string; certificateBase64: string };

before(() => {
     keys = generateMockKeys();
});

/**
 * Issues a VAT invoice and runs the worker until KSeF accepts it.
 *
 * @param seb - Invoicing account.
 * @param email - Buyer e-mail.
 * @returns Invoice id.
 */
async function issueAccepted(seb: Awaited<ReturnType<typeof setupSeller>>, email: string | null): Promise<string> {
     await call('setInvoiceKsefToken', { token: TOKEN }, seb);
     const inv = await call<InvoiceDetail>('issueInvoice', (await call<InvoiceDetail>('createInvoiceDraft', vatDraft({ buyer_email: email }), seb)).id, seb);
     const mock = createMockKsef({ ...keys, nip: '1234563218', token: TOKEN, pendingPolls: 0, validateInvoice: async (xml) => (await validateFa3(xml)).errors });
     let now = new Date();
     const deps = { clientFor: () => new KsefClient({ environment: 'test' as const, baseUrl: mock.baseUrl, fetch: mock.fetch, sleep: async () => {} }), notify: async () => {}, now: () => now };
     await runKsefTick(getDb(), deps);
     now = new Date(now.getTime() + 11_000);
     await runKsefTick(getDb(), deps);
     return inv.id;
}

test('pdf: draft refused, issued without QR until sent, then KOD I with the KSeF number', async () => {
     const seb = await setupSeller();
     const draft = await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb);
     await expectStatus(call('getInvoicePdf', draft.id, seb), 409);

     const issued = await call<InvoiceDetail>('issueInvoice', draft.id, seb);
     const before = await loadInvoicePdfData(getDb(), issued.id);
     assert.equal(before?.ksefUrl, null);
     const pdf = await call<{ fileName: string; base64: string }>('getInvoicePdf', issued.id, seb);
     assert.equal(pdf.fileName, 'FV_1_2026.pdf');
     assert.equal(Buffer.from(pdf.base64, 'base64').subarray(0, 5).toString(), '%PDF-');

     const other = await createUser({ email: 'kontakt@bloomity.app', role: 'OWNER' });
     await expectStatus(call('getInvoicePdf', issued.id, other), 404);
});

test('pdf: accepted invoice links to the stored XML hash and shows the KSeF number', async () => {
     const seb = await setupSeller();
     const id = await issueAccepted(seb, null);
     const row = await getDb().invoices.findUniqueOrThrow({ where: { id } });
     const data = await loadInvoicePdfData(getDb(), id);
     assert.equal(data?.ksefNumber, row.ksef_number);
     assert.equal(data?.ksefUrl, invoiceVerificationUrl({ environment: 'test', sellerNip: '1234563218', issueDate: '2026-12-15', xml: row.ksef_xml as string }));
     assert.match(data?.ksefUrl ?? '', /^https:\/\/qr-test\.ksef\.mf\.gov\.pl\/invoice\/1234563218\/15-12-2026\/[\w-]{43}$/);
     const pdf = await call<{ base64: string }>('getInvoicePdf', id, seb);
     assert.ok(Buffer.from(pdf.base64, 'base64').length > 5000);
});

test('mail: accepted invoices are mailed once with the PDF; a failure is kept and not retried', async () => {
     const seb = await setupSeller();
     const id = await issueAccepted(seb, 'faktury@acme.pl');
     const sent: InvoiceMail[] = [];
     assert.equal(await mailAcceptedInvoices(getDb(), async (m) => void sent.push(m)), 1);
     assert.equal(sent.length, 1);
     assert.equal(sent[0].to, 'faktury@acme.pl');
     assert.equal(sent[0].attachments[0].filename, 'FV_1_2026.pdf');
     assert.equal(sent[0].attachments[0].content.subarray(0, 5).toString(), '%PDF-');
     assert.match(sent[0].subject, /^Faktura VAT FV\/1\/2026 - INTR Sp\. z o\.o\.$/);
     assert.match(sent[0].text, /Do zapłaty: 1845,00 PLN, termin 29\.12\.2026\./);
     assert.match(sent[0].text, /Faktura jest w KSeF pod numerem 1234563218-/);
     assert.equal(await mailAcceptedInvoices(getDb(), async (m) => void sent.push(m)), 0);
     const detail = await call<InvoiceDetail>('getInvoice', id, seb);
     assert.equal(detail.mailed_to, 'faktury@acme.pl');
     assert.ok(detail.mailed_at);

     // A failed send is recorded and not repeated by the automatic run
     await getDb().invoices.update({ where: { id }, data: { mailed_at: null } });
     assert.equal(await mailAcceptedInvoices(getDb(), async () => { throw new Error('Resend down'); }), 0);
     assert.equal((await call<InvoiceDetail>('getInvoice', id, seb)).mail_error, 'Resend down');
     assert.equal(await mailAcceptedInvoices(getDb(), async (m) => void sent.push(m)), 0);
     assert.equal(sent.length, 1);
});

test('mail: manual send to another address, validation, and drafts refused', async () => {
     const seb = await setupSeller();
     const sent: InvoiceMail[] = [];
     setInvoiceMailer(async (m) => void sent.push(m));
     try {
          const draft = await call<InvoiceDetail>('createInvoiceDraft', vatDraft(), seb);
          await expectStatus(call('sendInvoiceEmail', { id: draft.id }, seb), 409);
          const issued = await call<InvoiceDetail>('issueInvoice', draft.id, seb);
          await expectStatus(call('sendInvoiceEmail', { id: issued.id }, seb), 409); // no buyer e-mail
          await expectStatus(call('sendInvoiceEmail', { id: issued.id, to: 'nie-adres' }, seb), 400);
          const after = await call<InvoiceDetail>('sendInvoiceEmail', { id: issued.id, to: 'ksiegowa@acme.pl' }, seb);
          assert.equal(after.mailed_to, 'ksiegowa@acme.pl');
          assert.equal(after.mail_error, null);
          assert.equal(sent[0].to, 'ksiegowa@acme.pl');
          // Not yet in KSeF: no KSeF sentence in the mail
          assert.doesNotMatch(sent[0].text, /KSeF/);
     } finally {
          setInvoiceMailer(null);
     }
});

test('mail: correction text says refund', () => {
     const mail = composeInvoiceMail({
          kind: 'KOR', number: 'FK/1/2026', issueDate: '2026-12-16', saleDate: null, dueDate: '2026-12-30', paymentMethod: 'transfer', currency: 'PLN', paid: false,
          seller: { name: 'INTR', nip: '1234563218', addressLine1: 'a', addressLine2: null, country: 'PL', email: null, bankAccount: '61', bankName: null },
          buyer: { name: 'Acme', nip: null, addressLine1: null, addressLine2: null, country: 'PL', email: 'a@b.pl' },
          lines: [], linesBefore: [], corrected: null, correctionReason: null, advances: [], totals: { net: '-300.00', vat: '-69.00', gross: '-369.00' }, notes: null, ksefUrl: null, ksefNumber: null,
     });
     assert.match(mail.text, /Kwota do zwrotu: 369,00 PLN\./);
     assert.doesNotMatch(mail.text, /Rachunek/);
});
