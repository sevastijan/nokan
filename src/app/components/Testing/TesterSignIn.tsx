'use client';

import { useState, type FormEvent } from 'react';
import { signIn } from 'next-auth/react';
import { Button, Field, Input } from '@/components/ui';

/** Props of {@link TesterSignIn}. */
export interface TesterSignInProps {
     /** Where to go afterwards. */
     callbackUrl: string;
     /** Address the invitation is for; it cannot be changed. */
     email?: string;
}

/** Signing in with an e-mail and a password, or with Google. */
export function TesterSignIn({ callbackUrl, email: invited }: TesterSignInProps) {
     const [email, setEmail] = useState(invited ?? '');
     const [password, setPassword] = useState('');
     const [error, setError] = useState('');
     const [busy, setBusy] = useState(false);

     const submit = async (event: FormEvent) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          const answer = await signIn('credentials', { email: email.trim().toLowerCase(), password, redirect: false, callbackUrl });
          if (answer?.ok && !answer.error) {
               // A full load, so that the server sees the new session
               window.location.assign(callbackUrl);
               return;
          }
          setBusy(false);
          setError('Zły e-mail albo hasło. Sprawdź i spróbuj jeszcze raz.');
     };

     return (
          <form onSubmit={submit} className="flex flex-col gap-4">
               <Field label="E-mail" htmlFor="tester-email">
                    <Input id="tester-email" type="email" autoComplete="email" required readOnly={!!invited} value={email} onChange={(e) => setEmail(e.target.value)} />
               </Field>
               <Field label="Hasło" htmlFor="tester-password" error={error || undefined}>
                    <Input id="tester-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
               </Field>
               <Button type="submit" variant="primary" size="lg" disabled={busy}>
                    Zaloguj się
               </Button>
               <Button size="lg" onClick={() => signIn('google', { callbackUrl })}>
                    Zaloguj się przez Google
               </Button>
          </form>
     );
}
