'use client';

import { useParams } from 'next/navigation';
import { DocsWorkspace } from '@/app/components/Docs/DocsWorkspace';

/** Documents of one project. */
export default function BoardDocsPage() {
     const { id } = useParams<{ id: string }>();
     return <DocsWorkspace boardId={id} />;
}
