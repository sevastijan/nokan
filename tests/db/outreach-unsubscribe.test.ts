/**
 * Unsubscribe link and suppression list (NG-92): GET never unsubscribes, POST
 * (button or RFC 8058 one-click) suppresses the address and stops its sequences
 * in the space; bad tokens get 404; manual list entries and their removal rules.
 *
 * @module tests/db/outreach-unsubscribe
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { GET, POST } from '../../src/app/u/[token]/route';
import { unsubscribeToken } from '../../src/server/outreach/unsubscribe';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/**
 * Space with two sequences and one contact enrolled in both.
 *
 * @returns Fixtures.
 */
async function setup() {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele', privacy_url: 'https://heywesele.pl/polityka' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     const company = await db.crm_companies.create({ data: { name: 'Sala' } });
     const anna = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Anna', last_name: 'N', email: 'Anna@sala.pl' } });
     const ids: string[] = [];
     for (const name of ['E3', 'E4']) {
          const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name }, sender);
          await call('enrollOutreachContacts', { sequenceId: id, contacts: [{ contactId: anna.id }] }, sender);
          ids.push(id);
     }
     const enrollment = await db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: ids[0] } });
     return { db, owner, sender, ws, anna, enrollment, company };
}

/**
 * @param token - Token in the URL.
 * @returns Route context.
 */
const ctx = (token: string) => ({ params: Promise.resolve({ token }) });

test('unsubscribe: GET confirms, one-click POST suppresses and stops sequences', async () => {
     const { db, ws, enrollment } = await setup();
     const token = unsubscribeToken(enrollment.id);

     const get = await GET(new Request('http://x/u/t'), ctx(token));
     assert.equal(get.status, 200);
     const html = await get.text();
     assert.match(html, /Wypis z wiadomości HeyWesele/);
     assert.match(html, /an\*\*\*@sala\.pl/);
     assert.equal(await db.outreach_suppressions.count(), 0);

     const post = await POST(new Request('http://x/u/t', { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } }), ctx(token));
     assert.equal(post.status, 200);
     assert.match(await post.text(), /Wypisano/);
     assert.equal(await db.outreach_suppressions.count({ where: { workspace_id: ws.id, value: 'anna@sala.pl', reason: 'unsubscribed' } }), 1);
     assert.equal(await db.outreach_enrollments.count({ where: { status: 'unsubscribed' } }), 2);

     // Idempotent: a second click adds nothing and logs once
     await POST(new Request('http://x/u/t', { method: 'POST', body: '' }), ctx(token));
     assert.equal(await db.outreach_suppressions.count(), 1);
     const log = await db.outreach_audit_log.findMany({ where: { action: 'contact.unsubscribed' } });
     assert.equal(log.length, 1);
     assert.equal((log[0].details as any).source, 'one_click');

     assert.equal((await GET(new Request('http://x'), ctx(`${enrollment.id}.forged`))).status, 404);
     assert.equal((await POST(new Request('http://x', { method: 'POST' }), ctx('garbage'))).status, 404);
     assert.equal((await GET(new Request('http://x'), ctx(unsubscribeToken('preview')))).status, 200);
});

test('suppression list: manual entries, domains, removal rules', async () => {
     const { db, owner, sender, ws, enrollment, company } = await setup();
     const ewa = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Ewa', last_name: 'K', email: 'ewa@konkurencja.pl' } });
     await call('enrollOutreachContacts', { sequenceId: enrollment.sequence_id, contacts: [{ contactId: ewa.id }] }, sender);

     const res = await call<any>('addOutreachSuppressions', { workspaceId: ws.id, values: ['@konkurencja.pl', 'zly adres', 'x@y.pl'] }, sender);
     assert.deepEqual(res, { added: 2, invalid: ['zly adres'] });
     assert.equal((await db.outreach_enrollments.findFirstOrThrow({ where: { contact_id: ewa.id } })).status, 'unsubscribed');
     assert.equal((await db.outreach_enrollments.findUniqueOrThrow({ where: { id: enrollment.id } })).status, 'active');

     const list = await call<any[]>('getOutreachSuppressions', ws.id, sender);
     assert.deepEqual(list.map((r) => [r.value, r.kind]).sort(), [['konkurencja.pl', 'domain'], ['x@y.pl', 'email']]);

     // Enrolling a contact in a blocked domain is refused
     const again = await call<any>('enrollOutreachContacts', { sequenceId: enrollment.sequence_id, contacts: [{ contactId: ewa.id }] }, sender);
     assert.equal(again.added, 0);

     const manual = list.find((r) => r.value === 'x@y.pl');
     await expectStatus(call('removeOutreachSuppression', { workspaceId: ws.id, id: manual.id }, sender), 403);
     await call('removeOutreachSuppression', { workspaceId: ws.id, id: manual.id }, owner);
     const own = await db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'a@b.pl', reason: 'unsubscribed' } });
     await expectStatus(call('removeOutreachSuppression', { workspaceId: ws.id, id: own.id }, owner), 400);
});
