'use client';

import { GrowingTextarea } from '@/components/ui/growing-text';
import { Suspense, useCallback, useId, useRef, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { useCreateWikiCommentMutation, useUpdateWikiPageMutation } from '@/app/store/apiSlice';
import { NEW_DOC_TITLE, useCreateDoc } from '@/app/hooks/useCreateDoc';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';
import type { WikiPage } from '@/app/types/wikiTypes';
import dynamic from 'next/dynamic';
import { useDocAutosave } from '@/app/hooks/useDocAutosave';
import SaveStatus from './SaveStatus';
import PageComments from './PageComments';
import CommentMarkers, { findBlockElement } from './CommentMarkers';
import InlineCommentBox from './InlineCommentBox';
import type { CommentAnchor } from './CommentControls';
import { usePageComments } from '@/app/hooks/usePageComments';
import ShareMenu from './ShareMenu';
import { docHeadings, docPath } from '@/lib/docs-tree';
import { formatRelativeDate } from '@/lib/format-date';

const EMOJI_OPTIONS = [
  '📄', '📝', '📋', '📌', '📎', '📂', '📁', '🗂️',
  '📚', '📖', '📕', '📗', '📘', '📙', '📓', '📒',
  '💡', '⭐', '🎯', '🚀', '🔥', '✨', '💎', '🏆',
  '🔧', '⚙️', '🛠️', '🔑', '🔒', '🔓', '📊', '📈',
  '💰', '💳', '🏦', '📱', '💻', '🖥️', '🌐', '📡',
  '👥', '👤', '🏢', '🏠', '📞', '✉️', '📮', '📦',
  '✅', '❌', '⚠️', 'ℹ️', '❓', '❗', '🔴', '🟢',
  '🎨', '🎬', '🎵', '📸', '🗓️', '⏰', '🔔', '💬',
];

const BlockNoteEditor = dynamic(() => import('./BlockNoteWrapper'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-fg-subtle">Wczytuję dokument</div>
  ),
});

interface PageEditorProps {
  page: WikiPage;
  userId?: string;
  /** Name of the project, shown above the title. */
  projectTitle: string;
  /** Pages above this one, from the top. */
  ancestors: WikiPage[];
}

