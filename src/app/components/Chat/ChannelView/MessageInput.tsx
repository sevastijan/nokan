'use client';

import { useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Tallest the field grows before it starts to scroll. */
const MAX_HEIGHT = 160;

/** Props of {@link MessageInput}. */
interface MessageInputProps {
     /** Sends the text; a rejected promise puts it back into the field. */
     onSend: (content: string) => void | Promise<void>;
     placeholder?: string;
     onTyping?: () => void;
}

/** Field that grows with the text; Enter sends, Shift+Enter starts a new line. */
const MessageInput = ({ onSend, placeholder, onTyping }: MessageInputProps) => {
     const { t } = useTranslation();
     const label = placeholder ?? t('chat.writeMessage');
     const [content, setContent] = useState('');
     const fieldRef = useRef<HTMLTextAreaElement>(null);

     const fit = () => {
          const el = fieldRef.current;
          if (!el) return;
          el.style.height = 'auto';
          el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
     };

     const send = async () => {
          const text = content.trim();
          if (!text) return;
          setContent('');
          if (fieldRef.current) fieldRef.current.style.height = 'auto';
          try {
               await onSend(text);
          } catch {
               setContent((current) => current || text);
          }
     };

     return (
          <form
               onSubmit={(event) => {
                    event.preventDefault();
                    void send();
               }}
               className="flex shrink-0 items-end gap-2.5 px-4 pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] md:px-8 md:pb-6"
          >
               <textarea
                    ref={fieldRef}
                    value={content}
                    onChange={(event) => {
                         setContent(event.target.value);
                         fit();
                         onTyping?.();
                    }}
                    onKeyDown={(event) => {
                         if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                         event.preventDefault();
                         void send();
                    }}
                    aria-label={label}
                    placeholder={label}
                    rows={1}
                    className="min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-border-control bg-bg-surface px-5 py-[11px] text-[16px] leading-6 text-fg placeholder:text-fg-muted focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-fg"
               />
               <button type="submit" disabled={!content.trim()} aria-label={t('chat.send')} className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full bg-fg text-bg-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45">
                    <ArrowUp aria-hidden className="size-5" />
               </button>
          </form>
     );
};

export default MessageInput;
