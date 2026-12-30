'use client';

import { useParams } from 'next/navigation';
import { AllDocs } from '@/app/components/Docs/AllDocs';

/** A document without a project. */
export default function DocPage() {
     const { id } = useParams<{ id: string }>();
     return <AllDocs pageId={id} />;
}
