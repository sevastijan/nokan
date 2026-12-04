/**
 * OAuth consent screen. Validates the request (client and redirect URI first),
 * asks anonymous visitors to sign in and lets the signed-in user allow or deny
 * access: all their boards for MCP clients (scope nokan:mcp), or tickets on
 * one board they pick for app connectors such as FrostBase (scope nokan:tickets),
 * or CRM lead intake for website connectors (scope nokan:leads, owners only).
 *
 * @module app/oauth/authorize
 */

import { getServerSession } from 'next-auth/next';
import { redirect } from 'next/navigation';
import { authOptions } from '@/app/lib/auth';
import { AUTHORIZE_PARAM_KEYS, validateAuthorizeRequest, type AuthorizeParams } from '@/app/lib/oauth/authorize';
import { getOAuthService } from '@/app/lib/oauth/prisma-store';
import { LEADS_SCOPE, TICKETS_SCOPE } from '@/app/lib/oauth/config';
import { listGrantableBoards } from '@/app/lib/oauth/board-access';
import { userIsWorkspaceOwner } from '@/app/lib/oauth/crm-access';
import { decideConsent } from './actions';
import LoginPanel from './LoginPanel';

export const dynamic = 'force-dynamic';

/** Props of the authorize page. */
interface AuthorizePageProps {
     searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Centered card layout shared by every state of the screen.
 *
 * @param props - Card content
 * @returns Card element
 */
function Card({ children }: { children: React.ReactNode }) {
     return (
          <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-bg-app">
               <section className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-app/60 p-6 sm:p-8 space-y-6">{children}</section>
          </div>
     );
}

/**
 * @param props - Page props with the raw authorize query
 * @returns Consent screen, sign-in panel or error card
 */
export default async function AuthorizePage({ searchParams }: AuthorizePageProps) {
     const raw = await searchParams;
     const params: AuthorizeParams = {};
     const query = new URLSearchParams();
     for (const key of AUTHORIZE_PARAM_KEYS) {
          const value = Array.isArray(raw[key]) ? raw[key]?.[0] : raw[key];
          if (typeof value === 'string') {
               params[key] = value;
               query.set(key, value);
          }
     }

     const result = await validateAuthorizeRequest(getOAuthService(), params);
     if (!result.ok) {
          if (result.kind === 'redirect') redirect(result.redirectUrl);
          return (
               <Card>
                    <div role="alert" className="space-y-2">
                         <h1 className="text-lg font-semibold text-fg">Nie można kontynuować</h1>
                         <p className="text-sm text-warning">{result.message}</p>
                    </div>
               </Card>
          );
     }
     const { request } = result;

     const session = await getServerSession(authOptions);
     if (!session?.user?.id) {
          return (
               <Card>
                    <div className="space-y-2">
                         <h1 className="text-xl font-semibold text-fg">Zaloguj się do Nokana</h1>
                         <p className="text-sm text-fg-muted">
                              <strong className="text-fg">{request.clientName}</strong> prosi o dostęp do Twoich tablic. Zaloguj się, aby kontynuować.
                         </p>
                    </div>
                    <LoginPanel callbackUrl={`/oauth/authorize?${query.toString()}`} />
               </Card>
          );
     }

     const tickets = request.scope === TICKETS_SCOPE;
     const boards = tickets ? await listGrantableBoards(session.user.id) : [];
     const leads = request.scope === LEADS_SCOPE;
     const canGrantLeads = leads ? await userIsWorkspaceOwner(session.user.id) : false;

     return (
          <Card>
               <div className="space-y-3">
                    <h1 className="text-xl font-semibold text-fg leading-snug">
                         <strong>{request.clientName}</strong> chce dostępu do Nokana jako <strong>{session.user.email}</strong>
                    </h1>
                    {leads ? (
                         <>
                              <p className="text-sm text-fg-muted">
                                   Aplikacja będzie mogła dodawać leady do CRM: firmę, osobę kontaktową i szansę na etapie „lead”. Nie widzi CRM ani tablic i niczego nie
                                   zmienia ani nie usuwa. Dostęp możesz odebrać, rozłączając Nokana w aplikacji.
                              </p>
                              {!canGrantLeads && <p className="text-sm text-warning">Dostęp do CRM może nadać tylko właściciel przestrzeni (rola OWNER).</p>}
                         </>
                    ) : tickets ? (
                         <p className="text-sm text-fg-muted">
                              Aplikacja będzie mogła tworzyć zgłoszenia na wybranej tablicy oraz czytać ich status i komentarze. Nie widzi innych tablic i nie może
                              usuwać zadań. Dostęp możesz odebrać, rozłączając Nokana w aplikacji.
                         </p>
                    ) : (
                         <p className="text-sm text-fg-muted">
                              Aplikacja będzie mogła czytać tablice, do których masz dostęp, oraz tworzyć, edytować i przenosić zadania i komentarze w Twoim imieniu. Nie może
                              usuwać zadań ani tablic. Każda zmiana trafia do dziennika audytu.
                         </p>
                    )}
               </div>
               <form action={decideConsent} className="space-y-3">
                    <input type="hidden" name="scope" value={request.scope} />
                    {tickets && (
                         <div className="space-y-1">
                              <label htmlFor="board_id" className="block text-sm font-medium text-fg">
                                   Tablica na zgłoszenia
                              </label>
                              {boards.length > 0 ? (
                                   <select
                                        id="board_id"
                                        name="board_id"
                                        required
                                        className="w-full h-11 rounded-xl border border-border bg-bg-raised/60 px-3 text-sm text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                                   >
                                        {boards.map((b) => (
                                             <option key={b.id} value={b.id}>
                                                  {b.title}
                                             </option>
                                        ))}
                                   </select>
                              ) : (
                                   <p className="text-sm text-warning">Nie masz żadnej tablicy. Utwórz tablicę w Nokanie i wróć tutaj.</p>
                              )}
                         </div>
                    )}
                    <input type="hidden" name="client_id" value={request.clientId} />
                    <input type="hidden" name="redirect_uri" value={request.redirectUri} />
                    <input type="hidden" name="code_challenge" value={request.codeChallenge} />
                    {request.state !== undefined && <input type="hidden" name="state" value={request.state} />}
                    <button
                         type="submit"
                         name="decision"
                         value="approve"
                         disabled={(tickets && boards.length === 0) || (leads && !canGrantLeads)}
                         className="w-full h-12 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                         Zezwól
                    </button>
                    <button
                         type="submit"
                         name="decision"
                         value="deny"
                         className="w-full h-12 rounded-xl border border-border bg-bg-raised/40 hover:bg-bg-hover/70 text-fg-muted text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-control"
                    >
                         Odmów
                    </button>
               </form>
          </Card>
     );
}
