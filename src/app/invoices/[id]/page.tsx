'use client';

import { use } from 'react';
import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import { InvoicesWorkspace } from '@/app/components/Invoicing/InvoicesWorkspace';

/** One invoice: a draft opens in the form, an issued one read-only. */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
     const { id } = use(params);
     return (
          <InvoicingLayout>
               <InvoicesWorkspace invoiceId={id} />
          </InvoicingLayout>
     );
}
