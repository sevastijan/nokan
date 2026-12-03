'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useGetCurrentUserQuery } from '@/app/store/apiSlice';
import { ArrowLeft } from 'lucide-react';
import Loader from '@/app/components/Loader';
import PageTree from './PageTree';

interface DocsLayoutProps {
  children: React.ReactNode;
  activePageId?: string;
}

const DocsLayout = ({ children, activePageId }: DocsLayoutProps) => {
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const { data: currentUser, isLoading } = useGetCurrentUserQuery(session!, {
    skip: authStatus !== 'authenticated',
  });
  const role = currentUser?.role ?? null;

  useEffect(() => {
    if (!isLoading && role !== 'OWNER') router.replace('/dashboard');
  }, [role, isLoading, router]);

  if (isLoading || authStatus === 'loading') return <Loader />;
  if (role !== 'OWNER') return null;

  const hasActivePage = !!activePageId;

  return (
    <div className={`min-h-screen bg-bg-app flex`}>
      {/* Desktop: sidebar always visible */}
      <div className="hidden md:block w-64 shrink-0 border-r border-border-subtle/80 bg-bg-app overflow-y-auto h-[calc(100vh-var(--spacing-topbar))] sticky top-topbar">
        <PageTree activePageId={activePageId} userId={currentUser?.id} />
      </div>

      {/* Mobile: show page tree OR content, not both */}
      <div className="md:hidden flex-1 min-w-0">
        {hasActivePage ? (
          <>
            {/* Back button to page list */}
            <div className="bg-bg-app border-b border-border-subtle/50 px-3 py-2 mt-3">
              <button
                onClick={() => router.push('/docs')}
                className="flex items-center gap-2 text-sm text-fg-muted hover:text-fg transition-colors"
              >
                <ArrowLeft size={16} />
                Dokumenty
              </button>
            </div>
            <div className="bg-bg-app">{children}</div>
          </>
        ) : (
          /* Full screen page tree on mobile */
          <div className="bg-bg-app min-h-[calc(100vh-2.75rem)]">
            <PageTree activePageId={activePageId} userId={currentUser?.id} />
          </div>
        )}
      </div>

      {/* Desktop: content */}
      <div className="hidden md:block flex-1 min-w-0 overflow-y-auto bg-bg-app">
        {children}
      </div>
    </div>
  );
};

export default DocsLayout;
