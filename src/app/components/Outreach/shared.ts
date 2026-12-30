/**
 * Small helpers shared by the outreach screens.
 *
 * @module app/components/Outreach/shared
 */

import type { OutreachRole } from '@/app/types/outreachTypes';

/** Polish labels of the roles. */
export const ROLE_LABELS: Record<OutreachRole, string> = {
     admin: 'Admin',
     sender: 'Nadawca',
     viewer: 'Podgląd',
};

/** One sentence per role, shown when choosing it. */
export const ROLE_HELP: Record<OutreachRole, string> = {
     admin: 'Skrzynki, członkowie, ustawienia i wszystko co nadawca',
     sender: 'Kampanie, zapisywanie kontaktów, start i pauza wysyłki',
     viewer: 'Tylko podgląd kampanii i wyników',
};

const RANK: Record<OutreachRole, number> = { viewer: 0, sender: 1, admin: 2 };

/**
 * @param role - Caller's role.
 * @param min - Weakest role needed.
 * @returns Whether the role is enough.
 */
export function can(role: OutreachRole | undefined, min: OutreachRole): boolean {
     return !!role && RANK[role] >= RANK[min];
}

/**
 * Message of a failed RTK Query call, for a toast.
 *
 * @param err - Error from `unwrap()`.
 * @param fallback - Message when the server sent none.
 * @returns Text to show.
 */
export function errorText(err: unknown, fallback = 'Nie udało się zapisać'): string {
     if (err && typeof err === 'object' && 'error' in err && typeof (err as { error: unknown }).error === 'string') return (err as { error: string }).error;
     return fallback;
}

/**
 * Formats an ISO timestamp as a short Polish date and time.
 *
 * @param iso - Timestamp.
 * @returns E.g. "08.12.2026, 11:05".
 */
export function formatDateTime(iso: string | null | undefined): string {
     if (!iso) return '';
     return new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Polish labels of sequence statuses and their badge tones. */
export const SEQUENCE_STATUS: Record<string, { label: string; tone: 'accent' | 'warning' | 'neutral' | 'outline' }> = {
     draft: { label: 'szkic', tone: 'outline' },
     active: { label: 'wysyła', tone: 'accent' },
     paused: { label: 'wstrzymana', tone: 'warning' },
     archived: { label: 'archiwum', tone: 'neutral' },
};

/** Polish labels of sequence kinds. */
export const SEQUENCE_KIND: Record<string, string> = {
     consent_request: 'Prośba o zgodę',
     offer: 'Oferta (tylko po zgodzie)',
};

/** Short labels of sequence kinds, for tables. */
export const SEQUENCE_KIND_SHORT: Record<string, string> = {
     consent_request: 'Prośba o zgodę',
     offer: 'Oferta',
};
