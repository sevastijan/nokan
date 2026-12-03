import { cn } from '@/lib/utils';

/** Priority levels understood by {@link PriorityIcon}. `normal` and empty values render nothing. */
export type PriorityLevel = 'urgent' | 'high' | 'medium' | 'low' | 'normal';

/** Polish labels used for accessible names and tooltips. */
export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
     urgent: 'Pilny',
     high: 'Wysoki',
     medium: 'Średni',
     low: 'Niski',
     normal: 'Normalny',
};

const BAR_HEIGHTS = ['h-[5px]', 'h-2', 'h-3'] as const;

/** Number of filled bars and their colour per level; the bar count encodes priority without colour. */
const LEVEL_STYLE: Record<Exclude<PriorityLevel, 'normal'>, { filled: number; color: string }> = {
     urgent: { filled: 3, color: 'bg-danger' },
     high: { filled: 3, color: 'bg-warning' },
     medium: { filled: 2, color: 'bg-info' },
     low: { filled: 1, color: 'bg-fg-muted' },
};

/**
 * Props of {@link PriorityIcon}.
 */
export interface PriorityIconProps {
     /** Priority level; unknown, empty and `normal` values render nothing ("quiet by default"). */
     level?: PriorityLevel | string | null;
     /** Extra classes. */
     className?: string;
     /** Show the Polish label next to the glyph (used in property panels, not on cards). */
     showLabel?: boolean;
}

/**
 * Three-bar priority glyph (`nk-prio`): Pilny 3 red, Wysoki 3 amber, Średni 2 blue, Niski 1 grey.
 *
 * @returns The glyph, or null for normal/empty priority.
 */
export function PriorityIcon({ level, className, showLabel = false }: PriorityIconProps) {
     const key = (level ?? '').toLowerCase() as PriorityLevel;
     if (!(key in LEVEL_STYLE)) return null;
     const style = LEVEL_STYLE[key as keyof typeof LEVEL_STYLE];
     const label = PRIORITY_LABELS[key];

     return (
          <span className={cn('inline-flex items-center gap-1.5', className)} title={label}>
               <span role="img" aria-label={`Priorytet: ${label}`} className="inline-flex h-3 items-end gap-0.5">
                    {BAR_HEIGHTS.map((height, index) => (
                         <i key={height} className={cn('block w-[3px] rounded-[1px]', height, index < style.filled ? style.color : 'bg-border-control')} />
                    ))}
               </span>
               {showLabel && <span className="text-small text-fg-muted">{label}</span>}
          </span>
     );
}
