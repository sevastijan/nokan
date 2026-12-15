/**
 * Live smoke test against the KSeF TEST environment (no real taxpayer data,
 * no token from anyone): a random NIP, a self-signed certificate naming it,
 * XAdES authentication, a generated KSeF token, then token authentication and
 * an online session that sends a VAT invoice, its correction, an advance
 * invoice and the settlement of that advance. Prints the KSeF numbers.
 *
 * Run: npm run ksef:smoke  (optional: KSEF_SMOKE_NIP=<nip> to reuse a NIP)
 *
 * @module scripts/ksef-test-smoke
 */

import { KsefClient, buildFa3, formatAmount, validateFa3, type Fa3Invoice, type Fa3Line, type KsefAuthTokens, type OnlineSession } from '../packages/ksef/src';
import { personalTestCertificate } from '../packages/ksef/src/testing/certificate';
import { signAuthTokenRequest } from '../packages/ksef/src/testing/xades';

/** Polling for the live service: slower and longer than in unit tests. */
const POLL = { intervalMs: 2000, timeoutMs: 120_000 };

/** A buyer NIP with a valid checksum, used as an arbitrary counterparty. */
const BUYER_NIP = '5260250995';

/**
 * @returns A random NIP with a valid checksum (first digit non-zero).
 */
function randomNip(): string {
     const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
     for (;;) {
          const digits = [1 + Math.floor(Math.random() * 9), ...Array.from({ length: 8 }, () => Math.floor(Math.random() * 10))];
          // KSeF numbers want the 2nd and 3rd digit not both zero
          if (digits[1] === 0 && digits[2] === 0) continue;
          const check = digits.reduce((acc, d, i) => acc + d * w[i], 0) % 11;
          if (check !== 10) return [...digits, check].join('');
     }
}

/**
 * @returns Today as YYYY-MM-DD (UTC).
 */
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Builds, validates, sends one invoice and waits for its KSeF number.
 *
 * @param client - Client.
 * @param auth - Tokens.
 * @param session - Open session.
 * @param invoice - Invoice.
 * @returns KSeF number and the invoice reference in the session.
 */
async function send(client: KsefClient, auth: KsefAuthTokens, session: OnlineSession, invoice: Fa3Invoice): Promise<{ ksefNumber: string; reference: string }> {
     const { xml } = buildFa3(invoice);
     const validation = await validateFa3(xml);
     if (!validation.valid) throw new Error(`${invoice.number}: XSD errors: ${validation.errors.join('; ')}`);
     const sent = await client.sendInvoice(auth.accessToken.token, session, xml);
     const status = await client.waitForInvoice(auth.accessToken.token, session.referenceNumber, sent.referenceNumber, POLL);
     if (!status.ksefNumber) throw new Error(`${invoice.number}: accepted without a KSeF number`);
     console.log(`  ${invoice.kind} ${invoice.number} -> ${status.ksefNumber}`);
     return { ksefNumber: status.ksefNumber, reference: sent.referenceNumber };
}

/**
 * Runs the smoke test.
 */
async function main(): Promise<void> {
     const nip = process.env.KSEF_SMOKE_NIP ?? randomNip();
     const client = new KsefClient({ environment: 'test' });
     console.log(`KSeF TEST smoke, NIP ${nip}`);

     const cert = personalTestCertificate(nip);
     const challenge = await client.getChallenge();
     const xadesAuth = await client.authenticateWithXades(signAuthTokenRequest({ challenge: challenge.challenge, nip, privateKeyPem: cert.privateKeyPem, certificatePem: cert.certificatePem }), POLL);
     console.log('1. XAdES authentication: ok');

     const generated = await client.generateToken(xadesAuth.accessToken.token, { permissions: ['InvoiceWrite', 'InvoiceRead'], description: 'Nokan smoke test' });
     await client.waitForTokenActive(xadesAuth.accessToken.token, generated.referenceNumber, POLL);
     console.log('2. KSeF token generated and active');

     const auth = await client.authenticateWithToken({ nip, token: generated.token }, POLL);
     console.log('3. Token authentication: ok');

     const session = await client.openOnlineSession(auth.accessToken.token);
     console.log(`4. Session ${session.referenceNumber}`);
     const header = {
          issueDate: today(),
          placeOfIssue: 'Kraków',
          seller: { nip, name: 'Nokan Smoke Test Sp. z o.o.', address: { countryCode: 'PL', line1: 'ul. Testowa 1', line2: '30-001 Kraków' } },
          buyer: { id: { type: 'nip' as const, nip: BUYER_NIP }, name: 'Odbiorca Testowy S.A.', address: { countryCode: 'PL', line1: 'ul. Odbiorcy 2', line2: '00-001 Warszawa' } },
          payment: { dueDate: today(), method: 'transfer' as const, bankAccount: '61109010140000071219812874' },
     };
     const suffix = Date.now().toString(36).toUpperCase();
     const hours: Fa3Line = { name: 'Usługa programistyczna', unit: 'h', quantity: 10, unitNet: 150, vatRate: '23' };
     const order: Fa3Line[] = [hours, { name: 'Książka', quantity: 1, unitNet: 100, vatRate: '8' }];

     const vatNo = `SMOKE/${suffix}/1`;
     const vat = await send(client, auth, session, { ...header, kind: 'VAT', number: vatNo, lines: [hours] });
     await send(client, auth, session, {
          ...header,
          kind: 'KOR',
          number: `SMOKE/${suffix}/K1`,
          corrected: { number: vatNo, issueDate: header.issueDate, ksefNumber: vat.ksefNumber },
          reason: 'Zmiana liczby godzin',
          effect: 'correction',
          linesBefore: [hours],
          lines: [{ ...hours, quantity: 8 }],
     });
     const advanceNo = `SMOKE/${suffix}/Z1`;
     const advance: Fa3Invoice = { ...header, kind: 'ZAL', number: advanceNo, orderLines: order, advanceGross: '976.50', payment: { paidOn: today(), method: 'transfer' } };
     const { ksefNumber: advanceKsef } = await send(client, auth, session, advance);
     const advanceTotals = buildFa3(advance).totals;
     await send(client, auth, session, {
          ...header,
          kind: 'ROZ',
          number: `SMOKE/${suffix}/R1`,
          lines: order,
          advances: [{ number: advanceNo, ksefNumber: advanceKsef, byRate: advanceTotals.byRate.map((r) => ({ rate: r.rate, net: formatAmount(r.net), vat: formatAmount(r.vat) })) }],
     });

     const upo = await client.getInvoiceUpo(auth.accessToken.token, session.referenceNumber, vat.reference);
     if (!upo.includes(vat.ksefNumber)) throw new Error('UPO does not name the KSeF number of the VAT invoice');
     console.log(`  UPO of ${vatNo}: ${upo.length} bytes, names its KSeF number`);

     await client.closeOnlineSession(auth.accessToken.token, session.referenceNumber);
     console.log('5. Session closed; all invoices accepted by KSeF TEST');
}

main().catch((err: unknown) => {
     console.error('KSeF TEST smoke failed:', err instanceof Error ? `${err.name}: ${err.message}` : err);
     if (err && typeof err === 'object' && 'details' in err) console.error(JSON.stringify((err as { details: unknown }).details, null, 2));
     process.exit(1);
});
