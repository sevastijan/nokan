import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Props of {@link Stat}.
 */
export interface StatProps {
     /** Label above the value. */
     label: ReactNode;
     /** The figure (tabular numerals). */
     value: ReactNode;
     /** Optional one-line change, e.g. "−2 od wczoraj". */
     delta?: ReactNode;
     /** Meaning of the delta: good is mint, bad is red, neutral grey. Not up/down. */
     trend?: 'good' | 'bad' | 'neutral';
     /** Extra classes. */
     className?: string;
}

const TREND_CLASSES = { good: 'text-accent-text', bad: 'text-danger', neutral: 'text-fg-subtle' } as const;

/**
 * KPI tile used on Pulpit, Zespoły and CRM. No icons: the value is the figure.
 */
export function Stat({ label, value, delta, trend = 'neutral', className }: StatProps) {
     return (
          <div className={cn('flex min-w-40 flex-col gap-1 rounded-lg border border-border bg-bg-raised p-4', className)}>
               <span className="text-caption font-medium text-fg-muted">{label}</span>
               <span className="text-2xl leading-[30px] font-semibold tracking-[-0.02em] text-fg tabular-nums">{value}</span>
               {delta && <span className={cn('text-caption', TREND_CLASSES[trend])}>{delta}</span>}
          </div>
     );
}
