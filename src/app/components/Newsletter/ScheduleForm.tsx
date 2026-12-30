'use client';

import { Field, Input } from '@/components/ui';

/** When the issue goes out. */
export type ScheduleMode = 'now' | 'later';

/** Props of {@link ScheduleForm}. */
export interface ScheduleFormProps {
     mode: ScheduleMode;
     /** Date and hour in Polish time, as a `datetime-local` field holds it. */
     value: string;
     /** Why the issue cannot be planned for that hour. */
     problem: string | null;
     /** Who gets the issue and when; null while there is a problem or the numbers load. */
     summary: string | null;
     onMode: (mode: ScheduleMode) => void;
     onValue: (value: string) => void;
}

/** The two choices of the window. */
const MODES: Array<{ value: ScheduleMode; label: string; hint: string }> = [
     { value: 'later', label: 'W terminie', hint: 'Wyjdzie o wybranej godzinie. Do tego czasu można to cofnąć.' },
     { value: 'now', label: 'Teraz', hint: 'Wyjdzie od razu po potwierdzeniu.' },
];

/**
 * Body of the planning window, without data loading: "now" or a date and hour
 * in Polish time, and under it the number of people and the hour, so the
 * sender confirms exactly what will happen.
 *
 * @param props - {@link ScheduleFormProps}.
 */
export function ScheduleForm({ mode, value, problem, summary, onMode, onValue }: ScheduleFormProps) {
     return (
          <div className="flex flex-col gap-4">
               <fieldset className="flex flex-col gap-2">
                    <legend className="mb-2 text-caption font-medium text-fg-muted">Kiedy wysłać</legend>
                    {MODES.map((m) => (
                         <label key={m.value} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-bg-raised px-3 py-2.5 has-[:checked]:border-border-control has-[:checked]:bg-bg-active">
                              <input type="radio" name="nl-schedule-mode" value={m.value} checked={mode === m.value} onChange={() => onMode(m.value)} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
                              <span className="min-w-0 flex-1">
                                   <span className="block text-body font-medium text-fg">{m.label}</span>
                                   <span className="block text-caption text-fg-muted">{m.hint}</span>
                              </span>
                         </label>
                    ))}
               </fieldset>
               {mode === 'later' && (
                    <Field label="Data i godzina" htmlFor="nl-schedule-at" help="Czas polski, także gdy jesteś za granicą." error={problem ?? undefined}>
                         <Input id="nl-schedule-at" type="datetime-local" value={value} invalid={!!problem} onChange={(e) => onValue(e.target.value)} />
                    </Field>
               )}
               {summary && <p className="text-body text-fg">{summary}</p>}
          </div>
     );
}
