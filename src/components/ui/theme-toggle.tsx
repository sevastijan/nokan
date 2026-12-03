'use client';

import { useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Props of {@link ThemeToggle}.
 */
export interface ThemeToggleProps {
     /** Extra classes for positioning. */
     className?: string;
     /** Accessible label; defaults to a Polish description of the action. */
     label?: string;
}

/**
 * Icon button that switches between the dark and light theme of the design system.
 * Renders a placeholder of the same size until mounted to avoid a hydration mismatch.
 *
 * @param props - {@link ThemeToggleProps}
 * @returns The toggle button.
 */
export function ThemeToggle({ className, label }: ThemeToggleProps) {
     const { resolvedTheme, setTheme } = useTheme();
     const [mounted, setMounted] = useState(false);

     useEffect(() => setMounted(true), []);

     const isDark = !mounted || resolvedTheme !== 'light';
     const ariaLabel = label ?? (isDark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw');

     return (
          <button
               type="button"
               aria-label={ariaLabel}
               title={ariaLabel}
               onClick={() => setTheme(isDark ? 'light' : 'dark')}
               className={cn(
                    'inline-flex size-control-sm shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors',
                    'hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                    className,
               )}
          >
               {isDark ? <Sun className="size-4" strokeWidth={1.75} /> : <Moon className="size-4" strokeWidth={1.75} />}
          </button>
     );
}
