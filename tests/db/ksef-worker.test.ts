/**
 * KSeF worker against the mock KSeF (NG-50, F3): sending, verdicts, UPO,
 * corrections and settlements, rejections, retries, missing token, bad data,
 * a single worker under the advisory lock, and the FA(3) VAT codes in the DB.
 *
 * @module tests/db/ksef-worker
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { KsefClient, validateFa3 } from '../../packages/ksef/src';
import { createMockKsef, type MockKsef } from '../../packages/ksef/src/testing/mockKsef';
import { useTestDatabase, getDb } from './harness';
import { generateMockKeys } from '../ksef/mockKeys';
import { encryptKsefToken } from '../../src/server/invoicing/crypto';
import { MAX_ATTEMPTS, backoffMs, runKsefTick, type KsefWorkerDeps } from '../../src/server/invoicing/ksefWorker';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-invoicing';

useTestDatabase();

const NIP = '1234563218';
const TOKEN = '20261215-EC-0123456789-ABCDEF0123-45|nip-1234563218|0123456789abcdef';
let keys: { privateKeyPem: string; certificateBase64: string };

before(() => {
     keys = generateMockKeys();
});

/** A test clock that the worker reads. */
class Clock {
     constructor(public t = new Date('2026-12-15T10:00:00Z')) {}
     now = () => this.t;
     /** @param ms - Milliseconds to move forward. */
     advance(ms: number) {
          this.t = new Date(this.t.getTime() + ms);
     }
}

/**
 * @param opts - Mock options to change.
 * @returns Mock, clock, collected notifications and worker dependencies.
 */
function setup(opts: { reject?: (xml: string) => string[]; pendingPolls?: number } = {}) {
     const mock: MockKsef = createMockKsef({
          ...keys,
          nip: NIP,
          token: TOKEN,
          pendingPolls: opts.pendingPolls ?? 0,
          validateInvoice: async (xml) => [...(await validateFa3(xml)).errors, ...(opts.reject?.(xml) ?? [])],
     });
     const clock = new Clock();
     const notes: string[] = [];
     const deps: KsefWorkerDeps = {
          clientFor: () => new KsefClient({ environment: 'test', baseUrl: mock.baseUrl, fetch: mock.fetch, sleep: async () => {} }),
          notify: async (text) => {
               notes.push(text);
          },
          now: clock.now,
     };
     return { mock, clock, notes, deps };
}

/**
 * @param withToken - Whether the seller has a KSeF token.
 * @returns Seller row.
 */
async function createSeller(withToken = true) {
     return getDb().invoice_sellers.create({
          data: {
               name: 'INTR Sp. z o.o.',
               nip: NIP,
               address_line1: 'ul. Testowa 1',
               address_line2: '30-001 Kraków',
               bank_account: '61109010140000071219812874',
               ksef_env: 'test',
               ksef_token_enc: withToken ? encryptKsefToken(TOKEN) : null,
          },
     });
}

let counter = 0;

/**
 * Creates an invoice as a draft with lines, then issues it with ksef_status pending.
 *
 * @param sellerId - Seller.
 * @param data - Invoice fields and lines.
 * @returns Invoice id.
 */
async function issue(sellerId: string, data: { kind?: string; buyer_nip?: string; buyer_name?: string; gross_total?: string; corrects_id?: string; correction_reason?: string; lines?: Array<{ name: string; quantity: string; unit_net: string; vat_rate: string }> } = {}) {
     const db = getDb();
     const lines = (data.lines ?? [{ name: 'Usługa programistyczna', quantity: '10', unit_net: '150', vat_rate: '23' }]).map((l, i) => {
          const net = (Number(l.quantity) * Number(l.unit_net)).toFixed(2);
          const pct = Number(l.vat_rate) || 0;
          const vat = ((Number(net) * pct) / 100).toFixed(2);
          return { position: i + 1, name: l.name, quantity: l.quantity, unit: 'szt.', unit_net: l.unit_net, vat_rate: l.vat_rate, net, vat, gross: (Number(net) + Number(vat)).toFixed(2) };
     });
     const gross = data.gross_total ?? lines.reduce((s, l) => s + Number(l.gross), 0).toFixed(2);
     const draft = await db.invoices.create({
          data: {
               seller_id: sellerId,
               kind: data.kind ?? 'VAT',
               buyer_name: data.buyer_name ?? 'Acme S.A.',
               buyer_nip: data.buyer_nip ?? '5260250995',
               buyer_address_line1: 'ul. B 2',
               buyer_address_line2: '00-001 Warszawa',
               gross_total: gross,
               corrects_id: data.corrects_id,
               correction_reason: data.correction_reason,
               invoice_lines: { create: lines },
          },
     });
     counter += 1;
     await db.invoices.update({
          where: { id: draft.id },
          data: { status: 'issued', number: `FV/${counter}/12/2026`, issue_date: new Date('2026-12-15'), due_date: new Date('2026-12-29'), issued_at: new Date(Date.UTC(2026, 11, 15, 9, 0, counter)), ksef_status: 'pending' },
     });
     return draft.id;
}

