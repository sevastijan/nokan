/**
 * CRM tools of the MCP server (NG-104): saving researched companies by NIP
 * without duplicates, finding them, the owner-only boundary, and no deals or
 * notifications as a side effect. Runs the tools against a real database.
 *
 * @module tests/db/mcp-crm
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, createUser, getDb } from './harness';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { createAuditWriter } from '@/app/lib/mcp/audit';
import { findCrmCompanies, upsertCrmCompany } from '@/app/lib/mcp/tools/crm';
import type { CallToolResult, McpContext } from '@/app/lib/mcp/tool';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/** NIP from the card's definition of done (valid checksum). */
const NIP = '7372093332';

/** Company as the daily research task sends it. */
const COMPANY = {
     nip: NIP,
     name: 'Klima-Tech Limanowa',
     address: 'ul. Zimna 5, 34-600 Limanowa',
     domain: 'https://www.klima-tech.example/kontakt',
     industry: 'HVAC',
     notes: 'Certyfikat F-gaz (UDT).',
     research_note: 'Montaż klimatyzacji i pomp ciepła, 12 osób.',
     contacts: [{ first_name: 'Jan', last_name: 'Kowalski', email: 'Jan.Kowalski@klima-tech.example', position: 'Właściciel' }],
};

/**
 * Request context of a user, with a counter of Slack notifications.
 *
 * @param user - Signed-in user
 * @returns Context and the notifications it received
 */
function contextFor(user: { id: string; email: string; name: string | null }): { ctx: McpContext; notified: unknown[] } {
     const db = getDb();
     const notified: unknown[] = [];
     const ctx: McpContext = {
          user,
          clientId: 'test-client',
          requestId: 'req-1',
          repo: new NokanRepository(db, user.id),
          audit: createAuditWriter(db, { userId: user.id, email: user.email, clientId: 'test-client', requestId: 'req-1' }),
          notify: async (payload) => void notified.push(payload),
     };
     return { ctx, notified };
}

/**
 * Structured data of a successful tool result.
 *
 * @param result - Tool result
 * @returns structuredContent
 */
function dataOf(result: CallToolResult): any {
     assert.equal(result.isError, undefined, result.content[0]?.text);
     return result.structuredContent;
}

/**
 * Row counts of the CRM tables the tool may touch.
 *
 * @returns Counts by table
 */
async function counts() {
     const db = getDb();
     return {
          companies: await db.crm_companies.count(),
          contacts: await db.crm_contacts.count(),
          notes: await db.crm_activities.count({ where: { type: 'note' } }),
          deals: await db.crm_deals.count(),
          notifications: await db.notifications.count(),
     };
}

test('upsert_crm_company creates the company with address, domain, note and one contact', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx, notified } = contextFor(owner);

     const data = dataOf(await upsertCrmCompany.execute(COMPANY, ctx));
     assert.equal(data.created, true);
     assert.deepEqual(await counts(), { companies: 1, contacts: 1, notes: 1, deals: 0, notifications: 0 });
     assert.equal(notified.length, 0);

     const company = await getDb().crm_companies.findFirstOrThrow({ include: { crm_contacts: true, crm_activities: true } });
     assert.equal(company.id, data.company.id);
     assert.equal(company.nip, NIP);
     assert.equal(company.name, 'Klima-Tech Limanowa');
     assert.equal(company.address, 'ul. Zimna 5, 34-600 Limanowa');
     assert.equal(company.domain, 'klima-tech.example');
     assert.equal(company.notes, 'Certyfikat F-gaz (UDT).');
     assert.equal(company.created_by, owner.id);
     assert.equal(company.crm_contacts[0].email, 'jan.kowalski@klima-tech.example');
     assert.equal(company.crm_contacts[0].consent_status, 'none');
     assert.equal(company.crm_activities[0].type, 'note');
     assert.equal(company.crm_activities[0].body, COMPANY.research_note);
     assert.equal(company.crm_activities[0].created_by, owner.id);

     const audit = await getDb().mcp_audit_log.findMany({ where: { tool: 'upsert_crm_company' } });
     assert.deepEqual(audit.map((a) => a.outcome), ['ok']);
});

test('second upsert with the same NIP and contact e-mail adds only a second note', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx, notified } = contextFor(owner);
     const first = dataOf(await upsertCrmCompany.execute(COMPANY, ctx));

     const second = dataOf(
          await upsertCrmCompany.execute(
               { ...COMPANY, nip: 'PL 737-209-33-32', phone: '+48 600 100 200', notes: 'Serwis 24h.', research_note: 'Drugi research.', contacts: [{ first_name: 'Jan', last_name: 'Kowalski', email: 'JAN.KOWALSKI@klima-tech.example' }] },
               ctx,
          ),
     );
     assert.equal(second.created, false);
     assert.equal(second.company.id, first.company.id);
     assert.deepEqual(second.contacts.map((c: any) => c.created), [false]);
     assert.deepEqual(await counts(), { companies: 1, contacts: 1, notes: 2, deals: 0, notifications: 0 });
     assert.equal(notified.length, 0);

     const company = await getDb().crm_companies.findFirstOrThrow();
     assert.equal(company.phone, '+48 600 100 200');
     assert.equal(company.address, COMPANY.address);
     assert.equal(company.notes, 'Certyfikat F-gaz (UDT).\n\nSerwis 24h.');

     // Sending the same company note again does not repeat it
     await upsertCrmCompany.execute({ nip: NIP, name: COMPANY.name, notes: 'Serwis 24h.' }, ctx);
     assert.equal((await getDb().crm_companies.findFirstOrThrow()).notes, 'Certyfikat F-gaz (UDT).\n\nSerwis 24h.');
     assert.equal((await counts()).notes, 2);
});

