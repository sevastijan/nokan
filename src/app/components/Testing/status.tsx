import { Ban, Check, Circle, X } from 'lucide-react';
import type { TestCounts, TestStatus } from '@/app/types/testingTypes';
import { cn } from '@/lib/utils';

/** Names of the results as people say them. */
export const STATUS_LABEL: Record<TestStatus, string> = { todo: 'Do sprawdzenia', passed: 'Działa', failed: 'Nie działa', blocked: 'Nie da się sprawdzić' };

const ICON = { todo: Circle, passed: Check, failed: X, blocked: Ban } as const;
const COLOR: Record<TestStatus, string> = { todo: 'text-fg-subtle', passed: 'text-fg-muted', failed: 'text-danger', blocked: 'text-warning' };

/** Icon of a result; the name is read by screen readers. */
export function StatusIcon({ status, className }: { status: TestStatus; className?: string }) {
     const Icon = ICON[status];
     return <Icon role="img" aria-label={STATUS_LABEL[status]} className={cn('size-4 shrink-0', COLOR[status], className)} />;
}

/** Progress of a run as a bar with its numbers. */
export function RunProgress({ counts }: { counts: TestCounts }) {
     const done = counts.total - counts.todo;
     return (
          <div className="flex flex-col gap-1.5">
               <div role="progressbar" aria-label="Postęp testu" aria-valuemin={0} aria-valuemax={counts.total} aria-valuenow={done} className="h-2 overflow-hidden rounded-full bg-bg-active">
                    <div className="h-full rounded-full bg-fg transition-[width]" style={{ width: `${counts.total ? (done / counts.total) * 100 : 0}%` }} />
               </div>
               <p className="text-small text-fg-muted tabular-nums">
                    Sprawdzone {done} z {counts.total}
               </p>
          </div>
     );
}
