'use client';

import { useId, useMemo, useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import { Button, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { criteriaProgress, parseCriteria, setCriterionDone } from '@/lib/criteria';

export interface CompletionCriteriaProps {
     /** Raw `definition_of_done` text, one criterion per line. */
     value: string | null | undefined;
     /** Called with the new text; saved by autosave. */
     onChange: (value: string | null) => void;
}

/**
 * "Kryteria ukończenia": checklist parsed from the task's definition of done, with a progress
 * bar. Ticking a criterion rewrites its line as a task-list item, so agents reading the field
 * over MCP see the same state.
 *
 * @param props - {@link CompletionCriteriaProps}.
 * @returns The criteria block of the task view.
 */
const CompletionCriteria = ({ value, onChange }: CompletionCriteriaProps) => {
     const id = useId();
     const criteria = useMemo(() => parseCriteria(value), [value]);
     const [editing, setEditing] = useState(false);
     const [draft, setDraft] = useState('');

     const done = criteria.filter((c) => c.done).length;
     const progress = criteriaProgress(criteria);

     const startEditing = () => {
          setDraft(value ?? '');
          setEditing(true);
     };

     const finishEditing = () => {
          setEditing(false);
          const next = draft.trim();
          if (next !== (value ?? '').trim()) onChange(next || null);
     };

     return (
          <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2">
               <div className="flex items-center gap-3">
                    <h3 id={`${id}-heading`} className="text-small font-medium text-fg-muted">
                         Kryteria ukończenia
                    </h3>
                    {criteria.length > 0 && (
                         <span className="text-caption text-fg-subtle tabular-nums">
                              {done}/{criteria.length}
                         </span>
                    )}
                    <span className="flex-1" />
                    {!editing && (
                         <Button variant="ghost" size="sm" leadingIcon={<Pencil />} onClick={startEditing}>
                              {criteria.length > 0 ? 'Edytuj' : 'Dodaj'}
                         </Button>
                    )}
               </div>

               {criteria.length > 0 && !editing && (
                    <>
                         <div
                              role="progressbar"
                              aria-label="Postęp kryteriów"
                              aria-valuemin={0}
                              aria-valuemax={criteria.length}
                              aria-valuenow={done}
                              className="h-1 overflow-hidden rounded-full bg-bg-active"
                         >
                              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress * 100}%` }} />
                         </div>
                         <ul className="flex flex-col">
                              {criteria.map((c) => (
                                   <li key={c.line}>
                                        <label className="-mx-2 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-bg-hover">
                                             <input
                                                  type="checkbox"
                                                  className="peer sr-only"
                                                  checked={c.done}
                                                  onChange={(e) => onChange(setCriterionDone(value ?? '', c.line, e.target.checked))}
                                             />
                                             <span
                                                  aria-hidden
                                                  className={cn(
                                                       'mt-0.5 inline-grid size-4 shrink-0 place-items-center rounded-sm border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent',
                                                       c.done ? 'border-accent bg-accent text-accent-fg' : 'border-border-control text-transparent',
                                                  )}
                                             >
                                                  <Check className="size-3" strokeWidth={3} />
                                             </span>
                                             <span className={cn('text-body', c.done ? 'text-fg-subtle line-through' : 'text-fg')}>{c.text}</span>
                                        </label>
                                   </li>
                              ))}
                         </ul>
                    </>
               )}

               {criteria.length === 0 && !editing && (
                    <p className="text-small text-fg-subtle">Co musi istnieć, żeby zadanie było skończone. Jedno kryterium w linii.</p>
               )}

               {editing && (
                    <div className="flex flex-col gap-2">
                         <Textarea
                              autoFocus
                              rows={4}
                              value={draft}
                              aria-label="Kryteria ukończenia, jedno w linii"
                              placeholder={'Testy przechodzą\nPR zmergowany\nNotatka dla zespołu'}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                   if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setEditing(false);
                                   }
                                   if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) finishEditing();
                              }}
                         />
                         <div className="flex justify-end gap-2">
                              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                                   Anuluj
                              </Button>
                              <Button size="sm" onClick={finishEditing}>
                                   Gotowe
                              </Button>
                         </div>
                    </div>
               )}
          </section>
     );
};

export default CompletionCriteria;
