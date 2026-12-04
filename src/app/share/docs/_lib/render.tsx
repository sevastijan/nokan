import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getDb } from '@/server/db/client';
import { recordShareView, resolveShare, unlockCookieName } from '@/server/services/wikiShare';
import SharedDocView from '@/app/components/Docs/SharedDocView';
import SharePasswordForm from './SharePasswordForm';

/** Route params of shared pages. */
export interface ShareParams {
     token: string;
     pageId?: string;
}

/**
 * Resolves a link for the current visitor.
 *
 * @param params - Token and optional subpage
 * @returns Resolution
 */
async function resolveFor(params: ShareParams) {
     const cookie = (await cookies()).get(unlockCookieName(params.token))?.value;
     return resolveShare(getDb(), params.token, { pageId: params.pageId, cookie });
}

/**
 * Metadata of a shared page: its title, and noindex unless the owner allowed indexing.
 *
 * @param params - Token and optional subpage
 * @returns Page metadata
 */
export async function sharedMetadata(params: ShareParams): Promise<Metadata> {
     const res = await resolveFor(params);
     const noindex = { robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
     if (res.status === 'ok') return { title: res.page.title, ...(res.allowIndexing ? { referrer: 'no-referrer' as const } : noindex) };
     return { title: res.status === 'password' ? res.title : 'Nokan', ...noindex };
}

/** Plain message page (expired link, embedding off). */
function Message({ title, text }: { title: string; text: string }) {
     return (
          <div className="min-h-screen bg-bg-app flex items-center justify-center p-6">
               <div className="max-w-md text-center">
                    <h1 className="text-lg font-semibold text-fg">{title}</h1>
                    <p className="mt-2 text-sm text-fg-muted">{text}</p>
               </div>
          </div>
     );
}

/**
 * Renders a shared page (or its subpage) for a visitor without an account.
 *
 * @param params - Token and optional subpage
 * @param embed - Compact view for an iframe (`?embed=1`)
 * @returns Page, password form or message; 404 for unknown or revoked links
 */
export async function renderShared(params: ShareParams, embed: boolean) {
     const res = await resolveFor(params);
     if (res.status === 'not_found') notFound();
     if (res.status === 'expired') return <Message title="Link wygasł" text="Ten link do strony nie jest już aktywny. Poproś osobę, która go udostępniła, o nowy." />;
     if (res.status === 'password') return <SharePasswordForm token={params.token} title={res.title} />;

     const framed = (await headers()).get('sec-fetch-dest') === 'iframe';
     if ((framed || embed) && !res.allowEmbed) return <Message title="Osadzanie wyłączone" text="Właściciel tej strony nie pozwolił na wyświetlanie jej na innych stronach." />;

     await recordShareView(getDb(), params.token);
     return <SharedDocView token={params.token} root={{ id: res.root.id, title: res.root.title, icon: res.root.icon, parent_id: null }} page={res.page} tree={res.tree} embed={embed} />;
}
