import { forwardRef, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { controlClasses } from './input';

/**
 * Props of {@link Select}.
 */
export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
     /** Marks the control invalid. */
     invalid?: boolean;
     /** Control height: md 32px, sm 28px. */
     size?: 'md' | 'sm';
     /** Classes for the outer wrapper. */
     wrapperClassName?: string;
}

/**
 * Native select styled as a design-system control. Native keeps keyboard and mobile behaviour for free.
 *
 * @example
 * <Select defaultValue="medium"><option value="medium">Średni</option></Select>
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
     { className, wrapperClassName, invalid, size = 'md', children, ...props },
     ref,
) {
     return (
          <div
               className={cn(
                    controlClasses,
                    'relative px-0',
                    size === 'sm' ? 'h-control-sm' : 'h-control',
                    invalid && 'border-danger focus-within:border-danger',
                    wrapperClassName,
               )}
          >
               <select
                    ref={ref}
                    aria-invalid={invalid || undefined}
                    className={cn(
                         'h-full w-full min-w-0 cursor-pointer appearance-none bg-transparent pr-8 pl-2.5 outline-none disabled:cursor-not-allowed [&>option]:bg-bg-raised [&>option]:text-fg',
                         className,
                    )}
                    {...props}
               >
                    {children}
               </select>
               <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 size-4 text-fg-subtle" strokeWidth={1.75} />
          </div>
     );
});
