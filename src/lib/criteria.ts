/**
 * Completion criteria ("definition of done") stored as plain text, one criterion per line.
 * Lines may be Markdown list items or task-list items (`- [ ]`, `- [x]`); a ticked
 * task-list item counts as met.
 */

/** One parsed completion criterion. */
export interface Criterion {
     /** Criterion text without list or checkbox markers. */
     text: string;
     /** Whether the criterion is ticked. */
     done: boolean;
     /** Index of the source line, used to toggle it in place. */
     line: number;
}

const CHECKBOX = /^(\s*(?:[-*+]|\d+[.)])?\s*)\[( |x|X)\]\s*/;
const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;

/**
 * Parses completion criteria from text.
 *
 * @param text - Raw `definition_of_done` value.
 * @returns Non-empty criteria in source order.
 */
export function parseCriteria(text: string | null | undefined): Criterion[] {
     if (!text) return [];
     return text.split('\n').flatMap((raw, line) => {
          const box = raw.match(CHECKBOX);
          const body = (box ? raw.slice(box[0].length) : raw.replace(BULLET, '')).trim();
          if (!body) return [];
          return [{ text: body, done: Boolean(box && box[2].toLowerCase() === 'x'), line }];
     });
}

/**
 * Ticks or unticks one criterion, turning its line into a task-list item.
 *
 * @param text - Raw `definition_of_done` value.
 * @param line - Source line index from {@link Criterion.line}.
 * @param done - New state.
 * @returns Updated text; other lines are kept verbatim.
 */
export function setCriterionDone(text: string, line: number, done: boolean): string {
     const lines = text.split('\n');
     const raw = lines[line];
     if (raw === undefined) return text;
     const box = raw.match(CHECKBOX);
     const body = box ? raw.slice(box[0].length) : raw.replace(BULLET, '').trimStart();
     lines[line] = `- [${done ? 'x' : ' '}] ${body.trim()}`;
     return lines.join('\n');
}

/**
 * Share of met criteria.
 *
 * @param criteria - Parsed criteria.
 * @returns Value between 0 and 1; 0 when there are no criteria.
 */
export function criteriaProgress(criteria: Criterion[]): number {
     if (criteria.length === 0) return 0;
     return criteria.filter((c) => c.done).length / criteria.length;
}
