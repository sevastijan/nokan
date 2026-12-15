'use client';

import { use } from 'react';
import InvoicingLayout from '@/app/components/Invoicing/InvoicingLayout';
import InvoiceForm from '@/app/components/Invoicing/InvoiceForm';
import InvoiceView from '@/app/components/Invoicing/InvoiceView';
import Loader from '@/app/components/Loader';
import { useGetInvoiceQuery } from '@/app/store/invoicingApi';
import { errorText } from '@/app/components/Invoicing/shared';

/**
 * A draft opens in the form, an issued invoice in the read-only view.
 *
 * @param props.id - Invoice id.
 */
function InvoiceScreen({ id }: { id: string }) {
     const { data, isLoading, error } = useGetInvoiceQuery(id);
     if (isLoading) return <Loader />;
     if (!data) return <p className="text-small text-danger">{errorText(error, 'Nie ma takiej faktury')}</p>;
     return data.status === 'draft' ? <InvoiceForm kind={data.kind} draft={data} /> : <InvoiceView invoice={data} />;
}

/** One invoice. */
export default function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
     const { id } = use(params);
     return (
          <InvoicingLayout>
               <InvoiceScreen id={id} />
          </InvoicingLayout>
     );
}
