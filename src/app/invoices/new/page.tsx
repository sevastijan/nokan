'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import { InvoicesWorkspace } from '@/app/components/Invoicing/InvoicesWorkspace';
import Loader from '@/app/components/Loader';
import type { InvoiceKind } from '@/app/types/invoicingTypes';

const KINDS: InvoiceKind[] = ['VAT', 'ZAL', 'ROZ', 'KOR'];

/**
 * Reads the kind (and the corrected invoice) from the query string.
 */
function NewInvoice() {
     const params = useSearchParams();
     const kindParam = params.get('kind') as InvoiceKind | null;
     const kind = kindParam && KINDS.includes(kindParam) ? kindParam : 'VAT';
     return <InvoicesWorkspace creating={{ kind, correctsId: kind === 'KOR' ? params.get('corrects') : null }} />;
}

/** New invoice draft. */
export default function NewInvoicePage() {
     return (
          <InvoicingLayout>
               <Suspense fallback={<Loader />}>
                    <NewInvoice />
               </Suspense>
          </InvoicingLayout>
     );
}
