'use client';

import Link from 'next/link';
import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Lucide-compatible icon component. */
export type NavIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

/**
 * Props of {@link NavItem}.
 */
export interface NavItemProps {
     /** Target route. When omitted the item renders as a button (use `onClick`). */
     href?: string;
     /** Visible label. */
     label: ReactNode;
     /** 16px Lucide icon. */
     icon?: NavIcon;
     /** Custom leading element instead of an icon (project avatar, user avatar). */
     leading?: ReactNode;
     /** Marks the current page: `bg-active`, icon in `accent-text`, `aria-current="page"`. */
     active?: boolean;
     /** Plain count in `fg-subtle` on the right. Zero renders nothing. */
     count?: number;
     /** What the count means, for screen readers; a labelled count asks for attention and is drawn in `accent-text`. */
     countLabel?: string;
     /** Bold label and an accent dot for unread content. */
     unread?: boolean;
     /** Trailing element (chevron, drag handle). */
     trailing?: ReactNode;
     /** Click handler (navigation side effects, closing the mobile drawer). */
     onClick?: (event: React.MouseEvent) => void;
     /** Extra classes. */
     className?: string;
}

/**
 * Sidebar row from the design system (`nk-nav__item`): 30px, icon 16px, `fg-muted` to `fg` on hover.
 */
export function NavItem({ href, label, icon: Icon, leading, active = false, count, countLabel, unread = false, trailing, onClick, className }: NavItemProps) {
     const classes = cn(
          'group/nav flex h-[30px] w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-body font-medium transition-colors',
          'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
          active ? 'bg-bg-active text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg',
          unread && !active && 'text-fg',
          className,
     );

     const content = (
          <>
               {leading ??
                    (Icon && (
                         <Icon
                              className={cn('size-4 shrink-0', active ? 'text-accent-text' : 'text-fg-subtle group-hover/nav:text-fg-muted')}
                              strokeWidth={1.75}
                         />
                    ))}
               <span className={cn('min-w-0 flex-1 truncate text-left', unread && 'font-semibold')}>{label}</span>
               {unread && <span aria-label="nieprzeczytane" className="size-2 shrink-0 rounded-full bg-accent" />}
               {!!count && <span aria-label={countLabel} className={cn('text-caption tabular-nums', countLabel ? 'text-accent-text' : 'text-fg-subtle')}>{count}</span>}
               {trailing}
          </>
     );

     if (href) {
          return (
               <Link href={href} onClick={onClick} aria-current={active ? 'page' : undefined} className={classes}>
                    {content}
               </Link>
          );
     }

     return (
          <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} className={classes}>
               {content}
          </button>
     );
}

/**
 * Props of {@link NavGroupLabel}.
 */
export interface NavGroupLabelProps {
     /** Group name (rendered uppercase as `overline`). */
     children: ReactNode;
     /** Optional action on the right, e.g. a small "add" icon button. */
     action?: ReactNode;
}

/**
 * Sidebar group label (`nk-nav__group`): 12px uppercase `fg-subtle`, the only uppercase text in the product.
 */
export function NavGroupLabel({ children, action }: NavGroupLabelProps) {
     return (
          <div className="flex items-center justify-between px-2 pt-4 pb-1">
               <span className="text-caption font-medium tracking-[0.04em] text-fg-subtle uppercase">{children}</span>
               {action}
          </div>
     );
}

/**
 * Props of {@link ProjectAvatar}.
 */
export interface ProjectAvatarProps {
     /** Project/board title, used for initials. */
     title: string;
     /** Logo URL. */
     src?: string | null;
}

/**
 * 18px square project avatar: logo or two letters on `bg-active`.
 */
export function ProjectAvatar({ title, src }: ProjectAvatarProps) {
     if (src) {
          // eslint-disable-next-line @next/next/no-img-element -- board logos come from storage URLs
          return <img src={src} alt="" className="size-[18px] shrink-0 rounded-sm object-cover" />;
     }
     const words = title.trim().split(/\s+/);
     const initials = words.length >= 2 ? words[0][0] + words[1][0] : title.slice(0, 2);
     return (
          <span aria-hidden className="grid size-[18px] shrink-0 place-items-center rounded-sm bg-bg-active text-[10px] leading-none font-semibold text-fg uppercase">
               {initials}
          </span>
     );
}