/** An open document: title, text saved while typing, table of contents and comments. */
const PageEditor = ({ page, userId, projectTitle, ancestors }: PageEditorProps) => {
  const { t } = useTranslation();
  const [updatePage] = useUpdateWikiPageMutation();
  const { create } = useCreateDoc();
  const [title, setTitle] = useState(page.title);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const editorAreaRef = useRef<HTMLDivElement>(null);
  const scope = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { threads } = usePageComments(page.id);
  const [createComment] = useCreateWikiCommentMutation();
  const [draftAnchor, setDraftAnchor] = useState<CommentAnchor | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  /** Scrolls the editor to a block and flashes it. */
  const showInText = useCallback((blockId: string) => {
    const el = findBlockElement(editorAreaRef.current, blockId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('comment-flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('comment-flash');
  }, []);

  const blockExists = useCallback((blockId: string) => {
    const root = editorAreaRef.current;
    // Before the editor renders, assume the block is there.
    if (!root?.querySelector('.bn-editor')) return true;
    return !!findBlockElement(root, blockId);
  }, []);

  const submitPinned = useCallback(
    async (content: string) => {
      if (!draftAnchor) return;
      const created = await createComment({ page_id: page.id, content, quote: draftAnchor.quote || null, block_id: draftAnchor.blockId }).unwrap();
      setDraftAnchor(null);
      setActiveThreadId(created.id);
    },
    [createComment, draftAnchor, page.id],
  );
  const autosave = useDocAutosave(page.id);
  const { update: saveLater } = autosave;
  const [emojiOpen, setEmojiOpen] = useState(false);
  const isNewPage = page.title === 'Nowa strona' || page.title === 'New page';

  const boardId = page.board_id ?? null;
  const docsBasePath = boardId ? `/board/${boardId}/docs` : '/docs';
  const [content, setContent] = useState<unknown>(page.content);
  const headings = useMemo(() => docHeadings(content), [content]);

  useOutsideClick(emojiPickerRef, () => setEmojiOpen(false));

  const handleCreateSubpage = useCallback(async () => {
    const created = await create({ title: NEW_DOC_TITLE, boardId, parentId: page.id });
    return created && { id: created.id, title: created.title };
  }, [create, boardId, page.id]);

  const handleEmojiSelect = useCallback((emoji: string) => {
    setEmojiOpen(false);
    updatePage({ id: page.id, data: { icon: emoji, updated_by: userId } });
  }, [page.id, updatePage, userId]);

  // Take the title from the server only when another page opens: a refetch
  // during typing must not overwrite what the user just typed.
  useEffect(() => {
    setTitle(page.title);
  }, [page.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-focus title on new pages
  useEffect(() => {
    if (isNewPage && titleRef.current) {
      titleRef.current.focus();
      titleRef.current.select();
    }
  }, [page.id, isNewPage]);

  const handleContentChange = useCallback(
    (next: unknown) => {
      setContent(next);
      saveLater({ content: next });
    },
    [saveLater],
  );

  const handleTitleChange = useCallback(
    (newTitle: string) => {
      setTitle(newTitle);
      saveLater({ title: newTitle });
    },
    [saveLater],
  );

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-10 px-5 pt-2 pb-16 md:px-10 md:pt-8 @[1000px]:flex-row @[1000px]:justify-between">
        <article className="w-full max-w-[720px] min-w-0">
          <div className="flex min-h-9 flex-wrap items-center gap-x-1.5 text-fg-muted">
            <span className="mr-auto flex min-w-0 flex-wrap items-center gap-x-1.5">
              {[{ href: docsBasePath, title: projectTitle }, ...ancestors.map((a) => ({ href: docPath(a), title: a.title }))].map((crumb) => (
                <span key={crumb.href} className="flex items-center gap-1.5">
                  <Link href={crumb.href} className="hover:text-fg hover:underline">{crumb.title}</Link>
                  <span aria-hidden>/</span>
                </span>
              ))}
              {page.updated_at && autosave.status === 'idle' && <span>zmieniony {formatRelativeDate(page.updated_at)}</span>}
              <SaveStatus status={autosave.status} />
            </span>
            <ShareMenu key={page.id} pageId={page.id} shareToken={page.share_token} />
          </div>
          <div className="mt-2 mb-6 flex items-start gap-2">
            {page.icon && (
              <div className="relative shrink-0" ref={emojiPickerRef}>
                <button type="button" aria-label="Zmień ikonę dokumentu" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(!emojiOpen)} className="cursor-pointer rounded-md p-1 text-[28px] leading-[34px] hover:bg-bg-hover">
                  {page.icon}
                </button>
                {emojiOpen && (
                  <div className="absolute top-full left-0 z-50 mt-1 grid w-[280px] grid-cols-8 gap-1 rounded-xl border border-border bg-bg-surface p-3 shadow-overlay">
                    {EMOJI_OPTIONS.map((emoji) => (
                      <button key={emoji} type="button" onClick={() => handleEmojiSelect(emoji)} className="flex size-8 cursor-pointer items-center justify-center rounded-md text-lg hover:bg-bg-hover">
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <GrowingTextarea
              ref={titleRef}
              aria-label="Tytuł dokumentu"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value.replace(/\n/g, ' '))}
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              onBlur={() => {
                if (!title.trim()) {
                  const defaultTitle = t('docs.untitled');
                  setTitle(defaultTitle);
                  autosave.update({ title: defaultTitle });
                }
              }}
              className="w-full min-w-0 resize-none bg-transparent text-[28px]! leading-[34px] font-semibold tracking-[-0.025em] text-fg outline-none placeholder:text-fg-muted md:text-[34px]! md:leading-[40px]"
              placeholder={t('docs.untitled')}
            />
          </div>

      {/* BlockNote Editor */}
          <div ref={editorAreaRef} data-cscope={scope} className="relative pr-8">
          <CommentMarkers containerRef={editorAreaRef} threads={threads} scope={scope} onOpen={setActiveThreadId} />
          {draftAnchor && (
            <InlineCommentBox anchor={draftAnchor} containerRef={editorAreaRef} onSubmit={submitPinned} onClose={() => setDraftAnchor(null)} />
          )}
          <BlockNoteEditor
            key={page.id}
            initialContent={page.content}
            onChange={handleContentChange}
            onSaveImmediate={async (content: unknown) => {
              autosave.update({ content });
              await autosave.flush();
            }}
            onBeforeNavigate={autosave.flush}
            onCommentRequest={setDraftAnchor}
            commentLabel={t('docs.comments.send', 'Komentuj')}
            onCreateSubpage={handleCreateSubpage}
            docsBasePath={docsBasePath}
          />
          </div>
        </article>
        <aside aria-label="Spis treści i komentarze" className="flex w-full max-w-[720px] flex-col gap-8 @[1000px]:w-[280px] @[1000px]:shrink-0">
          {headings.length > 1 && (
            <nav aria-label="W dokumencie" className="hidden flex-col gap-1 @[1000px]:flex">
              <h2 className="pb-1 text-heading text-fg">W dokumencie</h2>
              {headings.map((heading) => (
                <button key={heading.id} type="button" onClick={() => showInText(heading.id)} className="cursor-pointer truncate py-0.5 text-left text-fg-muted hover:text-fg" style={{ paddingLeft: Math.max(0, heading.level - 2) * 12 }}>
                  {heading.text}
                </button>
              ))}
            </nav>
          )}
          <Suspense fallback={null}>
            <PageComments
              pageId={page.id}
              userId={userId}
              threads={threads}
              activeThreadId={activeThreadId}
              onShowInText={showInText}
              blockExists={blockExists}
            />
          </Suspense>
        </aside>
      </div>
    </div>
  );
};

export default PageEditor;
