'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'next-themes';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { useSubtaskPreference } from '@/app/hooks/useSubtaskPreference';
import { SegmentedControl, SwitchRow } from '@/components/ui';
import { SettingsSection } from './SettingsSection';

/** Theme, language and what the boards show. */
export function AppearanceSection() {
     const { t, i18n } = useTranslation();
     const { theme, setTheme } = useTheme();
     const { currentUser } = useCurrentUser();
     const [showSubtasks, setShowSubtasks] = useSubtaskPreference(currentUser?.id);
     const [mounted, setMounted] = useState(false);

     // The theme is known only in the browser
     useEffect(() => setMounted(true), []);

     return (
          <SettingsSection title={t('profile.appearance')}>
               <div className="flex flex-col items-start gap-3">
                    <SegmentedControl
                         aria-label={t('profile.theme')}
                         value={mounted ? (theme ?? 'system') : 'system'}
                         onChange={setTheme}
                         options={[
                              { value: 'system', label: t('profile.themeSystem') },
                              { value: 'light', label: t('profile.themeLight') },
                              { value: 'dark', label: t('profile.themeDark') },
                         ]}
                    />
                    <SegmentedControl
                         aria-label={t('profile.language')}
                         value={i18n.language?.startsWith('en') ? 'en' : 'pl'}
                         onChange={(language) => void i18n.changeLanguage(language)}
                         options={[
                              { value: 'pl', label: 'Polski' },
                              { value: 'en', label: 'English' },
                         ]}
                    />
               </div>
               <SwitchRow label={t('profile.showSubtasks')} description={t('profile.showSubtasksDesc')} checked={showSubtasks} onChange={setShowSubtasks} />
          </SettingsSection>
     );
}
