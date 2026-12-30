'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import { GrowingTextarea } from '@/components/ui';
import type { AgentAutonomy, AgentBrief, AgentTrack } from '@/app/types/globalTypes';
import { cn } from '@/lib/utils';
import { PROP_TRIGGER, PropRow } from './PropertyRow';

/** Who does the task, in the order of increasing human involvement. */
const AUTONOMY_OPTIONS: { value: AgentAutonomy; label: string }[] = [
     { value: 'auto', label: 'Agent sam' },
     { value: 'approval', label: 'Agent, z akceptacją' },
     { value: 'human', label: 'Człowiek' },
];

const TRACK_OPTIONS: { value: AgentTrack; label: string }[] = [
     { value: 'tech', label: 'Tech' },
     { value: 'marketing', label: 'Marketing' },
     { value: 'sales', label: 'Sprzedaż' },
];

/** Largest estimate accepted, in hours. */
const MAX_HOURS = 999;

/** Text of the card edited in place: no frame, only a quiet background under the pointer. */
const INLINE_TEXT =
     '-mx-2 w-[calc(100%+16px)] rounded-lg px-2 py-1 text-[15px]! leading-[23px] text-fg transition-colors placeholder:text-fg-subtle hover:bg-bg-hover focus:bg-bg-hover focus:outline-none';

/** Props of the agent parts of a card. */
export interface AgentBriefProps {
     /** Current brief values. */
     brief: AgentBrief;
     /** Merges changed fields into the task; saved by autosave. */
     onChange: (changes: Partial<AgentBrief>) => void;
}

/** Props of {@link PropSelect}. */
interface PropSelectProps<T extends string> {
     label: string;
     value: T | null | undefined;
     options: { value: T; label: string }[];
     onChange: (value: T | null) => void;
}

/** Property chosen from a short list, drawn as plain text like the other properties. */
function PropSelect<T extends string>({ label, value, options, onChange }: PropSelectProps<T>) {
     return (
          <PropRow label={label}>
               <select aria-label={label} value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as T | null)} className={cn(PROP_TRIGGER, 'cursor-pointer appearance-none bg-transparent [&>option]:bg-bg-raised [&>option]:text-fg', !value && 'text-fg-subtle')}>
                    <option value="">Brak</option>
                    {options.map((option) => (
                         <option key={option.value} value={option.value}>
                              {option.label}
                         </option>
                    ))}
               </select>
          </PropRow>
     );
}

/** Property rows an agent needs to pick the task up over MCP: who does it, the track, the estimate and the result. */
export function AgentProperties({ brief, onChange }: AgentBriefProps) {
     const handleEstimate = (e: ChangeEvent<HTMLInputElement>) => {
          const hours = e.target.value === '' ? null : Number(e.target.value.replace(',', '.'));
          if (hours === null || (Number.isFinite(hours) && hours > 0 && hours <= MAX_HOURS)) onChange({ estimate_hours: hours });
     };

     return (
          <>
               <PropSelect label="Wykonuje" value={brief.agent_autonomy} options={AUTONOMY_OPTIONS} onChange={(agent_autonomy) => onChange({ agent_autonomy })} />
               <PropSelect label="Ścieżka" value={brief.agent_track} options={TRACK_OPTIONS} onChange={(agent_track) => onChange({ agent_track })} />
               <PropRow label="Szacunek">
                    <span className={cn(PROP_TRIGGER, 'gap-1 focus-within:bg-bg-hover')}>
                         <input
                              type="number"
                              inputMode="decimal"
                              aria-label="Szacunek w godzinach"
                              min={0.5}
                              max={MAX_HOURS}
                              step={0.5}
                              placeholder="Brak"
                              value={brief.estimate_hours ?? ''}
                              onChange={handleEstimate}
                              style={{ width: brief.estimate_hours ? `${String(brief.estimate_hours).length + 0.5}ch` : '5ch' }}
                              className="[appearance:textfield] bg-transparent placeholder:text-fg-subtle focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                         />
                         {!!brief.estimate_hours && <span className="text-fg-muted">h</span>}
                    </span>
               </PropRow>
               <PropRow label="Wynik">
                    <span className="flex w-full min-w-0 items-center gap-1">
                         <input
                              type="url"
                              aria-label="Link do wyniku"
                              placeholder="Wklej link"
                              value={brief.agent_output_url ?? ''}
                              onChange={(e) => onChange({ agent_output_url: e.target.value || null })}
                              className={cn(PROP_TRIGGER, 'mr-0 flex-1 truncate bg-transparent placeholder:text-fg-subtle focus:bg-bg-hover')}
                         />
                         {brief.agent_output_url && (
                              <a href={brief.agent_output_url} target="_blank" rel="noopener noreferrer" aria-label="Otwórz wynik" className="grid size-7 shrink-0 place-items-center rounded-md text-fg-muted hover:bg-bg-hover hover:text-fg">
                                   <ExternalLink className="size-4" strokeWidth={1.75} />
                              </a>
                         )}
                    </span>
               </PropRow>
          </>
     );
}

/** Why the task exists: the goal with its metric, edited in place. */
export function AgentGoal({ brief, onChange }: AgentBriefProps) {
     const id = useId();
     return (
          <section className="flex flex-col gap-1">
               <label htmlFor={id} className="text-heading text-fg">
                    Po co
               </label>
               <GrowingTextarea id={id} className={INLINE_TEXT} placeholder="Cel i liczba, po której poznasz, że się udało" value={brief.agent_goal ?? ''} onChange={(e) => onChange({ agent_goal: e.target.value || null })} />
          </section>
     );
}

/** Repositories, files and links for the agent; folded, because a person rarely needs them. */
export function AgentContext({ brief, onChange }: AgentBriefProps) {
     const id = useId();
     const [open, setOpen] = useState(false);
     return (
          <section className="flex flex-col gap-1">
               <h3>
                    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={id} className="-ml-1 flex cursor-pointer items-center gap-1 rounded-md pr-2 text-heading text-fg focus-visible:outline-2 focus-visible:outline-accent">
                         <ChevronRight aria-hidden className={cn('size-4 text-fg-muted transition-transform duration-200', open && 'rotate-90')} strokeWidth={2} />
                         Kontekst dla agenta
                    </button>
               </h3>
               {open && (
                    <GrowingTextarea id={id} aria-label="Kontekst dla agenta" className={cn(INLINE_TEXT, 'text-body! leading-5')} placeholder="Repozytoria, pliki, linki i dane" value={brief.agent_context ?? ''} onChange={(e) => onChange({ agent_context: e.target.value || null })} />
               )}
          </section>
     );
}
