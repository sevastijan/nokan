/**
 * Invoice list: groups, amounts and labels.
 *
 * @module tests/ui/invoice-list
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountDue, displayMoney, groupInvoices, invoiceState } from '@/lib/invoicing/list';

const NOW = new Date(2026, 11, 30, 12);
const inv = (id: string, fields: object) => ({ id, status: 'issued', ksef_status: 'accepted', due_date: null, paid_at: null, issue_date: '2026-12-01', created_at: '2026-12-01', gross_total: '100.10', currency: 'PLN', ...fields }) as any;
const plain = (text: string) => text.replace(/\s/g, ' ');

test('groups: KSeF problems first, unpaid by deadline, due today is not late', () => {
     const list = [inv('today', { due_date: '2026-12-30' }), inv('late2', { due_date: '2026-12-20' }), inv('late1', { due_date: '2026-12-01' }), inv('bad', { ksef_status: 'rejected' }), inv('paid', { status: 'paid' }), inv('draft', { status: 'draft', ksef_status: 'none' })];
     assert.deepEqual(groupInvoices(list, NOW).map((g) => [g.id, g.invoices.map((i) => i.id)]), [['problem', ['bad']], ['overdue', ['late1', 'late2']], ['waiting', ['today']], ['draft', ['draft']], ['paid', ['paid']]]);
});

test('amounts: only issued, per currency', () => {
     assert.equal(plain(amountDue([inv('a', {}), inv('b', { gross_total: '12300.20' }), inv('c', { currency: 'EUR' }), inv('d', { status: 'paid' })])), '12 400,30 zł i 100,10 EUR');
     assert.equal(amountDue([]), '');
     assert.equal(plain(displayMoney('5.00')), '5,00 zł');
});

test('state in words', () => {
     assert.deepEqual(invoiceState(inv('a', { due_date: '2026-12-24' }), NOW), { label: '6 dni po terminie', late: true });
     assert.equal(invoiceState(inv('a', { due_date: '2026-12-29' }), NOW).label, '1 dzień po terminie');
     assert.equal(invoiceState(inv('a', { due_date: '2027-01-08' }), NOW).label, 'Czeka na zapłatę do 8 stycznia');
     assert.equal(invoiceState(inv('a', { status: 'draft' }), NOW).label, 'Szkic');
});
