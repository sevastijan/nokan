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
                    <div className="flex-1 h-px bg-bg-raised" />
                    <span className="text-xs text-fg-subtle">lub</span>
                    <div className="flex-1 h-px bg-bg-raised" />
               </div>
               <button
                    type="button"
                    onClick={() => signIn('google', { callbackUrl })}
                    className="w-full flex items-center justify-center gap-3 h-12 bg-bg-raised/40 hover:bg-bg-hover/70 border border-border/40 hover:border-border-control/50 rounded-xl text-sm text-fg-muted hover:text-fg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
               >
                    Zaloguj przez Google
               </button>
          </div>
     );
}
