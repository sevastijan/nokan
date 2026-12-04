'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { Bot, Check, MessageSquare, RotateCcw, Trash2 } from 'lucide-react';
import { useCreateWikiCommentMutation, useDeleteWikiCommentMutation, useGetWikiCommentsQuery, useResolveWikiThreadMutation } from '@/app/store/apiSlice';
import type { WikiComment } from '@/app/types/wikiTypes';
import { formatDate } from '@/app/utils/helpers';
import { AGENT_NAME } from '@/lib/agent-mention';
import Avatar from '../Avatar/Avatar';
import CommentComposer from './CommentComposer';

/** How often the panel looks for new comments (agent replies arrive this way). */
const POLL_MS = 30_000;
const MAX_QUOTE = 500;

interface PageCommentsProps {
     pageId: string;
     userId?: string;
     /** Editor container: a text selection inside it becomes the new thread's quote. */
     editorRef: RefObject<HTMLElement | null>;
}

/**
 * Keeps the latest non-empty text selection made inside an element.
 *
 * @param ref - Element whose selections count
 * @returns The selected text (trimmed, capped) and a setter to clear it
 */
function useSelectionQuote(ref: RefObject<HTMLElement | null>): [string | null, (q: string | null) => void] {
     const [quote, setQuote] = useState<string | null>(null);
     useEffect(() => {
          const onSelection = () => {
               const sel = document.getSelection();
               const root = ref.current;
               if (!sel || sel.isCollapsed || !root || !sel.anchorNode || !root.contains(sel.anchorNode)) return;
               const text = sel.toString().replace(/\s+/g, ' ').trim();
               if (text) setQuote(text.slice(0, MAX_QUOTE));
          };
          document.addEventListener('selectionchange', onSelection);
          return () => document.removeEventListener('selectionchange', onSelection);
     }, [ref]);
     return [quote, setQuote];
}

/**
 * Comments of a documentation page: threads with replies, optional quoted
 * passage, resolve/reopen, and @Midas to ask the AI agent (it answers in the
 * thread). Opens on the thread named by `?comment=<id>`.
 *
 * @param props - Page, current user and the editor element
 * @returns The comments section
 */
const PageComments = ({ pageId, userId, editorRef }: PageCommentsProps) => {
     const { t } = useTranslation();
     const params = useSearchParams();
     const focusId = params.get('comment');
     const { data: comments = [] } = useGetWikiCommentsQuery(pageId, { pollingInterval: POLL_MS, refetchOnFocus: true, refetchOnMountOrArgChange: true });
     const [createComment] = useCreateWikiCommentMutation();
     const [quote, setQuote] = useSelectionQuote(editorRef);
     const [showResolved, setShowResolved] = useState(false);
     const sectionRef = useRef<HTMLElement>(null);

     const threads = useMemo(() => {
          const roots = comments.filter((c) => !c.parent_id);
          return roots.map((root) => ({ root, replies: comments.filter((c) => c.parent_id === root.id) }));
     }, [comments]);
     const focusRoot = useMemo(() => {
          const target = comments.find((c) => c.id === focusId);
          return target ? (target.parent_id ?? target.id) : null;
     }, [comments, focusId]);
     const open = threads.filter((th) => !th.root.resolved_at || th.root.id === focusRoot);
     const resolved = threads.filter((th) => th.root.resolved_at && th.root.id !== focusRoot);

     // Scroll to the comment from the link once it is loaded (only in the visible copy of the page).
     useEffect(() => {
          if (!focusId || !sectionRef.current || sectionRef.current.offsetParent === null) return;
          sectionRef.current.querySelector(`[data-comment-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
     }, [focusId, comments.length]);

     const startThread = async (content: string) => {
          await createComment({ page_id: pageId, content, quote }).unwrap();
          setQuote(null);
     };

     return (
          <section ref={sectionRef} className="mt-12 border-t border-border-subtle pt-6" aria-labelledby={`comments-${pageId}`}>
               <h2 id={`comments-${pageId}`} className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
                    <MessageSquare size={14} />
                    {t('docs.comments.title', 'Komentarze')}
                    {open.length > 0 && <span className="text-fg-subtle font-normal">{open.length}</span>}
               </h2>

               <CommentComposer
                    placeholder={t('docs.comments.placeholder', 'Skomentuj stronę (zaznacz fragment tekstu, żeby go zacytować). @Midas oznacza agenta AI.')}
                    submitLabel={t('docs.comments.send', 'Komentuj')}
                    onSubmit={startThread}
                    quote={quote}
                    onClearQuote={() => setQuote(null)}
               />

               <div className="mt-4 space-y-3">
                    {open.map((th) => (
                         <CommentThread key={th.root.id} pageId={pageId} root={th.root} replies={th.replies} userId={userId} focusId={focusId} />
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
                                        <CommentThread key={th.root.id} pageId={pageId} root={th.root} replies={th.replies} userId={userId} focusId={focusId} />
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
}

/**
 * One thread: quote, root comment, replies, reply box, resolve/reopen.
 *
 * @param props - Thread data and the current user
 * @returns The thread card
 */
const CommentThread = ({ pageId, root, replies, userId, focusId }: CommentThreadProps) => {
     const { t } = useTranslation();
     const [replying, setReplying] = useState(false);
     const [createComment] = useCreateWikiCommentMutation();
     const [deleteComment] = useDeleteWikiCommentMutation();
     const [resolveThread] = useResolveWikiThreadMutation();
     const all = [root, ...replies];
     const waitingForAgent = all.some((c) => c.mentions_agent && !c.agent_handled_at);
     const agentAnswered = !waitingForAgent && all.some((c) => c.mentions_agent);

     return (
          <article className={`rounded-lg border bg-bg-raised/40 p-3 ${all.some((c) => c.id === focusId) ? 'border-accent' : 'border-border-subtle'}`}>
               {root.quote && <blockquote className="mb-2 border-l-2 border-accent pl-2 text-xs italic text-fg-muted line-clamp-3">{root.quote}</blockquote>}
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
                    {waitingForAgent && (
                         <span className="ml-auto flex items-center gap-1 text-fg-subtle">
                              <Bot size={11} /> {t('docs.comments.waitingForAgent', 'Czeka na odpowiedź {{name}}', { name: AGENT_NAME })}
                         </span>
                    )}
                    {agentAnswered && (
                         <span className="ml-auto flex items-center gap-1 text-fg-subtle">
                              <Bot size={11} /> {t('docs.comments.agentAnswered', '{{name}} odpowiedział', { name: AGENT_NAME })}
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
                         <span className="font-medium text-fg">{isAgent ? AGENT_NAME : comment.author.name}</span>
                         {isAgent && <span className="rounded bg-accent/15 px-1 text-[10px] text-accent-text">{t('docs.comments.agentBadge', 'agent AI')}</span>}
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
