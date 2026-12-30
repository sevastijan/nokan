import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, Reply, Send } from 'lucide-react';
import { Badge, Button, buttonVariants } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { OutreachAttentionItem, OutreachSequenceSummary } from '@/app/types/outreachTypes';
import { CAMPAIGN_LIST_STATE, attentionView, campaignListState, type AttentionView } from './campaignList';
import { formatWhen } from './resultsView';
import { SEQUENCE_KIND_SHORT } from './shared';

/** Icon of each kind of matter. */
const ATTENTION_ICON: Record<AttentionView['icon'], { icon: typeof Reply; className: string }> = {
     reply: { icon: Reply, className: 'text-accent' },
     offer: { icon: Send, className: 'text-fg-muted' },
     warning: { icon: AlertTriangle, className: 'text-warning' },
};

/**
 * "Czeka na Ciebie": matters of the space that need a person, each with one
 * button that leads to it. Renders nothing when there is no matter.
 *
 * @param props.workspaceId - Space.
 * @param props.items - Matters from the server.
 * @param props.canCreate - Whether the caller may create a campaign (sender or admin).
 * @param props.onCreateOffer - Opens the new offer campaign dialog.
 */
export function AttentionSection({ workspaceId, items, canCreate, onCreateOffer }: { workspaceId: string; items: OutreachAttentionItem[]; canCreate: boolean; onCreateOffer: () => void }): ReactNode {
     if (items.length === 0) return null;
     return (
          <section aria-labelledby="attention-title" className="flex flex-col gap-3">
               <h2 id="attention-title" className="text-body font-semibold text-fg">Czeka na Ciebie</h2>
               <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {items.map((item) => {
                         const view = attentionView(item, workspaceId);
                         const Icon = ATTENTION_ICON[view.icon];
                         return (
                              <li key={view.id} className="flex items-center gap-3 rounded-lg border border-border bg-bg-raised px-4 py-3">
                                   <Icon.icon aria-hidden className={cn('size-4 shrink-0', Icon.className)} strokeWidth={1.75} />
                                   <p className="min-w-0 flex-1 text-body text-fg">{view.text}</p>
                                   {view.href ? (
                                        <Link href={view.href} className={cn(buttonVariants({ size: 'sm' }))}>{view.label}</Link>
                                   ) : (
                                        canCreate && <Button size="sm" onClick={onCreateOffer}>{view.label}</Button>
                                   )}
                              </li>
                         );
                    })}
               </ul>
          </section>
     );
}

/**
 * Share of recipients already mailed, as a thin bar.
 *
 * @param props.sent - Recipients mailed.
 * @param props.total - All recipients.
 */
function SentBar({ sent, total }: { sent: number; total: number }) {
     return (
          <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-bg-active">
               <span className="block h-full rounded-full bg-accent" style={{ width: `${total ? (sent / total) * 100 : 0}%` }} />
          </span>
     );
}

/**
 * Campaigns of a space: kind, state, how many recipients were mailed, answers,
 * consents and when the next mail goes. Zeros are left blank; on a narrow
 * screen every campaign is a stacked row.
 *
 * @param props.workspaceId - Space.
 * @param props.sequences - Campaigns under the chosen filter.
 * @param props.now - Current time.
 * @param props.timeZone - Zone of the shown times; the browser's when left out.
 */
export function CampaignsTable({ workspaceId, sequences, now, timeZone }: { workspaceId: string; sequences: OutreachSequenceSummary[]; now: Date; timeZone?: string }): ReactNode {
     const head = 'px-4 py-2 font-medium';
     return (
          <table className="w-full text-left text-body">
               <thead className="hidden text-caption text-fg-muted md:table-header-group">
                    <tr className="border-b border-border">
                         <th scope="col" className={head}>Kampania</th>
                         <th scope="col" className={head}>Typ</th>
                         <th scope="col" className={head}>Stan</th>
                         <th scope="col" className={head}>Wysłane</th>
                         <th scope="col" className={cn(head, 'text-right')}>Odpowiedzi</th>
                         <th scope="col" className={cn(head, 'text-right')}>Zgody</th>
                         <th scope="col" className={cn(head, 'text-right')}>Następny mail</th>
                    </tr>
               </thead>
               <tbody className="divide-y divide-border">
                    {sequences.map((s) => {
                         const state = CAMPAIGN_LIST_STATE[campaignListState(s)];
                         const r = s.results;
                         const next = formatWhen(r.next_send_at, now, timeZone);
                         return (
                              <tr key={s.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 hover:bg-bg-hover md:table-row md:p-0">
                                   <th scope="row" className="min-w-0 font-normal md:px-4 md:py-2.5">
                                        <Link href={`/outreach/${workspaceId}/sequences/${s.id}`} className="block truncate font-medium text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-accent">
                                             {s.name}
                                        </Link>
                                   </th>
                                   <td className="order-3 col-span-2 text-small text-fg-muted md:px-4 md:py-2.5 md:text-body">{SEQUENCE_KIND_SHORT[s.kind]}</td>
                                   <td className="order-2 md:px-4 md:py-2.5"><Badge tone={state.tone}>{state.label}</Badge></td>
                                   <td className="order-4 col-span-2 md:w-64 md:px-4 md:py-2.5">
                                        <span className="flex items-center gap-3">
                                             <SentBar sent={r.sent} total={r.total} />
                                             <span className="shrink-0 whitespace-nowrap text-small tabular-nums text-fg-muted">{r.sent} z {r.total}</span>
                                        </span>
                                   </td>
                                   <td className={cn('order-5 text-small tabular-nums text-fg-muted md:px-4 md:py-2.5 md:text-right md:text-body md:text-fg', r.replies === 0 && 'hidden md:table-cell')}>
                                        <span className="md:hidden">Odpowiedzi: </span>
                                        {r.replies > 0 && <span>{r.replies}</span>}
                                   </td>
                                   <td className={cn('order-6 text-small tabular-nums text-fg-muted md:px-4 md:py-2.5 md:text-right md:text-body md:text-fg', r.groups.consent === 0 && 'hidden md:table-cell')}>
                                        <span className="md:hidden">Zgody: </span>
                                        {r.groups.consent > 0 && <span>{r.groups.consent}</span>}
                                   </td>
                                   <td className={cn('order-7 col-span-2 whitespace-nowrap text-small tabular-nums text-fg-muted md:px-4 md:py-2.5 md:text-right', !next && 'hidden md:table-cell')}>
                                        {next && <span className="md:hidden">Następny mail: </span>}
                                        {next}
                                   </td>
                              </tr>
                         );
                    })}
               </tbody>
          </table>
     );
}
