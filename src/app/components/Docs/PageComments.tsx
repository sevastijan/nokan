'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { Bot, Check, Crosshair, MessageSquare, RotateCcw, Trash2 } from 'lucide-react';
import { useCreateWikiCommentMutation, useDeleteWikiCommentMutation, useResolveWikiThreadMutation } from '@/app/store/apiSlice';
import type { CommentThreadData } from '@/app/hooks/usePageComments';
import type { WikiComment } from '@/app/types/wikiTypes';
import { formatDate } from '@/app/utils/helpers';
import { agentName, waitingAgents } from '@/lib/agent-mention';
import Avatar from '../Avatar/Avatar';
import CommentComposer from './CommentComposer';

interface PageCommentsProps {
     pageId: string;
     userId?: string;
     threads: CommentThreadData[];
     /** Thread opened from a margin marker; scrolled to and highlighted. */
     activeThreadId: string | null;
     /** Scrolls the editor to a pinned block. */
     onShowInText: (blockId: string) => void;
     /** Whether a pinned block still exists on the page. */
     blockExists: (blockId: string) => boolean;
}

/**
 * Comments of a documentation page: threads on the whole page or pinned to a
 * place in it (from the selection toolbar or a block's menu), with replies,
 * resolve/reopen, and @Midas / @Calliope to ask an AI agent (it answers in the thread).
 * Opens on the thread named by `?comment=<id>` or picked from a margin marker.
 *
 * @param props - Page, user, threads and navigation callbacks
 * @returns The comments section
 */