test('parallel upserts of one NIP still create a single company', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx } = contextFor(owner);
     const results = await Promise.all(Array.from({ length: 5 }, () => upsertCrmCompany.execute(COMPANY, ctx)));
     assert.equal(results.filter((r) => dataOf(r).created).length, 1);
     const c = await counts();
     assert.deepEqual([c.companies, c.contacts, c.notes], [1, 1, 5]);
});

test('contacts: new address is added, a contact without e-mail is matched by name, same address twice in one call is one contact', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx } = contextFor(owner);
     const contacts = [
          { email: 'biuro@klima-tech.example' },
          { email: 'BIURO@klima-tech.example' },
          { first_name: 'Ewa', last_name: 'Nowak', phone: '600 000 000' },
     ];
     const first = dataOf(await upsertCrmCompany.execute({ nip: NIP, name: COMPANY.name, contacts }, ctx));
     assert.deepEqual(first.contacts.map((c: any) => [c.email, c.created]), [['biuro@klima-tech.example', true], ['biuro@klima-tech.example', false], [null, true]]);
     await upsertCrmCompany.execute({ nip: NIP, name: COMPANY.name, contacts: [...contacts, { first_name: 'Jan', last_name: 'Kowalski', email: 'jan@klima-tech.example' }] }, ctx);
     assert.equal((await counts()).contacts, 3);
     assert.equal((await counts()).notes, 0);
});

test('find_crm_companies finds the company by NIP with dashes and by a part of its name', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx } = contextFor(owner);
     await upsertCrmCompany.execute(COMPANY, ctx);
     await getDb().crm_companies.create({ data: { name: 'Inna firma', nip: '5260250274' } });

     const byNip = dataOf(await findCrmCompanies.execute({ query: '737-209-33-32' }, ctx));
     assert.deepEqual(byNip.items.map((c: any) => [c.name, c.nip, c.domain, c.contact_count]), [['Klima-Tech Limanowa', NIP, 'klima-tech.example', 1]]);
     assert.match(byNip.items[0].id, /^[0-9a-f-]{36}$/);

     const byName = dataOf(await findCrmCompanies.execute({ query: 'klima-tech' }, ctx));
     assert.deepEqual(byName.items.map((c: any) => c.nip), [NIP]);
     assert.deepEqual(dataOf(await findCrmCompanies.execute({ query: 'nie ma takiej' }, ctx)).items, []);
     assert.equal(await getDb().mcp_audit_log.count({ where: { tool: 'find_crm_companies' } }), 0);
});

test('the created contact can be picked in an Outreach sequence with consent_status none', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx } = contextFor(owner);
     await upsertCrmCompany.execute(COMPANY, ctx);
     const ws = await call<any>('createOutreachWorkspace', { name: 'FrostBase' }, owner);
     const seq = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'UDT' }, owner);
     const options = await call<any[]>('getOutreachContactOptions', { sequenceId: seq.id }, owner);
     assert.deepEqual(options.map((o) => [o.email, o.company.name, o.consent_status]), [['jan.kowalski@klima-tech.example', 'Klima-Tech Limanowa', 'none']]);
});

test('CRM tools are for workspace owners only, as in the UI; a refused call writes nothing but the audit', async () => {
     const owner = await createUser({ role: 'OWNER' });
     await upsertCrmCompany.execute(COMPANY, contextFor(owner).ctx);
     for (const role of ['MEMBER', 'PROJECT_MANAGER'] as const) {
          const { ctx } = contextFor(await createUser({ role }));
          const write = await upsertCrmCompany.execute({ ...COMPANY, nip: '5260250274' }, ctx);
          assert.equal(write.isError, true);
          assert.match(write.content[0].text, /CRM/);
          const read = await findCrmCompanies.execute({ query: NIP }, ctx);
          assert.equal(read.isError, true);
          assert.equal(read.structuredContent, undefined);
     }
     assert.deepEqual(await counts(), { companies: 1, contacts: 1, notes: 1, deals: 0, notifications: 0 });
     assert.equal(await getDb().mcp_audit_log.count({ where: { outcome: 'error' } }), 4);
});

test('invalid input is refused: bad NIP checksum, bad e-mail, contact without e-mail and name', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const { ctx } = contextFor(owner);
     const bad = [
          { ...COMPANY, nip: '7372093331' },
          { ...COMPANY, email: 'not-an-email' },
          { ...COMPANY, contacts: [{ email: 'x@' }] },
          { ...COMPANY, contacts: [{ first_name: 'Jan' }] },
          { ...COMPANY, deal: { title: 'x' } },
     ];
     for (const args of bad) assert.equal((await upsertCrmCompany.execute(args, ctx)).isError, true, JSON.stringify(args));
     assert.deepEqual(await counts(), { companies: 0, contacts: 0, notes: 0, deals: 0, notifications: 0 });
});
