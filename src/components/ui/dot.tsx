import { cn } from '@/lib/utils';

/** Column/status colours available as dots. Dots are never used as fills. */
export type DotColor = 'slate' | 'blue' | 'violet' | 'amber' | 'mint' | 'rose';

const DOT_CLASSES: Record<DotColor, string> = {
     slate: 'bg-col-slate',
     blue: 'bg-col-blue',
     violet: 'bg-col-violet',
     amber: 'bg-col-amber',
     mint: 'bg-col-mint',
     rose: 'bg-col-rose',
};

/**
 * Props of {@link Dot}.
 */
export interface DotProps {
     /** Token colour of the dot. */
     color?: DotColor;
     /** Extra classes. */
     className?: string;
}

/**
 * 8px status dot, for example in a board column header.
 */
export function Dot({ color = 'slate', className }: DotProps) {
     return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-full', DOT_CLASSES[color], className)} />;
}
