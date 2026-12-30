'use client';

import { useState, useEffect, useCallback } from 'react';
import { canPush, subscribeToPush } from '@/lib/push-client';

interface UsePushSubscriptionReturn {
	isSupported: boolean;
	isSubscribed: boolean;
	loading: boolean;
	subscribe: () => Promise<boolean>;
	unsubscribe: () => Promise<boolean>;
}

/**
 * Push state of this browser, with turning it on (asks for the permission) and off.
 *
 * @returns State and actions.
 */
export function usePushSubscription(): UsePushSubscriptionReturn {
	const [isSupported, setIsSupported] = useState(false);
	const [isSubscribed, setIsSubscribed] = useState(false);
	const [loading, setLoading] = useState(true);

	// Check current subscription state on mount
	useEffect(() => {
		const check = async () => {
			if (!canPush()) {
				setIsSupported(false);
				setLoading(false);
				return;
			}

			setIsSupported(true);

			try {
				const registration = await navigator.serviceWorker.ready;
				const sub = await registration.pushManager.getSubscription();
				setIsSubscribed(!!sub);
			} catch {
				setIsSubscribed(false);
			}
			setLoading(false);
		};

		check();
	}, []);

	const subscribe = useCallback(async (): Promise<boolean> => {
		if (!isSupported) return false;
		setLoading(true);

		try {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				setLoading(false);
				return false;
			}

			await subscribeToPush();
			setIsSubscribed(true);
			setLoading(false);
			return true;
		} catch {
			setLoading(false);
			return false;
		}
	}, [isSupported]);

	const unsubscribe = useCallback(async (): Promise<boolean> => {
		if (!isSupported) return false;
		setLoading(true);

		try {
			const registration = await navigator.serviceWorker.ready;
			const sub = await registration.pushManager.getSubscription();

			if (sub) {
				const endpoint = sub.endpoint;
				await sub.unsubscribe();

				await fetch('/api/push/subscribe', {
					method: 'DELETE',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ endpoint }),
				});
			}

			setIsSubscribed(false);
			setLoading(false);
			return true;
		} catch {
			setLoading(false);
			return false;
		}
	}, [isSupported]);

	return { isSupported, isSubscribed, loading, subscribe, unsubscribe };
}
