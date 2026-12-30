/**
 * Planning a newsletter issue (NG-116): who the issue goes to, the question
 * asked before it is sent or planned (number of people and the hour in Polish
 * time), what stops a plan, and the form of the planning window.
 * Run: npm run test:ui
 *
 * @module tests/ui/issue-schedule
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScheduleForm, type ScheduleFormProps } from '../../src/app/components/Newsletter/ScheduleForm';
import { audienceOptions, defaultScheduleValue, scheduleConfirmation, scheduleProblem, scheduledNotice } from '../../src/app/components/Newsletter/issueSchedule';

const COUNTS = { list: 24, consents: 2, both: 25 };

test('recipients: the list, the campaign consents or both, each with its number of people', () => {
     assert.deepEqual(audienceOptions(COUNTS), [
          { id: 'list', label: 'Lista newslettera, 24 osoby' },
          { id: 'consents', label: 'Zgody z kampanii, 2 osoby' },
          { id: 'both', label: 'Lista i zgody z kampanii, 25 osób' },
     ]);
     // Before the numbers arrive the options have no numbers rather than zeros
     assert.deepEqual(audienceOptions(null).map((o) => o.label), ['Lista newslettera', 'Zgody z kampanii', 'Lista i zgody z kampanii']);
});

test('the confirmation names the number of people and the hour in Polish time', () => {
     const at = new Date('2027-01-12T08:00:00Z');
     assert.equal(
          scheduleConfirmation({ subject: 'Styczeń', recipients: 24, audience: 'list', listName: 'Newsletter FrostBase', at }),
          '"Styczeń" trafi do 24 osób z listy Newsletter FrostBase. Wyjdzie 12 stycznia 2027, 09:00 czasu polskiego. Do tej godziny planowanie można cofnąć.',
     );
     assert.equal(
          scheduleConfirmation({ subject: 'Styczeń', recipients: 1, audience: 'consents', listName: 'Newsletter FrostBase', at: null }),
          '"Styczeń" trafi do 1 osoby ze zgodą z kampanii. Wyjdzie od razu. Wysłanego wydania nie da się cofnąć ani zmienić.',
     );
     assert.match(scheduleConfirmation({ subject: 'Styczeń', recipients: 25, audience: 'both', listName: 'Pary', at: null }), /trafi do 25 osób z listy Pary i ze zgodą z kampanii\./);
     // Summer time: 07:00 UTC is 09:00 in Poland
     assert.match(scheduleConfirmation({ subject: 'Lipiec', recipients: 3, audience: 'list', listName: 'Pary', at: new Date('2027-07-01T07:00:00Z') }), /Wyjdzie 1 lipca 2027, 09:00 czasu polskiego/);
});

test('a planned issue says when it goes out and to how many people', () => {
     assert.equal(scheduledNotice(new Date('2027-01-12T08:00:00Z'), 24), 'Wyjdzie 12 stycznia 2027, 09:00 czasu polskiego. Dziś na liście odbiorców: 24 osoby. Żeby coś zmienić, cofnij planowanie.');
     assert.match(scheduledNotice(new Date('2027-01-12T08:00:00Z'), null), /^Wyjdzie 12 stycznia 2027, 09:00 czasu polskiego\. Żeby/);
});

test('the proposed hour is 09:00 Polish time on the next day', () => {
     assert.equal(defaultScheduleValue(new Date('2027-01-11T15:20:00Z')), '2027-01-12T09:00');
     // 23:30 UTC on 30 June is already 1 July in Poland
     assert.equal(defaultScheduleValue(new Date('2027-06-30T23:30:00Z')), '2027-07-02T09:00');
});

test('a plan needs an hour that exists and is still ahead, counted in Polish time', () => {
     const now = new Date('2027-01-12T08:00:00Z'); // 09:00 in Poland
     assert.equal(scheduleProblem('', now), 'Podaj datę i godzinę');
     assert.equal(scheduleProblem('2027-01-12T09:00', now), 'Ta godzina już minęła');
     assert.equal(scheduleProblem('2027-01-12T08:30', now), 'Ta godzina już minęła');
     assert.equal(scheduleProblem('2027-01-12T09:01', now), null);
     assert.equal(scheduleProblem('2027-03-28T02:30', now), 'Tej godziny nie ma: tej nocy zegary przechodzą z 2:00 na 3:00');
     assert.equal(scheduleProblem('2027-02-30T09:00', now), 'Podaj datę i godzinę');
});

const noop = () => undefined;

/**
 * @param html - Rendered form.
 * @param value - Value of a radio button.
 * @returns Its tag, whatever the order of its attributes.
 */
const radio = (html: string, value: string): string => (html.match(/<input[^>]*>/g) ?? []).find((tag) => tag.includes('type="radio"') && tag.includes(`value="${value}"`)) ?? '';

/**
 * Renders the form of the planning window.
 *
 * @param over - Props that differ from the default (planning for a date).
 * @returns Static HTML.
 */
function render(over: Partial<ScheduleFormProps> = {}): string {
     return renderToStaticMarkup(createElement(ScheduleForm, { mode: 'later', value: '2027-01-12T09:00', problem: null, summary: '"Styczeń" trafi do 24 osób z listy Newsletter FrostBase. Wyjdzie 12 stycznia 2027, 09:00 czasu polskiego.', onMode: noop, onValue: noop, ...over }));
}

test('the window offers "now" or a date and hour in Polish time, and shows the summary', () => {
     const html = render();
     assert.ok(radio(html, 'now') && !radio(html, 'now').includes('checked'));
     assert.ok(radio(html, 'later').includes('checked=""'));
     assert.match(html, /<input[^>]*type="datetime-local"[^>]*value="2027-01-12T09:00"/);
     assert.ok(html.includes('Czas polski'));
     assert.ok(html.includes('trafi do 24 osób'));
     assert.ok(html.includes('12 stycznia 2027, 09:00 czasu polskiego'));
});

test('"now" hides the date; a problem with the date is shown instead of the summary', () => {
     const now = render({ mode: 'now', summary: '"Styczeń" trafi do 24 osób z listy Newsletter FrostBase. Wyjdzie od razu.' });
     assert.ok(!now.includes('datetime-local'));
     assert.ok(radio(now, 'now').includes('checked=""'));
     assert.ok(!radio(now, 'later').includes('checked'));
     assert.ok(now.includes('Wyjdzie od razu'));
     const late = render({ problem: 'Ta godzina już minęła', summary: null });
     assert.match(late, /aria-invalid="true"/);
     assert.ok(late.includes('Ta godzina już minęła'));
     assert.ok(!late.includes('trafi do'));
});
