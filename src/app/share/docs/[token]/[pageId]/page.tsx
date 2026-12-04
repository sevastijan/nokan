import type { Metadata } from 'next';
import { renderShared, sharedMetadata } from '../../_lib/render';

/** Always read the current page: a revoked link must stop working at once. */
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string; pageId: string }>; searchParams: Promise<{ embed?: string }> };

/**
 * @param props - Route params
 * @returns Title and robots rules of the shared subpage
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
     return sharedMetadata(await params);
}

/**
 * Subpage of a shared page, when the owner shared it with its subpages.
 *
 * @param props - Share token, subpage id and `?embed=1`
 * @returns The subpage, a password prompt, or 404
 */
export default async function SharedSubpage({ params, searchParams }: Props) {
     return renderShared(await params, (await searchParams).embed === '1');
}
