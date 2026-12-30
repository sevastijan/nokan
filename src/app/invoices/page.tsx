'use client';

import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import { InvoicesWorkspace } from '@/app/components/Invoicing/InvoicesWorkspace';

/** Invoices. */
export default function InvoicesPage() {
     return (
          <InvoicingLayout>
               <InvoicesWorkspace />
          </InvoicingLayout>
     );
}
