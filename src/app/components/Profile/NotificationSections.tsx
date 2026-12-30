'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PUSH_OPTED_OUT_KEY } from '@/app/hooks/useAutoPushSubscription';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { usePushSubscription } from '@/app/hooks/usePushSubscription';
import { useGetNotificationPreferencesQuery, useUpdateNotificationPreferencesMutation } from '@/app/store/apiSlice';
import { SwitchRow } from '@/components/ui';
import { SettingsSection } from './SettingsSection';

/** E-mail settings in display order, with the key of their label. Leads reach only workspace owners. */
const EMAILS = [
     ['email_task_assigned', 'emailTaskAssigned'],
     ['email_task_unassigned', 'emailTaskUnassigned'],
     ['email_status_changed', 'emailStatusChanged'],
     ['email_priority_changed', 'emailPriorityChanged'],
     ['email_due_date_changed', 'emailDueDateChanged'],
     ['email_new_comment', 'emailNewComment'],
     ['email_mention', 'emailMentions'],
     ['email_collaborator_added', 'emailCollaboratorAdded'],
     ['email_collaborator_removed', 'emailCollaboratorRemoved'],
     ['email_new_submission', 'emailNewSubmission'],
     ['email_new_lead', 'emailNewLead'],
] as const;

type PreferenceKey = (typeof EMAILS)[number][0] | 'push_enabled' | 'push_chat_enabled';

/** Push on this device and e-mails. */
export function NotificationSections() {
     const { t } = useTranslation();
     const { currentUser } = useCurrentUser();
     const { data: saved } = useGetNotificationPreferencesQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const [update] = useUpdateNotificationPreferencesMutation();
     const [pending, setPending] = useState<Partial<Record<PreferenceKey, boolean>>>({});
     const push = usePushSubscription();
     const [needsInstall, setNeedsInstall] = useState(false);

     // iPhone allows push only in the app opened from the home screen
     useEffect(() => setNeedsInstall(/iPhone|iPad/.test(navigator.userAgent) && !('PushManager' in window)), []);

     /**
      * @param key - Setting.
      * @returns Its value: the one just chosen, the saved one, or on by default.
      */
     const isOn = (key: PreferenceKey): boolean => pending[key] ?? saved?.[key] ?? true;

     /** Saves one setting; on an error the switch goes back. */
     const toggle = async (key: PreferenceKey, value: boolean) => {
          if (!currentUser?.id) return;
          setPending((current) => ({ ...current, [key]: value }));
          try {
               await update({ userId: currentUser.id, preferences: { [key]: value } }).unwrap();
          } catch {
               setPending((current) => ({ ...current, [key]: !value }));
               toast.error(t('profile.preferencesSaveFailed'));
          }
     };

     /** Turns push on this device on or off. The browser asks for the permission here. */
     const togglePush = async (enable: boolean) => {
          if (!(await (enable ? push.subscribe() : push.unsubscribe()))) return void toast.error(t(enable ? 'profile.pushEnableFailed' : 'profile.pushDisableFailed'));
          if (enable) localStorage.removeItem(PUSH_OPTED_OUT_KEY);
          else localStorage.setItem(PUSH_OPTED_OUT_KEY, 'true');
     };

     return (
          <>
               <SettingsSection title={t('profile.deviceNotifications')}>
                    {push.isSupported ? (
                         <div>
                              <SwitchRow label={t('profile.enablePush')} description={t('profile.pushPerDevice')} checked={push.isSubscribed} disabled={push.loading} onChange={togglePush} />
                              {push.isSubscribed && (
                                   <>
                                        <SwitchRow label={t('profile.taskNotifications')} checked={isOn('push_enabled')} onChange={(v) => toggle('push_enabled', v)} />
                                        <SwitchRow label={t('profile.messageNotifications')} checked={isOn('push_chat_enabled')} onChange={(v) => toggle('push_chat_enabled', v)} />
                                   </>
                              )}
                         </div>
                    ) : needsInstall ? (
                         <ol className="list-decimal space-y-1.5 pl-5 text-fg">
                              <li>{t('profile.installStep1')}</li>
                              <li>{t('profile.installStep2')}</li>
                              <li>{t('profile.installStep3')}</li>
                         </ol>
                    ) : (
                         <p className="text-fg-muted">{t('profile.pushUnsupported')}</p>
                    )}
               </SettingsSection>
               <SettingsSection title={t('profile.emailNotifications')} description={t('profile.emailIntro')}>
                    <div>
                         {EMAILS.filter(([key]) => key !== 'email_new_lead' || currentUser?.role === 'OWNER').map(([key, label]) => (
                              <SwitchRow key={key} label={t(`profile.${label}`)} checked={isOn(key)} disabled={!saved} onChange={(v) => toggle(key, v)} />
                         ))}
                    </div>
               </SettingsSection>
          </>
     );
}
