'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Globe, Link2, Lock, Mail, RefreshCw } from 'lucide-react';
import { useGetWikiShareSettingsQuery, useSendWikiShareLinkMutation, useSetWikiPageSharingMutation } from '@/app/store/apiSlice';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';
import type { ShareSettingsInput } from '@/server/services/wikiShare';

interface ShareMenuProps {
     pageId: string;
     shareToken: string | null | undefined;
}

/**
 * @param token - Share token
 * @returns Absolute public URL of a shared page
 */
export function shareUrl(token: string): string {
     return `${window.location.origin}/share/docs/${token}`;
}

/**
 * @param token - Share token
 * @returns HTML snippet that embeds the shared page on another site
 */
export function embedCode(token: string): string {
     return `<iframe src="${shareUrl(token)}?embed=1" width="100%" height="600" style="border:0" loading="lazy"></iframe>`;
}

/** Expiry presets in days; "custom" opens a date field. */
const EXPIRY_PRESETS = [1, 7, 30] as const;

/**
 * Message of a failed RPC call.
 *
 * @param e - Error thrown by unwrap()
 * @returns Server message, if any
 */
function rpcMessage(e: unknown): string | null {
     const err = (e as { error?: unknown; data?: { error?: unknown } } | null) ?? null;
     const msg = err?.error ?? err?.data?.error;
     return typeof msg === 'string' ? msg : null;
}

/**
 * Formats a date in Polish local time.
 *
 * @param iso - ISO date
 * @returns Readable date and time
 */
