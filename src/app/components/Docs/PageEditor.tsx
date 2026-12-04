'use client';

import { Suspense, useCallback, useId, useRef, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { useCreateWikiCommentMutation, useUpdateWikiPageMutation, useCreateWikiPageMutation, useCreateWikiBoardPageMutation, useGetWikiPagesQuery } from '@/app/store/apiSlice';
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
    <div className="p-8 text-fg-subtle">Ladowanie edytora...</div>
  ),
});

interface PageEditorProps {
  page: WikiPage;
  userId?: string;
  boardId?: string;
}

const PageEditor = ({ page, userId, boardId }: PageEditorProps) => {
  const { t } = useTranslation();
  const [updatePage] = useUpdateWikiPageMutation();
  const [createPage] = useCreateWikiPageMutation();
  const [createBoardPage] = useCreateWikiBoardPageMutation();
  const [title, setTitle] = useState(page.title);
  const titleRef = useRef<HTMLInputElement>(null);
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

  const { data: allPages = [] } = useGetWikiPagesQuery();
  const docsBasePath = boardId ? `/board/${boardId}/docs` : '/docs';

  const breadcrumbs = useMemo(() => {
    const crumbs: { id: string; title: string; icon?: string | null }[] = [];
    let current = page;
    while (current.parent_id) {
      const parent = allPages.find((p) => p.id === current.parent_id);
      if (!parent) break;
      crumbs.unshift({ id: parent.id, title: parent.title, icon: parent.icon });
      current = parent as typeof page;
    }
    return crumbs;
  }, [page, allPages]);

  useOutsideClick(emojiPickerRef, () => setEmojiOpen(false));

  const handleCreateSubpage = useCallback(async () => {
    try {
      let result;
      if (boardId) {
        result = await createBoardPage({
          title: 'Nowa strona',
          parent_id: page.id,
          created_by: userId,
          board_id: boardId,
        }).unwrap();
      } else {
        result = await createPage({
          title: 'Nowa strona',
          parent_id: page.id,
          created_by: userId,
        }).unwrap();
      }
      return { id: result.id, title: result.title };
    } catch {
      return null;
    }
  }, [createPage, createBoardPage, page.id, userId, boardId]);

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

  const handleContentChange = useCallback((content: unknown) => saveLater({ content }), [saveLater]);

  const handleTitleChange = useCallback(
    (newTitle: string) => {
      setTitle(newTitle);
      saveLater({ title: newTitle });
    },
    [saveLater],
  );

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-8">
      {/* Page icon + title */}
      <div className="mb-6 pb-5 border-b border-border-subtle">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0" ref={emojiPickerRef}>
            <button
              onClick={() => setEmojiOpen(!emojiOpen)}
              className="text-3xl hover:bg-bg-hover rounded-lg p-1.5 transition-colors cursor-pointer"
            >
              {page.icon || '📄'}
            </button>
            {emojiOpen && (
              <div className="absolute top-full left-0 mt-1 z-50 bg-bg-raised border border-border rounded-xl shadow-2xl p-3 w-[280px]">
                <div className="grid grid-cols-8 gap-1">
                  {EMOJI_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => handleEmojiSelect(emoji)}
                      className="w-8 h-8 flex items-center justify-center text-lg hover:bg-bg-hover rounded-lg transition-colors cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <input
            ref={titleRef}
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={() => {
              if (!title.trim()) {
                const defaultTitle = t('docs.untitled');
                setTitle(defaultTitle);
                autosave.update({ title: defaultTitle });
              }
            }}
            className="flex-1 text-xl sm:text-2xl font-bold text-fg bg-transparent border-none outline-none placeholder:text-fg-subtle font-[inherit]"
            placeholder={t('docs.untitled')}
          />
          <ShareMenu key={page.id} pageId={page.id} shareToken={page.share_token} />
        </div>

        {/* Breadcrumbs + save state */}
        <div className="flex items-center gap-1 mt-2 flex-wrap">
          <Link href={docsBasePath} className="text-xs text-fg-subtle hover:text-fg-muted transition-colors">
            Dokumenty
          </Link>
          {breadcrumbs.map((crumb) => (
            <span key={crumb.id} className="flex items-center gap-1">
              <ChevronRight size={10} className="text-fg-subtle" />
              <Link
                href={`${docsBasePath}/${crumb.id}`}
                className="text-xs text-fg-subtle hover:text-fg-muted transition-colors"
              >
                {crumb.icon && <span className="mr-0.5">{crumb.icon}</span>}
                {crumb.title}
              </Link>
            </span>
          ))}
          <ChevronRight size={10} className="text-fg-subtle" />
          <span className="text-xs text-fg-muted">
            {page.icon && <span className="mr-0.5">{page.icon}</span>}
            {page.title}
          </span>
          <SaveStatus status={autosave.status} />
        </div>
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
    </div>
  );
};

export default PageEditor;
