/**
 * CRM lead intake by API key, exchange-rate cache and board API token management.
 *
 * @module tests/db/crm-intake
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { useTestDatabase, createUser, createBoard, getDb } from './harness';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import { createLead, hashCrmKey, exchangeRates, type LeadMailer } from '@/server/services/crmLeads';
import { hashToken } from '@/app/lib/public-api/token-utils';
import * as leads from '@/app/api/crm/leads/route';
import * as tokens from '@/app/api/board-settings/[boardId]/api-tokens/route';

useTestDatabase();

test('leads route: API key required; creates company, contact and lead deal; notifies owners', async () => {
     const owner = await createUser({ role: 'OWNER', email: 'boss@example.com' });
     await createUser();
     await getDb().crm_api_keys.create({ data: { name: 'site', key_hash: hashCrmKey('k-good') } });
     await getDb().crm_api_keys.create({ data: { name: 'old', key_hash: hashCrmKey('k-off'), active: false } });
     const post = (key: string | null, body: unknown) =>
          leads.POST(new NextRequest('http://localhost/api/crm/leads', { method: 'POST', headers: key ? { 'x-api-key': key } : {}, body: JSON.stringify(body) }));

     assert.equal((await post(null, {})).status, 401);
     assert.equal((await post('k-off', {})).status, 401);
     assert.equal((await post('k-good', { title: 'x' })).status, 400);

     const res = await post('k-good', { title: 'Strona www', first_name: 'Jan', last_name: 'Kowalski', company_name: 'Klima Sp. z o.o.', value: 5000, currency: 'eur', email: 'jan@k.pl' });
     assert.equal(res.status, 201);
     const ids = await res.json();
     const deal = await getDb().crm_deals.findUnique({ where: { id: ids.deal_id }, include: { crm_companies: true } });
     assert.equal(deal?.stage, 'lead');
     assert.equal(Number(deal?.value), 5000);
     assert.equal(deal?.currency, 'EUR');
     assert.equal(deal?.crm_companies.name, 'Klima Sp. z o.o.');
     assert.equal(await getDb().crm_deal_contacts.count({ where: { deal_id: ids.deal_id, contact_id: ids.contact_id } }), 1);
     const notes = await getDb().notifications.findMany();
     assert.deepEqual(notes.map((n) => n.user_id), [owner.id]);
     assert.match(notes[0].message ?? '', /Nowy lead: Strona www od Jan Kowalski/);
});

test('leads: a private person without company still gets saved; mail failures do not fail intake', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const mails: string[] = [];
     const failing: LeadMailer = async (to) => {
          mails.push(to);
          throw new Error('smtp down');
     };
     const original = console.error;
     console.error = () => {};
     try {
          const ids = await createLead(getDb(), { title: 'Klimatyzacja', first_name: 'Anna', last_name: 'Nowak' }, failing);
          const company = await getDb().crm_companies.findUnique({ where: { id: ids.company_id } });
          assert.equal(company?.name, 'Anna Nowak');
     } finally {
          console.error = original;
     }
     assert.deepEqual(mails, [owner.email]);
});

test('leads: one e-mail each - FrostBase to its inbox, the rest to owners who want them', async () => {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const second = await createUser({ role: 'OWNER' });
     await db.notification_preferences.create({ data: { user_id: second.id, email_new_lead: false } });
     const mails: string[] = [];
     const mailer: LeadMailer = async (to) => void mails.push(to);
     const send = (source?: string) => createLead(db, { title: 'Lead', first_name: 'Jan', last_name: 'Nowak', source }, mailer);

     for (const source of ['Reklama na Facebooku - FrostBase - demo 01.2027', 'frostbase.pl/spotkanie', 'frostbase.pl - umów prezentację']) await send(source);
     assert.deepEqual(mails, Array(3).fill('kontakt@frostbase.pl'));

     mails.length = 0;
     await send('Formularz nokode.eu');
     await send();
     assert.deepEqual(mails, [owner.email, owner.email]);
     // The switch concerns e-mails only: both owners still see every lead in the app
     assert.equal(await db.notifications.count({ where: { user_id: second.id } }), 5);
});

test('exchange rates: cached for 24 h, refreshed after', async () => {
     let calls = 0;
     const fetchRate = async (c: string) => {
          calls++;
          return c === 'EUR' ? 4.25 : 3.9;
     };
     const t0 = new Date('2026-12-01T10:00:00Z');
     const first = await exchangeRates(getDb(), fetchRate, t0);
     assert.deepEqual(first.map((r) => [r.currency, r.rate_to_pln]), [['EUR', 4.25], ['USD', 3.9]]);
     await exchangeRates(getDb(), fetchRate, new Date('2026-12-01T20:00:00Z'));
     assert.equal(calls, 2);
     await exchangeRates(getDb(), fetchRate, new Date('2026-12-02T11:00:00Z'));
     assert.equal(calls, 4);
});

test('API tokens: creator and managers manage; secret shown once, stored hashed; revoke; others refused', async () => {
     const creator = await createUser();
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const member = await createUser();
     const board = await createBoard(creator, { members: [member] });
     const p = { params: Promise.resolve({ boardId: board.id }) };
     const as = async (u: CurrentUser, fn: () => Promise<Response>) => {
          const res = await runAsUser(u, fn);
          return { status: res.status, body: await res.json() };
     };
     const url = `http://localhost/api/board-settings/${board.id}/api-tokens`;

     assert.equal((await as(member, () => tokens.GET(new NextRequest(url), p))).status, 403);
     const created = await as(creator, () => tokens.POST(new NextRequest(url, { method: 'POST', body: JSON.stringify({ name: 'FrostBase', permissions: { write: true, delete: 'yes' } }) }), p));
     assert.equal(created.status, 201);
     assert.deepEqual(created.body.data.permissions, { read: true, write: true, delete: false });
     const row = await getDb().board_api_tokens.findUnique({ where: { id: created.body.data.id } });
     assert.equal(row?.token_hash, hashToken(created.body.data.token));

     const list = await as(pm, () => tokens.GET(new NextRequest(url), p));
     assert.equal(list.body.data.length, 1);
     assert.equal(list.body.data[0].token_hash, undefined);
     assert.equal(list.body.data[0].token, undefined);

     const patched = await as(creator, () => tokens.PATCH(new NextRequest(`${url}?tokenId=${row!.id}`, { method: 'PATCH', body: JSON.stringify({ permissions: { delete: true } }) }), p));
     assert.deepEqual(patched.body.data.permissions, { read: true, write: true, delete: true });
     assert.equal((await as(creator, () => tokens.PATCH(new NextRequest(`${url}?tokenId=${row!.id}`, { method: 'PATCH', body: '{}' }), p))).status, 400);

     const other = await createBoard(creator);
     const otherP = { params: Promise.resolve({ boardId: other.id }) };
     assert.equal((await as(creator, () => tokens.DELETE(new NextRequest(`http://localhost/x?tokenId=${row!.id}`, { method: 'DELETE' }), otherP))).status, 404);
     assert.equal((await as(creator, () => tokens.DELETE(new NextRequest(`${url}?tokenId=${row!.id}`, { method: 'DELETE' }), p))).status, 200);
     assert.equal((await getDb().board_api_tokens.findUnique({ where: { id: row!.id } }))?.is_active, false);
});
