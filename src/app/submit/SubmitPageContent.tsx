'use client';

import { useEffect, useState, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { SubmissionForm } from '@/app/components/SubmissionForm/SubmissionForm';
import Loader from '@/app/components/Loader';
import { useGetClientBoardsQuery, useGetAllBoardsQuery } from '@/app/store/apiSlice';
import { getSupabase } from '@/app/lib/supabase';

export default function SubmitPage() {
     const { t } = useTranslation();
     const { data: session, status: authStatus } = useSession();
     const router = useRouter();
     const searchParams = useSearchParams();

     const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null);
     const [currentUserId, setCurrentUserId] = useState<string | null>(null);
     const [loadingUser, setLoadingUser] = useState(true);

     const boardIdFromUrl = searchParams.get('boardId');

     useEffect(() => {
          const fetchUser = async () => {
               if (authStatus !== 'authenticated' || !session?.user?.email) {
                    setLoadingUser(false);
                    return;
               }

               try {
                    const { data } = await getSupabase().from('users').select('id').eq('email', session.user.email).single();

                    if (data) {
                         setCurrentUserId(data.id);
                    }
               } finally {
                    setLoadingUser(false);
               }
          };

          fetchUser();
     }, [authStatus, session?.user?.email]);

     const { data: clientBoardIds = [], isLoading: loadingClientBoards } = useGetClientBoardsQuery(currentUserId || '', { skip: !currentUserId });

     const { data: allBoards = [], isLoading: loadingAllBoards } = useGetAllBoardsQuery();

     const availableBoards = useMemo(() => allBoards.filter((b) => clientBoardIds.includes(b.id)), [allBoards, clientBoardIds]);

     useEffect(() => {
          if (authStatus === 'unauthenticated') {
               router.push('/api/auth/signin?callbackUrl=/submit');
          }
     }, [authStatus, router]);

     useEffect(() => {
          if (boardIdFromUrl && clientBoardIds.includes(boardIdFromUrl)) {
               setSelectedBoardId(boardIdFromUrl);
          } else if (!boardIdFromUrl && availableBoards.length === 1) {
               setSelectedBoardId(availableBoards[0].id);
          }
     }, [boardIdFromUrl, clientBoardIds, availableBoards]);

     const isLoading = authStatus === 'loading' || loadingUser || loadingClientBoards || loadingAllBoards;

     if (isLoading) return <Loader />;
     if (authStatus === 'unauthenticated') return null;

     if (availableBoards.length === 0) {
          return (
               <div className="min-h-screen bg-bg-app flex items-center justify-center p-4">
                    <div className="max-w-md w-full bg-bg-raised/50 border border-border rounded-lg p-8 text-center">
                         <h2 className="text-xl font-bold text-fg mb-2">{t('submissions.noAccess')}</h2>
                         <p className="text-fg-muted mb-6">
                              {t('submissions.noAccessDesc')}
                         </p>
                         <button onClick={() => router.push('/')} className="px-6 py-3 bg-accent hover:bg-accent-hover text-accent-fg font-semibold rounded-lg">
                              {t('submissions.backToHome')}
                         </button>
                    </div>
               </div>
          );
     }

     const showBoardSelector = availableBoards.length > 1;
     const canShowForm = selectedBoardId && currentUserId;

     return (
          <div className="min-h-screen bg-bg-app">
               <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
                    <div className="mb-8">
                         <button onClick={() => router.back()} className="text-fg-muted hover:text-fg mb-6">
                              {t('submissions.back')}
                         </button>

                         <h1 className="text-3xl font-bold text-fg mb-2">{t('submissions.newSubmissionTitle')}</h1>
                         <p className="text-fg-muted">
                              {t('submissions.clientOnly')}
                         </p>
                    </div>

                    {showBoardSelector && (
                         <div className="bg-bg-raised/50 border border-border rounded-lg p-6 mb-6">
                              <label className="block text-sm text-fg-muted mb-2">{t('submissions.selectProject')}</label>
                              <select
                                   value={selectedBoardId || ''}
                                   onChange={(e) => setSelectedBoardId(e.target.value)}
                                   className="w-full px-4 py-3 bg-bg-app border border-border rounded-lg text-fg"
                              >
                                   <option value="">{t('submissions.selectProjectPlaceholder')}</option>
                                   {availableBoards.map((b) => (
                                        <option key={b.id} value={b.id}>
                                             {b.title}
                                        </option>
                                   ))}
                              </select>
                         </div>
                    )}

                    {selectedBoardId && canShowForm ? (
                         <div className="bg-bg-raised/50 border border-border rounded-lg p-6">
                              <SubmissionForm boardId={selectedBoardId} userId={currentUserId} onSuccess={() => router.push('/submissions')} />
                         </div>
                    ) : (
                         <div className="bg-bg-raised/50 border border-border rounded-lg p-12 text-center">
                              <p className="text-fg-muted">{t('submissions.selectProjectHint')}</p>
                         </div>
                    )}
               </div>
          </div>
     );
}
