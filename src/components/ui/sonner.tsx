'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

/** Props accepted by {@link Toaster}; identical to the sonner Toaster props. */
type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * App-wide toast host styled with design-system tokens; follows the active theme.
 *
 * @param props - Sonner Toaster props, forwarded as-is.
 * @returns The toast container.
 */
const Toaster = ({ ...props }: ToasterProps) => {
     const { resolvedTheme } = useTheme();

     return (
          <Sonner
               theme={resolvedTheme === 'light' ? 'light' : 'dark'}
               className="toaster group"
               toastOptions={{
                    classNames: {
                         toast: 'group toast group-[.toaster]:bg-bg-raised group-[.toaster]:text-fg group-[.toaster]:border-border group-[.toaster]:shadow-overlay group-[.toaster]:rounded-lg',
                         description: 'group-[.toast]:text-fg-muted',
                         actionButton: 'group-[.toast]:bg-accent group-[.toast]:text-accent-fg group-[.toast]:rounded-md group-[.toast]:font-medium',
                         cancelButton: 'group-[.toast]:bg-bg-hover group-[.toast]:text-fg-muted group-[.toast]:rounded-md',
                         success: 'group-[.toaster]:border-accent/30',
                         error: 'group-[.toaster]:border-danger/30',
                         warning: 'group-[.toaster]:border-warning/30',
                         info: 'group-[.toaster]:border-info/30',
                    },
               }}
               {...props}
          />
     );
};

export { Toaster };
