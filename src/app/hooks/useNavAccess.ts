'use client';

import { useSession } from 'next-auth/react';
import { useGetUserRoleQuery } from '@/app/store/apiSlice';
import { useGetInvoicingAccessQuery } from '@/app/store/invoicingApi';
import { useGetOutreachAccessQuery } from '@/app/store/outreachApi';
import type { NavAccess } from '@/lib/navigation';

/**
 * Tells which parts of Nokan the signed-in person may open.
 *
 * @returns Access flags; false until known.
 */
export function useNavAccess(): NavAccess {
     const { data: session } = useSession();
     const email = session?.user?.email ?? '';
     const { data: role } = useGetUserRoleQuery(email, { skip: !email });
     const { data: mailingAccess } = useGetOutreachAccessQuery(undefined, { skip: !email });
     const { data: invoicing } = useGetInvoicingAccessQuery(undefined, { skip: !email });
     return { isOwner: role === 'OWNER', mailing: !!mailingAccess?.allowed, invoicing: !!invoicing?.allowed };
}
