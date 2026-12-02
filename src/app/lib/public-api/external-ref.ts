/**
 * External reference of a ticket created through the public API.
 *
 * A sender (e.g. FrostBase) passes the id the ticket has on its side. The pair
 * (external_source, external_id) is unique per board, which makes ticket intake
 * idempotent: a retried request returns the ticket created the first time.
 *
 * @module app/lib/public-api/external-ref
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/** Ticket identity in the system that sent it. */
export interface ExternalRef {
    source: string;
    id: string;
}

/** Result of {@link parseExternalRef}. */
export type ExternalRefResult =
    | { ok: true; ref: ExternalRef | null }
    | { ok: false; error: string };

/** Lowercase slug: letters, digits, dash, underscore; 1-50 chars. */
const SOURCE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,49}$/;

/** Printable ASCII without spaces; 1-200 chars. */
const ID_PATTERN = /^[\x21-\x7e]{1,200}$/;

/** Postgres error code for a unique constraint violation. */
export const UNIQUE_VIOLATION = '23505';

/**
 * Validates the optional `external_source` / `external_id` pair of a request.
 * Both fields must be given together or not at all.
 *
 * @param source - Raw `external_source` value
 * @param id - Raw `external_id` value
 * @returns The reference, `null` when absent, or a validation error
 */
export function parseExternalRef(source: unknown, id: unknown): ExternalRefResult {
    const hasSource = source !== undefined && source !== null && source !== '';
    const hasId = id !== undefined && id !== null && id !== '';

    if (!hasSource && !hasId) {
        return { ok: true, ref: null };
    }
    if (hasSource !== hasId) {
        return { ok: false, error: 'external_source and external_id must be provided together' };
    }
    if (typeof source !== 'string' || !SOURCE_PATTERN.test(source)) {
        return { ok: false, error: 'external_source must be a lowercase slug (a-z, 0-9, - or _), max 50 chars' };
    }
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        return { ok: false, error: 'external_id must be 1-200 printable characters without spaces' };
    }
    return { ok: true, ref: { source, id } };
}

/**
 * Finds a ticket on a board by its external reference.
 *
 * @param supabase - Supabase client (service role)
 * @param boardId - Board the API token belongs to
 * @param ref - External reference
 * @returns Ticket id, or `null` when none exists
 */
export async function findTicketIdByExternalRef(
    supabase: Pick<SupabaseClient, 'from'>,
    boardId: string,
    ref: ExternalRef
): Promise<string | null> {
    const { data } = await supabase
        .from('tasks')
        .select('id')
        .eq('board_id', boardId)
        .eq('external_source', ref.source)
        .eq('external_id', ref.id)
        .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
}
