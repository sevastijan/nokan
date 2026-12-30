import { useEffect, useState } from 'react';

/**
 * Returns a value that follows `value` after it has stopped changing.
 *
 * @param value - Value that changes with every key.
 * @param ms - Pause to wait for.
 * @returns The value as it was `ms` ago at the latest.
 */
export function useSettled<T>(value: T, ms: number): T {
     const [settled, setSettled] = useState(value);
     useEffect(() => {
          const timer = setTimeout(() => setSettled(value), ms);
          return () => clearTimeout(timer);
     }, [value, ms]);
     return settled;
}
