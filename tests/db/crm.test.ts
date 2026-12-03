/**
 * CRM procedures (workspace owners only).
 *
 * @module tests/db/crm
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';

useTestDatabase();

test('CRM: companies, contacts, deals with stage probability, partners, contacts, board link, activities, sources', async () => {
     const owner = await createUser({ role: 'OWNER', name: 'Boss' });
     const acme = await call<any>('createCrmCompany', { name: 'Acme', domain: 'acme.io', id: 'hack' }, owner);
     const beta = await call<any>('createCrmCompany', { name: 'Beta' }, owner);
     assert.equal(acme.created_by, owner.id);
     const jan = await call<any>('createCrmContact', { company_id: acme.id, first_name: 'Jan', last_name: 'Zet' }, owner);
     const ala = await call<any>('createCrmContact', { company_id: acme.id, first_name: 'Ala', last_name: 'Abc' }, owner);
     assert.deepEqual((await call<any[]>('getCrmContactsByCompany', acme.id, owner)).map((c) => c.first_name), ['Ala', 'Jan']);
     assert.equal((await call<any>('updateCrmContact', { id: jan.id, data: { position: 'CEO', company: { id: 'x' } } }, owner)).position, 'CEO');

     const deal = await call<any>('createCrmDeal', { title: 'Big', company_id: acme.id, contact_id: jan.id, stage: 'lead', value: 1000.5, probability: 99, expected_close_date: '2027-01-31' }, owner);
     assert.equal(deal.value, 1000.5);
     assert.equal(deal.expected_close_date, '2027-01-31');
     assert.notEqual(deal.probability, 99);
     const won = await call<any>('updateCrmDeal', { id: deal.id, data: { stage: 'won', company: {}, board_id: 'x' } }, owner);
     assert.equal(won.stage, 'won');

     await call('setCrmDealContacts', { dealId: deal.id, contactIds: [jan.id, ala.id] }, owner);
     const board = await createBoard(owner);
     await call('linkCrmDealToBoard', { deal_id: deal.id, board_id: board.id }, owner);
     await call('linkCrmDealToBoard', { deal_id: deal.id, board_id: board.id }, owner);
     const partner = await call<any>('addCrmDealPartner', { deal_id: deal.id, company_id: beta.id }, owner);
     assert.equal((await call<any[]>('getCrmDealPartners', deal.id, owner))[0].company.name, 'Beta');

     const full = await call<any>('getCrmDealById', deal.id, owner);
     assert.equal(full.company.name, 'Acme');
     assert.equal(full.contact.first_name, 'Jan');
     assert.equal(full.contacts.length, 2);
     assert.equal(full.board_id, board.id);
     assert.deepEqual((await call<any[]>('getCrmDeals', { stage: 'won' }, owner)).map((d) => d.title), ['Big']);
     assert.deepEqual(await call('getCrmDeals', { stage: 'lead' }, owner), []);

     const companies = await call<any[]>('getCrmCompanies', undefined, owner);
     assert.deepEqual(companies.map((c) => [c.name, c.contact_count, c.deal_count]), [['Acme', 2, 1], ['Beta', 0, 0]]);

     await call('createCrmActivity', { company_id: acme.id, deal_id: deal.id, type: 'call', subject: 'old', date: '2026-01-01T10:00:00Z' }, owner);
     await call('createCrmActivity', { company_id: acme.id, type: 'note', subject: 'new' }, owner);
     const acts = await call<any[]>('getCrmActivities', { companyId: acme.id }, owner);
     assert.deepEqual(acts.map((a) => a.subject), ['new', 'old']);
     assert.equal(acts[0].creator.name, 'Boss');
     assert.equal((await call<any[]>('getCrmActivities', { dealId: deal.id }, owner)).length, 1);

     assert.deepEqual(await call('addCrmDealSource', 'Polecenie', owner), await call('addCrmDealSource', 'Polecenie', owner));
     assert.deepEqual((await call<any[]>('getCrmDealSources', undefined, owner)).map((s) => s.name), ['Polecenie']);
     await getDb().crm_exchange_rates.create({ data: { currency: 'EUR', rate_to_pln: 4.31 } });
     assert.equal((await call<any[]>('getCrmExchangeRates', undefined, owner))[0].rate_to_pln, 4.31);

     await call('removeCrmDealPartner', { id: partner.id, dealId: deal.id }, owner);
     await call('deleteCrmDeal', deal.id, owner);
     await call('deleteCrmContact', { id: ala.id, companyId: acme.id }, owner);
     await call('deleteCrmCompany', acme.id, owner);
     assert.equal(await getDb().crm_companies.count(), 1);
});

test('CRM is for workspace owners only', async () => {
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     await expectStatus(call('getCrmCompanies', undefined, pm), 403);
     await expectStatus(call('createCrmCompany', { name: 'X' }, pm), 403);
});
