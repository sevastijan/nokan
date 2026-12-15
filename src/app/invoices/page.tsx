'use client';

import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import SellerForm from '@/app/components/Invoicing/SellerForm';
import KsefTokenCard from '@/app/components/Invoicing/KsefTokenCard';
import SeriesPanel from '@/app/components/Invoicing/SeriesPanel';
import Loader from '@/app/components/Loader';
import { useGetInvoiceSellerQuery } from '@/app/store/invoicingApi';

/**
 * Invoicing settings (F0): seller, KSeF token, numbering series. The invoice
 * list and form come in F2.
 */
function InvoicingSettings() {
     const { data: seller, isLoading } = useGetInvoiceSellerQuery();
     if (isLoading) return <Loader />;
     return (
          <>
               <SellerForm seller={seller ?? null} />
               {seller && <KsefTokenCard seller={seller} />}
               {seller && <SeriesPanel />}
          </>
     );
}

/** Invoicing home. */
export default function InvoicesPage() {
     return (
          <InvoicingLayout>
               <InvoicingSettings />
          </InvoicingLayout>
     );
}
