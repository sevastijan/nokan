/**
 * Steps of a manual test scenario. A step is text with two markers: **name on the screen**
 * and `exact text to type`. A step that starts with "Zrzut ekranu:" is a place for a screenshot.
 *
 * @module lib/test-steps
 */

/** Prefix of a stored step that asks for a screenshot. */
const SHOT = 'Zrzut ekranu: ';
const SHOT_SOURCE = /^\**\s*Zrzut ekranu:?\s*\**:?\s*/i;

/** What the tester does, or a place for a screenshot. */
export type TestStep =
     | { kind: 'do'; /** Number shown to the tester, from 1. */ no: number; text: string }
     | { kind: 'shot'; /** Number of the place, from 0. */ slot: number; /** What has to be visible. */ text: string };

/** Part of a step's text. */
export interface StepPart {
     kind: 'text' | 'name' | 'value';
     text: string;
}

/**
 * @param text - Step as written in the document
 * @returns Step as stored: screenshot places get one spelling of the prefix
 */
export function normalizeStep(text: string): string {
     return SHOT_SOURCE.test(text) ? SHOT + text.replace(SHOT_SOURCE, '').trim() : text;
}

/**
 * Numbers the steps and the places for screenshots separately.
 *
 * @param steps - Stored steps
 * @returns Steps to show
 */
export function readSteps(steps: string[]): TestStep[] {
     let no = 0;
     let slot = 0;
     return steps.map((text) => (text.startsWith(SHOT) ? { kind: 'shot', slot: slot++, text: text.slice(SHOT.length) } : { kind: 'do', no: ++no, text }));
}

/**
 * Splits a step into plain text, names from the screen and values to type.
 *
 * @param text - Text with markers
 * @returns Parts in order
 */
export function splitStep(text: string): StepPart[] {
     return text
          .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
          .filter(Boolean)
          .map((part) => {
               if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { kind: 'name', text: part.slice(2, -2) };
               if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { kind: 'value', text: part.slice(1, -1) };
               return { kind: 'text', text: part };
          });
}

/**
 * @param steps - Stored steps
 * @param images - Screenshots of the result
 * @returns Places that still have no screenshot
 */
export function missingShots(steps: string[], images: Array<{ slot: number | null }>): Array<{ slot: number; text: string }> {
     return readSteps(steps).flatMap((step) => (step.kind === 'shot' && !images.some((i) => i.slot === step.slot) ? [{ slot: step.slot, text: step.text }] : []));
}
