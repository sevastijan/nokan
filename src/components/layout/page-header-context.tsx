'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type DependencyList, type ReactNode } from 'react';
import type { PageHeaderProps } from './page-header';

/** Header fields a page can override; anything left out falls back to the route defaults. */
export type PageHeaderOverride = Partial<Omit<PageHeaderProps, 'className'>> & {
     /** Hide the shell header (for screens that still render their own bar). */
     hidden?: boolean;
};

interface PageHeaderContextValue {
     override: PageHeaderOverride | null;
     setOverride: (override: PageHeaderOverride | null) => void;
}

const PageHeaderContext = createContext<PageHeaderContextValue | null>(null);

/**
 * Holds the current page's header override for the {@link AppShell}.
 *
 * @param props.children - App tree.
 */
export function PageHeaderProvider({ children }: { children: ReactNode }) {
     const [override, setOverride] = useState<PageHeaderOverride | null>(null);
     const value = useMemo(() => ({ override, setOverride }), [override]);
     return <PageHeaderContext.Provider value={value}>{children}</PageHeaderContext.Provider>;
}

/**
 * Reads the active override. Used by the shell only.
 *
 * @returns The override set by the current page, or null.
 */
export function usePageHeaderOverride(): PageHeaderOverride | null {
     return useContext(PageHeaderContext)?.override ?? null;
}

/**
 * Lets a page set its title, breadcrumbs and actions in the shell's {@link PageHeader}.
 * The header is pushed on mount and whenever a value in `deps` changes, so the override can be
 * written inline without memoisation; list in `deps` everything the header shows (title, counts).
 *
 * @param override - Header fields for the current page.
 * @param deps - Values that should refresh the header, like useEffect dependencies.
 *
 * @example
 * usePageHeader({ title: board.title, primaryAction: <Button variant="primary">Nowe zadanie</Button> }, [board.title]);
 */
export function usePageHeader(override: PageHeaderOverride, deps: DependencyList = []) {
     const setOverride = useContext(PageHeaderContext)?.setOverride;
     const latest = useRef(override);
     latest.current = override;

     useEffect(() => {
          setOverride?.(latest.current);
          // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh is driven by the caller's deps
     }, [setOverride, ...deps]);

     useEffect(() => () => setOverride?.(null), [setOverride]);
}