/**
 * @param id - Invoice id.
 * @returns The invoice row.
 */
const load = (id: string) => getDb().invoices.findUniqueOrThrow({ where: { id } });

test('worker: send, "in progress", then KSeF number and UPO; session closed; events logged', async () => {
     const { mock, clock, notes, deps } = setup({ pendingPolls: 1 });
     const seller = await createSeller();
     const id = await issue(seller.id);

     const t1 = await runKsefTick(getDb(), deps);
     assert.deepEqual(t1, { locked: true, sent: 1, accepted: 0, rejected: 0, retried: 0, failed: 0 });
     let inv = await load(id);
     assert.equal(inv.ksef_status, 'sent');
     assert.match(inv.ksef_xml ?? '', /<P_2>FV\/\d+\/12\/2026<\/P_2>/);
     assert.equal(inv.xml_sha256?.length, 64);
     assert.equal(mock.closedSessions.length, 1);

     // not due yet: nothing happens
     assert.equal((await runKsefTick(getDb(), deps)).accepted, 0);
     clock.advance(11_000);
     await runKsefTick(getDb(), deps); // KSeF still processing
     assert.equal((await load(id)).ksef_status, 'sent');
     clock.advance(11_000);
     const t3 = await runKsefTick(getDb(), deps);
     assert.equal(t3.accepted, 1);
     inv = await load(id);
     assert.equal(inv.ksef_status, 'accepted');
     assert.match(inv.ksef_number ?? '', /^1234563218-\d{8}-/);
     assert.ok(inv.ksef_upo && inv.ksef_upo.length > 0);
     assert.equal(inv.ksef_next_attempt_at, null);

     const ops = (await getDb().ksef_events.findMany({ orderBy: { created_at: 'asc' } })).map((e) => e.operation);
     assert.ok(ops.includes('session.open') && ops.includes('send') && ops.includes('session.close') && ops.includes('accepted'), ops.join(','));
     assert.deepEqual(notes, []);
});

test('worker: correction and settlement point to the KSeF numbers of their originals', async () => {
     const { mock, clock, deps } = setup();
     const seller = await createSeller();
     const vat = await issue(seller.id);
     const zal = await issue(seller.id, { kind: 'ZAL', gross_total: '922.50' }); // half of 10 h x 150 + 23%
     await runKsefTick(getDb(), deps);
     clock.advance(11_000);
     await runKsefTick(getDb(), deps);
     const [vatRow, zalRow] = [await load(vat), await load(zal)];
     assert.equal(vatRow.ksef_status, 'accepted');
     assert.equal(zalRow.ksef_status, 'accepted');

     const kor = await issue(seller.id, { kind: 'KOR', corrects_id: vat, correction_reason: 'Mniej godzin', lines: [{ name: 'Usługa programistyczna', quantity: '8', unit_net: '150', vat_rate: '23' }] });
     const roz = await issue(seller.id, { kind: 'ROZ' });
     await getDb().invoice_advance_links.create({ data: { final_invoice_id: roz, advance_invoice_id: zal, amount_gross: '922.50' } });
     clock.advance(1000);
     await runKsefTick(getDb(), deps);
     clock.advance(11_000);
     await runKsefTick(getDb(), deps);

     const korRow = await load(kor);
     const rozRow = await load(roz);
     assert.equal(korRow.ksef_status, 'accepted', korRow.ksef_error ?? '');
     assert.equal(rozRow.ksef_status, 'accepted', rozRow.ksef_error ?? '');
     assert.match(korRow.ksef_xml ?? '', new RegExp(`<NrKSeFFaKorygowanej>${vatRow.ksef_number}</NrKSeFFaKorygowanej>`));
     assert.match(korRow.ksef_xml ?? '', /<P_15>-369.00<\/P_15>/);
     assert.match(rozRow.ksef_xml ?? '', new RegExp(`<NrKSeFFaZaliczkowej>${zalRow.ksef_number}</NrKSeFFaZaliczkowej>`));
     assert.match(rozRow.ksef_xml ?? '', /<P_15>922.50<\/P_15>/);
     assert.equal(mock.invoices.length, 4);
});

test('worker: KSeF rejection is final and announced', async () => {
     const { clock, notes, deps } = setup({ reject: (xml) => (xml.includes('Odrzuc') ? ['Nieprawidłowa treść'] : []) });
     const seller = await createSeller();
     const id = await issue(seller.id, { buyer_name: 'Odrzuc Sp. z o.o.' });
     await runKsefTick(getDb(), deps);
     clock.advance(11_000);
     const t = await runKsefTick(getDb(), deps);
     assert.equal(t.rejected, 1);
     const inv = await load(id);
     assert.equal(inv.ksef_status, 'rejected');
     assert.match(inv.ksef_error ?? '', /^450 .*Nieprawidłowa treść/);
     assert.equal(notes.length, 1);
     assert.match(notes[0], /odrzucił/);
});

