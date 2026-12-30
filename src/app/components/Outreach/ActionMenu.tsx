'use client';

import { Fragment, type ReactNode } from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { cn } from '@/lib/utils';

/** One entry of an {@link ActionMenu}. */
export interface ActionMenuItem {
     /** Visible label. */
     label: string;
     /** Optional 16px icon. */
     icon?: ReactNode;
     /** Called when the entry is chosen. */
     onSelect: () => void;
     /** Destructive entry, shown in the danger colour. */
     danger?: boolean;
}

/**
 * Dropdown with a few actions behind one trigger.
 *
 * @param props.trigger - One button from the design system (it must forward its ref).
 * @param props.items - Entries of the menu.
 * @param props.align - Edge of the trigger the menu lines up with.
 */
export default function ActionMenu({ trigger, items, align = 'end' }: { trigger: ReactNode; items: ActionMenuItem[]; align?: 'start' | 'end' }) {
     return (
          <Menu as="div" className="relative">
               <MenuButton as={Fragment}>{trigger}</MenuButton>
               <MenuItems anchor={align === 'end' ? 'bottom end' : 'bottom start'} className="z-[60] mt-1 w-52 rounded-lg bg-bg-raised py-1 shadow-overlay focus:outline-none">
                    {items.map((item) => (
                         <MenuItem key={item.label}>
                              {({ focus }) => (
                                   <button type="button" onClick={item.onSelect} className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-body [&_svg]:size-4', focus && 'bg-bg-hover', item.danger ? 'text-danger' : 'text-fg')}>
                                        {item.icon}
                                        {item.label}
                                   </button>
                              )}
                         </MenuItem>
                    ))}
               </MenuItems>
          </Menu>
     );
}
