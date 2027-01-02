'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, Dialog, Field, Select } from '@/components/ui';
import { useGetWikiBoardPagesQuery, useImportTestScenariosMutation } from '@/app/store/apiSlice';

/** Props of {@link ScenariosDialog}. */
export interface ScenariosDialogProps {
     boardId: string;
     /** Scenarios loaded now. */
     count: number;
     onClose: () => void;
}

/** Loads scenarios from a document and its subpages, also after the document changed. */
export function ScenariosDialog({ boardId, count, onClose }: ScenariosDialogProps) {
     const { data: pages = [] } = useGetWikiBoardPagesQuery(boardId);
     const [load, { isLoading }] = useImportTestScenariosMutation();
     const roots = useMemo(() => pages.filter((p) => !p.parent_id).sort((a, b) => a.title.localeCompare(b.title, 'pl')), [pages]);
     const [picked, setPicked] = useState('');
     const pageId = picked || roots.find((p) => /scenariusz/i.test(p.title))?.id || '';

     const submit = async () => {
          const answer = await load({ board_id: boardId, page_id: pageId });
          if (answer.error || !answer.data) {
               toast.error((answer.error as { error?: string } | undefined)?.error || 'Nie wczytano scenariuszy.');
               return;
          }
          toast(`Wczytano scenariusze: ${answer.data.count}.`);
          onClose();
     };

     return (
          <Dialog
               open
               onClose={onClose}
               title="Scenariusze z dokumentacji"
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" disabled={!pageId || isLoading} onClick={submit}>
                              {count ? 'Wczytaj ponownie' : 'Wczytaj'}
                         </Button>
                    </>
               }
          >
               <p className="text-body text-fg-muted">{count ? `Teraz wczytanych: ${count}. Po zmianie w dokumencie wczytaj go ponownie. Odpowiedzi testerów zostają.` : 'Wybierz dokument. Podstrony wczytają się razem z nim.'}</p>
               <Field label="Dokument" htmlFor="scenario-doc">
                    <Select id="scenario-doc" value={pageId} onChange={(e) => setPicked(e.target.value)}>
                         <option value="" disabled>
                              Wybierz
                         </option>
                         {roots.map((page) => (
                              <option key={page.id} value={page.id}>
                                   {page.title}
                              </option>
                         ))}
                    </Select>
               </Field>
          </Dialog>
     );
}
