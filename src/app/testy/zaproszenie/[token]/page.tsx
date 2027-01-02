'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { signIn, signOut, useSession } from 'next-auth/react';
import { TesterFrame } from '@/app/components/Testing/TesterFrame';
import { TesterSignIn } from '@/app/components/Testing/TesterSignIn';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { Button, Field, Input } from '@/components/ui';

/** What the invitation says before signing in. */
interface Invite {
     title: string;
     inviter: string;
     email: string;
     has_account: boolean;
}

/** @returns Message of a failed call */
const messageOf = (err: unknown) => (err instanceof Error ? err.message : 'Coś poszło nie tak. Spróbuj jeszcze raz.');

/** Invitation to a test: a new person sets a password, somebody with an account signs in. */
export default function TestInvitePage() {
     const { token } = useParams<{ token: string }>();
     const { data: session, status } = useSession();
     const router = useRouter();
     const [invite, setInvite] = useState<Invite | null>(null);
     const [error, setError] = useState('');

     useEffect(() => {
          callRpc('describeTestInvite', token).then(setInvite, (err: unknown) => setError(messageOf(err)));
     }, [token]);

     const signedIn = session?.user?.email?.toLowerCase();
     const matches = !!invite && signedIn === invite.email;
     useEffect(() => {
          if (!matches) return;
          callRpc('acceptTestInvite', token).then(
               // A full load, so that the new role takes effect everywhere
               ({ run_id }) => window.location.assign(`/testy/${run_id}`),
               (err: unknown) => setError(messageOf(err)),
          );
     }, [matches, token]);

     if (error) {
          return (
               <TesterFrame title="Nie można otworzyć zaproszenia">
                    <p className="text-body text-fg-muted">{error}</p>
                    <Button onClick={() => router.push('/testy')}>Mam już konto, przejdź do testów</Button>
               </TesterFrame>
          );
     }
     if (!invite || status === 'loading' || matches) return <TesterFrame title="Otwieram test…">{null}</TesterFrame>;
     if (signedIn) {
          return (
               <TesterFrame title={invite.title}>
                    <p className="text-body text-fg-muted">
                         To zaproszenie jest dla adresu {invite.email}, a teraz używasz konta {signedIn}.
                    </p>
                    <Button variant="primary" size="lg" onClick={() => signOut({ callbackUrl: window.location.pathname })}>
                         Wyloguj się i otwórz zaproszenie
                    </Button>
               </TesterFrame>
          );
     }
     return (
          <TesterFrame title={invite.title}>
               <p className="text-body text-fg-muted">
                    {invite.inviter} prosi Cię o sprawdzenie, czy wszystko działa. {invite.has_account ? 'Masz już konto, wystarczy się zalogować.' : 'Ustaw hasło, żeby móc przerwać i wrócić później.'}
               </p>
               {invite.has_account ? <TesterSignIn callbackUrl={`/testy/zaproszenie/${token}`} email={invite.email} /> : <NewTester token={token} email={invite.email} />}
          </TesterFrame>
     );
}

/** Account of a new tester: only a name and a password, the address comes from the invitation. */
function NewTester({ token, email }: { token: string; email: string }) {
     const [name, setName] = useState('');
     const [password, setPassword] = useState('');
     const [error, setError] = useState('');
     const [busy, setBusy] = useState(false);

     const submit = async (event: FormEvent) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          try {
               await callRpc('registerTester', { token, name, password });
               // The new session makes the page accept the invitation and open the test
               const answer = await signIn('credentials', { email, password, redirect: false });
               if (!answer?.ok || answer.error) window.location.reload();
          } catch (err) {
               setError(messageOf(err));
               setBusy(false);
          }
     };

     return (
          <form onSubmit={submit} className="flex flex-col gap-4">
               <Field label="E-mail" htmlFor="invite-email">
                    <Input id="invite-email" type="email" autoComplete="username" readOnly value={email} />
               </Field>
               <Field label="Imię" htmlFor="invite-name">
                    <Input id="invite-name" autoComplete="given-name" required value={name} onChange={(e) => setName(e.target.value)} />
               </Field>
               <Field label="Hasło" htmlFor="invite-password" help="Co najmniej 8 znaków. Zapisz je, przyda się przy następnym wejściu." error={error || undefined}>
                    <Input id="invite-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
               </Field>
               <Button type="submit" variant="primary" size="lg" disabled={busy}>
                    Zacznij
               </Button>
          </form>
     );
}
