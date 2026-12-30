'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Avatar from '@/app/components/Avatar/Avatar';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { useGetUserRoleQuery, useUpdateUserMutation } from '@/app/store/apiSlice';
import { Button, Input } from '@/components/ui';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_WIDTH = 400;

/**
 * Scales a picture down before the upload.
 *
 * @param file - Picture chosen by the user.
 * @returns The picture at most 400 px wide, in the same format.
 */
async function shrink(file: File): Promise<File> {
     const bitmap = await createImageBitmap(file);
     const scale = Math.min(MAX_WIDTH / bitmap.width, 1);
     const canvas = document.createElement('canvas');
     canvas.width = Math.round(bitmap.width * scale);
     canvas.height = Math.round(bitmap.height * scale);
     canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
     const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.8));
     if (!blob) throw new Error('Picture could not be converted');
     return new File([blob], file.name, { type: blob.type });
}

/** Picture, name, address and role of the signed-in user. */
export function IdentitySection() {
     const { t } = useTranslation();
     const { displayAvatar, displayName, email, currentUser } = useDisplayUser();
     const { refetchUser } = useCurrentUser();
     const { data: role } = useGetUserRoleQuery(email, { skip: !email });
     const [updateUser, { isLoading: saving }] = useUpdateUserMutation();
     const [name, setName] = useState(displayName);
     const [uploading, setUploading] = useState(false);
     const fileInput = useRef<HTMLInputElement>(null);

     useEffect(() => setName(displayName), [displayName]);

     /** Saves the typed name. */
     const saveName = async (event: FormEvent) => {
          event.preventDefault();
          if (!currentUser?.id || !name.trim()) return;
          try {
               await updateUser({ userId: currentUser.id, updates: { custom_name: name.trim() } }).unwrap();
               toast.success(t('profile.nameUpdated'));
               refetchUser();
          } catch {
               toast.error(t('profile.nameUpdateFailed'));
          }
     };

     /** Uploads the chosen picture. */
     const uploadPicture = async (event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file || !currentUser?.id) return;
          if (!file.type.startsWith('image/')) return void toast.error(t('profile.mustBeImage'));
          if (file.size > MAX_BYTES) return void toast.error(t('profile.fileTooLarge'));
          setUploading(true);
          try {
               const body = new FormData();
               body.append('file', await shrink(file));
               const response = await fetch('/api/upload-avatar', { method: 'POST', body });
               const data = await response.json();
               if (!response.ok || !data.success) throw new Error(data.error);
               await updateUser({ userId: currentUser.id, updates: { custom_image: data.publicUrl } }).unwrap();
               toast.success(t('profile.avatarUpdated'));
               refetchUser();
          } catch {
               toast.error(t('profile.avatarUploadFailed'));
          } finally {
               setUploading(false);
          }
     };

     return (
          <section aria-label={t('nav.profile')} className="flex flex-col gap-5">
               <div className="flex items-center gap-4">
                    <Avatar key={displayAvatar} src={displayAvatar} alt="" size={72} />
                    <div className="min-w-0">
                         <p className="truncate text-heading text-fg">{displayName}</p>
                         <p className="truncate text-fg-muted">{email}</p>
                         <p className="text-fg-muted">{t(`roles.${role ?? 'MEMBER'}`)}</p>
                    </div>
               </div>
               <form onSubmit={saveName} className="flex flex-wrap gap-2">
                    <Input wrapperClassName="min-w-48 flex-1" value={name} onChange={(e) => setName(e.target.value)} aria-label={t('profile.yourName')} placeholder={t('profile.yourName')} autoComplete="name" />
                    <Button type="submit" className="max-md:h-11" disabled={saving || !name.trim() || name.trim() === displayName}>
                         {t('profile.saveName')}
                    </Button>
                    <Button type="button" variant="ghost" className="max-md:h-11" disabled={uploading} onClick={() => fileInput.current?.click()}>
                         {t('profile.changePicture')}
                    </Button>
                    <input ref={fileInput} type="file" accept="image/*" onChange={uploadPicture} className="hidden" />
               </form>
          </section>
     );
}
