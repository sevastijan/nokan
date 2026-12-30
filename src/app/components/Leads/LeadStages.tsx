'use client';

import { useMemo } from 'react';
import { DndContext, PointerSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import type { CrmDeal, CrmDealStage } from '@/app/types/crmTypes';
import { OPEN_STAGES, dealPerson, describeNextStep, formatDealValue } from '@/lib/leads';
import { cn } from '@/lib/utils';

/** Props of {@link LeadStages}. */
export interface LeadStagesProps {
     deals: CrmDeal[];
     onOpen: (deal: CrmDeal) => void;
     /** Called when a card is dropped on another stage, "wygrana" or "przegrana". */
     onMove: (deal: CrmDeal, stage: CrmDealStage) => void;
}

/**
 * @param deals - Deals of one column.
 * @returns Their total in złoty, e.g. "20 200 zł"; other currencies are left out.
 */
function columnTotal(deals: CrmDeal[]): string {
     const sum = deals.filter((d) => !d.currency || d.currency === 'PLN').reduce((total, d) => total + (Number(d.value) || 0), 0);
     return sum ? formatDealValue({ value: sum, value_max: 0, currency: 'PLN' }) : '';
}

/** Board of open leads by stage, with places to drop a won or lost one. */
export function LeadStages({ deals, onOpen, onMove }: LeadStagesProps) {
     const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }));
     const byStage = useMemo(() => new Map(OPEN_STAGES.map((s) => [s.id, deals.filter((d) => d.stage === s.id)])), [deals]);
     const month = new Date().toISOString().slice(0, 7);
     const closed = (stage: CrmDealStage) => deals.filter((d) => d.stage === stage && d.updated_at?.startsWith(month));

     const handleDragEnd = ({ active, over }: DragEndEvent) => {
          const deal = deals.find((d) => d.id === active.id);
          if (deal && over && over.id !== deal.stage) onMove(deal, over.id as CrmDealStage);
     };

     return (
          <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={handleDragEnd}>
               <div className="grid min-h-0 flex-1 auto-cols-[minmax(240px,1fr)] grid-flow-col gap-4 overflow-x-auto px-5 pt-5 pb-4 md:px-7">
                    {OPEN_STAGES.map((stage) => {
                         const rows = byStage.get(stage.id) ?? [];
                         return (
                              <StageColumn key={stage.id} id={stage.id} label={stage.label} count={rows.length} total={columnTotal(rows)}>
                                   {rows.map((deal) => (
                                        <StageCard key={deal.id} deal={deal} onOpen={() => onOpen(deal)} />
                                   ))}
                              </StageColumn>
                         );
                    })}
               </div>
               <footer className="grid shrink-0 grid-cols-2 gap-4 border-t border-border px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] md:px-7">
                    <ClosingStrip id="won" label="wygrana" count={closed('won').length} total={columnTotal(closed('won'))} />
                    <ClosingStrip id="lost" label="przegrana" count={closed('lost').length} total="" />
               </footer>
          </DndContext>
     );
}

/** Column of one stage. */
function StageColumn({ id, label, count, total, children }: { id: CrmDealStage; label: string; count: number; total: string; children: React.ReactNode }) {
     const { setNodeRef, isOver } = useDroppable({ id });
     return (
          <section ref={setNodeRef} aria-label={label} className="flex min-h-0 min-w-0 flex-col">
               <header className="mb-3 flex items-baseline justify-between border-t-[3px] border-fg pt-2.5">
                    <h2 className="text-heading text-fg">
                         {label} <span className="font-medium text-fg-muted">{count}</span>
                    </h2>
                    <span className="text-small text-fg-muted tabular-nums">{total}</span>
               </header>
               <div className={cn('flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto rounded-xl [scrollbar-width:none]', isOver && 'outline-2 outline-dashed -outline-offset-2 outline-fg-muted')}>{children}</div>
          </section>
     );
}

/** Lead on the board. */
function StageCard({ deal, onOpen }: { deal: CrmDeal; onOpen: () => void }) {
     const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: deal.id });
     const person = dealPerson(deal);
     return (
          <button
               ref={setNodeRef}
               type="button"
               onClick={onOpen}
               style={{ transform: CSS.Translate.toString(transform) }}
               className={cn('flex shrink-0 cursor-pointer flex-col gap-2 rounded-xl bg-bg-hover px-4 py-3.5 text-left text-fg hover:bg-bg-active', isDragging && 'relative z-20 opacity-90 shadow-drag')}
               {...attributes}
               {...listeners}
          >
               <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{person}</span>
                    {deal.title !== person && <span className="block truncate text-small text-fg-muted">{deal.title}</span>}
               </span>
               <span className="flex justify-between gap-2 text-small">
                    <span className={cn(!deal.next_step_at && 'text-warning')}>{describeNextStep(deal)}</span>
                    <span className="shrink-0 tabular-nums">{formatDealValue(deal)}</span>
               </span>
          </button>
     );
}

/** Place to drop a closed lead, with the month's result. */
function ClosingStrip({ id, label, count, total }: { id: CrmDealStage; label: string; count: number; total: string }) {
     const { setNodeRef, isOver } = useDroppable({ id });
     return (
          <div ref={setNodeRef} className={cn('flex flex-wrap justify-between gap-x-3 rounded-xl border border-dashed border-border-control px-4 py-3', isOver && 'border-solid border-fg bg-bg-hover')}>
               <span className="font-semibold text-fg">
                    <span className="max-md:hidden">Upuść tutaj: </span>
                    <span className="inline-block first-letter:uppercase md:first-letter:lowercase">{label}</span>
               </span>
               <span className="text-fg-muted tabular-nums">{[`${count} w tym miesiącu`, total].filter(Boolean).join(', ')}</span>
          </div>
     );
}
