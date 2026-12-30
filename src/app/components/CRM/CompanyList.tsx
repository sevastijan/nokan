'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Loader from '@/app/components/Loader';
import { useGetCrmCompaniesQuery } from '@/app/store/apiSlice';
import { Button, EmptyState, Input } from '@/components/ui';
import { plural } from '@/lib/plural';
import CompanyForm from './CompanyForm';

/** Companies of the CRM with search and adding one. */
export default function CompanyList() {
     const { t } = useTranslation();
     const { data: companies = [], isLoading } = useGetCrmCompaniesQuery();
     const [search, setSearch] = useState('');
     const [adding, setAdding] = useState(false);

     const found = useMemo(() => {
          const term = search.trim().toLowerCase();
          return companies.filter((c) => [c.name, c.domain, c.industry].some((text) => text?.toLowerCase().includes(term)));
     }, [companies, search]);

     if (isLoading) return <Loader />;

     return (
          <div className="flex max-w-[1040px] flex-col gap-4">
               <div className="flex items-center gap-2">
                    <Input type="search" wrapperClassName="min-w-0 flex-1 md:max-w-80" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Szukaj firmy" placeholder="Nazwa, domena, branża" />
                    <Button variant="primary" className="ml-auto max-md:h-11" onClick={() => setAdding(true)}>
                         {t('crm.newCompany')}
                    </Button>
               </div>
               {found.length === 0 ? (
                    <EmptyState title={companies.length ? 'Nic nie pasuje' : 'Nie ma jeszcze firm'} description={companies.length ? 'Zmień wpisany tekst.' : 'Firmy dodają się same razem z leadami.'} />
               ) : (
                    <ul className="overflow-hidden rounded-xl bg-bg-surface">
                         {found.map((company) => (
                              <li key={company.id} className="border-b border-border last:border-b-0">
                                   <Link href={`/crm/companies/${company.id}`} className="flex min-h-14 items-center gap-4 px-5 py-2 hover:bg-bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fg">
                                        <span className="min-w-0 flex-1">
                                             <span className="block truncate font-medium text-fg">{company.name}</span>
                                             <span className="block truncate text-small text-fg-muted">{[company.domain, company.industry].filter(Boolean).join(', ')}</span>
                                        </span>
                                        <span className="shrink-0 text-right text-small text-fg-muted">
                                             {company.deal_count ?? 0} {plural(company.deal_count ?? 0, 'lead', 'leady', 'leadów')}, {company.contact_count ?? 0} {plural(company.contact_count ?? 0, 'kontakt', 'kontakty', 'kontaktów')}
                                        </span>
                                   </Link>
                              </li>
                         ))}
                    </ul>
               )}
               <CompanyForm isOpen={adding} onClose={() => setAdding(false)} />
          </div>
     );
}
