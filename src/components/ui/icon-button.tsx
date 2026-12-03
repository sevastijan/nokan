import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

/**
 * Props of {@link IconButton}. `aria-label` is required because the button has no visible text.
 */
export interface IconButtonProps
     extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'>,
          VariantProps<typeof buttonVariants> {
     /** Accessible name, also shown as a native tooltip. */
     'aria-label': string;
     /** Lucide icon element. */
     icon: ReactNode;
}

/**
 * Square icon-only button (32px, or 28px for `size="sm"`). Defaults to the ghost variant.
 *
 * @example
 * <IconButton aria-label="Więcej akcji" icon={<MoreHorizontal />} />
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
     { className, variant = 'ghost', size = 'md', icon, type = 'button', title, ...props },
     ref,
) {
     return (
          <button
               ref={ref}
               type={type}
               title={title ?? props['aria-label']}
               className={cn(buttonVariants({ variant, size }), size === 'sm' ? 'size-control-sm px-0' : 'size-control px-0', className)}
               {...props}
          >
               {icon}
          </button>
     );
});
