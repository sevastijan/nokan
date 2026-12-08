'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useGetOutreachAccessQuery } from '@/app/store/outreachApi';
import Loader from '@/app/components/Loader';

/**
 * Page frame of the outreach module. Sends people without a role in any space
 * back to the dashboard; the server refuses their calls anyway.
 *
 * @param props.children - Page content.
 */
export default function OutreachLayout({ children }: { children: ReactNode }) {
     const router = useRouter();
     const { data, isLoading, isError } = useGetOutreachAccessQuery();
     const allowed = !!data?.allowed;

     useEffect(() => {
          if (!isLoading && (isError || !allowed)) router.replace('/dashboard');
     }, [allowed, isError, isLoading, router]);

     if (isLoading) return <Loader />;
     if (!allowed) return null;
     return (
          <div className="min-h-screen bg-bg-app">
               <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</div>
          </div>
     );
}
