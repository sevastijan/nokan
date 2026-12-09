'use client';

import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';
import CommentComposer from './CommentComposer';
import type { CommentAnchor } from './CommentControls';

interface InlineCommentBoxProps {
     anchor: CommentAnchor;
     containerRef: RefObject<HTMLElement | null>;
     onSubmit: (content: string) => Promise<void>;
     onClose: () => void;
}

/**
 * Comment box opened next to the selected passage or block, for a thread
 * pinned to that place.
 *
 * @param props - Anchor, positioned container and callbacks
 * @returns The floating box
 */
const InlineCommentBox = ({ anchor, containerRef, onSubmit, onClose }: InlineCommentBoxProps) => {
     const { t } = useTranslation();
     const ref = useRef<HTMLDivElement>(null);
     const [top, setTop] = useState(0);
     useOutsideClick(ref, onClose);

     useLayoutEffect(() => {
          const box = containerRef.current?.getBoundingClientRect();
          if (!box) return;
          setTop((anchor.rect ? anchor.rect.bottom : box.top) - box.top + 8);
     }, [anchor, containerRef]);

     return (
          <div ref={ref} style={{ top }} className="absolute left-0 right-0 z-40 mx-auto max-w-xl rounded-xl border border-border bg-bg-raised p-2 shadow-2xl" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
               <CommentComposer
                    autoFocus
                    quote={anchor.quote || null}
                    placeholder={t('docs.comments.pinPlaceholder', 'Komentarz do zaznaczonego fragmentu. @Midas albo @Calliope oznacza agenta AI.')}
                    submitLabel={t('docs.comments.send', 'Komentuj')}
                    onSubmit={onSubmit}
                    onCancel={onClose}
               />
          </div>
     );
};

export default InlineCommentBox;
