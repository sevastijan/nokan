'use client';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Eye, EyeOff } from 'lucide-react';
import { Button, Field, IconButton, Input } from '@/components/ui';
import { useGetAppSettingsQuery, useSaveAppSettingMutation } from '@/app/store/apiSlice';

const FIELDS = [
     { key: 'slack_client_id', labelKey: 'slack.clientId' },
     { key: 'slack_client_secret', labelKey: 'slack.clientSecret' },
     { key: 'slack_signing_secret', labelKey: 'slack.signingSecret' },
] as const;

export default function SlackAppSettings() {
     const { t } = useTranslation();
     const { data: settings, isLoading } = useGetAppSettingsQuery();
     const [saveAppSetting] = useSaveAppSettingMutation();

     const [values, setValues] = useState<Record<string, string>>({
          slack_client_id: '',
          slack_client_secret: '',
          slack_signing_secret: '',
     });
     const [visible, setVisible] = useState<Record<string, boolean>>({});
     const [saving, setSaving] = useState(false);

     useEffect(() => {
          if (settings) {
               setValues({
                    slack_client_id: settings.slack_client_id ?? '',
                    slack_client_secret: settings.slack_client_secret ?? '',
                    slack_signing_secret: settings.slack_signing_secret ?? '',
               });
          }
     }, [settings]);

     const handleSave = async () => {
          setSaving(true);
          try {
               for (const field of FIELDS) {
                    await saveAppSetting({ key: field.key, value: values[field.key] }).unwrap();
               }
               toast.success(t('slack.credentialsSaved'));
          } catch {
               toast.error('Failed to save credentials');
          } finally {
               setSaving(false);
          }
     };

     const toggleVisibility = (key: string) => {
          setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
     };

     if (isLoading) return null;

     return (
          <section className="flex flex-col gap-5">
               <div>
                    <h2 className="text-heading text-fg">{t('slack.appSettings')}</h2>
                    <p className="text-fg-muted">{t('slack.configureFirst')}</p>
               </div>
               {FIELDS.map(({ key, labelKey }) => (
                    <Field key={key} label={t(labelKey)} htmlFor={`slack-${key}`} help={settings?.[key] ? 'Zapisane' : undefined}>
                         <div className="flex items-center gap-2">
                              <Input
                                   id={`slack-${key}`}
                                   wrapperClassName="flex-1"
                                   type={visible[key] ? 'text' : 'password'}
                                   autoComplete="off"
                                   value={values[key]}
                                   onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                              />
                              <IconButton aria-label={`${visible[key] ? 'Ukryj' : 'Pokaż'}: ${t(labelKey)}`} icon={visible[key] ? <EyeOff /> : <Eye />} onClick={() => toggleVisibility(key)} />
                         </div>
                    </Field>
               ))}
               <Button variant="primary" className="self-start max-md:h-11" onClick={handleSave} disabled={saving}>
                    {saving ? t('common.saving') : t('slack.saveCredentials')}
               </Button>
          </section>
     );
}
