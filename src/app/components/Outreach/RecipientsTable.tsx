import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/utils';
import { fieldLabel, personName, type AnnotatedRecipient, type CampaignField } from './recipientFields';

const HEAD = 'h-9 border-b border-border bg-bg-surface px-3 text-left text-caption font-medium text-fg-muted';
const CELL = 'h-10 border-b border-border-subtle px-3 text-left text-small text-fg-muted';

/**
 * Table of campaign recipients. One row per company; a click selects it.
 * On a phone only the company column is shown, with the e-mail under the name.
 *
 * @param props.rows - Recipients of the current page.
 * @param props.field - Custom field shown in the last column, if the campaign has one.
 * @param props.selectedId - Enrollment id of the selected row.
 * @param props.onSelect - Called with the clicked recipient.
 */
export default function RecipientsTable({ rows, field, selectedId, onSelect }: { rows: AnnotatedRecipient[]; field?: CampaignField; selectedId: string | null; onSelect: (recipient: AnnotatedRecipient) => void }): ReactNode {
     return (
          <table aria-label="Odbiorcy kampanii" className="w-full table-fixed border-separate border-spacing-0 bg-bg-raised">
               <thead>
                    <tr>
                         <th scope="col" className={cn(HEAD, 'md:w-[28%]')}>Firma</th>
                         <th scope="col" className={cn(HEAD, 'hidden md:table-cell md:w-[28%]')}>E-mail</th>
                         <th scope="col" className={cn(HEAD, 'hidden md:table-cell md:w-[16%]')}>Osoba</th>
                         <th scope="col" className={cn(HEAD, 'w-36 md:w-[28%]')}>{field ? fieldLabel(field.name) : 'Pola'}</th>
                    </tr>
               </thead>
               <tbody>
                    {rows.map((recipient) => {
                         const { row, missing, blocked } = recipient;
                         const selected = row.id === selectedId;
                         const tint = selected ? 'bg-bg-active' : 'group-hover:bg-bg-hover';
                         return (
                              <tr key={row.id} className="group cursor-pointer" aria-current={selected ? 'true' : undefined} onClick={() => onSelect(recipient)}>
                                   <th scope="row" className={cn(CELL, tint, 'font-normal')}>
                                        <button type="button" className="block w-full truncate rounded-sm text-left font-medium text-fg focus-visible:outline-2 focus-visible:outline-accent">
                                             {row.contact.company.name}
                                        </button>
                                        <span className="block truncate text-caption md:hidden">{row.contact.email}</span>
                                   </th>
                                   <td className={cn(CELL, tint, 'hidden md:table-cell')}><div className="truncate">{row.contact.email}</div></td>
                                   <td className={cn(CELL, tint, 'hidden md:table-cell')}><div className="truncate">{personName(row)}</div></td>
                                   <td className={cn(CELL, tint)}>
                                        {blocked ? (
                                             <Badge tone="neutral">zablokowany</Badge>
                                        ) : missing.length > 0 ? (
                                             <Badge tone="warning" title={`Brakuje: ${missing.map(fieldLabel).join(', ')}`}>do uzupełnienia</Badge>
                                        ) : (
                                             <div className="truncate">{field ? row.variables[field.name] : ''}</div>
                                        )}
                                   </td>
                              </tr>
                         );
                    })}
               </tbody>
          </table>
     );
}
