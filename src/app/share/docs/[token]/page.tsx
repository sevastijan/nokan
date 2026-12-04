import type { Metadata } from 'next';
import { renderShared, sharedMetadata } from '../_lib/render';

/** Always read the current page: a revoked link must stop working at once. */
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ embed?: string }> };

/**
 * @param props - Route params
 * @returns Title and robots rules of the shared page
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
     return sharedMetadata(await params);
}

/**
 * Public read-only documentation page behind a share link (no sign-in).
 *
 * @param props - Share token and `?embed=1` for the iframe view
 * @returns The page, a password prompt, or 404 for an unknown or revoked link
 */
export default async function SharedDocPage({ params, searchParams }: Props) {
     return renderShared(await params, (await searchParams).embed === '1');
}
