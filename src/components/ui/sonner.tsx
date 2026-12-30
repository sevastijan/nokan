'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

/** Props accepted by {@link Toaster}; identical to the sonner Toaster props. */
type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * App-wide toast host styled with design-system tokens; drawn in ink so it stands out in both themes.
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
                         toast: 'group toast group-[.toaster]:rounded-xl group-[.toaster]:border-transparent group-[.toaster]:bg-fg group-[.toaster]:text-bg-surface group-[.toaster]:shadow-drag',
                         description: 'group-[.toast]:text-bg-surface',
                         actionButton: 'group-[.toast]:!h-9 group-[.toast]:!bg-transparent group-[.toast]:!px-3 group-[.toast]:!text-[14px] group-[.toast]:!font-semibold group-[.toast]:!text-bg-surface group-[.toast]:underline group-[.toast]:underline-offset-[3px]',
                         cancelButton: 'group-[.toast]:!bg-transparent group-[.toast]:!text-bg-surface',
                    },
               }}
               {...props}
          />
     );
};

export { Toaster };
