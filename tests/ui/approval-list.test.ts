import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ApprovalList } from '../../src/app/components/Dashboard/ApprovalList';
import type { DashboardTask } from '../../src/app/store/endpoints/dashboardEndpoints';

/**
 * Builds review tasks for the list.
 *
 * @param count - Number of tasks.
 * @returns Tasks titled `Karta 1` ... `Karta n`.
 */
function makeTasks(count: number): DashboardTask[] {
     return Array.from({ length: count }, (_, i) => ({
          id: `t${i + 1}`,
          title: `Karta ${i + 1}`,
          board_id: 'b1',
          column_id: 'r',
          completed: false,
          updated_at: null,
          due_date: null,
          priority: null,
          user_id: null,
     }));
}

/**
 * Renders the approval card to static HTML.
 *
 * @param tasks - Tasks passed to the list.
 * @returns The markup.
 */
function render(tasks: DashboardTask[]): string {
     return renderToStaticMarkup(createElement(ApprovalList, { tasks, boardTitles: { b1: 'Projekt' }, onApprove: () => undefined, onReject: () => undefined }));
}

/** Reads the number shown next to the card heading. */
function headingCount(html: string): string | undefined {
     return html.match(/<h2[^>]*>[^<]*<\/h2><span[^>]*>(\d+)<\/span>/)?.[1];
}

test('approval list: more than 8 tasks show the full count and 8 rows', () => {
     const html = render(makeTasks(11));
     assert.equal(headingCount(html), '11');
     assert.equal(html.match(/<li/g)?.length, 8);
     assert.ok(html.includes('Karta 8'));
     assert.ok(!html.includes('Karta 9'));
});

test('approval list: up to 8 tasks are all shown', () => {
     const html = render(makeTasks(3));
     assert.equal(headingCount(html), '3');
     assert.equal(html.match(/<li/g)?.length, 3);
});
