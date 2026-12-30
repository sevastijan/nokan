import { redirect } from 'next/navigation';

/** The old pipeline address opens the board of stages. */
export default function CrmPipelinePage() {
     redirect('/crm?view=stages');
}
