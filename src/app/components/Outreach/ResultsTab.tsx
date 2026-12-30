'use client';

import { Pause, Play, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, EmptyState, IconButton } from '@/components/ui';
import { useGetOutreachEnrollmentsQuery, useUpdateOutreachEnrollmentMutation } from '@/app/store/outreachApi';
import type { OutreachSequence } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { CONSENT_LABELS } from './RecipientDialogs';
import { personName } from './recipientFields';
import { errorText, formatDateTime } from './shared';

/** Polish labels and tones of enrollment statuses. */
const ENROLLMENT_STATUS: Record<string, { label: string; tone: 'accent' | 'warning' | 'neutral' | 'danger' | 'info' | 'outline' }> = {
     active: { label: 'w kolejce', tone: 'accent' },
     paused: { label: 'wstrzymany', tone: 'warning' },
     replied: { label: 'odpisał', tone: 'info' },
     bounced: { label: 'odbicie', tone: 'danger' },
     unsubscribed: { label: 'wypisany', tone: 'neutral' },
     finished: { label: 'zakończył', tone: 'outline' },
     failed: { label: 'błąd', tone: 'danger' },
};

/**
 * Results tab of a campaign: every recipient with its sending status, the
 * number of mails sent, the next send time and the last error. Senders can
 * pause and resume one recipient.
 *
 * @param props.sequence - Campaign.
 * @param props.editable - Whether the caller is a sender or admin and the campaign is not archived.
 */
export default function ResultsTab({ sequence, editable }: { sequence: OutreachSequence; editable: boolean }) {
     const { data: rows = [], isLoading } = useGetOutreachEnrollmentsQuery(sequence.id);
     const [update] = useUpdateOutreachEnrollmentMutation();

     /** @param id - Enrollment. @param status - New status. @param ok - Toast on success. */
     const setStatus = async (id: string, status: 'active' | 'paused', ok: string) => {
          try {
               await update({ id, sequenceId: sequence.id, data: { status } }).unwrap();
               toast.success(ok);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     if (isLoading) return <div className="p-6"><Loader /></div>;
     if (rows.length === 0) return <EmptyState icon={<Send />} title="Brak wyników" description="Wyniki pojawią się, gdy kampania będzie miała odbiorców." className="py-10" />;

     return (
          <section className="rounded-lg border border-border bg-bg-raised">
               <h2 className="border-b border-border px-4 py-3 text-body font-medium text-fg">Stan wysyłki ({rows.length})</h2>
               <ul className="divide-y divide-border">
                    {rows.map((r) => {
                         const status = ENROLLMENT_STATUS[r.status] ?? { label: r.status, tone: 'neutral' as const };
                         return (
                              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                   <div className="min-w-0 flex-1">
                                        <p className="truncate text-body text-fg">
                                             {r.contact.company.name}
                                             {personName(r) && <span className="text-fg-muted"> · {personName(r)}</span>}
                                        </p>
                                        <p className="truncate text-caption text-fg-muted">
                                             {r.contact.email} · zgoda: {CONSENT_LABELS[r.contact.consent_status]} · wysłane: {r.sent_count}
                                             {r.next_send_at ? ` · następny: ${formatDateTime(r.next_send_at)}` : ''}
                                        </p>
                                        {r.last_error && <p className="text-caption text-danger">{r.last_error}</p>}
                                   </div>
                                   <Badge tone={status.tone}>{status.label}</Badge>
                                   {editable && r.status === 'active' && <IconButton size="sm" aria-label={`Wstrzymaj ${r.contact.company.name}`} icon={<Pause />} onClick={() => setStatus(r.id, 'paused', 'Wstrzymano')} />}
                                   {editable && r.status === 'paused' && <IconButton size="sm" aria-label={`Wznów ${r.contact.company.name}`} icon={<Play />} onClick={() => setStatus(r.id, 'active', 'Wznowiono')} />}
                              </li>
                         );
                    })}
               </ul>
          </section>
     );
}
