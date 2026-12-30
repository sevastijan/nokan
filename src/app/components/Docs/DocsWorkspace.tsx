'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { useDeleteWikiPageMutation, useGetAllWikiPagesQuery, useGetMyBoardsQuery, useGetWikiBoardPagesQuery, useGetWikiPageByIdQuery } from '@/app/store/apiSlice';
import { useCreateDoc } from '@/app/hooks/useCreateDoc';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { BoardAvatar } from '@/app/components/Board/BoardAvatar';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty, SheetLoading } from '@/components/layout';
import { Button, Dialog, Input } from '@/components/ui';
import type { WikiPage } from '@/app/types/wikiTypes';
import { buildDocTree, docAncestors, findDocs, recentDocs } from '@/lib/docs-tree';
import { formatRelativeDate } from '@/lib/format-date';
import { DocTreeRow } from './DocTreeRow';
import { NewDocDialog } from './NewDocDialog';
import PageEditor from './PageEditor';

/** Top-level pages of a project shown before "Pokaż wszystkie". */
const ROOT_LIMIT = 6;

/** Props of {@link DocsWorkspace}. */
export interface DocsWorkspaceProps {
     /** Only this project's documents; without it all of them. */
     boardId?: string;
     /** Open page. */
     pageId?: string;
}

