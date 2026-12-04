'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, Bot, X } from 'lucide-react';
import { AGENT_HANDLE, AGENT_NAME } from '@/lib/agent-mention';

interface CommentComposerProps {
     placeholder: string;
     submitLabel: string;
     /** Sends the text; resolves when saved (the box is cleared then). */
     onSubmit: (content: string) => Promise<void>;
     onCancel?: () => void;
     /** Passage of the page the new thread will quote. */
     quote?: string | null;
     onClearQuote?: () => void;
     autoFocus?: boolean;
}

/**
 * Finds an "@..." word being typed at the cursor that could become the agent handle.
 *
 * @param text - Box content
 * @param cursor - Caret position
 * @returns Start index of the partial handle, or null
 */
function partialHandleAt(text: string, cursor: number): number | null {
     const match = /(^|\s)@([\p{L}]*)$/u.exec(text.slice(0, cursor));
     if (!match) return null;
     return AGENT_NAME.toLowerCase().startsWith(match[2].toLowerCase()) ? cursor - match[2].length - 1 : null;
}

/**
 * Comment box with an @Midas suggestion: typing "@" (or "@mi") offers the agent,
 * Enter or Tab inserts it. Ctrl/Cmd+Enter sends.
 *
 * @param props - Labels, callbacks and the optional quote
 * @returns The composer
 */
const CommentComposer = ({ placeholder, submitLabel, onSubmit, onCancel, quote, onClearQuote, autoFocus }: CommentComposerProps) => {
     const { t } = useTranslation();
     const [text, setText] = useState('');
     const [sending, setSending] = useState(false);
     const [error, setError] = useState<string | null>(null);
     const [suggestAt, setSuggestAt] = useState<number | null>(null);
     const boxRef = useRef<HTMLTextAreaElement>(null);

     const insertHandle = (start: number | null) => {
          const box = boxRef.current;
          const cursor = box?.selectionStart ?? text.length;
          const from = start ?? cursor;
          const before = text.slice(0, from);
          const spacer = before && !/\s$/.test(before) ? ' ' : '';
          const next = `${before}${spacer}${AGENT_HANDLE} ${text.slice(cursor)}`;
          setText(next);
          setSuggestAt(null);
          const caret = before.length + spacer.length + AGENT_HANDLE.length + 1;
          requestAnimationFrame(() => {
               box?.focus();
               box?.setSelectionRange(caret, caret);
          });
     };

     const submit = async () => {
          const content = text.trim();
          if (!content || sending) return;
          setSending(true);
          setError(null);
          try {
               await onSubmit(content);
               setText('');
               setSuggestAt(null);
          } catch {
               setError(t('docs.comments.sendError', 'Nie udało się wysłać komentarza. Spróbuj ponownie.'));
          } finally {
               setSending(false);
          }
     };

     const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
          if (suggestAt !== null && (e.key === 'Enter' || e.key === 'Tab')) {
               e.preventDefault();
               insertHandle(suggestAt);
               return;
          }
          if (e.key === 'Escape' && suggestAt !== null) {
               setSuggestAt(null);
               return;
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
               e.preventDefault();
               void submit();
          }
     };

     return (
          <div className="rounded-lg border border-border-subtle bg-bg-raised/60 focus-within:border-border">
               {quote && (
                    <div className="flex items-start gap-2 px-3 pt-2 text-xs text-fg-muted">
                         <span className="flex-1 border-l-2 border-accent pl-2 italic line-clamp-2">{quote}</span>
                         {onClearQuote && (
                              <button type="button" onClick={onClearQuote} aria-label={t('docs.comments.clearQuote', 'Usuń cytat')} className="text-fg-subtle hover:text-fg">
                                   <X size={12} />
                              </button>
                         )}
                    </div>
               )}
               <div className="relative">
                    <textarea
                         ref={boxRef}
                         value={text}
                         autoFocus={autoFocus}
                         rows={2}
                         placeholder={placeholder}
                         onChange={(e) => {
                              setText(e.target.value);
                              setSuggestAt(partialHandleAt(e.target.value, e.target.selectionStart));
                         }}
                         onKeyDown={onKeyDown}
                         onBlur={() => setTimeout(() => setSuggestAt(null), 150)}
                         className="w-full resize-y bg-transparent px-3 py-2 text-sm text-fg placeholder:text-fg-subtle outline-none"
                    />
                    {suggestAt !== null && (
                         <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => insertHandle(suggestAt)}
                              className="absolute left-3 top-full z-30 -mt-1 flex items-center gap-2 rounded-lg border border-border bg-bg-raised px-3 py-1.5 text-sm text-fg shadow-xl hover:bg-bg-hover"
                         >
                              <Bot size={14} className="text-accent-text" />
                              {AGENT_HANDLE}
                              <span className="text-xs text-fg-subtle">{t('docs.comments.agentHint', 'agent AI odpowie w wątku')}</span>
                         </button>
                    )}
               </div>
               <div className="flex items-center gap-2 px-2 pb-2">
                    <button
                         type="button"
                         onClick={() => insertHandle(null)}
                         title={t('docs.comments.tagAgent', 'Oznacz Midasa')}
                         className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fg-subtle hover:bg-bg-hover hover:text-fg"
                    >
                         <AtSign size={12} />
                         {AGENT_NAME}
                    </button>
                    {error && <span className="text-xs text-red-500">{error}</span>}
                    <div className="ml-auto flex items-center gap-2">
                         {onCancel && (
                              <button type="button" onClick={onCancel} className="rounded-md px-2 py-1 text-xs text-fg-subtle hover:text-fg">
                                   {t('common.cancel', 'Anuluj')}
                              </button>
                         )}
                         <button
                              type="button"
                              onClick={() => void submit()}
                              disabled={!text.trim() || sending}
                              className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
                         >
                              {submitLabel}
                         </button>
                    </div>
               </div>
          </div>
     );
};

export default CommentComposer;
