'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useGetInvoicingAccessQuery } from '@/app/store/invoicingApi';
import Loader from '@/app/components/Loader';

/**
 * Gate of the invoicing module. Sends everyone outside the allowed account back
 * to the dashboard; the server answers their calls with 404 anyway.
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
     return allowed ? children : null;
}
