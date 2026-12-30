'use client';

import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

/** Props of {@link GrowingTextarea}. */
export type GrowingTextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

/**
 * Text area as tall as its text. `field-sizing: content` alone is not enough: the Mac window
 * runs on a WebKit without it, where the text was cut to one line.
 */
export const GrowingTextarea = forwardRef<HTMLTextAreaElement, GrowingTextareaProps>(function GrowingTextarea({ className, value, ...props }, outerRef) {
     const ref = useRef<HTMLTextAreaElement>(null);
     useImperativeHandle(outerRef, () => ref.current as HTMLTextAreaElement, []);

     const fit = useCallback(() => {
          const el = ref.current;
          if (!el) return;
          el.style.height = 'auto';
          el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
     }, []);

     useLayoutEffect(fit, [fit, value]);
     useLayoutEffect(() => {
          const el = ref.current;
          if (!el) return;
          let width = el.clientWidth;
          // Only the width matters; reacting to our own height changes would loop
          const observer = new ResizeObserver(() => {
               if (el.clientWidth === width) return;
               width = el.clientWidth;
               fit();
          });
          observer.observe(el);
          document.fonts?.ready.then(fit);
          return () => observer.disconnect();
     }, [fit]);

     return <textarea ref={ref} rows={1} value={value} className={cn('w-full resize-none overflow-hidden bg-transparent', className)} {...props} />;
});

/** Props of {@link GrowingInput}. */
export interface GrowingInputProps extends InputHTMLAttributes<HTMLInputElement> {
     value: string;
     /** Classes of the outer box: its width limits and text style. */
     wrapperClassName?: string;
}

/** One-line input as wide as its text, up to the width of the box. A hidden copy of the text sets the width. */
export const GrowingInput = forwardRef<HTMLInputElement, GrowingInputProps>(function GrowingInput({ value, className, wrapperClassName, ...props }, ref) {
     return (
          <span className={cn('inline-grid max-w-full min-w-0', wrapperClassName)}>
               <span aria-hidden className="invisible col-start-1 row-start-1 overflow-hidden pr-1 whitespace-pre">
                    {value || ' '}
               </span>
               <input ref={ref} type="text" size={1} value={value} className={cn('col-start-1 row-start-1 w-full min-w-0 truncate bg-transparent focus:outline-none', className)} {...props} />
          </span>
     );
});
