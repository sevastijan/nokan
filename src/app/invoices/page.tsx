'use client';

import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import InvoiceList from '@/app/components/Invoicing/InvoiceList';

/** Invoicing home: the invoice list. */
export default function InvoicesPage() {
     return (
          <InvoicingLayout>
               <InvoiceList />
          </InvoicingLayout>
     );
}
