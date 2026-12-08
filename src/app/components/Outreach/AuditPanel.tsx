'use client';

import { useGetOutreachAuditLogQuery } from '@/app/store/outreachApi';
import { EmptyState } from '@/components/ui';
import Loader from '@/app/components/Loader';
import { formatDateTime } from './shared';

/** Polish descriptions of audit actions; unknown actions show their code. */
const ACTION_LABELS: Record<string, string> = {
     'workspace.created': 'Utworzono przestrzeń',
     'workspace.updated': 'Zmieniono ustawienia',
     'member.added': 'Dodano członka',
     'member.role_changed': 'Zmieniono rolę',
     'member.removed': 'Usunięto członka',
     'mailbox.connected': 'Podpięto skrzynkę',
     'mailbox.updated': 'Zmieniono skrzynkę',
     'mailbox.removed': 'Odpięto skrzynkę',
     'sequence.started': 'Uruchomiono sekwencję',
     'sequence.paused': 'Wstrzymano sekwencję',
     'sequence.archived': 'Zarchiwizowano sekwencję',
     'sequence.auto_paused': 'Automatycznie wstrzymano sekwencję',
     'enrollment.added': 'Dodano odbiorców',
     'enrollment.removed': 'Usunięto odbiorcę',
     'contact.consent': 'Zmieniono zgodę kontaktu',
     'contact.unsubscribed': 'Odbiorca wypisał się',
     'suppression.added': 'Dodano do listy blokad',
     'suppression.removed': 'Usunięto z listy blokad',
};

/**
 * Formats the details of an entry as "key: value" pairs.
 *
 * @param details - Entry details.
 * @returns One line of text.
 */
function describe(details: Record<string, unknown>): string {
     return Object.entries(details)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
          .join(' · ');
}

/**
 * Who changed what in a space, newest first (last 200 entries).
 *
 * @param props.workspaceId - Space.
 */
export default function AuditPanel({ workspaceId }: { workspaceId: string }) {
     const { data: entries = [], isLoading } = useGetOutreachAuditLogQuery(workspaceId);
     if (isLoading) return <Loader />;
     if (entries.length === 0) return <EmptyState title="Brak zmian" />;
     return (
          <ul className="divide-y divide-border rounded-lg border border-border bg-bg-raised">
               {entries.map((e) => (
                    <li key={e.id} className="grid gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                         <span className="text-small tabular-nums text-fg-muted">{formatDateTime(e.created_at)}</span>
                         <div className="min-w-0">
                              <p className="text-body text-fg">
                                   {ACTION_LABELS[e.action] ?? e.action}
                                   <span className="text-fg-muted"> · {e.user?.name || e.user?.email || 'system'}</span>
                              </p>
                              {Object.keys(e.details).length > 0 && <p className="truncate text-small text-fg-subtle">{describe(e.details)}</p>}
                         </div>
                    </li>
               ))}
          </ul>
     );
}
