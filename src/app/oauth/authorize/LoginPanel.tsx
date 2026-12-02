'use client';

/**
 * Sign-in panel shown on the MCP consent screen to visitors without a session.
 * After signing in, the user lands back on the same authorize URL.
 *
 * @module app/oauth/authorize/LoginPanel
 */

import { signIn } from 'next-auth/react';
import EmailPasswordForm from '@/app/components/Auth/EmailPasswordForm';

/** Props of LoginPanel. */
interface LoginPanelProps {
     /** Authorize URL (path + query) to return to after signing in. */
     callbackUrl: string;
}

/**
 * @param props - Component props
 * @returns Sign-in options (email/password and Google)
 */
export default function LoginPanel({ callbackUrl }: LoginPanelProps) {
     return (
          <div className="space-y-5">
               <EmailPasswordForm callbackUrl={callbackUrl} />
               <div className="flex items-center gap-3" aria-hidden="true">
                    <div className="flex-1 h-px bg-slate-800" />
                    <span className="text-xs text-slate-600">lub</span>
                    <div className="flex-1 h-px bg-slate-800" />
               </div>
               <button
                    type="button"
                    onClick={() => signIn('google', { callbackUrl })}
                    className="w-full flex items-center justify-center gap-3 h-12 bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/40 hover:border-slate-600/50 rounded-xl text-sm text-slate-300 hover:text-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
               >
                    Zaloguj przez Google
               </button>
          </div>
     );
}
