'use client';

import { useId, type ChangeEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { Field, Input, SegmentedControl, Select, Textarea } from '@/components/ui';
import type { AgentAutonomy, AgentBrief, AgentTrack } from '@/app/types/globalTypes';

/** Autonomy options in the order of increasing human involvement. */
const AUTONOMY_OPTIONS: { value: AgentAutonomy; label: string }[] = [
     { value: 'auto', label: 'Agent' },
     { value: 'approval', label: 'Akceptacja' },
     { value: 'human', label: 'Człowiek' },
];

const AUTONOMY_HELP: Record<AgentAutonomy, string> = {
     auto: 'Agent wykonuje i zamyka zadanie sam.',
     approval: 'Agent przygotowuje wynik, człowiek akceptuje.',
     human: 'Tylko człowiek. Agent może komentować.',
};

const TRACK_OPTIONS: { value: AgentTrack; label: string }[] = [
     { value: 'tech', label: 'Tech' },
     { value: 'marketing', label: 'Marketing' },
     { value: 'sales', label: 'Sprzedaż' },
];

/** Text areas grow with their content up to a limit instead of scrolling inside a few lines. */
const GROWING_TEXTAREA = 'field-sizing-content max-h-64 min-h-[4.5rem] resize-none';

/** Sentinel for "no autonomy chosen" in the segmented control. */
const NONE = 'none';

export interface AgentBriefSectionProps {
     /** Current brief values. */
     brief: AgentBrief;
     /** Merges changed fields into the task; saved by autosave. */
     onChange: (changes: Partial<AgentBrief>) => void;
}

/**
 * "Zlecenie dla agenta": the brief an agent needs to pick the task up over MCP
 * (autonomy, track, goal with a metric, context, estimate and the link to the result).
 *
 * @param props - {@link AgentBriefSectionProps}.
 * @returns The agent brief section of the task view's right panel.
 */
const AgentBriefSection = ({ brief, onChange }: AgentBriefSectionProps) => {
     const id = useId();
     const autonomy = brief.agent_autonomy ?? null;

     const text = (key: 'agent_goal' | 'agent_context' | 'agent_output_url') => ({
          value: brief[key] ?? '',
          onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ [key]: e.target.value || null }),
     });

     const handleEstimate = (e: ChangeEvent<HTMLInputElement>) => {
          const value = e.target.value.replace(',', '.');
          const hours = value === '' ? null : Number(value);
          if (hours === null || (Number.isFinite(hours) && hours > 0 && hours <= 999)) onChange({ estimate_hours: hours });
     };

     return (
          <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3 border-t border-border-subtle pt-5">
               <h3 id={`${id}-heading`} className="text-caption font-medium tracking-wide text-fg-subtle uppercase">
                    Zlecenie dla agenta
               </h3>

               <Field label="Kto wykonuje" help={autonomy ? AUTONOMY_HELP[autonomy] : 'Nie ustawiono: zadanie nie trafi do agenta.'}>
                    <SegmentedControl<AgentAutonomy | typeof NONE>
                         aria-label="Kto wykonuje"
                         className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
                         options={AUTONOMY_OPTIONS}
                         value={autonomy ?? NONE}
                         onChange={(value) => onChange({ agent_autonomy: value === NONE || value === autonomy ? null : (value as AgentAutonomy) })}
                    />
               </Field>

               <div className="grid grid-cols-2 gap-3">
                    <Field label="Ścieżka" htmlFor={`${id}-track`}>
                         <Select
                              id={`${id}-track`}
                              size="sm"
                              value={brief.agent_track ?? ''}
                              onChange={(e) => onChange({ agent_track: (e.target.value || null) as AgentTrack | null })}
                         >
                              <option value="">Brak</option>
                              {TRACK_OPTIONS.map((o) => (
                                   <option key={o.value} value={o.value}>
                                        {o.label}
                                   </option>
                              ))}
                         </Select>
                    </Field>
                    <Field label="Szacunek (h)" htmlFor={`${id}-estimate`}>
                         <Input
                              id={`${id}-estimate`}
                              size="sm"
                              type="number"
                              inputMode="decimal"
                              min={0.5}
                              max={999}
                              step={0.5}
                              className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                              placeholder="np. 2"
                              value={brief.estimate_hours ?? ''}
                              onChange={handleEstimate}
                         />
                    </Field>
               </div>

               <Field label="Cel i metryka" htmlFor={`${id}-goal`}>
                    <Textarea id={`${id}-goal`} rows={3} className={GROWING_TEXTAREA} placeholder="np. konwersja landingu z 1,2% do 2%" {...text('agent_goal')} />
               </Field>

               <Field label="Kontekst" htmlFor={`${id}-context`} help="Repozytoria, pliki, linki i dane potrzebne agentowi.">
                    <Textarea id={`${id}-context`} rows={5} className={GROWING_TEXTAREA} {...text('agent_context')} />
               </Field>

               <Field label="Wynik" htmlFor={`${id}-output`}>
                    <Input
                         id={`${id}-output`}
                         size="sm"
                         type="url"
                         placeholder="Link do PR, dokumentu lub szkicu"
                         {...text('agent_output_url')}
                         trailing={
                              brief.agent_output_url ? (
                                   <a
                                        href={brief.agent_output_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Otwórz wynik"
                                        className="inline-grid size-6 place-items-center rounded-md text-fg-subtle hover:bg-bg-hover hover:text-fg"
                                   >
                                        <ExternalLink className="size-3.5" strokeWidth={1.75} />
                                   </a>
                              ) : undefined
                         }
                    />
               </Field>
          </section>
     );
};

export default AgentBriefSection;
