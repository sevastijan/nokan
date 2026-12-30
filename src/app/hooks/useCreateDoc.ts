'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useCreateWikiBoardPageMutation, useCreateWikiPageMutation } from '@/app/store/apiSlice';
import type { WikiPage } from '@/app/types/wikiTypes';
import { docPath } from '@/lib/docs-tree';
import { useDisplayUser } from './useDisplayUser';

/** Title of a page nobody has named yet. */
export const NEW_DOC_TITLE = 'Nowa strona';

/** Where a new page goes. */
export interface NewDocInput {
     title?: string;
     /** Board of the page; null for the shared documentation. */
     boardId: string | null;
     /** List the page opens in, e.g. "/docs"; its own project's list when omitted. */
     base?: string;
     /** Page above it. */
     parentId?: string | null;
}

/**
 * Creates documentation pages.
 *
 * @returns `create` saves a page, `createAndOpen` also shows it. Both give null after an error.
 */
export function useCreateDoc() {
     const router = useRouter();
     const { currentUser } = useDisplayUser();
     const [createPage] = useCreateWikiPageMutation();
     const [createBoardPage] = useCreateWikiBoardPageMutation();

     const create = useCallback(
          async ({ title, boardId, parentId = null }: NewDocInput): Promise<WikiPage | null> => {
               const input = { title: title?.trim() || NEW_DOC_TITLE, parent_id: parentId, created_by: currentUser?.id };
               try {
                    return await (boardId ? createBoardPage({ ...input, board_id: boardId }) : createPage(input)).unwrap();
               } catch {
                    toast.error('Nie dodano dokumentu. Spróbuj jeszcze raz.');
                    return null;
               }
          },
          [createPage, createBoardPage, currentUser?.id],
     );

     const createAndOpen = useCallback(
          async (input: NewDocInput) => {
               const page = await create(input);
               if (page) router.push(input.base ? `${input.base}/${page.id}` : docPath({ id: page.id, board_id: input.boardId }));
               return page;
          },
          [create, router],
     );

     return { create, createAndOpen };
}
