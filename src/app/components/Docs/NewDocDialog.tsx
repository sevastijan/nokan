'use client';

import { useState } from 'react';
import { Button, Dialog, Field, Input, Select } from '@/components/ui';
import { useCreateDoc } from '@/app/hooks/useCreateDoc';

/** Props of {@link NewDocDialog}. */
export interface NewDocDialogProps {
     boards: Array<{ id: string; title: string }>;
     /** Project chosen at the start. */
     initialBoardId?: string;
     /** List the new page opens in. */
     base: string;
     onClose: () => void;
}

/** Title and project of a new document. */
export function NewDocDialog({ boards, initialBoardId, base, onClose }: NewDocDialogProps) {
     const { createAndOpen } = useCreateDoc();
     const [title, setTitle] = useState('');
     const [boardId, setBoardId] = useState(initialBoardId ?? boards[0]?.id ?? '');
     const [saving, setSaving] = useState(false);

     const submit = async (event: React.FormEvent) => {
          event.preventDefault();
          setSaving(true);
          const page = await createAndOpen({ base, title, boardId: boardId || null });
          setSaving(false);
          if (page) onClose();
     };

     return (
          <Dialog open onClose={onClose} title="Nowy dokument">
               <form onSubmit={submit} className="flex flex-col gap-4">
                    <Field label="Tytuł" htmlFor="doc-title">
                         <Input id="doc-title" autoFocus autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
                    </Field>
                    <Field label="Projekt" htmlFor="doc-board">
                         <Select id="doc-board" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
                              {boards.map((b) => (
                                   <option key={b.id} value={b.id}>
                                        {b.title}
                                   </option>
                              ))}
                              <option value="">Bez projektu</option>
                         </Select>
                    </Field>
                    <Button type="submit" variant="primary" className="h-11 self-end px-5 max-md:w-full" disabled={!title.trim() || saving}>
                         Dodaj dokument
                    </Button>
               </form>
          </Dialog>
     );
}
