'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import Loader from '@/app/components/Loader';
import { DocsWorkspace, type DocsWorkspaceProps } from './DocsWorkspace';

/** Documents of all projects; only owners may open them, others use the documents of their boards. */
export function AllDocs({ pageId }: Pick<DocsWorkspaceProps, 'pageId'>) {
     const router = useRouter();
     const { currentUser } = useDisplayUser();
     const denied = !!currentUser && currentUser.role !== 'OWNER';

     useEffect(() => {
          if (denied) router.replace('/dashboard');
     }, [denied, router]);

     if (!currentUser) return <Loader />;
     return denied ? null : <DocsWorkspace pageId={pageId} />;
}
