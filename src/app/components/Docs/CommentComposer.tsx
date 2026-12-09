'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AtSign, Bot, X } from 'lucide-react';
import { AGENTS, type Agent } from '@/lib/agent-mention';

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

/** An "@..." word being typed and the agents it could become. */
interface Suggestion {
     /** Start index of the partial handle (the "@"). */
     start: number;
     agents: Agent[];
}

/**
 * Finds an "@..." word being typed at the cursor that could become an agent handle.
 *
 * @param text - Box content
 * @param cursor - Caret position
 * @returns The partial handle and the matching agents, or null
 */
function suggestionAt(text: string, cursor: number): Suggestion | null {
     const match = /(^|\s)@([\p{L}]*)$/u.exec(text.slice(0, cursor));
     if (!match) return null;
     const typed = match[2].toLowerCase();
     const agents = AGENTS.filter((a) => a.name.toLowerCase().startsWith(typed));
     return agents.length ? { start: cursor - match[2].length - 1, agents } : null;
}

/**
 * Comment box with agent suggestions: typing "@" offers every agent ("@ca"
 * narrows to Calliope); arrows pick, Enter or Tab inserts. One button per
 * agent inserts its handle. Ctrl/Cmd+Enter sends.
 *
 * @param props - Labels, callbacks and the optional quote
 * @returns The composer
 */
const CommentComposer = ({ placeholder, submitLabel, onSubmit, onCancel, quote, onClearQuote, autoFocus }: CommentComposerProps) => {
     const { t } = useTranslation();
     const [text, setText] = useState('');
     const [sending, setSending] = useState(false);
     const [error, setError] = useState<string | null>(null);
     const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
     const [picked, setPicked] = useState(0);
     const boxRef = useRef<HTMLTextAreaElement>(null);

     const showSuggestion = (next: Suggestion | null) => {
          setSuggestion(next);
          setPicked(0);
     };

     const insertHandle = (agent: Agent, start: number | null) => {
          const handle = `@${agent.name}`;
          const box = boxRef.current;
          const cursor = box?.selectionStart ?? text.length;
          const from = start ?? cursor;
          const before = text.slice(0, from);
          const spacer = before && !/\s$/.test(before) ? ' ' : '';
          const next = `${before}${spacer}${handle} ${text.slice(cursor)}`;
          setText(next);
          showSuggestion(null);
          const caret = before.length + spacer.length + handle.length + 1;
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
               showSuggestion(null);
          } catch {
               setError(t('docs.comments.sendError', 'Nie udało się wysłać komentarza. Spróbuj ponownie.'));
          } finally {
               setSending(false);
          }
     };

     const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
          if (suggestion && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
               e.preventDefault();
               const n = suggestion.agents.length;
               setPicked((p) => (p + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
               return;
          }
          if (suggestion && (e.key === 'Enter' || e.key === 'Tab') && !e.metaKey && !e.ctrlKey) {
               e.preventDefault();
               insertHandle(suggestion.agents[picked] ?? suggestion.agents[0], suggestion.start);
               return;
          }
          if (e.key === 'Escape' && suggestion) {
               showSuggestion(null);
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
                              showSuggestion(suggestionAt(e.target.value, e.target.selectionStart));
                         }}
                         onKeyDown={onKeyDown}
                         onBlur={() => setTimeout(() => showSuggestion(null), 150)}
                         className="w-full resize-y bg-transparent px-3 py-2 text-sm text-fg placeholder:text-fg-subtle outline-none"
                    />
                    {suggestion && (
                         <div role="listbox" className="absolute left-3 top-full z-30 -mt-1 flex flex-col overflow-hidden rounded-lg border border-border bg-bg-raised py-1 shadow-xl">
                              {suggestion.agents.map((agent, i) => (
                                   <button
                                        key={agent.id}
                                        type="button"
                                        role="option"
                                        aria-selected={i === picked}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onMouseEnter={() => setPicked(i)}
                                        onClick={() => insertHandle(agent, suggestion.start)}
                                        className={`flex items-center gap-2 px-3 py-1.5 text-left text-sm text-fg ${i === picked ? 'bg-bg-hover' : ''}`}
                                   >
                                        <Bot size={14} className="text-accent-text" />@{agent.name}
                                        <span className="text-xs text-fg-subtle">{t(`docs.comments.agentHint.${agent.id}`, agent.hint)}</span>
                                   </button>
                              ))}
                         </div>
                    )}
               </div>
               <div className="flex items-center gap-2 px-2 pb-2">
                    {AGENTS.map((agent) => (
                         <button
                              key={agent.id}
                              type="button"
                              onClick={() => insertHandle(agent, null)}
                              title={t('docs.comments.tagAgentName', 'Oznacz agenta {{name}}', { name: agent.name })}
                              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-fg-subtle hover:bg-bg-hover hover:text-fg"
                         >
                              <AtSign size={12} />
                              {agent.name}
                         </button>
                    ))}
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
