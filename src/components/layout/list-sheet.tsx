'use client';

import { useRef, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useEnterMotion } from '@/app/hooks/useEnterMotion';
import { usePhoneDetail } from '@/app/hooks/useSelectionParam';
import { cn } from '@/lib/utils';

/** Props of {@link ListSheet}. */
export interface ListSheetProps {
     /** Accessible name of the list. */
     label: string;
     /** Title row, filters. */
     header: ReactNode;
     /** Groups and rows. */
     children: ReactNode;
     /** The selected record. */
     sheet: ReactNode;
     /** Id of the selected record; a change plays a short entrance of the sheet's content. */
     sheetKey?: string | null;
     /** On phones: the record covers the list. */
     open: boolean;
     /** Phones: back to the list. */
     onBack: () => void;
     /** Name of the list on the phone's back button. */
     backLabel: string;
     /** Narrower list, for short rows (chat, documents). */
     narrow?: boolean;
     /** Shows placeholder rows until the first data arrive. */
     loading?: boolean;
}

/**
 * The basic screen of Nokan: a list on the chrome and the chosen record on a white sheet.
 * On phones the list fills the screen and the record slides over it.
 */
export function ListSheet({ label, header, children, sheet, sheetKey, open, onBack, backLabel, narrow = false, loading = false }: ListSheetProps) {
     usePhoneDetail(open);
     const contentRef = useRef<HTMLDivElement>(null);
     useEnterMotion(contentRef, sheetKey, 'right');
     return (
          <div className="relative flex h-dvh min-h-0 overflow-hidden">
               <section aria-label={label} className={cn('flex min-h-0 w-full shrink-0 flex-col md:w-[320px]', narrow ? 'xl:w-[340px]' : 'xl:w-[392px]')}>
                    <header className="flex flex-col gap-3 px-5 pt-[calc(18px+env(safe-area-inset-top))] pb-3 md:pt-[18px] md:pr-4 md:pl-3">{header}</header>
                    <div className="relative min-h-0 flex-1 overflow-y-auto pb-[var(--tabbar-space)] scrollbar-none md:pb-4 md:pl-3">{loading ? <ListLoading /> : children}</div>
               </section>
               <section className={cn('min-h-0 min-w-0 flex-col bg-bg-surface', open ? 'fixed inset-0 z-40 flex' : 'hidden', 'md:static md:z-auto md:my-3 md:mr-3 md:flex md:flex-1 md:overflow-hidden md:rounded-lg')}>
                    <button type="button" onClick={onBack} className="flex h-[calc(52px+env(safe-area-inset-top))] shrink-0 items-center gap-1 self-start px-3 pt-[env(safe-area-inset-top)] text-[17px] font-medium text-fg md:hidden">
                         <ChevronLeft aria-hidden className="size-5" />
                         {backLabel}
                    </button>
                    <div ref={contentRef} className="flex min-h-0 flex-1 flex-col">
                         {sheet}
                    </div>
               </section>
          </div>
     );
}

/** Placeholder rows of a list that is still loading. */
function ListLoading() {
     return (
          <div role="status" aria-label="Wczytuję" className="flex flex-col gap-2 px-5 pt-4 md:pr-4 md:pl-0">
               {[72, 54, 64, 48, 60].map((width) => (
                    <div key={width} className="h-[54px] animate-pulse rounded-xl bg-bg-chrome-hover" style={{ width: `${width + 28}%` }} />
               ))}
          </div>
     );
}

/** Placeholder of a record that is still loading. */
export function SheetLoading() {
     return (
          <div role="status" aria-label="Wczytuję" className="flex flex-1 flex-col gap-4 p-5 md:p-10">
               <div className="h-9 w-2/3 animate-pulse rounded-md bg-bg-hover" />
               <div className="h-40 max-w-[620px] animate-pulse rounded-xl bg-bg-hover" />
          </div>
     );
}

/** Props of {@link ListTitle}. */
export interface ListTitleProps {
     children: ReactNode;
     /** Quiet text or a button on the right. */
     aside?: ReactNode;
}

/** Title of a list screen with something small beside it. */
export function ListTitle({ children, aside }: ListTitleProps) {
     return (
          <div className="flex min-h-control-sm items-center justify-between gap-3">
               <h1 className="truncate text-title text-fg max-md:text-[34px] max-md:leading-[40px]">{children}</h1>
               {aside && <div className="flex shrink-0 items-center gap-2 text-fg-muted tabular-nums">{aside}</div>}
          </div>
     );
}

/** Props of {@link ListGroup}. */
export interface ListGroupProps {
     title: string;
     count?: number;
     /** Draws the title in the warning colour. */
     warning?: boolean;
     children: ReactNode;
}

