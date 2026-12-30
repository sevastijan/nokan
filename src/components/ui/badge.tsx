import type { HTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** Class recipe of the 20px design-system badge (`nk-badge`). */
export const badgeVariants = cva(
     'inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-caption font-medium [&_svg]:size-3 [&_svg]:shrink-0',
     {
          variants: {
               tone: {
                    neutral: 'bg-bg-hover text-fg-muted',
                    accent: 'bg-accent-soft text-accent-text',
                    danger: 'bg-danger-soft text-danger',
                    warning: 'bg-warning-soft text-warning',
                    info: 'bg-info-soft text-info',
                    outline: 'border border-border bg-transparent text-fg-muted',
               },
          },
          defaultVariants: { tone: 'neutral' },
     },
);

/**
 * Props of {@link Badge}.
 */
export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
     /** Optional 12px icon before the label. */
     icon?: ReactNode;
}

/**
 * Small chip for type, status, due date and labels. Priority is not a badge: use {@link PriorityIcon}.
 * Labels are Polish (Pilny, Wysoki, Bug), never English leftovers.
 *
 * @example
 * <Badge tone="danger" icon={<CalendarClock />}>po terminie</Badge>
 */
export function Badge({ className, tone, icon, children, ...props }: BadgeProps) {
     return (
          <span className={cn(badgeVariants({ tone }), className)} {...props}>
               {icon}
               {children}
          </span>
     );
}

/**
 * Task key such as `BLM-128`, with tabular figures.
 */
export function TaskKey({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
     return <span className={cn('text-small whitespace-nowrap text-fg-subtle tabular-nums', className)} {...props} />;
}
