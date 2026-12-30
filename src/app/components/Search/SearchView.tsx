'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGetCrmCompaniesQuery, useGetCrmDealsQuery, useGetAllWikiPagesQuery } from '@/app/store/apiSlice';
import { useListInvoicesQuery } from '@/app/store/invoicingApi';
import { BoardAvatar } from '@/app/components/Board/BoardAvatar';
import { useNavAccess } from '@/app/hooks/useNavAccess';
import { useTodayQueue } from '@/app/hooks/useTodayQueue';
import { ListGroup, ListTitle, NavIcon, NotificationBell } from '@/components/layout';
import { dealPath, dealPerson, leadReach } from '@/lib/leads';
import { getNavEntries, type NavId } from '@/lib/navigation';
import { searchEntries, type SearchEntry } from '@/lib/search';
import { taskPath } from '@/lib/task-url';

/** Tabs that already have a place in the phone bar. */
const IN_PHONE_BAR: ReadonlyArray<NavId> = ['dashboard', 'leads', 'boards'];

/** Collects everything the signed-in person may find. */
function useSearchEntries(): SearchEntry[] {
     const { isOwner, invoicing } = useNavAccess();
     const { tasks, boards, boardTitles } = useTodayQueue();
     const { data: deals } = useGetCrmDealsQuery(undefined, { skip: !isOwner });
     const { data: companies } = useGetCrmCompaniesQuery(undefined, { skip: !isOwner });
     const { data: pages } = useGetAllWikiPagesQuery(undefined, { skip: !isOwner });
     const { data: invoices } = useListInvoicesQuery(undefined, { skip: !invoicing });

     return useMemo(
          () => [
               ...(deals ?? []).map((d) => ({ id: `deal-${d.id}`, group: 'Leady', title: dealPerson(d), subtitle: d.title, extra: [leadReach(d).phone, leadReach(d).email, d.company?.name].filter(Boolean).join(' '), href: dealPath(d.id) })),
               ...tasks.map((t) => ({ id: `task-${t.id}`, group: 'Zadania', boardId: t.board_id, title: t.title || 'Bez tytułu', subtitle: [t.key, boardTitles[t.board_id]].filter(Boolean).join(', '), href: taskPath(t.board_id, t.key || t.id) })),
               ...boards.map((b) => ({ id: `board-${b.id}`, group: 'Tablice', boardId: b.id, title: b.title, href: `/board/${b.id}` })),
               ...(pages ?? []).map((p) => ({ id: `page-${p.id}`, group: 'Dokumenty', boardId: p.board_id ?? undefined, title: p.title, subtitle: p.board_id ? boardTitles[p.board_id] : undefined, href: p.board_id ? `/board/${p.board_id}/docs/${p.id}` : `/docs/${p.id}` })),
               ...(companies ?? []).map((c) => ({ id: `company-${c.id}`, group: 'Firmy', title: c.name, subtitle: c.domain ?? undefined, extra: [c.phone, c.email, c.nip].filter(Boolean).join(' '), href: `/crm/companies/${c.id}` })),
               ...(invoices ?? []).map((i) => ({ id: `invoice-${i.id}`, group: 'Faktury', title: i.number ?? 'Szkic faktury', subtitle: i.buyer_name, extra: i.buyer_nip ?? '', href: `/invoices/${i.id}` })),
          ],
          [deals, tasks, boards, boardTitles, pages, companies, invoices],
     );
}

/** Row that opens a page. */
function LinkRow({ title, subtitle, icon, onOpen }: { title: string; subtitle?: string; icon?: React.ReactNode; onOpen: () => void }) {
     return (
          <button type="button" onClick={onOpen} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[18px] px-4 py-2 text-left text-fg hover:bg-bg-hover focus-visible:-outline-offset-2 md:rounded-xl">
               {icon}
               <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium max-md:text-[16px]">{title}</span>
                    {subtitle && <span className="truncate text-small text-fg-muted">{subtitle}</span>}
               </span>
               <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-muted" strokeWidth={1.75} />
          </button>
     );
}

/** "Szukaj": one field for everything, and on phones the way to the tabs outside the bottom bar. */
export function SearchView() {
     const { t } = useTranslation();
     const router = useRouter();
     const entries = useSearchEntries();
     const access = useNavAccess();
     const [query, setQuery] = useState('');
     const groups = useMemo(() => searchEntries(entries, query), [entries, query]);
     const typed = query.trim().length > 0;
     const tabs = getNavEntries(access).filter((entry) => !IN_PHONE_BAR.includes(entry.id));

     return (
          <div className="mx-auto flex w-full max-w-[720px] flex-col pt-[calc(18px+env(safe-area-inset-top))] pb-[calc(var(--tabbar-space)+16px)] md:pt-10">
               <div className="flex flex-col gap-3 px-5 pb-2 md:px-3">
                    <ListTitle
                         aside={
                              <span className="md:hidden">
                                   <NotificationBell />
                              </span>
                         }
                    >
                         {t('nav.search')}
                    </ListTitle>
                    <input
                         type="search"
                         autoFocus={typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches}
                         value={query}
                         onChange={(e) => setQuery(e.target.value)}
                         onKeyDown={(e) => e.key === 'Enter' && groups[0]?.entries[0] && router.push(groups[0].entries[0].href)}
                         aria-label="Szukaj"
                         placeholder="Lead, zadanie, dokument, faktura"
                         className="h-[52px] w-full rounded-full border border-transparent bg-bg-surface px-5 text-[17px] text-fg placeholder:text-fg-muted focus:border-fg focus:outline-none"
                    />
               </div>
               <div className="[&_[role=group]>div:last-child]:bg-bg-surface [&_[role=group]>div:last-child]:md:rounded-[18px] [&_[role=group]>div:last-child]:md:p-1">
                    {groups.map((group) => (
                         <ListGroup key={group.title} title={group.title} count={group.total}>
                              {group.entries.map((entry) => (
                                   <LinkRow key={entry.id} title={entry.title} subtitle={entry.subtitle} icon={entry.boardId && <BoardAvatar boardId={entry.boardId} size="md" />} onOpen={() => router.push(entry.href)} />
                              ))}
                         </ListGroup>
                    ))}
                    {typed && groups.length === 0 && <p className="px-5 py-6 text-fg-muted md:px-3">Nic nie pasuje do „{query.trim()}”. Spróbuj krótszego słowa albo numeru karty.</p>}
                    {!typed && (
                         <div className="md:hidden">
                              <ListGroup title="Pozostałe zakładki">
                                   {tabs.map((entry) => (
                                        <LinkRow key={entry.id} title={t(`nav.${entry.id}`)} icon={<NavIcon name={entry.id} width={20} height={20} className="shrink-0 text-fg-muted" />} onOpen={() => router.push(entry.href)} />
                                   ))}
                              </ListGroup>
                              <ListGroup title={t('nav.account')}>
                                   <LinkRow title={t('nav.profile')} subtitle="Powiadomienia, wygląd, wylogowanie" onOpen={() => router.push('/profile')} />
                                   {access.isOwner && <LinkRow title={t('nav.settings')} onOpen={() => router.push('/settings')} />}
                              </ListGroup>
                         </div>
                    )}
               </div>
          </div>
     );
}
