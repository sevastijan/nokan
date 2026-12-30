'use client';

import { useParams } from 'next/navigation';
import { DocsWorkspace } from '@/app/components/Docs/DocsWorkspace';

/** One document of a project, next to the project's list. */
export default function BoardDocPage() {
     const { id, pageId } = useParams<{ id: string; pageId: string }>();
     return <DocsWorkspace boardId={id} pageId={pageId} />;
}
