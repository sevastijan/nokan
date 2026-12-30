/* eslint-disable @typescript-eslint/no-explicit-any -- procedure results are inspected loosely */
/**
 * Next step of a deal, contact outcomes with undo, and the push about a new lead.
 *
 * @module tests/db/crm-next-step
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, getDb, call, expectStatus } from './harness';
import { countLeadsToCall, createLead } from '@/server/services/crmLeads';
import type { PushPayload } from '@/server/services/push';

useTestDatabase();

const TOMORROW = new Date(Date.now() + 86_400_000 * 2).toISOString();
const quietMailer = async () => {};

/** Saves a lead as an outside form would and returns its deal id. */
async function newLead(): Promise<string> {
     return (await createLead(getDb(), { title: 'Klimatyzacja', first_name: 'Anna', last_name: 'Nowak', phone: '600000000' }, quietMailer, async () => {})).deal_id;
}

test('a new lead gets the step "Oddzwonić" due now and opens from the notification', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const pushes: PushPayload[] = [];
     const { deal_id } = await createLead(getDb(), { title: 'Klimatyzacja', first_name: 'Anna', last_name: 'Nowak' }, quietMailer, async (_db, p) => void pushes.push(p));
     const deal = await call<any>('getCrmDealById', deal_id, owner);
     assert.equal(deal.next_step, 'Oddzwonić');
     assert.ok(Math.abs(Date.now() - new Date(deal.next_step_at).getTime()) < 60_000);
     assert.equal(deal.first_contact_at, null);
     assert.equal((await getDb().notifications.findFirst())?.link, `/crm?deal=${deal_id}`);
     assert.deepEqual(pushes.map((p) => [p.userId, p.url, p.badge]), [[owner.id, `/crm?deal=${deal_id}`, 1]]);
});

test('talked and no answer need a date; they plan the step and set the first contact once', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const dealId = await newLead();
     await expectStatus(call('logCrmContact', { dealId, outcome: 'talked' }, owner), 400);
     await expectStatus(call('logCrmContact', { dealId, outcome: 'no_answer', nextStepAt: 'kiedyś' }, owner), 400);
     await expectStatus(call('logCrmContact', { dealId, outcome: 'maybe', nextStepAt: TOMORROW }, owner), 400);

     const missed = await call<any>('logCrmContact', { dealId, outcome: 'no_answer', nextStepAt: TOMORROW }, owner);
     assert.equal(missed.deal.stage, 'lead');
     assert.equal(missed.deal.next_step_at, TOMORROW);
     assert.equal(await countLeadsToCall(getDb()), 0);

     const talked = await call<any>('logCrmContact', { dealId, outcome: 'talked', nextStepAt: TOMORROW, note: 'Chce oględziny' }, owner);
     assert.equal(talked.deal.stage, 'qualification');
     assert.equal(talked.deal.first_contact_at, missed.deal.first_contact_at);
     const history = await call<any[]>('getCrmActivities', { dealId }, owner);
     assert.deepEqual(history.map((a) => a.subject).sort(), ['Nie odbiera', 'Rozmawialiśmy']);
});

test('not for us closes the deal; undo brings everything back', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const dealId = await newLead();
     const before = await call<any>('getCrmDealById', dealId, owner);
     const closed = await call<any>('logCrmContact', { dealId, outcome: 'not_for_us' }, owner);
     assert.equal(closed.deal.stage, 'lost');
     assert.equal(closed.deal.next_step_at, null);
     assert.equal(await countLeadsToCall(getDb()), 0);

     await call('undoCrmContact', { dealId, activityId: closed.activityId, previous: closed.previous }, owner);
     const after = await call<any>('getCrmDealById', dealId, owner);
     for (const field of ['stage', 'probability', 'next_step', 'next_step_at', 'first_contact_at']) assert.deepEqual(after[field], before[field], field);
     assert.deepEqual(await call('getCrmActivities', { dealId }, owner), []);
     assert.equal(await countLeadsToCall(getDb()), 1);
});

test('closing a deal clears its step; new procedures are for owners only', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const member = await createUser();
     const dealId = await newLead();
     await expectStatus(call('logCrmContact', { dealId, outcome: 'not_for_us' }, member), 403);
     await expectStatus(call('undoCrmContact', { dealId, activityId: dealId, previous: { stage: 'lead' } }, member), 403);
     const won = await call<any>('updateCrmDeal', { id: dealId, data: { stage: 'won' } }, owner);
     assert.equal(won.next_step, null);
     assert.equal(won.next_step_at, null);
});