/** "Dokumenty": recently changed pages, pages by project and the open one on the sheet. */
export function DocsWorkspace({ boardId, pageId }: DocsWorkspaceProps) {
     const router = useRouter();
     const { currentUser } = useDisplayUser();
     const all = useGetAllWikiPagesQuery(undefined, { skip: !!boardId });
     const ofBoard = useGetWikiBoardPagesQuery(boardId ?? '', { skip: !boardId });
     const { data: pages, isLoading: listLoading } = boardId ? ofBoard : all;
     const { data: boards = [] } = useGetMyBoardsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const { data: page, isLoading: pageLoading } = useGetWikiPageByIdQuery(pageId ?? '', { skip: !pageId });
     const [deletePage] = useDeleteWikiPageMutation();
     const { createAndOpen } = useCreateDoc();
     const [query, setQuery] = useState('');
     const [adding, setAdding] = useState(false);
     const [removing, setRemoving] = useState<WikiPage | null>(null);
     const [showAll, setShowAll] = useState<ReadonlySet<string>>(new Set());

     const base = boardId ? `/board/${boardId}/docs` : '/docs';
     const list = useMemo(() => pages ?? [], [pages]);
     // The list stays the same after opening a page: all documents, or one project's
     const open = (target: WikiPage) => router.push(`${base}/${target.id}`);
     const openIds = useMemo(() => new Set(page ? docAncestors(list, page).map((p) => p.id) : []), [list, page]);
     const boardTitle = (id?: string | null) => (id ? (boards.find((b) => b.id === id)?.title ?? 'Projekt') : 'Bez projektu');

     // Projects in the order of their latest change
     const projects = useMemo(() => {
          const keys = [...new Set(recentDocs(list, list.length).map((p) => p.board_id ?? ''))];
          return keys.map((key) => ({ key, roots: buildDocTree(list.filter((p) => (p.board_id ?? '') === key)) }));
     }, [list]);

     useEffect(() => {
          if (pageId && pages) document.querySelector('[data-docs-list] [data-selected]')?.scrollIntoView({ block: 'nearest' });
     }, [pageId, pages]);

     const remove = async () => {
          if (!removing) return;
          try {
               await deletePage(removing.id).unwrap();
               toast('Dokument usunięty.');
               if (pageId && (removing.id === pageId || openIds.has(removing.id))) router.push(base);
          } catch {
               toast.error('Nie usunięto dokumentu. Spróbuj jeszcze raz.');
          }
          setRemoving(null);
     };

     /** Row outside the tree: recent pages and search results. */
     const flatRow = (doc: WikiPage) => (
          <ListRow
               key={doc.id}
               leading={doc.board_id ? <BoardAvatar boardId={doc.board_id} title={boardTitle(doc.board_id)} /> : undefined}
               title={doc.title}
               subtitle={boardId ? undefined : boardTitle(doc.board_id)}
               time={doc.updated_at ? formatRelativeDate(doc.updated_at) : undefined}
               onSelect={() => open(doc)}
          />
     );

     const found = query.trim() ? findDocs(list, query) : null;

     return (
          <>
               <ListSheet
                    sheetKey={pageId}
                    label="Dokumenty"
                    backLabel="Dokumenty"
                    narrow
                    open={!!pageId}
                    onBack={() => router.push(base)}
                    loading={listLoading}
                    header={
                         <>
                              {boardId && (
                                   <Link href={`/board/${boardId}`} className="-ml-1 flex min-h-8 items-center gap-1 self-start text-fg-muted hover:text-fg max-md:min-h-11">
                                        <ChevronLeft aria-hidden className="size-4" />
                                        {boardTitle(boardId)}
                                   </Link>
                              )}
                              <ListTitle
                                   aside={
                                        <Button variant="primary" onClick={() => setAdding(true)}>
                                             Nowy
                                        </Button>
                                   }
                              >
                                   Dokumenty
                              </ListTitle>
                              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Szukaj dokumentu" placeholder="Szukaj po tytule" />
                         </>
                    }
                    sheet={
                         !pageId ? (
                              <SheetEmpty title="Wybierz dokument">Otworzy się tutaj, gotowy do czytania i pisania.</SheetEmpty>
                         ) : page?.id === pageId ? (
                              <PageEditor key={page.id} page={page} userId={currentUser?.id} projectTitle={boardTitle(page.board_id)} ancestors={docAncestors(list, page)} />
                         ) : pageLoading || !page ? (
                              pageLoading ? <SheetLoading /> : <SheetEmpty title="Nie ma takiego dokumentu">Mógł zostać usunięty albo nie masz do niego dostępu.</SheetEmpty>
                         ) : (
                              <SheetLoading />
                         )
                    }
               >
                    <div data-docs-list>
                         {found && (found.length > 0 ? <ListGroup title="Znalezione" count={found.length}>{found.map(flatRow)}</ListGroup> : <p className="px-5 pt-4 text-fg-muted md:px-3">Nic nie pasuje do „{query.trim()}”.</p>)}
                         {!found && list.length > 0 && <ListGroup title="Ostatnio zmieniane">{recentDocs(list, 4).map(flatRow)}</ListGroup>}
                         {!found &&
                              projects.map(({ key, roots }) => {
                                   const full = showAll.has(key) || roots.length <= ROOT_LIMIT + 1;
                                   const shown = full ? roots : roots.filter((r, i) => i < ROOT_LIMIT || r.id === pageId || openIds.has(r.id));
                                   return (
                                        <ListGroup key={key} title={boardTitle(key)} count={list.filter((p) => (p.board_id ?? '') === key).length}>
                                             {shown.map((root) => (
                                                  <DocTreeRow key={root.id} page={root} activeId={pageId} openIds={openIds} onOpen={open} onAddChild={(parent) => createAndOpen({ base, boardId: parent.board_id ?? null, parentId: parent.id })} onDelete={setRemoving} />
                                             ))}
                                             {!full && (
                                                  <button type="button" onClick={() => setShowAll((set) => new Set(set).add(key))} className="min-h-11 cursor-pointer pl-9 text-fg-muted hover:text-fg md:min-h-9 md:pl-7">
                                                       Pokaż wszystkie
                                                  </button>
                                             )}
                                        </ListGroup>
                                   );
                              })}
                         {!found && pages && list.length === 0 && <p className="px-5 pt-4 text-fg-muted md:px-3">Nie ma jeszcze dokumentów. Dodaj pierwszy przyciskiem „Nowy”.</p>}
                    </div>
               </ListSheet>
               {adding && <NewDocDialog boards={boardId ? boards.filter((b) => b.id === boardId) : boards} base={base} initialBoardId={boardId ?? page?.board_id ?? undefined} onClose={() => setAdding(false)} />}
               <Dialog
                    open={!!removing}
                    onClose={() => setRemoving(null)}
                    size="confirm"
                    title={`Usunąć „${removing?.title ?? ''}”?`}
                    description="Podstrony i komentarze też znikną. Tego nie da się cofnąć."
                    footer={
                         <>
                              <Button onClick={() => setRemoving(null)}>Anuluj</Button>
                              <Button variant="danger" onClick={remove}>
                                   Usuń dokument
                              </Button>
                         </>
                    }
               />
          </>
     );
}
