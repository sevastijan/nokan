'use client';

import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import SellerForm from '@/app/components/Invoicing/SellerForm';
import KsefTokenCard from '@/app/components/Invoicing/KsefTokenCard';
import SeriesPanel from '@/app/components/Invoicing/SeriesPanel';
import Loader from '@/app/components/Loader';
import { useGetInvoiceSellerQuery } from '@/app/store/invoicingApi';

/**
 * Invoicing settings: seller, KSeF token, numbering series.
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

/** Settings page of the invoicing module. */
export default function InvoiceSettingsPage() {
     return (
          <InvoicingLayout>
               <div className="flex max-w-[760px] flex-col gap-8 px-4 pb-10 md:px-6">
                    <InvoicingSettings />
               </div>
          </InvoicingLayout>
     );
}
