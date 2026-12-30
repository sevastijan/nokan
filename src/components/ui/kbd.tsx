import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/**
 * Keyboard shortcut hint (for example inside a search input).
 *
 * @example
 * <Kbd>⌘K</Kbd>
 */
export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
     return (
          <kbd
               className={cn('rounded-sm border border-border px-1.5 text-caption font-medium text-fg-subtle', className)}
               {...props}
          />
     );
}
