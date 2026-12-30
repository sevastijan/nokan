/**
 * Picks the Polish form for a number: 1, then 2-4 (but not 12-14), then the rest.
 *
 * @param count - Number.
 * @param one - Form for 1, e.g. "mail".
 * @param few - Form for 2-4, 22-24, ..., e.g. "maile".
 * @param many - Form for everything else, e.g. "maili".
 * @returns The form that fits.
 */
export function plural(count: number, one: string, few: string, many: string): string {
     if (count === 1) return one;
     const last = count % 10;
     const lastTwo = count % 100;
     return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
}

/**
 * Number with the right Polish form of a noun.
 *
 * @param count - How many.
 * @param one - Form for 1 ("osoba").
 * @param few - Form for 2-4 ("osoby").
 * @param many - Form for the rest ("osób").
 * @returns For example "3 osoby".
 */
export function countNoun(count: number, one: string, few: string, many: string): string {
     return `${count} ${plural(count, one, few, many)}`;
}
