'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useGetInvoicingAccessQuery } from '@/app/store/invoicingApi';
import Loader from '@/app/components/Loader';

/**
 * Page frame of the invoicing module. Sends everyone outside the allowed
 * account back to the dashboard; the server answers their calls with 404 anyway.
 *
 * @param props.children - Page content.
 */
export default function InvoicingLayout({ children }: { children: ReactNode }) {
     const router = useRouter();
     const { data, isLoading, isError } = useGetInvoicingAccessQuery();
     const allowed = !!data?.allowed;

     useEffect(() => {
          if (!isLoading && (isError || !allowed)) router.replace('/dashboard');
     }, [allowed, isError, isLoading, router]);

     if (isLoading) return <Loader />;
     if (!allowed) return null;
     return (
          <div className="min-h-screen bg-bg-app">
               <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-6 sm:px-6">{children}</div>
          </div>
     );
}
