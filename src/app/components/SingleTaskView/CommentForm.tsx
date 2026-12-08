import { useCallback } from 'react';
import { FaTimes } from 'react-icons/fa';
import { useTranslation } from 'react-i18next';
import { CommentFormProps } from '@/app/types/globalTypes';
import CommentEditor from './CommentEditor';
import type { User } from '@/app/types/globalTypes';

const CommentForm = ({
     currentUser,
     taskId,
     onAddComment,
     replyingTo,
     onCancelReply,
     teamMembers = [],
}: CommentFormProps & {
     replyingTo?: { id: string; authorName: string };
     onCancelReply?: () => void;
     teamMembers: User[];
}) => {
     const { t } = useTranslation();

     const handleSubmit = useCallback((html: string) => {
          onAddComment(html);
          onCancelReply?.();
     }, [onAddComment, onCancelReply]);

     return (
          <div>
               <div className="flex-1">
                    {replyingTo && (
                         <div className="text-caption text-accent-text mb-1.5 flex items-center gap-2">
                              <span>{t('comments.replyTo', { name: replyingTo.authorName })}</span>
                              <button onClick={onCancelReply} className="text-fg-subtle hover:text-fg-muted">
                                   <FaTimes size={10} />
                              </button>
                         </div>
                    )}
                    <CommentEditor
                         placeholder={replyingTo ? t('comments.replyPlaceholder') : t('comments.addPlaceholder')}
                         teamMembers={teamMembers}
                         onSubmit={handleSubmit}
                         taskId={taskId}
                    />
                    <div className="flex items-center justify-end mt-1">
                         <span className="text-caption text-fg-subtle">Enter — wyślij · Shift+Enter — nowa linia · @ — oznacz</span>
                    </div>
               </div>
          </div>
     );
};

export default CommentForm;
