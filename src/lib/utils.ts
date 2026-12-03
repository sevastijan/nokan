import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge aware of the design-system theme, so custom utilities such as `text-caption`
 * (font size) and `text-danger` (colour) are not treated as conflicting classes.
 */
const twMerge = extendTailwindMerge({
     extend: {
          theme: {
               text: ['display', 'title', 'heading', 'body', 'small', 'caption'],
               shadow: ['card', 'drag', 'overlay'],
          },
     },
});

/**
 * Joins class names conditionally and resolves Tailwind conflicts (last one wins).
 *
 * @param inputs - Class values accepted by clsx.
 * @returns A single class string.
 */
export function cn(...inputs: ClassValue[]) {
     return twMerge(clsx(inputs));
}
