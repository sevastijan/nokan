'use client';

import { useState } from 'react';
import { ChevronRight, MoreHorizontal } from 'lucide-react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import type { WikiPage } from '@/app/types/wikiTypes';
import { cn } from '@/lib/utils';

/** Indent of one level. */
const INDENT_PX = 18;

/** Props of {@link DocTreeRow}. */
export interface DocTreeRowProps {
     page: WikiPage;
     level?: number;
     activeId?: string;
     /** Pages above the open one; their branches start unfolded. */
     openIds: ReadonlySet<string>;
     onOpen: (page: WikiPage) => void;
     onAddChild: (page: WikiPage) => void;
     onDelete: (page: WikiPage) => void;
}

/** Page on the list with its subpages, which unfold under it. */
export function DocTreeRow({ page, level = 0, ...rest }: DocTreeRowProps) {
     const { activeId, openIds, onOpen, onAddChild, onDelete } = rest;
     const children = page.children ?? [];
     const active = page.id === activeId;
     const [unfolded, setUnfolded] = useState(openIds.has(page.id) || active);

     return (
          <>
               <div data-selected={active || undefined} className={cn('group flex min-h-12 items-center rounded-[18px] pr-1.5 md:min-h-[38px] md:rounded-l-xl md:rounded-r-none', active ? 'bg-bg-hover md:bg-bg-surface' : 'md:hover:bg-bg-chrome-hover')} style={{ paddingLeft: level * INDENT_PX }}>
                    {children.length > 0 ? (
                         <button type="button" aria-expanded={unfolded} aria-label={`${unfolded ? 'Zwiń' : 'Rozwiń'}: ${page.title}`} onClick={() => setUnfolded((v) => !v)} className="grid h-11 w-9 shrink-0 cursor-pointer place-items-center text-fg-muted hover:text-fg md:h-9 md:w-7">
                              <ChevronRight aria-hidden className={cn('size-4 transition-transform', unfolded && 'rotate-90')} />
                         </button>
                    ) : (
                         <span aria-hidden className="w-9 shrink-0 md:w-7" />
                    )}
                    <button type="button" aria-current={active || undefined} onClick={() => onOpen(page)} className="min-w-0 flex-1 cursor-pointer truncate py-2 text-left text-fg max-md:text-[16px]">
                         {page.title}
                    </button>
                    <Menu>
                         <MenuButton aria-label={`Więcej: ${page.title}`} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-bg-hover focus-visible:opacity-100 data-open:opacity-100 md:size-7 md:opacity-0 md:group-hover:opacity-100">
                              <MoreHorizontal aria-hidden className="size-4" />
                         </MenuButton>
                         <MenuItems anchor="bottom end" className="z-50 w-48 rounded-xl border border-border bg-bg-surface p-1.5 shadow-overlay focus:outline-none">
                              <MenuItem>
                                   <button type="button" onClick={() => onAddChild(page)} className="flex min-h-10 w-full cursor-pointer items-center rounded-md px-3 text-left text-fg data-focus:bg-bg-hover">
                                        Dodaj podstronę
                                   </button>
                              </MenuItem>
                              <MenuItem>
                                   <button type="button" onClick={() => onDelete(page)} className="flex min-h-10 w-full cursor-pointer items-center rounded-md px-3 text-left text-danger data-focus:bg-bg-hover">
                                        Usuń
                                   </button>
                              </MenuItem>
                         </MenuItems>
                    </Menu>
               </div>
               {unfolded && children.map((child) => <DocTreeRow key={child.id} page={child} level={level + 1} {...rest} />)}
          </>
     );
}