function formatDate(iso: string): string {
     return new Date(iso).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Small copy button with a "copied" state. */
function CopyButton({ value, label, copiedLabel }: { value: string; label: string; copiedLabel: string }) {
     const [copied, setCopied] = useState(false);
     return (
          <button
               type="button"
               onClick={async () => {
                    try {
                         await navigator.clipboard.writeText(value);
                         setCopied(true);
                         setTimeout(() => setCopied(false), 2000);
                    } catch {
                         /* clipboard blocked: the value stays selectable in its field */
                    }
               }}
               className="flex shrink-0 items-center gap-1 rounded-md bg-fg px-2 py-1 text-xs font-medium text-bg-surface"
          >
               {copied ? <Check size={12} /> : <Copy size={12} />}
               {copied ? copiedLabel : label}
          </button>
     );
}

/** Titled block of the popover. */
function Section({ title, children }: { title: string; children: ReactNode }) {
     return (
          <div className="border-t border-border-subtle pt-3">
               <p className="mb-1.5 text-xs font-medium text-fg">{title}</p>
               {children}
          </div>
     );
}

/** Checkbox row with a hint. */
function Option({ checked, disabled, onChange, label, hint }: { checked: boolean; disabled: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
     return (
          <label className="flex cursor-pointer items-start gap-2 py-0.5">
               <input type="checkbox" className="mt-0.5" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
               <span>
                    <span className="block text-xs text-fg">{label}</span>
                    <span className="block text-caption text-fg-subtle">{hint}</span>
               </span>
          </label>
     );
}

/**
 * "Udostępnij" button of a documentation page. Public read-only link with
 * options: expiry, password, subpages, search engines, embedding (iframe code),
 * sending the link by e-mail, who it was sent to, and view count.
 *
 * @param props - Page and its current share token
 * @returns The button with its popover
 */
const ShareMenu = ({ pageId, shareToken }: ShareMenuProps) => {
     const { t } = useTranslation();
     const [open, setOpen] = useState(false);
     const [error, setError] = useState<string | null>(null);
     const [password, setPassword] = useState('');
     const [editingPassword, setEditingPassword] = useState(false);
     const [customExpiry, setCustomExpiry] = useState(false);
     const [emails, setEmails] = useState('');
     const [note, setNote] = useState('');
     const [sendResult, setSendResult] = useState<string | null>(null);
     const ref = useRef<HTMLDivElement>(null);
     useOutsideClick(ref, () => setOpen(false));

     const { data: settings } = useGetWikiShareSettingsQuery(pageId, { skip: !open });
     const [setSharing, { isLoading }] = useSetWikiPageSharingMutation();
     const [sendLink, { isLoading: sending }] = useSendWikiShareLinkMutation();
     const token = settings ? settings.share_token : (shareToken ?? null);

     const apply = async (input: ShareSettingsInput): Promise<boolean> => {
          setError(null);
          try {
               const res = await setSharing({ id: pageId, ...input }).unwrap();
               if ((input.enabled || input.regenerate) && res.share_token) await navigator.clipboard?.writeText(shareUrl(res.share_token)).catch(() => undefined);
               return true;
          } catch (e) {
               setError(rpcMessage(e) ?? t('docs.share.error', 'Nie udało się zmienić udostępniania.'));
               return false;
          }
     };

     const savePassword = async () => {
          if (await apply({ password })) {
               setPassword('');
               setEditingPassword(false);
          }
     };

     const send = async () => {
          setError(null);
          setSendResult(null);
          const list = emails.split(/[\s,;]+/).filter(Boolean);
          try {
               const res = await sendLink({ id: pageId, emails: list, note: note || null }).unwrap();
               setSendResult(
                    res.failed.length
                         ? t('docs.share.sentPartly', 'Wysłano: {{sent}}. Nie udało się: {{failed}}.', { sent: res.sent.length, failed: res.failed.join(', ') })
                         : t('docs.share.sent', 'Wysłano: {{list}}', { list: res.sent.join(', ') })
               );
               if (!res.failed.length) {
                    setEmails('');
                    setNote('');
               }
          } catch (e) {
               setError(rpcMessage(e) ?? t('docs.share.sendError', 'Nie udało się wysłać.'));
          }
     };

     const expiryValue = settings?.expires_at ? 'set' : 'none';
     const busy = isLoading || !settings;

     return (
          <div className="relative shrink-0" ref={ref}>
               <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 font-medium transition-colors hover:bg-bg-hover max-md:min-h-11 ${token ? 'text-accent-text' : 'text-fg'}`}
                    aria-expanded={open}
               >
                    {token ? <Globe size={13} /> : <Link2 size={13} />}
                    {t('docs.share.button', 'Udostępnij')}
               </button>
               {open && (
                    <div className="absolute right-0 top-full z-50 mt-1 max-h-[75vh] w-[min(380px,calc(100vw-1.5rem))] space-y-3 overflow-y-auto rounded-xl border border-border bg-bg-raised p-4 shadow-2xl">
                         <label className="flex cursor-pointer items-start gap-3">
                              <input type="checkbox" className="mt-0.5" checked={!!token} disabled={busy} onChange={(e) => void apply({ enabled: e.target.checked })} />
                              <span>
                                   <span className="block text-sm font-medium text-fg">{t('docs.share.toggle', 'Link publiczny')}</span>
                                   <span className="block text-xs text-fg-subtle">{t('docs.share.hint', 'Każdy, kto ma link, może czytać tę stronę bez logowania. Bez komentarzy i edycji.')}</span>
                              </span>
                         </label>

                         {token && settings && (
                              <>
                                   <div className="flex items-center gap-2">
                                        <input readOnly value={shareUrl(token)} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg" />
                                        <CopyButton value={shareUrl(token)} label={t('docs.share.copy', 'Kopiuj')} copiedLabel={t('docs.share.copied', 'Skopiowano')} />
                                   </div>
                                   <p className="text-caption text-fg-subtle">
                                        {t('docs.share.views', 'Wyświetlenia: {{count}}', { count: settings.views })}
                                        {settings.last_viewed_at ? ` · ${t('docs.share.lastViewed', 'ostatnio {{date}}', { date: formatDate(settings.last_viewed_at) })}` : ''}
                                   </p>

                                   <Section title={t('docs.share.expiry', 'Ważność linku')}>
                                        <select
                                             className="w-full rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg"
                                             disabled={busy}
                                             value={customExpiry ? 'custom' : expiryValue}
                                             onChange={(e) => {
                                                  const v = e.target.value;
                                                  setCustomExpiry(v === 'custom');
                                                  if (v === 'none') void apply({ expires_at: null });
                                                  else if (v !== 'custom' && v !== 'set') void apply({ expires_at: new Date(Date.now() + Number(v) * 86400_000).toISOString() });
                                             }}
                                        >
                                             <option value="none">{t('docs.share.expiryNone', 'Bez terminu')}</option>
                                             {settings.expires_at && <option value="set">{t('docs.share.expiryUntil', 'Do {{date}}', { date: formatDate(settings.expires_at) })}</option>}
                                             {EXPIRY_PRESETS.map((d) => (
                                                  <option key={d} value={d}>
                                                       {t(`docs.share.expiry${d}`, d === 1 ? '1 dzień od teraz' : `${d} dni od teraz`)}
                                                  </option>
                                             ))}
                                             <option value="custom">{t('docs.share.expiryCustom', 'Wybierz datę…')}</option>
                                        </select>
                                        {customExpiry && (
                                             <input
                                                  type="datetime-local"
                                                  className="mt-1.5 w-full rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg"
                                                  onChange={async (e) => {
                                                       if (!e.target.value) return;
                                                       if (await apply({ expires_at: new Date(e.target.value).toISOString() })) setCustomExpiry(false);
                                                  }}
                                             />
                                        )}
                                        {settings.expires_at && !customExpiry && <p className="mt-1 text-caption text-fg-subtle">{t('docs.share.expiryHint', 'Po tym terminie link pokaże informację, że wygasł.')}</p>}
                                   </Section>

                                   <Section title={t('docs.share.password', 'Hasło')}>
                                        {settings.has_password && !editingPassword ? (
                                             <div className="flex items-center gap-2 text-xs">
                                                  <Lock size={12} className="text-fg-muted" />
                                                  <span className="flex-1 text-fg">{t('docs.share.passwordOn', 'Chronione hasłem')}</span>
                                                  <button type="button" className="text-fg-subtle hover:text-fg" onClick={() => setEditingPassword(true)}>
                                                       {t('docs.share.passwordChange', 'Zmień')}
                                                  </button>
                                                  <button type="button" className="text-danger hover:underline" disabled={busy} onClick={() => void apply({ password: null })}>
                                                       {t('docs.share.passwordRemove', 'Usuń')}
                                                  </button>
                                             </div>
                                        ) : (
                                             <form
                                                  className="flex items-center gap-2"
                                                  onSubmit={(e) => {
                                                       e.preventDefault();
                                                       void savePassword();
                                                  }}
                                             >
                                                  <input
                                                       type="password"
                                                       autoComplete="new-password"
                                                       value={password}
                                                       onChange={(e) => setPassword(e.target.value)}
                                                       placeholder={t('docs.share.passwordPlaceholder', 'Min. 4 znaki')}
                                                       className="min-w-0 flex-1 rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg"
                                                  />
                                                  <button type="submit" disabled={busy || password.length < 4} className="rounded-md bg-bg-hover px-2 py-1 text-xs text-fg disabled:opacity-50">
                                                       {t('docs.share.passwordSet', 'Ustaw')}
                                                  </button>
                                             </form>
                                        )}
                                   </Section>

                                   <Section title={t('docs.share.options', 'Opcje')}>
                                        <Option
                                             checked={settings.include_children}
                                             disabled={busy}
                                             onChange={(v) => void apply({ include_children: v })}
                                             label={t('docs.share.children', 'Razem z podstronami')}
                                             hint={t('docs.share.childrenHint', 'Odbiorca widzi też strony zagnieżdżone pod tą stroną.')}
                                        />
                                        <Option
                                             checked={settings.allow_indexing}
                                             disabled={busy}
                                             onChange={(v) => void apply({ allow_indexing: v })}
                                             label={t('docs.share.indexing', 'Widoczne w wyszukiwarkach')}
                                             hint={t('docs.share.indexingHint', 'Google może pokazać stronę w wynikach. Domyślnie wyłączone.')}
                                        />
                                        <Option
                                             checked={settings.allow_embed}
                                             disabled={busy}
                                             onChange={(v) => void apply({ allow_embed: v })}
                                             label={t('docs.share.embed', 'Osadzanie na innych stronach')}
                                             hint={t('docs.share.embedHint', 'Wklej kod iframe na swoją stronę lub do narzędzia, które go obsługuje.')}
                                        />
                                        {settings.allow_embed && (
                                             <div className="mt-1.5 flex items-start gap-2">
                                                  <textarea readOnly rows={3} value={embedCode(token)} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 resize-none rounded-md border border-border-subtle bg-bg-app px-2 py-1 font-mono text-caption text-fg" />
                                                  <CopyButton value={embedCode(token)} label={t('docs.share.copy', 'Kopiuj')} copiedLabel={t('docs.share.copied', 'Skopiowano')} />
                                             </div>
                                        )}
                                   </Section>

                                   <Section title={t('docs.share.email', 'Wyślij link e-mailem')}>
                                        <form
                                             className="space-y-1.5"
                                             onSubmit={(e) => {
                                                  e.preventDefault();
                                                  void send();
                                             }}
                                        >
                                             <input
                                                  type="text"
                                                  inputMode="email"
                                                  value={emails}
                                                  onChange={(e) => setEmails(e.target.value)}
                                                  placeholder={t('docs.share.emailPlaceholder', 'adres@firma.pl, druga@osoba.pl')}
                                                  className="w-full rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg"
                                             />
                                             <textarea
                                                  rows={2}
                                                  value={note}
                                                  onChange={(e) => setNote(e.target.value)}
                                                  placeholder={t('docs.share.notePlaceholder', 'Wiadomość (opcjonalnie)')}
                                                  className="w-full resize-none rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg"
                                             />
                                             <button type="submit" disabled={sending || !emails.trim()} className="flex items-center gap-1 rounded-md bg-bg-hover px-2 py-1 text-xs text-fg disabled:opacity-50">
                                                  <Mail size={12} />
                                                  {sending ? t('docs.share.sending', 'Wysyłam…') : t('docs.share.send', 'Wyślij')}
                                             </button>
                                        </form>
                                        {sendResult && <p className="mt-1 text-caption text-accent-text">{sendResult}</p>}
                                        {settings.recipients.length > 0 && (
                                             <div className="mt-2">
                                                  <p className="text-caption text-fg-subtle">{t('docs.share.recipients', 'Link wysłany do:')}</p>
                                                  <ul className="mt-0.5 max-h-24 overflow-y-auto text-caption text-fg-muted">
                                                       {settings.recipients.map((r) => (
                                                            <li key={`${r.email}-${r.sent_at}`} className="flex justify-between gap-2">
                                                                 <span className="truncate">{r.email}</span>
                                                                 <span className="shrink-0 text-fg-subtle">{formatDate(r.sent_at)}</span>
                                                            </li>
                                                       ))}
                                                  </ul>
                                             </div>
                                        )}
                                   </Section>

                                   <div className="border-t border-border-subtle pt-3">
                                        <button type="button" disabled={busy} onClick={() => void apply({ regenerate: true })} className="flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
                                             <RefreshCw size={11} />
                                             {t('docs.share.regenerate', 'Nowy link (stary przestanie działać)')}
                                        </button>
                                   </div>
                              </>
                         )}
                         {error && <p className="text-xs text-danger">{error}</p>}
                    </div>
               )}
          </div>
     );
};

export default ShareMenu;
