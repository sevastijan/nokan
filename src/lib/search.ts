/**
 * Search across everything Nokan has loaded: leads, tasks, companies, documents, invoices and boards.
 *
 * @module lib/search
 */

/** One thing that can be found. */
export interface SearchEntry {
     id: string;
     /** Group title, e.g. "Zadania". */
     group: string;
     title: string;
     subtitle?: string;
     href: string;
     /** Board whose thumbnail is drawn on the row. */
     boardId?: string;
     /** Other text to match: phone, key, tax id. */
     extra?: string;
}

/** Results of one kind. */
export interface SearchGroup {
     title: string;
     entries: SearchEntry[];
     /** Number of matches, also those not listed. */
     total: number;
}

/**
 * @param text - Any text.
 * @returns Lower case without Polish marks, so "zolw" finds "żółw".
 */
export function foldText(text: string): string {
     return text
          .toLowerCase()
          .replace(/ł/g, 'l')
          .normalize('NFD')
          .replace(/\p{M}/gu, '');
}

/**
 * Finds entries that contain every word of the query. Phone numbers match without spaces.
 *
 * @param entries - What to search.
 * @param query - Text typed by the user.
 * @param limit - Entries listed per group.
 * @returns Groups in the order of `entries`; matches at the start of a title come first.
 */
export function searchEntries(entries: SearchEntry[], query: string, limit = 6): SearchGroup[] {
     const words = foldText(query).split(/\s+/).filter(Boolean);
     if (words.length === 0) return [];
     const digits = query.replace(/\D/g, '');
     const groups = new Map<string, Array<{ entry: SearchEntry; rank: number }>>();
     for (const entry of entries) {
          const title = foldText(entry.title);
          const text = `${title} ${foldText(entry.subtitle ?? '')} ${foldText(entry.extra ?? '')}`;
          const byNumber = digits.length >= 4 && (entry.extra ?? '').replace(/\D/g, '').includes(digits);
          if (!byNumber && !words.every((word) => text.includes(word))) continue;
          const rank = title.startsWith(words[0]) ? 0 : title.includes(words[0]) ? 1 : 2;
          groups.set(entry.group, [...(groups.get(entry.group) ?? []), { entry, rank }]);
     }
     return [...groups].map(([title, found]) => ({ title, total: found.length, entries: found.sort((a, b) => a.rank - b.rank).slice(0, limit).map((f) => f.entry) }));
}
