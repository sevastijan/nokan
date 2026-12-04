import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { getSharedPage } from '@/server/services/wikiShare';
import SharedDocView from '@/app/components/Docs/SharedDocView';

/** Always read the current page: a revoked link must stop working at once. */
export const dynamic = 'force-dynamic';

/** Shared pages stay out of search engines and do not leak the link onward. */
export const metadata: Metadata = {
     robots: { index: false, follow: false },
     referrer: 'no-referrer',
};

/**
 * Public read-only documentation page behind a share link (no sign-in).
 *
 * @param props - Route params with the share token
 * @returns The page, or 404 for an unknown or revoked link
 */
export default async function SharedDocPage({ params }: { params: Promise<{ token: string }> }) {
     const { token } = await params;
     const page = await getSharedPage(getDb(), token);
     if (!page) notFound();
     return <SharedDocView page={page} />;
}
