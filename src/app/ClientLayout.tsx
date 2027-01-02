'use client';

import { ReactNode, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout';
import Loader from './components/Loader';
import PWASplashScreen from './components/PWASplashScreen';
import { PWASplashProvider } from './context/PWASplashContext';
import { ChatProvider } from './context/ChatContext';
import { useServiceWorker } from './hooks/useServiceWorker';
import { usePWAStandalone } from './hooks/usePWAStandalone';
import { useCurrentUser } from './hooks/useCurrentUser';
import { usePresence } from './hooks/chat/usePresence';
import { useGlobalChatNotification } from './hooks/chat/useGlobalChatNotification';
import { useGlobalNotification } from './hooks/useGlobalNotification';
import { useAutoPushSubscription } from './hooks/useAutoPushSubscription';
import { useTrackNavigation } from '@/lib/nav-history';

interface ClientLayoutProps {
	children: ReactNode;
}

const ClientLayout = ({ children }: ClientLayoutProps) => {
	const { status } = useSession();
	const pathname = usePathname();
	const loggedIn = status === 'authenticated';
	const isLoading = status === 'loading';
	const isStandalone = usePWAStandalone();
	useServiceWorker();
	useTrackNavigation();
	const { currentUser } = useCurrentUser();
	// Outside testers have one screen: no chat, presence or notifications, and no other page
	const isTester = currentUser?.role === 'TESTER';
	const isTesting = pathname === '/testy' || pathname.startsWith('/testy/');
	const memberId = isTester ? null : (currentUser?.id ?? null);
	usePresence(memberId);
	useGlobalChatNotification(memberId);
	useGlobalNotification(memberId);
	useAutoPushSubscription(memberId);
	const router = useRouter();
	useEffect(() => {
		if (isTester && !isTesting) router.replace('/testy');
	}, [isTester, isTesting, router]);

	const isLanding = pathname === '/';

	// On protected routes, show loader while session is resolving.
	// This prevents the flash of dashboard content before auth check completes.
	if (isLoading && !isLanding) {
		return (
			<PWASplashProvider isStandalone={isStandalone}>
				<PWASplashScreen />
				<Loader />
			</PWASplashProvider>
		);
	}

	if (isTester && !isTesting) return <Loader />;
	if (isTesting) return <main className="min-h-dvh">{children}</main>;

	return (
		<PWASplashProvider isStandalone={isStandalone}>
			<ChatProvider>
				<PWASplashScreen />
				<AppShell authenticated={loggedIn}>{children}</AppShell>
			</ChatProvider>
		</PWASplashProvider>
	);
};

export default ClientLayout;
