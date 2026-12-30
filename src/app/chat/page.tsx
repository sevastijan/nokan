import { Suspense } from 'react';
import { ChatWorkspace } from '@/app/components/Chat/ChatWorkspace';

/** Route of the "Czat" tab. */
export default function ChatPage() {
     return (
          <Suspense>
               <ChatWorkspace />
          </Suspense>
     );
}
