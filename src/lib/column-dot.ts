import type { DotColor } from '@/components/ui';

/** Column dot colours offered in the picker, in board order. */
export const DOT_COLORS = ['slate', 'blue', 'violet', 'amber', 'mint', 'rose'] as const satisfies readonly DotColor[];

/**
 * Picks the design-system dot colour for a column from its name (Kolejka, Dziś, W toku,
 * Do akceptacji, Gotowe and English equivalents), falling back to its position.
 *
 * @param title - Column title.
 * @param order - Column position, used when the name is not recognised.
 * @returns Token colour of the status dot.
 */
export function getColumnDotColor(title: string, order: number): DotColor {
     const name = title.toLowerCase();
     if (/(gotowe|done|zrobione|complete)/.test(name)) return 'mint';
     if (/(akcept|review|qa|test|validation|weryfik)/.test(name)) return 'amber';
     if (/(w toku|progress|w trakcie|doing)/.test(name)) return 'violet';
     if (/(dziś|dzis|today|sprint)/.test(name)) return 'blue';
     if (/(kolejka|backlog|to do|todo|do zrobienia|queue)/.test(name)) return 'slate';
     if (/(blok|blocked)/.test(name)) return 'rose';
     return DOT_COLORS[order % DOT_COLORS.length];
}
