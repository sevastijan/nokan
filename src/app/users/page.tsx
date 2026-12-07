'use client';

import { useState, useMemo, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
     useGetAllClientsQuery,
     useGetAllBoardsQuery,
     useGetClientBoardAssignmentsQuery,
     useAssignClientToBoardMutation,
     useRemoveClientFromBoardMutation,
     useGetAllUsersQuery,
     useSetUserRoleMutation,
} from '@/app/store/apiSlice';
import { useUserRole } from '@/app/hooks/useUserRole';
import Loader from '@/app/components/Loader';
import { X, Users, Search, ChevronRight, UserCheck, UserX, Check, Briefcase, Shield } from 'lucide-react';
import { motion } from 'framer-motion';
import { IconButton, Input } from '@/components/ui';

export default function UsersManagementPage() {
     const { t } = useTranslation();
     const { status: authStatus } = useSession();
     const router = useRouter();
     const { loading: roleLoading, hasManagementAccess } = useUserRole();

     const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
     const [searchTerm, setSearchTerm] = useState('');
     const [boardSearch, setBoardSearch] = useState('');
     const [visibleBoards, setVisibleBoards] = useState(5);

     const { data: clients = [] } = useGetAllClientsQuery();
     const { data: allBoards = [] } = useGetAllBoardsQuery();
     const { data: assignments = [], isFetching: loadingAssignments } = useGetClientBoardAssignmentsQuery(selectedClientId || '', { skip: !selectedClientId });
     const { data: allUsers = [], isLoading: loadingAllUsers } = useGetAllUsersQuery();

     const [assign, { isLoading: assigning }] = useAssignClientToBoardMutation();
     const [remove, { isLoading: removing }] = useRemoveClientFromBoardMutation();
     const [setUserRole, { isLoading: changingRole }] = useSetUserRoleMutation();

     const isProcessing = assigning || removing || changingRole;

     const filteredClients = useMemo(
          () => clients.filter((c) => c.name?.toLowerCase().includes(searchTerm.toLowerCase()) || c.email?.toLowerCase().includes(searchTerm.toLowerCase())),
          [clients, searchTerm],
     );
     const filteredUsers = useMemo(
          () => allUsers.filter((u) => u.name?.toLowerCase().includes(searchTerm.toLowerCase()) || u.email?.toLowerCase().includes(searchTerm.toLowerCase())),
          [allUsers, searchTerm],
     );
     const boardsWithStatus = useMemo(
          () =>
               allBoards.map((board) => {
                    const assignment = assignments.find((a) => a.board_id === board.id);
                    return { ...board, isAssigned: !!assignment, assignmentId: assignment?.id };
               }),
          [allBoards, assignments],
     );
     const filteredBoards = useMemo(() => boardsWithStatus.filter((b) => b.title.toLowerCase().includes(boardSearch.toLowerCase())), [boardsWithStatus, boardSearch]);
     const boardsToShow = useMemo(() => filteredBoards.slice(0, visibleBoards), [filteredBoards, visibleBoards]);
     const selectedClient = useMemo(() => clients.find((c) => c.id === selectedClientId), [clients, selectedClientId]);
     const assignedBoardsCount = useMemo(() => boardsWithStatus.filter((b) => b.isAssigned).length, [boardsWithStatus]);

     const handleAssign = useCallback(
          async (boardId: string) => {
               if (!selectedClientId) return;
               try {
                    await assign({ boardId, clientExternalId: selectedClientId }).unwrap();
               } catch {
                    alert('Nie udało się przypisać boarda');
               }
          },
          [selectedClientId, assign],
     );

     const handleRemove = useCallback(
          async (boardClientId: string) => {
               if (!confirm('Czy na pewno chcesz odebrać klientowi dostęp?')) return;
               try {
                    await remove({ boardClientId }).unwrap();
               } catch {
                    alert('Nie udało się usunąć przypisania');
               }
          },
          [remove],
     );

     const handleRoleChange = useCallback(
          async (userId: string, promote: boolean) => {
               // The client role swaps the user's whole app for the submitter view: their team boards disappear
               // from the dashboard and the menu. One stray click did that to a team member, so ask first.
               if (promote) {
                    const target = allUsers.find((u) => u.id === userId);
                    if (!window.confirm(t('users.grantClientConfirm', { name: target?.name || target?.email || '' }))) return;
               }
               try {
                    await setUserRole({ userId, role: promote ? 'CLIENT' : 'MEMBER' }).unwrap();
                    if (!promote && selectedClientId === userId) setSelectedClientId(null);
               } catch {
                    alert('Nie udało się zmienić roli');
               }
          },
          [setUserRole, selectedClientId, allUsers, t],
     );

     const handleClearSearch = useCallback(() => setSearchTerm(''), []);
     const handleLoadMoreBoards = useCallback(() => setVisibleBoards((prev) => prev + 5), []);

     if (authStatus === 'loading' || roleLoading || loadingAllUsers) return <Loader text={t('users.loading')} />;
     if (authStatus === 'unauthenticated' || !hasManagementAccess()) {
          router.push('/');
          return null;
     }

     return (
          <div className="relative">
               <div className="mx-auto max-w-content px-4 py-6 md:px-6">
                    <p className="mb-4 text-small text-fg-muted">{t('users.manageUsersDesc')}</p>
                    <Input
                         wrapperClassName="mb-6 max-w-md"
                         type="search"
                         aria-label={t('users.searchByNameOrEmail')}
                         placeholder={t('users.searchByNameOrEmail')}
                         value={searchTerm}
                         onChange={(e) => setSearchTerm(e.target.value)}
                         leadingIcon={<Search />}
                         trailing={searchTerm ? <IconButton aria-label={t('common.clear', 'Wyczyść')} size="sm" className="-mr-1.5 size-6" icon={<X />} onClick={handleClearSearch} /> : undefined}
                    />

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                         <motion.aside initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.4 }} className="lg:col-span-1">
                              <div className="bg-bg-raised/40 backdrop-blur-xl border border-border/50 rounded-2xl p-6 sticky top-4 shadow-2xl">
                                   <div className="flex items-center justify-between mb-6">
                                        <h2 className="text-xl font-semibold text-fg flex items-center gap-3">
                                             <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 2, repeat: Infinity }}>
                                                  <Users className="w-6 h-6 text-accent-text" />
                                             </motion.div>
                                             {t('users.clients')}
                                        </h2>
                                        <motion.span
                                             initial={{ scale: 0 }}
                                             animate={{ scale: 1 }}
                                             className="px-3 py-1 rounded-full bg-accent/20 text-accent-text text-sm border border-accent/30"
                                        >
                                             {filteredClients.length}
                                        </motion.span>
                                   </div>
                                   <div className="max-h-[600px] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-800/50 pr-2 space-y-2">
                                        {filteredClients.length === 0 ? (
                                             <p className="text-fg-muted text-center py-8">{t('users.noClients')}</p>
                                        ) : (
                                             filteredClients.map((client, i) => (
                                                  <motion.button
                                                       key={client.id}
                                                       initial={{ opacity: 0, x: -20 }}
                                                       animate={{ opacity: 1, x: 0 }}
                                                       transition={{ delay: i * 0.05 }}
                                                       whileTap={{ scale: 0.98 }}
                                                       onClick={() => setSelectedClientId(client.id)}
                                                       className={`w-full text-left p-4 rounded-xl flex items-center cursor-pointer gap-3 border transition-all ${
                                                            selectedClientId === client.id
                                                                 ? 'bg-accent text-accent-fg border-accent shadow-lg shadow-accent/30'
                                                                 : 'bg-bg-raised/50 border-border/50 hover:bg-bg-hover/70 hover:border-border-control text-fg'
                                                       }`}
                                                  >
                                                       <div
                                                            className={`w-10 h-10 rounded-full flex items-center justify-center text-lg font-bold ${
                                                                 selectedClientId === client.id ? 'bg-white/20' : 'bg-accent'
                                                            }`}
                                                       >
                                                            {client.name?.[0]?.toUpperCase() || '?'}
                                                       </div>
                                                       <div className="min-w-0 flex-1">
                                                            <p className="font-semibold truncate">{client.name || t('common.noName')}</p>
                                                            <p className="text-sm opacity-75 truncate">{client.email}</p>
                                                       </div>
                                                       {selectedClientId === client.id && <ChevronRight className="w-5 h-5" />}
                                                  </motion.button>
                                             ))
                                        )}
                                   </div>
                              </div>
                         </motion.aside>

                         <motion.main initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: 0.5 }} className="lg:col-span-2 space-y-6">
                              {selectedClientId ? (
                                   <div className="bg-bg-raised/40 backdrop-blur-xl border border-border/50 rounded-2xl p-6 shadow-2xl">
                                        {selectedClient && (
                                             <div className="mb-6 p-5 bg-bg-raised rounded-xl border border-border">
                                                  <div className="flex items-center gap-4 mb-3">
                                                       <div className="w-12 h-12 rounded-full bg-accent flex items-center justify-center text-xl font-bold text-accent-fg shadow-lg">
                                                            {selectedClient.name?.[0]?.toUpperCase() || '?'}
                                                       </div>
                                                       <div>
                                                            <h3 className="text-xl font-bold text-fg">{selectedClient.name || t('common.noName')}</h3>
                                                            <p className="text-fg-muted">{selectedClient.email}</p>
                                                       </div>
                                                  </div>
                                                  <div className="flex gap-4 text-sm">
                                                       <div className="px-4 py-2 bg-bg-raised/50 rounded-lg border border-border/50">
                                                            <span className="text-fg-muted">{t('users.assigned')} </span>
                                                            <span className="text-fg font-semibold">{assignedBoardsCount}</span>
                                                       </div>
                                                       <div className="px-4 py-2 bg-bg-raised/50 rounded-lg border border-border/50">
                                                            <span className="text-fg-muted">{t('users.allBoards')} </span>
                                                            <span className="text-fg font-semibold">{allBoards.length}</span>
                                                       </div>
                                                  </div>
                                             </div>
                                        )}
                                        <div className="relative mb-4">
                                             <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
                                             <input
                                                  type="text"
                                                  placeholder={t('users.searchBoard')}
                                                  value={boardSearch}
                                                  onChange={(e) => setBoardSearch(e.target.value)}
                                                  className="w-full pl-11 pr-4 py-3 bg-bg-active/50 border border-border-control/50 rounded-xl text-fg placeholder:text-fg-subtle focus:outline-none focus:ring-2 focus:ring-accent transition-all"
                                             />
                                        </div>
                                        <h2 className="text-2xl font-semibold text-fg mb-4 flex items-center gap-2">
                                             <Briefcase className="w-6 h-6 text-accent-text" />
                                             {t('users.clientBoards')}
                                        </h2>
                                        {loadingAssignments ? (
                                             <Loader text={t('users.loading')} />
                                        ) : boardsToShow.length === 0 ? (
                                             <p className="text-fg-muted text-center py-12">{t('users.noBoards')}</p>
                                        ) : (
                                             <div className="space-y-3">
                                                  {boardsToShow.map((board, i) => (
                                                       <motion.div
                                                            key={board.id}
                                                            initial={{ opacity: 0, x: -20 }}
                                                            animate={{ opacity: 1, x: 0 }}
                                                            transition={{ delay: i * 0.05 }}
                                                            className={`relative flex items-center justify-between cursor-pointer p-5 rounded-xl border overflow-hidden ${
                                                                 board.isAssigned
                                                                      ? 'bg-gradient-to-r from-green-900/20 to-emerald-900/20 border-green-500/30'
                                                                      : 'bg-bg-active/30 border-border-control/50 hover:border-border-control'
                                                            }`}
                                                       >
                                                            <div className="flex-1 min-w-0 mr-4">
                                                                 <div className="flex items-center gap-3 mb-2">
                                                                      <h3 className="font-semibold text-fg truncate text-lg">{board.title}</h3>
                                                                      {board.isAssigned && (
                                                                           <span className="flex items-center gap-1 px-2 py-1 bg-green-500/20 text-accent-text rounded-lg text-xs border border-green-500/30">
                                                                                <Check className="w-3 h-3" />
                                                                                {t('users.isAssigned')}
                                                                           </span>
                                                                      )}
                                                                 </div>
                                                                 <div className="flex gap-4 text-sm text-fg-muted">
                                                                      <span>✓ {board._count?.tasks || 0} zadań</span>
                                                                      <span>👥 {board._count?.teamMembers || 0} członków</span>
                                                                 </div>
                                                            </div>
                                                            {board.isAssigned ? (
                                                                 <motion.button
                                                                      whileTap={{ scale: 0.95 }}
                                                                      onClick={() => handleRemove(board.assignmentId!)}
                                                                      disabled={isProcessing}
                                                                      className="px-5 py-2.5 bg-gradient-to-r cursor-pointer from-red-600 to-pink-600 hover:from-red-500 hover:to-pink-500 text-fg font-semibold rounded-xl disabled:opacity-50 shadow-lg flex items-center gap-2"
                                                                 >
                                                                      <UserX className="w-4 h-4" />
                                                                      {t('users.unassign')}
                                                                 </motion.button>
                                                            ) : (
                                                                 <motion.button
                                                                      whileTap={{ scale: 0.95 }}
                                                                      onClick={() => handleAssign(board.id)}
                                                                      disabled={isProcessing}
                                                                      className="px-5 py-2.5 bg-accent cursor-pointer hover:bg-accent-hover text-accent-fg font-semibold rounded-xl disabled:opacity-50 shadow-lg flex items-center gap-2"
                                                                 >
                                                                      <UserCheck className="w-4 h-4" />
                                                                      {t('users.assign')}
                                                                 </motion.button>
                                                            )}
                                                       </motion.div>
                                                  ))}
                                                  {visibleBoards < filteredBoards.length && (
                                                       <motion.button
                                                            whileTap={{ scale: 0.98 }}
                                                            onClick={handleLoadMoreBoards}
                                                            className="w-full mt-4 px-6 py-3 bg-bg-active/50 cursor-pointer hover:bg-bg-hover text-fg-muted border border-border-control rounded-xl font-medium"
                                                       >
                                                            {t('users.loadMore')} ({filteredBoards.length - visibleBoards})
                                                       </motion.button>
                                                  )}
                                             </div>
                                        )}
                                   </div>
                              ) : (
                                   <div className="bg-bg-raised/40 backdrop-blur-xl border border-border/50 rounded-2xl p-20 text-center shadow-2xl">
                                        <motion.div className="text-7xl mb-4">👈</motion.div>
                                        <p className="text-fg-muted text-lg">{t('users.selectClientToManage')}</p>
                                   </div>
                              )}

                              <div className="bg-bg-raised/40 backdrop-blur-xl border border-border/50 rounded-2xl p-6 shadow-2xl">
                                   <h2 className="text-2xl font-semibold text-fg mb-5 flex items-center gap-3">
                                        <Shield className="w-6 h-6 text-accent-text" />
                                        {t('users.allUsers')}
                                        <span className="px-3 py-1 rounded-full bg-accent/20 text-accent-text text-sm border border-accent/30">{filteredUsers.length}</span>
                                   </h2>
                                   <div className="max-h-[500px] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-800/50 pr-2 space-y-3">
                                        {filteredUsers.length === 0 ? (
                                             <p className="text-fg-muted text-center py-8">{t('users.noUsers')}</p>
                                        ) : (
                                             filteredUsers.map((user, i) => (
                                                  <motion.div
                                                       key={user.id}
                                                       initial={{ opacity: 0, x: -20 }}
                                                       animate={{ opacity: 1, x: 0 }}
                                                       transition={{ delay: i * 0.03 }}
                                                       className="flex items-center justify-between cursor-pointer p-4 bg-bg-active/30 rounded-xl border border-border-control/50 hover:border-border-control transition-all"
                                                  >
                                                       <div className="flex items-center gap-4">
                                                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-accent to-cyan-500 flex items-center justify-center text-fg font-bold">
                                                                 {user.name?.[0]?.toUpperCase() || '?'}
                                                            </div>
                                                            <div>
                                                                 <p className="font-medium text-fg">{user.name || t('common.noName')}</p>
                                                                 <p className="text-sm text-fg-muted">{user.email}</p>
                                                                 <p className="text-xs text-fg-subtle mt-1">{t('users.role')} {user.role ? t(`roles.${user.role}`) : t('users.noRole')}</p>
                                                            </div>
                                                       </div>
                                                       {user.role === 'CLIENT' ? (
                                                            <motion.button
                                                                 whileTap={{ scale: 0.95 }}
                                                                 onClick={() => handleRoleChange(user.id, false)}
                                                                 disabled={isProcessing}
                                                                 className="px-3 py-1 bg-gradient-to-r cursor-pointer from-red-600 to-pink-600 hover:from-red-500 hover:to-pink-500 text-fg rounded-lg text-sm disabled:opacity-50 shadow-lg"
                                                            >
                                                                 {t('users.removeClient')}
                                                            </motion.button>
                                                       ) : (
                                                            <motion.button
                                                                 whileTap={{ scale: 0.95 }}
                                                                 onClick={() => handleRoleChange(user.id, true)}
                                                                 disabled={isProcessing}
                                                                 className="px-3 py-1 bg-gradient-to-r cursor-pointer from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-fg rounded-lg text-sm disabled:opacity-50 shadow-lg"
                                                            >
                                                                 {t('users.grantClient')}
                                                            </motion.button>
                                                       )}
                                                  </motion.div>
                                             ))
                                        )}
                                   </div>
                              </div>
                         </motion.main>
                    </div>
               </div>
          </div>
     );
}
