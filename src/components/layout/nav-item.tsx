'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/**
 * Props of {@link NavItem}.
 */
export interface NavItemProps {
     /** Target route. When omitted the item renders as a button (use `onClick`). */
     href?: string;
     /** Visible label. */
     label: ReactNode;
     /** Tooltip, for the narrow menu that shows icons only. */
     name?: string;
     /** Icon or avatar. */
     leading?: ReactNode;
     /** Marks the current page: `aria-current="page"`. */
     active?: boolean;
     /** Count on the right. Zero renders nothing. */
     count?: number;
     /** What the count means, for screen readers. */
     countLabel?: string;
     /** Mint dot for unread content. */
     unread?: boolean;
     /** Trailing element (chevron, drag handle). */
     trailing?: ReactNode;
     /** Click handler (navigation side effects, closing the mobile drawer). */
     onClick?: (event: React.MouseEvent) => void;
     /** Name of the group whose active marker slides between rows. */
     marker?: string;
     /** Extra classes. */
     className?: string;
}

/** Movement of the active marker: quick, without a bounce. */
export const MARKER_TRANSITION = { type: 'tween', duration: 0.22, ease: [0.2, 0, 0, 1] } as const;

/**
 * Row of the menu. Below 1200px only the icon is shown, with the label as its name and tooltip.
 */
export function NavItem({ href, label, name, leading, active = false, count, countLabel, unread = false, trailing, onClick, marker, className }: NavItemProps) {
     const classes = cn(
          'group/nav relative isolate flex h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-body transition-colors max-[1199px]:justify-center max-[1199px]:px-0',
          'focus-visible:outline-2 focus-visible:-outline-offset-2',
          active ? cn('font-semibold text-fg', !marker && 'bg-bg-chrome-hover') : 'font-medium text-fg-muted hover:bg-bg-chrome-hover hover:text-fg',
          className,
     );

     const content = (
          <>
               {active && marker && <motion.span aria-hidden layoutId={marker} transition={MARKER_TRANSITION} className="absolute inset-0 -z-10 bg-bg-chrome-hover" style={{ borderRadius: 14 }} />}
               {leading}
               <span className="min-w-0 flex-1 truncate text-left max-[1199px]:sr-only">{label}</span>
               {unread && <span aria-label="nieprzeczytane" className="size-2 shrink-0 rounded-full bg-accent max-[1199px]:absolute max-[1199px]:top-1.5 max-[1199px]:right-1.5" />}
               {!!count && (
                    <span aria-label={countLabel} className="tabular-nums max-[1199px]:sr-only">
                         {count}
                    </span>
               )}
               {trailing}
          </>
     );

     if (href) {
          return (
               <Link href={href} prefetch={href !== '#'} onClick={onClick} title={name} aria-current={active ? 'page' : undefined} className={classes}>
                    {content}
               </Link>
          );
     }

     return (
          <button type="button" onClick={onClick} title={name} aria-current={active ? 'page' : undefined} className={classes}>
               {content}
          </button>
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
     /** `sm` 18px in the menu and headings, `md` 26px in rows, `lg` 34px in titles. */
     size?: 'sm' | 'md' | 'lg';
     className?: string;
}

/** Size classes of {@link ProjectAvatar}. */
const PROJECT_AVATAR_SIZES = { sm: 'size-[18px] rounded-[5px] text-[10px]', md: 'size-[26px] rounded-[7px] text-[11px]', lg: 'size-[34px] rounded-[9px] text-[13px]' } as const;

/**
 * Square project thumbnail: the logo, or two letters when there is none.
 */
export function ProjectAvatar({ title, src, size = 'sm', className }: ProjectAvatarProps) {
     const box = cn('shrink-0', PROJECT_AVATAR_SIZES[size], className);
     if (src) {
          // eslint-disable-next-line @next/next/no-img-element -- board logos come from storage URLs
          return <img src={src} alt="" className={cn(box, 'object-cover')} />;
     }
     const words = title.trim().split(/\s+/);
     const initials = words.length >= 2 ? words[0][0] + words[1][0] : title.slice(0, 2);
     return (
          <span aria-hidden className={cn(box, 'grid place-items-center bg-bg-active leading-none font-semibold text-fg uppercase')}>
               {initials}
          </span>
     );
}