test('worker: KSeF down at login retries with backoff and keeps the invoice pending', async () => {
     const { mock, clock, notes, deps } = setup();
     const seller = await createSeller();
     const id = await issue(seller.id);
     mock.failNext(503);
     const t1 = await runKsefTick(getDb(), deps);
     assert.equal(t1.retried, 1);
     let inv = await load(id);
     assert.equal(inv.ksef_status, 'pending');
     assert.equal(inv.ksef_attempts, 1);
     assert.equal(inv.ksef_next_attempt_at?.getTime(), clock.t.getTime() + backoffMs(1));
     assert.equal(notes.length, 1);

     clock.advance(backoffMs(1));
     await runKsefTick(getDb(), deps);
     inv = await load(id);
     assert.equal(inv.ksef_status, 'sent');
     assert.equal(inv.ksef_attempts, 0);
     assert.equal(inv.ksef_error, null);
});

test('worker: a failing send is retried, then gives up after the last attempt', async () => {
     const { mock, clock, notes, deps } = setup();
     const seller = await createSeller();
     const id = await issue(seller.id);
     // make the send itself fail: auth and session succeed, the invoice POST answers 503
     const realFetch = mock.fetch;
     const deps503: KsefWorkerDeps = {
          ...deps,
          clientFor: () =>
               new KsefClient({
                    environment: 'test',
                    baseUrl: mock.baseUrl,
                    sleep: async () => {},
                    fetch: (async (input: string | URL | Request, init?: RequestInit) => (String(input).endsWith('/invoices') ? new Response('{}', { status: 503 }) : realFetch(input, init))) as typeof fetch,
               }),
     };
     for (let i = 1; i <= MAX_ATTEMPTS; i++) {
          await runKsefTick(getDb(), deps503);
          const inv = await load(id);
          if (i < MAX_ATTEMPTS) {
               assert.equal(inv.ksef_status, 'pending');
               assert.equal(inv.ksef_attempts, i);
               clock.advance(backoffMs(i));
          } else {
               assert.equal(inv.ksef_status, 'error');
               assert.match(inv.ksef_error ?? '', /HTTP 503/);
          }
     }
     assert.equal(notes.length, 1);
     assert.match(notes[0], /nie została wysłana/);
});

test('worker: no token waits without giving up; bad data fails at once', async () => {
     const { notes, deps } = setup();
     const seller = await createSeller(false);
     const id = await issue(seller.id);
     await runKsefTick(getDb(), deps);
     let inv = await load(id);
     assert.equal(inv.ksef_status, 'pending');
     assert.match(inv.ksef_error ?? '', /Brak tokena/);
     assert.equal(notes.length, 1);

     await getDb().invoice_sellers.update({ where: { id: seller.id }, data: { ksef_token_enc: encryptKsefToken(TOKEN) } });
     const bad = await issue(seller.id, { buyer_nip: '1234567890' });
     await getDb().invoices.update({ where: { id }, data: { ksef_next_attempt_at: null } });
     await runKsefTick(getDb(), deps);
     inv = await load(id);
     assert.equal(inv.ksef_status, 'sent');
     const badRow = await load(bad);
     assert.equal(badRow.ksef_status, 'error');
     assert.match(badRow.ksef_error ?? '', /Buyer NIP/);
     assert.equal(notes.length, 2);
});

test('worker: two ticks at once send an invoice only once', async () => {
     const { mock, deps } = setup();
     const seller = await createSeller();
     await issue(seller.id);
     await issue(seller.id);
     const results = await Promise.all([runKsefTick(getDb(), deps), runKsefTick(getDb(), deps)]);
     assert.equal(results.reduce((s, r) => s + r.sent, 0), 2);
     assert.equal(mock.invoices.length, 2);
});

test('db: VAT rates are FA(3) codes', async () => {
     const seller = await createSeller();
     const db = getDb();
     const draft = await db.invoices.create({ data: { seller_id: seller.id, buyer_name: 'Acme' } });
     const line = { invoice_id: draft.id, name: 'x', quantity: '1', unit_net: '1', net: '1', vat: '0', gross: '1' };
     await assert.rejects(db.invoice_lines.create({ data: { ...line, position: 1, vat_rate: '0' } }), /vat_rate_check|check constraint/i);
     await assert.rejects(db.invoice_lines.create({ data: { ...line, position: 1, vat_rate: 'np' } }), /vat_rate_check|check constraint/i);
     for (const [i, rate] of ['0 KR', '0 WDT', '0 EX', 'np I', 'np II'].entries()) await db.invoice_lines.create({ data: { ...line, position: i + 1, vat_rate: rate } });
});
