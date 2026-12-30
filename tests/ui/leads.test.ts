import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrmDeal } from '../../src/app/types/crmTypes';
import { describeNextStep, endOfDay, formatDealValue, formatWait, getDueLeads, groupLeads, leadReach, moveOptions, outcomeOptions } from '../../src/lib/leads';

const now = new Date(2026, 11, 30, 14, 0);
const at = (days: number, hour = 9) => new Date(2026, 11, 30 + days, hour).toISOString();

/** Builds a deal with only the fields a test cares about. */
function deal(id: string, extra: Partial<CrmDeal> = {}): CrmDeal {
     return { id, title: `Szansa ${id}`, company_id: 'c', stage: 'lead', value: 0, value_max: 0, currency: 'PLN', probability: 10, created_at: at(-1), next_step: 'Oddzwonić', next_step_at: at(0), ...extra };
}

test('end of day is counted in Warsaw time', () => {
     assert.equal(endOfDay(new Date('2026-12-30T22:30:00Z')).toISOString(), '2026-12-30T22:59:59.999Z');
     assert.equal(endOfDay(new Date('2026-12-30T23:30:00Z')).toISOString(), '2026-12-31T22:59:59.999Z');
});

test('due leads: never contacted first, longest waiting on top, then planned steps', () => {
     const deals = [
          deal('planned', { stage: 'proposal', first_contact_at: at(-5), next_step_at: at(-2) }),
          deal('new-late', { created_at: at(0, 12) }),
          deal('new-early', { created_at: at(-3) }),
          deal('future', { next_step_at: at(3) }),
          deal('won', { stage: 'won' }),
          deal('no-step', { next_step_at: null }),
     ];
     assert.deepEqual(getDueLeads(deals, now).map((d) => d.id), ['new-early', 'new-late', 'planned']);
});

test('queue groups keep every open deal exactly once', () => {
     const groups = groupLeads([deal('a'), deal('b', { next_step_at: at(2) }), deal('c', { next_step_at: at(20) }), deal('d', { next_step_at: null }), deal('e', { stage: 'lost' })], now);
     assert.deepEqual(groups.map((g) => [g.title, g.deals.map((d) => d.id)]), [['Dziś', ['a']], ['Najbliższe dni', ['b']], ['Później', ['c']], ['Bez następnego kroku', ['d']]]);
});

test('phone and e-mail become links, missing or unusable data do not', () => {
     const contact = { id: 'p', company_id: 'c', first_name: 'Anna', last_name: 'Z', phone: '+48 600 000 000', email: 'anna@example.com' };
     assert.deepEqual(leadReach(deal('a', { contact })), { phone: '+48 600 000 000', telHref: 'tel:+48600000000', email: 'anna@example.com', mailHref: 'mailto:anna@example.com' });
     assert.deepEqual(leadReach(deal('a')), { phone: null, telHref: null, email: null, mailHref: null });
     const odd = leadReach(deal('a', { contact: { ...contact, phone: 'brak', email: 'a@b.pl?bcc=x@y.pl' } }));
     assert.equal(odd.telHref, null);
     assert.equal(odd.mailHref, null);
});

test('company data fill the gaps of the contact', () => {
     const reach = leadReach(deal('a', { company: { id: 'c', name: 'Firma', phone: '600000001' }, contact: { id: 'p', company_id: 'c', first_name: 'A', last_name: 'B' } }));
     assert.equal(reach.telHref, 'tel:600000001');
});

test('next step dates', () => {
     assert.deepEqual(outcomeOptions('not_for_us', now), []);
     assert.deepEqual(outcomeOptions('no_answer', now).map((o) => o.label), ['Dziś 16:00', 'Jutro 9:00', 'W poniedziałek']);
     assert.deepEqual(outcomeOptions('no_answer', new Date(2026, 11, 30, 17)).map((o) => o.label), ['Jutro 9:00', 'W poniedziałek']);
     const monday = moveOptions(now).find((o) => o.label === 'W poniedziałek')!.at;
     assert.equal(monday.getDay(), 1);
     assert.equal(monday.getDate(), 4);
     // On a Monday the button means the next one
     assert.equal(moveOptions(new Date(2027, 0, 4, 10)).find((o) => o.label === 'W poniedziałek')!.at.getDate(), 11);
});

test('labels', () => {
     assert.equal(formatWait(new Date(now.getTime() - 38 * 60_000).toISOString(), now), '38 min');
     assert.equal(formatWait(at(-2, 14), now), '2 dni');
     assert.equal(describeNextStep(deal('a', { created_at: at(0, 11) }), now), 'Oddzwonić, czeka 3 h');
     assert.equal(describeNextStep(deal('a', { next_step_at: null }), now), 'Brak. Ustal, co dalej.');
     assert.equal(formatDealValue({ value: 0, value_max: 0, currency: 'PLN' }), '');
     assert.equal(formatDealValue({ value: 5000, value_max: 11200, currency: 'PLN' }).replace(/\s/g, ' '), '5 000-11 200 zł');
});
