'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useGetCurrentUserQuery } from '@/app/store/apiSlice';
import SlackAppSettings from '@/app/components/Settings/SlackAppSettings';
import MacAppDownload from '@/app/components/Settings/MacAppDownload';
import Loader from '@/app/components/Loader';

/**
 * Settings hub (owner only): the macOS app download and the Slack integration.
 */
export default function SettingsPage() {
     const router = useRouter();
     const { data: session, status } = useSession();
     const { data: currentUser, isLoading } = useGetCurrentUserQuery(session!, { skip: status !== 'authenticated' });

     useEffect(() => {
          if (!isLoading && currentUser?.role !== 'OWNER') router.replace('/dashboard');
     }, [currentUser, isLoading, router]);

     if (isLoading || status === 'loading') return <Loader />;
     if (currentUser?.role !== 'OWNER') return null;

     return (
          <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-4 py-6 md:px-6">
               <MacAppDownload />
               <SlackAppSettings />
          </div>
     );
}
