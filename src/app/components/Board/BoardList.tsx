import { PenIcon, Trash2Icon } from 'lucide-react';
import type { BoardWithCounts } from '@/app/types/globalTypes';

interface BoardListProps {
     boards: BoardWithCounts[];
     onEdit: (boardId: string) => void;
     onDelete: (boardId: string) => void;
}

const BoardList = ({ boards, onEdit, onDelete }: BoardListProps) => {
     if (!boards || boards.length === 0) {
          return <div className="text-fg-muted text-center py-8">No boards found. Create one to get started.</div>;
     }

     return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
               {boards.map((b) => (
                    <div key={b.id} className="relative bg-bg-raised/60 p-4 rounded-lg border border-border hover:bg-bg-hover transition-colors group">
                         <div>
                              <h3 className="text-lg font-semibold text-fg truncate">{b.title}</h3>
                              <p className="text-sm text-fg-muted mt-1">
                                   Tasks: {b._count?.tasks ?? 0} | Team: {b._count?.teamMembers ?? 0}
                              </p>
                         </div>

                         <div className="absolute top-3 right-3 flex gap-3 opacity-0 group-hover:opacity-100 transition">
                              <button onClick={() => onEdit(b.id)} className="text-accent-text hover:text-accent-text" title="Edit board">
                                   <PenIcon className="w-4 h-4" />
                              </button>
                              <button onClick={() => onDelete(b.id)} className="text-danger hover:text-danger" title="Delete board">
                                   <Trash2Icon className="w-4 h-4" />
                              </button>
                         </div>
                    </div>
               ))}
          </div>
     );
};

export default BoardList;
