'use client';

import { useId, type ChangeEvent } from 'react';
import { Camera, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAddTestImageMutation, useRemoveTestImageMutation } from '@/app/store/apiSlice';
import type { TestImage } from '@/app/types/testingTypes';
import { cn } from '@/lib/utils';

/** What the phone or computer offers in the file window. */
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

/**
 * Sends and removes screenshots of one result.
 *
 * @param resultId - Result.
 * @returns Functions and whether something is being sent.
 */
export function useScreenshots(resultId: string) {
     const [addImage, { isLoading }] = useAddTestImageMutation();
     const [removeImage] = useRemoveTestImageMutation();
     const add = async (files: Iterable<File>, slot: number | null) => {
          for (const file of files) {
               const answer = await addImage({ resultId, slot, file });
               if (answer.error) toast.error((answer.error as { error?: string }).error || 'Nie dodano zrzutu. Spróbuj jeszcze raz.');
          }
     };
     const remove = async (image: TestImage) => {
          const answer = await removeImage({ result_id: resultId, url: image.url });
          if (answer.error) toast.error('Nie usunięto zrzutu. Spróbuj jeszcze raz.');
     };
     return { add, remove, sending: isLoading };
}

/** Props of {@link Thumbnails}. */
export interface ThumbnailsProps {
     images: TestImage[];
     /** What the pictures show, for screen readers. */
     label: string;
     /** Shows a remove button on each picture. */
     onRemove?: (image: TestImage) => void;
}

/** Small screenshots; a click opens the full one in a new tab. */
export function Thumbnails({ images, label, onRemove }: ThumbnailsProps) {
     if (images.length === 0) return null;
     return (
          <ul className="flex flex-wrap gap-2.5">
               {images.map((image, i) => (
                    <li key={image.url} className="relative">
                         <a href={image.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border focus-visible:outline-2">
                              {/* Private file behind a session: the image optimizer cannot read it */}
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={image.url} alt={`${label} (${i + 1})`} className="h-28 w-auto max-w-44 object-cover object-top" />
                         </a>
                         {onRemove && (
                              <button type="button" aria-label="Usuń zrzut" onClick={() => onRemove(image)} className="absolute -top-2 -right-2 flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-bg-raised text-fg shadow-overlay focus-visible:outline-2">
                                   <X aria-hidden className="size-4" />
                              </button>
                         )}
                    </li>
               ))}
          </ul>
     );
}

/** Props of {@link ShotSlot}. */
export interface ShotSlotProps {
     /** What has to be visible; without it the slot is for the tester's own pictures. */
     text?: string;
     images: TestImage[];
     sending: boolean;
     onAdd: (files: Iterable<File>) => void;
     onRemove: (image: TestImage) => void;
}

/** Place for a screenshot inside the steps. */
export function ShotSlot({ text, images, sending, onAdd, onRemove }: ShotSlotProps) {
     const id = useId();
     const pick = (event: ChangeEvent<HTMLInputElement>) => {
          const files = [...(event.target.files ?? [])];
          // Cleared, so the same picture can be picked again after removing it
          event.target.value = '';
          if (files.length) onAdd(files);
     };
     const Icon = images.length || !text ? Plus : Camera;
     return (
          <div className={cn('flex flex-col gap-3 rounded-xl p-4', text ? 'border border-dashed border-border-control bg-bg-hover' : 'p-0')}>
               {text && (
                    <p className="text-body text-fg">
                         <strong className="font-semibold">Zrób zrzut ekranu.</strong> Ma być widać: {text}
                    </p>
               )}
               <Thumbnails images={images} label={text ?? 'Zrzut ekranu'} onRemove={onRemove} />
               <div>
                    <input id={id} type="file" accept={ACCEPT} multiple className="peer sr-only" onChange={pick} disabled={sending} />
                    <label
                         htmlFor={id}
                         className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-bg-surface px-4 text-body font-medium text-fg transition-colors peer-focus-visible:outline-2 peer-disabled:opacity-45 hover:bg-bg-hover"
                    >
                         <Icon aria-hidden className="size-4" />
                         {sending ? 'Wysyłam…' : images.length ? 'Dodaj kolejny' : 'Dodaj zrzut ekranu'}
                    </label>
               </div>
          </div>
     );
}
