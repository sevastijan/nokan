'use client';

import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { unlockShare, type UnlockState } from './actions';

interface SharePasswordFormProps {
     token: string;
     title: string;
}

/**
 * Password prompt of a protected shared page.
 *
 * @param props - Share token and page title
 * @returns The form
 */
const SharePasswordForm = ({ token, title }: SharePasswordFormProps) => {
     const router = useRouter();
     const [state, action, pending] = useActionState<UnlockState, FormData>(unlockShare.bind(null, token), { error: null });
     const [tried, setTried] = useState(false);

     // Setting the cookie re-renders the route; refresh as a fallback after a correct password.
     useEffect(() => {
          if (tried && !pending && !state.error) router.refresh();
     }, [tried, pending, state, router]);

     return (
          <div className="min-h-screen bg-bg-app flex items-center justify-center p-6">
               <form action={action} onSubmit={() => setTried(true)} className="w-full max-w-sm rounded-xl border border-border-subtle bg-bg-raised p-6">
                    <div className="mb-4 flex items-center gap-2 text-fg">
                         <Lock size={16} />
                         <h1 className="text-base font-semibold">{title}</h1>
                    </div>
                    <p className="mb-3 text-sm text-fg-muted">Ta strona jest chroniona hasłem.</p>
                    <input name="password" type="password" autoFocus required autoComplete="current-password" aria-label="Hasło" placeholder="Hasło" className="w-full rounded-md border border-border-subtle bg-bg-app px-3 py-2 text-sm text-fg outline-none focus:border-accent" />
                    {state.error === 'wrong' && <p className="mt-2 text-xs text-red-500">Nieprawidłowe hasło.</p>}
                    {state.error === 'limited' && <p className="mt-2 text-xs text-red-500">Za dużo prób. Spróbuj za minutę.</p>}
                    <button type="submit" disabled={pending} className="mt-4 w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                         Otwórz
                    </button>
               </form>
          </div>
     );
};

export default SharePasswordForm;
