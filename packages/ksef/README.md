# @nokan/ksef

KSeF 2.0 client and FA(3) invoice builder for Nokan invoicing (NG-50, phase F1). Framework-free:
`node:crypto`, `fetch` and `xmllint-wasm` for XSD validation. Imported in the app as `@nokan/ksef`.

## Pieces

| File | What it does |
|---|---|
| `src/environments.ts` | TEST / DEMO / PROD base URLs |
| `src/crypto.ts` | RSA-OAEP SHA-256 (token, session key), AES-256-CBC (invoice), SHA-256 Base64 |
| `src/client.ts` | `KsefClient`: token auth, refresh, online session, send, status polling, close, UPO |
| `src/errors.ts` | `KsefApiError` (HTTP), `KsefStatusError` (KSeF status codes), `KsefTimeoutError` |
| `src/fa3/build.ts` | `buildFa3`: XML of VAT, advance (ZAL), settlement (ROZ) and correcting (KOR, rows before/after) invoices; totals per rate (VAT from the net sum per rate, advance VAT from the gross amount) |
| `src/fa3/validate.ts` | `validateFa3`: XSD validation against `schemas/fa3` (pinned, see its README) |
| `src/testing/mockKsef.ts` | In-memory KSeF server for tests; decrypts with its own key |

## Flow

```ts
const client = new KsefClient({ environment: 'test' });
const { accessToken } = await client.authenticateWithToken({ nip, token });
const session = await client.openOnlineSession(accessToken.token);
const { xml } = buildFa3(invoice);
if (!(await validateFa3(xml)).valid) throw new Error('FA(3) invalid');
const sent = await client.sendInvoice(accessToken.token, session, xml);
const status = await client.waitForInvoice(accessToken.token, session.referenceNumber, sent.referenceNumber);
// status.ksefNumber, sent.invoiceHash (store as xml_sha256)
await client.closeOnlineSession(accessToken.token, session.referenceNumber);
```

## Not yet

Advance, settlement and correction invoices (F1-5), live tests on KSeF TEST (F1-8), offline mode (F7).

Tests: `npm run test:ksef` (needs `openssl` for the mock's throwaway key).

Reference: https://github.com/CIRFMF/ksef-docs (API 2.0 docs and OpenAPI). No code copied from the official clients.
