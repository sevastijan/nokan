import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * Class recipe of the design-system button (reference: `nk-btn` in the Nokan Design System).
 * Exported so links or custom triggers can look like a button without duplicating classes.
 */
export const buttonVariants = cva(
     [
          'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent',
          'font-medium transition-colors select-none',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          'disabled:cursor-not-allowed disabled:opacity-45',
          '[&_svg]:size-4 [&_svg]:shrink-0',
     ],
     {
          variants: {
               variant: {
                    /** The one action a screen exists for. Use once per view. */
                    primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
                    /** Cancel and alternative actions. */
                    secondary: 'bg-bg-raised text-fg border-border hover:bg-bg-hover',
                    /** Toolbar actions and icon buttons. */
                    ghost: 'bg-transparent text-fg-muted hover:bg-bg-hover hover:text-fg',
                    /** Destructive actions: outline at rest, tinted on hover. */
                    danger: 'bg-transparent text-danger border-border hover:bg-danger-soft',
                    /** Confirmed destructive action inside a confirm dialog. */
                    'danger-solid': 'bg-danger text-bg-app hover:opacity-90',
               },
               size: {
                    md: 'h-control px-3 text-body',
                    sm: 'h-control-sm px-2.5 text-small',
               },
          },
          defaultVariants: { variant: 'secondary', size: 'md' },
     },
);

/**
 * Props of {@link Button}.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
     /** Icon rendered before the label (Lucide, sized to 16px automatically). */
     leadingIcon?: ReactNode;
     /** Icon rendered after the label. */
     trailingIcon?: ReactNode;
}

/**
 * The single button for every action in Nokan.
 * Labels are verb-first, sentence case, without trailing punctuation (for example "Nowe zadanie").
 *
 * @example
 * <Button variant="primary" leadingIcon={<Plus />}>Nowe zadanie</Button>
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
     { className, variant, size, leadingIcon, trailingIcon, children, type = 'button', ...props },
     ref,
) {
     return (
          <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props}>
               {leadingIcon}
               {children}
               {trailingIcon}
          </button>
     );
});
