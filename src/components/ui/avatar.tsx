'use client';

import { useState } from 'react';
import { Bot, UserPlus } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/** Class recipe of the design-system avatar (`nk-avatar`). */
export const avatarVariants = cva(
     'relative inline-grid shrink-0 place-items-center overflow-hidden bg-bg-active font-semibold leading-none text-fg ring-2 ring-bg-raised',
     {
          variants: {
               size: {
                    sm: 'size-5 text-[10px]',
                    md: 'size-6 text-[11px]',
                    lg: 'size-8 text-small',
               },
               kind: {
                    person: 'rounded-full',
                    agent: 'rounded-sm',
               },
          },
          defaultVariants: { size: 'md', kind: 'person' },
     },
);

/**
 * Builds up to two initials from a display name or e-mail.
 *
 * @param name - Display name, e-mail or empty.
 * @returns Uppercase initials, or "?" when nothing is known.
 */
export function getInitials(name?: string | null): string {
     if (!name) return '?';
     const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
     if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
     return name.slice(0, 2).toUpperCase();
}

/**
 * Props of {@link Avatar}.
 */
export interface AvatarProps extends VariantProps<typeof avatarVariants> {
     /** Person or agent name; used for initials and the accessible label. */
     name?: string | null;
     /** Photo URL; falls back to initials when missing or broken. */
     src?: string | null;
     /** Extra classes. */
     className?: string;
}

/**
 * Round avatar for people, square avatar with a bot icon for agents (20 / 24 / 32px).
 */
export function Avatar({ name, src, size, kind, className }: AvatarProps) {
     const [broken, setBroken] = useState(false);
     const label = name ?? undefined;

     return (
          <span role="img" aria-label={label} title={label} className={cn(avatarVariants({ size, kind }), className)}>
               {kind === 'agent' ? (
                    <Bot aria-hidden className="size-3.5" strokeWidth={1.75} />
               ) : src && !broken ? (
                    // eslint-disable-next-line @next/next/no-img-element -- avatars come from arbitrary hosts
                    <img src={src} alt="" className="size-full object-cover" onError={() => setBroken(true)} />
               ) : (
                    getInitials(name)
               )}
          </span>
     );
}

/**
 * Props of {@link AvatarEmpty}.
 */
export interface AvatarEmptyProps {
     /** Avatar size. */
     size?: 'sm' | 'md' | 'lg';
     /** Accessible label. */
     label?: string;
     /** Extra classes. */
     className?: string;
}

/**
 * Dashed slot for an unassigned task; wrap it in a button to make it assign on click.
 */
export function AvatarEmpty({ size = 'md', label = 'Nieprzypisane', className }: AvatarEmptyProps) {
     return (
          <span
               role="img"
               aria-label={label}
               title={label}
               className={cn(avatarVariants({ size }), 'border border-dashed border-border-control bg-transparent text-fg-subtle ring-0', className)}
          >
               <UserPlus aria-hidden className="size-3" strokeWidth={1.75} />
          </span>
     );
}

/** A person shown in an {@link AvatarStack}. */
export interface AvatarStackPerson {
     /** Stable key. */
     id: string;
     /** Display name. */
     name?: string | null;
     /** Photo URL. */
     src?: string | null;
     /** Agents get a square avatar. */
     kind?: 'person' | 'agent';
}

/**
 * Props of {@link AvatarStack}.
 */
export interface AvatarStackProps {
     /** People to show. */
     people: AvatarStackPerson[];
     /** Avatars shown before collapsing the rest into "+N". */
     max?: number;
     /** Avatar size. */
     size?: 'sm' | 'md' | 'lg';
     /** Extra classes. */
     className?: string;
}

/**
 * Overlapping avatars (6px overlap, 2px ring in the card colour); more than `max` collapse into "+N".
 */
export function AvatarStack({ people, max = 3, size = 'md', className }: AvatarStackProps) {
     const visible = people.slice(0, max);
     const rest = people.length - visible.length;

     return (
          <span className={cn('inline-flex items-center [&>*+*]:-ml-1.5', className)}>
               {visible.map((person) => (
                    <Avatar key={person.id} name={person.name} src={person.src} kind={person.kind} size={size} />
               ))}
               {rest > 0 && (
                    <span className={cn(avatarVariants({ size }), 'text-fg-muted')} aria-label={`i ${rest} więcej`}>
                         +{rest}
                    </span>
               )}
          </span>
     );
}
