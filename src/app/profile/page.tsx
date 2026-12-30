'use client';

import { signOut } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import Loader from '@/app/components/Loader';
import { AppearanceSection } from '@/app/components/Profile/AppearanceSection';
import { IdentitySection } from '@/app/components/Profile/IdentitySection';
import { NotificationSections } from '@/app/components/Profile/NotificationSections';
import MacAppDownload from '@/app/components/Settings/MacAppDownload';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { useMacApp } from '@/app/hooks/useMacApp';
import { Button } from '@/components/ui';

/** Profile: who I am, how Nokan looks and when it notifies me. */
export default function ProfilePage() {
     const { t } = useTranslation();
     const { isMac } = useMacApp();
     const { loading } = useCurrentUser();

     if (loading) return <Loader text={t('profile.loadingProfile')} />;

     return (
          <div className="flex w-full max-w-[640px] flex-col gap-9 px-4 pt-2 pb-10 md:px-6">
               <IdentitySection />
               <AppearanceSection />
               <NotificationSections />
               {/* Native macOS client, for everyone on a Mac (Settings are for owners only) */}
               {isMac && <MacAppDownload />}
               <Button className="self-start max-md:h-11" onClick={() => signOut({ callbackUrl: '/', redirect: true })}>
                    {t('nav.signOut')}
               </Button>
          </div>
     );
}