const PageComments = ({ pageId, userId, threads, activeThreadId, onShowInText, blockExists }: PageCommentsProps) => {
     const { t } = useTranslation();
     const params = useSearchParams();
     const linkedId = params.get('comment');
     const [createComment] = useCreateWikiCommentMutation();
     const [showResolved, setShowResolved] = useState(false);
     const sectionRef = useRef<HTMLElement>(null);

     const linkedRoot = useMemo(() => {
          const hit = threads.find((th) => th.root.id === linkedId || th.replies.some((r) => r.id === linkedId));
          return hit?.root.id ?? null;
     }, [threads, linkedId]);
     const focusRoot = activeThreadId ?? linkedRoot;
     const focusId = activeThreadId ?? linkedId;
     const open = threads.filter((th) => !th.root.resolved_at || th.root.id === focusRoot);
     const resolved = threads.filter((th) => th.root.resolved_at && th.root.id !== focusRoot);

     // Scroll to the linked or picked comment (only in the visible copy of the page).
     useEffect(() => {
          if (!focusId || !sectionRef.current || sectionRef.current.offsetParent === null) return;
          sectionRef.current.querySelector(`[data-comment-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
     }, [focusId, threads.length]);

     const threadProps = { pageId, userId, focusId, focusRoot, onShowInText, blockExists };

     return (
          <section ref={sectionRef} className="mt-12 border-t border-border-subtle pt-6" aria-labelledby={`comments-${pageId}`}>
               <h2 id={`comments-${pageId}`} className="mb-1 flex items-center gap-2 text-sm font-semibold text-fg">
                    <MessageSquare size={14} />
                    {t('docs.comments.title', 'Komentarze')}
                    {open.length > 0 && <span className="text-fg-subtle font-normal">{open.length}</span>}
               </h2>
               <p className="mb-3 text-xs text-fg-subtle">{t('docs.comments.pinHint', 'Żeby skomentować konkretne miejsce, zaznacz tekst i kliknij „Komentuj” albo wybierz „Komentuj” w menu bloku (uchwyt ⋮⋮ obok linii).')}</p>

               <CommentComposer
                    placeholder={t('docs.comments.placeholder', 'Skomentuj całą stronę. @Midas albo @Calliope oznacza agenta AI.')}
                    submitLabel={t('docs.comments.send', 'Komentuj')}
                    onSubmit={async (content) => {
                         await createComment({ page_id: pageId, content }).unwrap();
                    }}
               />

               <div className="mt-4 space-y-3">
                    {open.map((th) => (
                         <CommentThread key={th.root.id} root={th.root} replies={th.replies} {...threadProps} />
                    ))}
               </div>

               {resolved.length > 0 && (
                    <div className="mt-4">
                         <button type="button" onClick={() => setShowResolved((v) => !v)} className="text-xs text-fg-subtle hover:text-fg">
                              {showResolved ? t('docs.comments.hideResolved', 'Ukryj rozwiązane') : t('docs.comments.showResolved', 'Pokaż rozwiązane ({{count}})', { count: resolved.length })}
                         </button>
                         {showResolved && (
                              <div className="mt-3 space-y-3 opacity-70">
                                   {resolved.map((th) => (
                                        <CommentThread key={th.root.id} root={th.root} replies={th.replies} {...threadProps} />
                                   ))}
                              </div>
                         )}
                    </div>
               )}
          </section>
     );
};

interface CommentThreadProps {
     pageId: string;
     root: WikiComment;
     replies: WikiComment[];
     userId?: string;
     focusId: string | null;
     focusRoot: string | null;
     onShowInText: (blockId: string) => void;
     blockExists: (blockId: string) => boolean;
}

/**
 * One thread: quote, root comment, replies, reply box, resolve/reopen.
 *
 * @param props - Thread data and the current user
 * @returns The thread card
 */
const CommentThread = ({ pageId, root, replies, userId, focusId, focusRoot, onShowInText, blockExists }: CommentThreadProps) => {
     const { t } = useTranslation();
     const [replying, setReplying] = useState(false);
     const [createComment] = useCreateWikiCommentMutation();
     const [deleteComment] = useDeleteWikiCommentMutation();
     const [resolveThread] = useResolveWikiThreadMutation();
     const all = [root, ...replies];
     const waitingFor = [...new Set(all.flatMap(waitingAgents))].map(agentName);
     const answeredBy = waitingFor.length ? [] : [...new Set(all.flatMap((c) => c.mentioned_agents ?? []))].map(agentName);

     return (
          <article className={`rounded-lg border bg-bg-raised/40 p-3 ${root.id === focusRoot ? 'border-accent' : 'border-border-subtle'}`}>
               {root.block_id ? (
                    <ThreadAnchor quote={root.quote} exists={blockExists(root.block_id)} onShow={() => onShowInText(root.block_id!)} />
               ) : (
                    root.quote && <blockquote className="mb-2 border-l-2 border-accent pl-2 text-xs italic text-fg-muted line-clamp-3">{root.quote}</blockquote>
               )}
               <div className="space-y-3">
                    {all.map((c) => (
                         <CommentItem key={c.id} comment={c} highlighted={c.id === focusId} canDelete={!!userId && c.author.id === userId && c.source !== 'mcp'} onDelete={() => deleteComment({ id: c.id, page_id: pageId })} />
                    ))}
               </div>
               <div className="mt-2 flex items-center gap-3 text-xs">
                    {!replying && (
                         <button type="button" onClick={() => setReplying(true)} className="text-accent-text hover:underline">
                              {t('docs.comments.reply', 'Odpowiedz')}
                         </button>
                    )}
                    <button
                         type="button"
                         onClick={() => resolveThread({ id: root.id, resolved: !root.resolved_at, page_id: pageId })}
                         className="flex items-center gap-1 text-fg-subtle hover:text-fg"
                    >
                         {root.resolved_at ? <RotateCcw size={11} /> : <Check size={11} />}
                         {root.resolved_at ? t('docs.comments.reopen', 'Otwórz ponownie') : t('docs.comments.resolve', 'Rozwiązane')}
                    </button>
                    {waitingFor.length > 0 && (
                         <span className="ml-auto flex items-center gap-1 text-fg-subtle">
                              <Bot size={11} /> {t('docs.comments.waitingForAgent', 'Czeka na odpowiedź: {{name}}', { name: waitingFor.join(', ') })}
                         </span>
                    )}
                    {answeredBy.length > 0 && (
                         <span className="ml-auto flex items-center gap-1 text-fg-subtle">
                              <Bot size={11} /> {t('docs.comments.agentAnsweredAll', 'Odpowiedź: {{name}}', { name: answeredBy.join(', ') })}
                         </span>
                    )}
               </div>
               {replying && (
                    <div className="mt-2">
                         <CommentComposer
                              autoFocus
                              placeholder={t('docs.comments.replyPlaceholder', 'Odpowiedz w wątku…')}
                              submitLabel={t('docs.comments.reply', 'Odpowiedz')}
                              onSubmit={async (content) => {
                                   await createComment({ page_id: pageId, parent_id: root.id, content }).unwrap();
                                   setReplying(false);
                              }}
                              onCancel={() => setReplying(false)}
                         />
                    </div>
               )}
          </article>
     );
};

interface ThreadAnchorProps {
     quote: string | null;
     exists: boolean;
     onShow: () => void;
}

/**
 * Head of a pinned thread: the commented passage, which scrolls to it in the
 * page, or a note that the passage was deleted.
 *
 * @param props - Quote, whether the block still exists, and the jump callback
 * @returns The anchor line
 */
const ThreadAnchor = ({ quote, exists, onShow }: ThreadAnchorProps) => {
     const { t } = useTranslation();
     if (!exists) {
          return (
               <p className="mb-2 border-l-2 border-border pl-2 text-xs italic text-fg-subtle line-clamp-2">
                    {t('docs.comments.anchorGone', 'Fragment usunięty ze strony')}
                    {quote ? `: „${quote}”` : ''}
               </p>
          );
     }
     return (
          <button type="button" onClick={onShow} className="group mb-2 flex w-full items-start gap-2 border-l-2 border-accent pl-2 text-left" title={t('docs.comments.showInText', 'Pokaż w tekście')}>
               <span className="flex-1 text-xs italic text-fg-muted line-clamp-3">{quote || t('docs.comments.pinnedBlock', 'Komentarz do elementu strony')}</span>
               <span className="flex shrink-0 items-center gap-1 text-caption text-accent-text opacity-70 group-hover:opacity-100">
                    <Crosshair size={11} />
                    {t('docs.comments.showInText', 'Pokaż w tekście')}
               </span>
          </button>
     );
};

interface CommentItemProps {
     comment: WikiComment;
     highlighted: boolean;
     canDelete: boolean;
     onDelete: () => void;
}

/**
 * One comment. Agent replies (written through MCP) are shown as the agent, not
 * as the account it acts for.
 *
 * @param props - Comment and actions
 * @returns The comment row
 */
const CommentItem = ({ comment, highlighted, canDelete, onDelete }: CommentItemProps) => {
     const { t } = useTranslation();
     const isAgent = comment.source === 'mcp';
     return (
          <div data-comment-id={comment.id} className={`flex items-start gap-2 ${highlighted ? 'rounded-md bg-accent/10 -mx-1 px-1 py-1' : ''}`}>
               {isAgent ? (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/20 text-accent-text">
                         <Bot size={13} />
                    </span>
               ) : (
                    <Avatar src={comment.author.avatar_url || undefined} alt={comment.author.name} size={24} />
               )}
               <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                         <span className="font-medium text-fg">{isAgent ? agentName(comment.agent) : comment.author.name}</span>
                         {isAgent && <span className="rounded bg-accent/15 px-1 text-caption text-accent-text">{t('docs.comments.agentBadge', 'agent AI')}</span>}
                         <span className="text-fg-subtle">{formatDate(comment.created_at)}</span>
                         {canDelete && (
                              <button type="button" onClick={onDelete} aria-label={t('common.delete', 'Usuń')} className="ml-auto text-fg-subtle hover:text-red-500">
                                   <Trash2 size={11} />
                              </button>
                         )}
                    </div>
                    <div className="prose prose-sm max-w-none text-sm text-fg-muted prose-p:my-1 prose-a:text-accent-text prose-strong:text-fg prose-code:text-accent-text break-words">
                         <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>{comment.content}</ReactMarkdown>
                    </div>
               </div>
          </div>
     );
};

export default PageComments;
