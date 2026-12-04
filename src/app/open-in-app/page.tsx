import { safeAppTarget } from '@/lib/mac-app-link';
import OpenInMacApp from './OpenInMacApp';

export const metadata = { title: 'Nokan' };

/**
 * Hand-off page: launches the macOS app with the wanted link and offers the web version.
 * Public on purpose, so it works in a browser that is not signed in.
 */
export default async function OpenInAppPage({ searchParams }: { searchParams: Promise<{ to?: string | string[] }> }) {
     const { to } = await searchParams;
     return <OpenInMacApp target={safeAppTarget(Array.isArray(to) ? to[0] : to)} />;
}