/** Titled group of rows; a white card on phones, plain rows on the chrome elsewhere. */
export function ListGroup({ title, count, warning = false, children }: ListGroupProps) {
     return (
          <div role="group" aria-label={title} className="max-md:mb-3">
               <div className="flex items-baseline justify-between px-5 pt-3 pb-1.5 md:pr-4 md:pl-3">
                    <h2 className={cn('text-body font-semibold max-md:text-[16px]', warning ? 'text-warning' : 'text-fg')}>{title}</h2>
                    {count !== undefined && <span className="text-small text-fg-muted tabular-nums">{count}</span>}
               </div>
               <div className="max-md:mx-3 max-md:rounded-[18px] max-md:bg-bg-surface max-md:py-1">{children}</div>
          </div>
     );
}

/** Props of {@link ListRow}. */
export interface ListRowProps {
     title: ReactNode;
     subtitle?: ReactNode;
     /** Short label on the right. */
     time?: ReactNode;
     /** Draws the time in the warning colour. */
     late?: boolean;
     /** Mint dot: this waits for the user. */
     waiting?: boolean;
     /** Element instead of the dot, e.g. an avatar. */
     leading?: ReactNode;
     /** Lets a long title take two lines instead of cutting it. */
     wrap?: boolean;
     selected?: boolean;
     onSelect: () => void;
}

/** Row of a list; the selected one takes the sheet's colour and runs into it. */
export function ListRow({ title, subtitle, time, late = false, waiting = false, leading, wrap = false, selected = false, onSelect }: ListRowProps) {
     return (
          <button
               type="button"
               onClick={onSelect}
               aria-current={selected || undefined}
               data-selected={selected || undefined}
               className={cn(
                    'flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-[18px] px-4 py-2 text-left text-fg transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-[54px] md:rounded-l-xl md:rounded-r-none md:pr-3.5 md:pl-3',
                    selected ? 'md:bg-bg-surface' : 'md:hover:bg-bg-chrome-hover',
               )}
          >
               {leading ?? <span aria-hidden className={cn('size-2 shrink-0 rounded-full', waiting && 'bg-accent')} />}
               <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn(wrap ? 'line-clamp-2' : 'truncate', 'font-medium max-md:text-[16px] max-md:leading-[22px]')}>{title}</span>
                    {subtitle && <span className="truncate text-small text-fg-muted">{subtitle}</span>}
               </span>
               {time && <span className={cn('shrink-0 text-small tabular-nums', late ? 'text-warning' : 'text-fg-muted')}>{time}</span>}
          </button>
     );
}

/** Props of {@link SheetLayout}. */
export interface SheetLayoutProps {
     children: ReactNode;
     /** Narrow column on the right; moves below the content when there is no room for it. */
     rail?: ReactNode;
     /** Actions fixed to the bottom of the sheet. */
     bar?: ReactNode;
     /** Lets the content use the full width instead of a reading column. */
     wide?: boolean;
}

/** Inside of a sheet: scrolling content, an optional rail and a fixed action bar. */
export function SheetLayout({ children, rail, bar, wide = false }: SheetLayoutProps) {
     return (
          <div className="flex min-h-0 flex-1">
               <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                    <div className="relative min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-6 md:px-8 md:pt-[34px] xl:px-10">
                         <div className={cn('flex flex-col gap-[22px]', !wide && 'max-w-[620px]')}>{children}</div>
                         {rail && <div className="mt-8 flex flex-col gap-6 border-t border-border pt-6 text-small xl:hidden">{rail}</div>}
                    </div>
                    {bar && <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-border px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] md:px-8 md:pb-3.5 xl:px-10">{bar}</div>}
               </div>
               {rail && <aside className="hidden w-[250px] shrink-0 flex-col gap-[26px] overflow-y-auto border-l border-border px-[22px] pt-9 pb-6 text-small xl:flex">{rail}</aside>}
          </div>
     );
}

/** Props of {@link SheetHeading}. */
export interface SheetHeadingProps {
     /** Where the record belongs: product, key, time. */
     context?: ReactNode;
     children: ReactNode;
}

/** Title of the record on a sheet. */
export function SheetHeading({ context, children }: SheetHeadingProps) {
     return (
          <div className="flex flex-col gap-1.5">
               {context && <div className="text-fg-muted">{context}</div>}
               <h2 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-balance break-words text-fg">{children}</h2>
          </div>
     );
}

/** Props of {@link RailSection}. */
export interface RailSectionProps {
     title: string;
     children: ReactNode;
}

/** Titled part of a rail. */
export function RailSection({ title, children }: RailSectionProps) {
     return (
          <section className="flex flex-col gap-2">
               <h3 className="text-body font-semibold text-fg">{title}</h3>
               {children}
          </section>
     );
}

/**
 * Calm text in place of a record, when there is nothing to show.
 *
 * @param props.title - What the state is.
 * @param props.children - What to do next.
 */
export function SheetEmpty({ title, children }: { title: string; children?: ReactNode }) {
     return (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-10 text-center">
               <p className="text-heading text-fg">{title}</p>
               {children && <div className="max-w-sm text-fg-muted">{children}</div>}
          </div>
     );
}
