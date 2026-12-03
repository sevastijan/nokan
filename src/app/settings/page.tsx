'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, UserCog, Users } from 'lucide-react';
import { useGetCurrentUserQuery } from '@/app/store/apiSlice';
import SlackAppSettings from '@/app/components/Settings/SlackAppSettings';
import MacAppDownload from '@/app/components/Settings/MacAppDownload';
import Loader from '@/app/components/Loader';

/**
 * Settings hub (owner only): links to people and teams, the macOS app download, then the Slack integration.
 * Admin pages that used to sit in the sidebar (Użytkownicy, Zespoły, Slack) live here now.
 */
export default function SettingsPage() {
     const { t } = useTranslation();
     const router = useRouter();
     const { data: session, status } = useSession();
     const { data: currentUser, isLoading } = useGetCurrentUserQuery(session!, { skip: status !== 'authenticated' });

     useEffect(() => {
          if (!isLoading && currentUser?.role !== 'OWNER') router.replace('/dashboard');
     }, [currentUser, isLoading, router]);

     if (isLoading || status === 'loading') return <Loader />;
     if (currentUser?.role !== 'OWNER') return null;

     const links = [
          { href: '/users', label: t('nav.users'), description: t('users.manageUsersDesc'), icon: UserCog },
          { href: '/team-management', label: t('nav.teams'), description: t('teams.manageTeamsDesc'), icon: Users },
     ];

     return (
          <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-4 py-6 md:px-6">
               <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border bg-bg-raised">
                    {links.map(({ href, label, description, icon: Icon }) => (
                         <li key={href}>
                              <Link href={href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                                   <Icon className="size-4 text-fg-subtle" strokeWidth={1.75} />
                                   <span className="min-w-0 flex-1">
                                        <span className="block text-body font-medium text-fg">{label}</span>
                                        <span className="block truncate text-small text-fg-muted">{description}</span>
                                   </span>
                                   <ChevronRight className="size-4 text-fg-subtle" strokeWidth={1.75} />
                              </Link>
                         </li>
                    ))}
               </ul>
               <MacAppDownload />
               <SlackAppSettings />
          </div>
     );
}
