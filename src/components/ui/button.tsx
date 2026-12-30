import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** Class recipe of the design-system button (reference: `nk-btn` in the Nokan Design System). */
const recipe = cva(
     [
          'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-transparent',
          'font-semibold transition-colors select-none',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg',
          'disabled:cursor-not-allowed disabled:opacity-45',
          '[&_svg]:size-4 [&_svg]:shrink-0',
     ],
     {
          variants: {
               variant: {
                    /** The ordinary main action of a view, e.g. "Nowe zadanie". */
                    primary: 'bg-fg text-bg-surface hover:opacity-90',
                    /** A decision or call that waits for the user: mint is reserved for it. */
                    decision: 'bg-accent text-accent-fg hover:bg-accent-hover',
                    /** Cancel and alternative actions. */
                    secondary: 'bg-transparent text-fg border-border font-medium hover:bg-bg-hover',
                    /** Quiet choices inside a sheet, e.g. dates to pick. */
                    soft: 'bg-bg-hover text-fg font-medium hover:bg-bg-active',
                    /** Toolbar actions and icon buttons. */
                    ghost: 'bg-transparent text-fg-muted font-medium hover:bg-bg-hover hover:text-fg',
                    /** Destructive actions: outline at rest, tinted on hover. */
                    danger: 'bg-transparent text-danger border-border hover:bg-danger-soft',
                    /** Confirmed destructive action inside a confirm dialog. */
                    'danger-solid': 'bg-danger text-bg-app hover:opacity-90',
               },
               size: {
                    lg: 'h-12 px-5 text-[15px] max-md:h-14 max-md:text-[17px]',
                    md: 'h-control px-4 text-body',
                    sm: 'h-control-sm px-3 text-small',
               },
          },
          defaultVariants: { variant: 'secondary', size: 'md' },
     },
);

/**
 * Classes of a button for links and custom triggers. Merged, so a variant's border wins over the base one.
 *
 * @param props - Variant, size and extra classes.
 * @returns Class list.
 */
export const buttonVariants = (props?: Parameters<typeof recipe>[0]): string => cn(recipe(props));

/**
 * Props of {@link Button}.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof recipe> {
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
