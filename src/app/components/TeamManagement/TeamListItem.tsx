import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import { Users, Pencil, Trash2 } from 'lucide-react';
import Avatar from '../Avatar/Avatar';
import { TeamListItemProps } from '@/app/types/globalTypes';

// Helper function to get display values
const getDisplayData = (user: { name?: string | null; image?: string | null; custom_name?: string | null; custom_image?: string | null; email?: string }) => ({
     name: user.custom_name || user.name || user.email || 'User',
     image: user.custom_image || user.image,
});

const TeamListItem = ({ team, onEditTeam, onDeleteTeam, availableUsers }: TeamListItemProps) => {
     const { t } = useTranslation();

     // All members of this team
     const teamMembers = availableUsers.filter((user) => team.users.some((member) => member.user_id === user.id));

     // **Find the creator (owner) by ID**
     const creator = availableUsers.find((u) => u.id === team.owner_id);
     const creatorDisplay = creator ? getDisplayData(creator) : null;

     return (
          <div className="bg-bg-raised/80 backdrop-blur-sm border border-border/50 rounded-2xl p-6 hover:border-border-control transition-all duration-200 group hover:shadow-lg min-h-[280px] flex flex-col">
               {/* Header */}
               <div className="flex items-start justify-between mb-6">
                    <div className="flex items-center space-x-3">
                         <div className="p-3 bg-accent/10 rounded-xl">
                              <Users className="w-6 h-6 text-accent-text" />
                         </div>
                         <div>
                              <h4
                                   className="font-semibold text-xl text-fg transition-colors leading-tight"
                                   dangerouslySetInnerHTML={{
                                        __html: DOMPurify.sanitize(team.name),
                                   }}
                              />
                              <p className="text-fg-muted text-sm mt-1">
                                   {teamMembers.length} {t('teams.member', { count: teamMembers.length })}
                              </p>
                              {creatorDisplay && (
                                   <span className="inline-flex items-center text-xs text-fg-subtle bg-bg-active/40 px-2 py-0.5 rounded-md mt-1.5">
                                        {t('teams.createdBy')} {creatorDisplay.name}
                                   </span>
                              )}
                         </div>
                    </div>
               </div>

               {/* Member list */}
               <div className="flex-1 mb-6">
                    <p className="text-fg-muted text-sm font-medium mb-4">{t('teams.teamMembers')}</p>
                    <div className="space-y-3">
                         {teamMembers.slice(0, 4).map((user) => {
                              const userDisplay = getDisplayData(user);
                              return (
                                   <div key={user.id} className="flex items-center gap-3 bg-bg-active/30 rounded-xl px-4 py-3 hover:bg-bg-hover/50 transition-colors">
                                        {userDisplay.image ? <Avatar src={userDisplay.image} alt={userDisplay.name} size={32} /> : <div className="w-8 h-8 bg-bg-active rounded-full" />}
                                        <div className="flex-1 min-w-0">
                                             <p className="text-fg text-sm font-medium truncate">{userDisplay.name}</p>
                                             <p className="text-fg-muted text-xs truncate">{user.email}</p>
                                        </div>
                                   </div>
                              );
                         })}
                         {teamMembers.length > 4 && (
                              <div className="flex items-center justify-center bg-bg-active/30 rounded-xl px-4 py-3">
                                   <span className="text-fg-muted text-sm font-medium">{t('teams.more', { count: teamMembers.length - 4 })}</span>
                              </div>
                         )}
                         {teamMembers.length === 0 && (
                              <div className="text-center py-4">
                                   <p className="text-fg-subtle text-sm">{t('teams.noMembersAssigned')}</p>
                              </div>
                         )}
                    </div>
               </div>

               {/* Actions */}
               <div className="flex gap-3 pt-4 border-t border-border/50">
                    <button
                         onClick={() => onEditTeam(team)}
                         className="flex-1 bg-bg-active/50 hover:bg-bg-hover/50 text-fg font-medium px-4 py-3 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 border border-border-control"
                    >
                         <Pencil className="w-4 h-4" />
                         {t('teams.editTeam')}
                    </button>
                    <button
                         onClick={() => onDeleteTeam(team.id)}
                         className="bg-red-600/20 hover:bg-red-600/30 text-danger hover:text-danger font-medium px-4 py-3 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 border border-red-500/30 hover:border-red-400/50"
                    >
                         <Trash2 className="w-4 h-4" />
                    </button>
               </div>
          </div>
     );
};

export default TeamListItem;
