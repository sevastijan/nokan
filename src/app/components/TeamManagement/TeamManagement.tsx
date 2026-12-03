'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Button, Stat } from '@/components/ui';
import { usePageHeader } from '@/components/layout';
import { motion } from 'framer-motion';
import DOMPurify from 'dompurify';
import TeamList from './TeamList';
import TeamFormModal from './TeamFormModal';
import Loader from '../Loader';
import { Team } from '@/app/types/globalTypes';

import {
     useGetCurrentUserQuery,
     useGetMyBoardsQuery,
     useGetMyTeamsQuery,
     useAddTeamMutation,
     useUpdateTeamMutation,
     useDeleteTeamMutation,
     useUpdateTeamBoardsMutation,
     useGetAllUsersQuery,
} from '@/app/store/apiSlice';

const TeamManagement = () => {
     const { t } = useTranslation();
     const { data: session, status } = useSession();

     const { data: currentUser, isLoading: loadingUser } = useGetCurrentUserQuery(session!, {
          skip: status !== 'authenticated' || !session,
     });
     const ownerId = currentUser?.id ?? '';

     // fetch all boards
     const { data: boards = [], isLoading: loadingBoards } = useGetMyBoardsQuery(ownerId, { skip: !ownerId });

     // fetch all teams owned or joined
     const { data: teamsAll = [], isLoading: loadingTeams } = useGetMyTeamsQuery(ownerId, { skip: !ownerId });

     // RTK mutations
     const [addTeam, { isLoading: isAdding }] = useAddTeamMutation();
     const [updateTeam, { isLoading: isUpdating }] = useUpdateTeamMutation();
     const [deleteTeam] = useDeleteTeamMutation();
     const [updateTeamBoards] = useUpdateTeamBoardsMutation();

     // Fetch all users using RTK Query (includes custom_name and custom_image)
     const { data: availableUsers = [] } = useGetAllUsersQuery();

     // modal state
     const [isModalOpen, setIsModalOpen] = useState(false);
     const [editingTeamId, setEditingTeamId] = useState<string | null>(null);

     const [newTeamName, setNewTeamName] = useState('');
     const [newTeamMembers, setNewTeamMembers] = useState<string[]>([]);

     const [editedTeamName, setEditedTeamName] = useState('');
     const [editedTeamMembers, setEditedTeamMembers] = useState<string[]>([]);

     // multiple boards selection
     const [modalBoardIds, setModalBoardIds] = useState<string[]>([]);


     const openCreate = () => {
          setEditingTeamId(null);
          setNewTeamName('');
          setNewTeamMembers([]);
          setEditedTeamName('');
          setEditedTeamMembers([]);
          setModalBoardIds([]);
          setIsModalOpen(true);
     };

     const openEdit = (team: Team) => {
          setEditingTeamId(team.id);
          setEditedTeamName(team.name);
          setEditedTeamMembers(team.users.map((u) => u.user_id));
          setModalBoardIds(team.board_id?.split(',') ?? []);
          setIsModalOpen(true);
     };

     const closeModal = () => {
          setIsModalOpen(false);
          setEditingTeamId(null);
          setModalBoardIds([]);
     };

     const handleCreate = async () => {
          if (!newTeamName.trim() || modalBoardIds.length === 0) {
               alert(t('teams.provideNameAndBoard'));
               return;
          }
          const created = await addTeam({
               name: DOMPurify.sanitize(newTeamName),
               owner_id: ownerId,
               members: newTeamMembers,
          }).unwrap();

          await updateTeamBoards({
               teamId: created.id,
               boardIds: modalBoardIds,
          }).unwrap();

          closeModal();
     };

     const handleUpdate = async () => {
          if (!editingTeamId || !editedTeamName.trim() || modalBoardIds.length === 0) {
               alert(t('teams.provideNameAndBoard'));
               return;
          }
          await updateTeam({
               id: editingTeamId,
               name: DOMPurify.sanitize(editedTeamName),
               owner_id: ownerId,
               members: editedTeamMembers,
          }).unwrap();

          await updateTeamBoards({
               teamId: editingTeamId,
               boardIds: modalBoardIds,
          }).unwrap();

          closeModal();
     };

     const handleSubmit = editingTeamId ? handleUpdate : handleCreate;

     const handleDelete = async (id: string) => {
          if (confirm(t('teams.deleteConfirm'))) {
               await deleteTeam(id).unwrap();
          }
     };

     const loadingOverall = loadingUser || loadingBoards || loadingTeams;

     usePageHeader({
          primaryAction: (
               <Button variant="primary" leadingIcon={<Plus />} onClick={openCreate}>
                    {t('teams.createNewTeam')}
               </Button>
          ),
     });

     if (loadingOverall) {
          return <Loader text={t('teams.loading')} />;
     }

     const stats = [
          { label: t('teams.teamsLabel'), value: teamsAll.length },
          { label: t('teams.availableUsers'), value: availableUsers.length },
          { label: t('teams.boardsLabel'), value: boards.length },
     ];

     return (
          <div>
               <div className="mx-auto max-w-content px-4 py-6 md:px-6">
                    <p className="mb-4 text-small text-fg-muted">{t('teams.manageTeamsDesc')}</p>
                    <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                         {stats.map((stat) => (
                              <Stat key={stat.label} label={stat.label} value={stat.value} />
                         ))}
                    </div>

                    {/* Team List */}
                    <motion.div
                         initial={{ opacity: 0, y: 10 }}
                         animate={{ opacity: 1, y: 0 }}
                         transition={{ duration: 0.4, delay: 0.2 }}
                    >
                         <TeamList teams={teamsAll} onEditTeam={openEdit} onDeleteTeam={handleDelete} availableUsers={availableUsers} />
                         {(isAdding || isUpdating) && <p className="text-slate-400 mt-4">{t('teams.savingTeam')}</p>}
                    </motion.div>
               </div>

               {/* Modal */}
               <TeamFormModal
                    isOpen={isModalOpen}
                    onClose={closeModal}
                    onSubmit={handleSubmit}
                    isCreatingTeam={isAdding || isUpdating}
                    editingTeamId={editingTeamId}
                    newTeamName={newTeamName}
                    setNewTeamName={setNewTeamName}
                    newTeamMembers={newTeamMembers}
                    setNewTeamMembers={setNewTeamMembers}
                    editedTeamName={editedTeamName}
                    setEditedTeamName={setEditedTeamName}
                    editedTeamMembers={editedTeamMembers}
                    setEditedTeamMembers={setEditedTeamMembers}
                    availableUsers={availableUsers}
                    boards={boards}
                    selectedBoardIds={modalBoardIds}
                    setSelectedBoardIds={setModalBoardIds}
               />
          </div>
     );
};

export default TeamManagement;
