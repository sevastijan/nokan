import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Shared classes of text controls (inputs, selects, textareas) in their resting/focus/error states. */
export const controlClasses = cn(
     'flex w-full items-center gap-2 rounded-md border border-border-control bg-bg-raised px-2.5 text-body text-fg',
     'transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-soft',
     'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-45',
);

/**
 * Props of {@link Input}.
 */
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
     /** Icon shown before the value, in `fg-subtle`. */
     leadingIcon?: ReactNode;
     /** Element shown after the value, typically a {@link Kbd} shortcut. */
     trailing?: ReactNode;
     /** Marks the control invalid (danger border, `aria-invalid`). */
     invalid?: boolean;
     /** Control height: md 32px, sm 28px. */
     size?: 'md' | 'sm';
     /** Classes for the outer wrapper (the visible box). */
     wrapperClassName?: string;
}

/**
 * Single-line text field. Pair it with {@link Field} for the label and error message.
 *
 * @example
 * <Input placeholder="np. Integracja z Apple Health" leadingIcon={<Search />} trailing={<Kbd>⌘K</Kbd>} />
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
     { className, wrapperClassName, leadingIcon, trailing, invalid, size = 'md', ...props },
     ref,
) {
     return (
          <div
               className={cn(
                    controlClasses,
                    size === 'sm' ? 'h-control-sm' : 'h-control',
                    invalid && 'border-danger focus-within:border-danger',
                    '[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-subtle',
                    wrapperClassName,
               )}
          >
               {leadingIcon}
               <input
                    ref={ref}
                    aria-invalid={invalid || undefined}
                    className={cn('min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed', className)}
                    {...props}
               />
               {trailing}
          </div>
     );
});

/**
 * Props of {@link Textarea}.
 */
export interface TextareaProps extends InputHTMLAttributes<HTMLTextAreaElement> {
     /** Marks the control invalid. */
     invalid?: boolean;
     /** Visible rows. */
     rows?: number;
}

/**
 * Multi-line text field with the same states as {@link Input}.
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, invalid, rows = 3, ...props }, ref) {
     return (
          <textarea
               ref={ref}
               rows={rows}
               aria-invalid={invalid || undefined}
               className={cn(
                    'w-full rounded-md border border-border-control bg-bg-raised px-2.5 py-1.5 text-body text-fg outline-none placeholder:text-fg-subtle',
                    'transition-[border-color,box-shadow] focus:border-accent focus:ring-3 focus:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-45',
                    invalid && 'border-danger focus:border-danger',
                    className,
               )}
               {...props}
          />
     );
});
