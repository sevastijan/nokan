'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, Field, Input, Select } from '@/components/ui';
import { useGetOutreachMailboxesQuery, useSendOutreachSequenceTestMutation, useUpdateOutreachMailboxMutation, useUpdateOutreachSequenceMutation } from '@/app/store/outreachApi';
import type { OutreachMailbox, OutreachSendReadiness, OutreachSequence, OutreachSequenceKind } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { ChecklistCard, SendingCard, SendPlanCard } from './SendingCards';
import { GAP_PRESETS, gapPreset, type ChecklistItem, type GapPreset } from './sendChecklist';
import { SEQUENCE_KIND, errorText } from './shared';

/** What a change of the campaign's sending settings may carry. */
type SettingsPatch = { name?: string; kind?: OutreachSequenceKind; min_gap_seconds?: number; max_gap_seconds?: number; skip_holidays?: boolean; mailbox_ids?: string[] };

/**
 * Sending tab of a campaign: the checklist before the start, the sending
 * settings in one place and the day-by-day forecast.
 *
 * @param props.seq - Campaign.
 * @param props.workspaceId - Space.
 * @param props.editable - Whether the caller is a sender or admin and the campaign is not archived.
 * @param props.admin - Whether the caller may change mailboxes (their daily limit).
 * @param props.items - Checklist rows; undefined while the readiness loads.
 * @param props.readiness - Readiness from the server, once loaded.
 * @param props.failed - Whether the readiness could not be loaded.
 * @param props.onRetry - Loads the readiness again.
 */
export default function SendingTab({ seq, workspaceId, editable, admin, items, readiness, failed, onRetry }: { seq: OutreachSequence; workspaceId: string; editable: boolean; admin: boolean; items: ChecklistItem[] | undefined; readiness: OutreachSendReadiness | undefined; failed: boolean; onRetry: () => void }) {
     const [sendTest, { isLoading: testing }] = useSendOutreachSequenceTestMutation();
     const [dkimDomain, setDkimDomain] = useState<string | null>(null);

     const onSendTest = async () => {
          try {
               const { sentTo } = await sendTest({ sequenceId: seq.id, workspaceId }).unwrap();
               toast.success(`Test wysłany na ${sentTo}`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać testu'));
          }
     };

     /** @param title - Card heading. @returns The card while the readiness loads or after it failed. */
     const pending = (title: string) => (
          <SendingCard title={title}>
               <div className="flex flex-wrap items-center gap-3 p-4">
                    {failed ? (
                         <>
                              <p className="min-w-0 flex-1 text-small text-fg-muted">Nie udało się tego sprawdzić.</p>
                              <Button size="sm" onClick={onRetry}>Spróbuj ponownie</Button>
                         </>
                    ) : (
                         <Loader />
                    )}
               </div>
          </SendingCard>
     );

     return (
          <div className="flex flex-wrap items-start gap-6">
               <div className="flex min-w-0 flex-[3_1_520px] flex-col gap-6">
                    {items ? <ChecklistCard items={items} editable={editable} testing={testing} onSendTest={() => void onSendTest()} onDkimHelp={setDkimDomain} /> : pending('Zanim ruszy')}
                    <SendingSettings seq={seq} workspaceId={workspaceId} editable={editable} admin={admin} />
               </div>
               <div className="min-w-0 flex-[2_1_340px]">
                    {readiness ? <SendPlanCard plan={readiness.plan} timezone={readiness.timezone} status={seq.status} /> : pending('Kiedy wyjdą maile')}
               </div>
               <DkimHelpDialog domain={dkimDomain} onClose={() => setDkimDomain(null)} />
          </div>
     );
}

/**
 * Sending settings of a campaign: name, kind, mailboxes with their daily limit,
 * the gap between mails and the holidays switch. Every change saves at once.
 *
 * @param props.seq - Campaign.
 * @param props.workspaceId - Space.
 * @param props.editable - Whether the caller may change the campaign.
 * @param props.admin - Whether the caller may change the mailboxes' daily limit.
 */
function SendingSettings({ seq, workspaceId, editable, admin }: { seq: OutreachSequence; workspaceId: string; editable: boolean; admin: boolean }) {
     const { data: mailboxes = [] } = useGetOutreachMailboxesQuery(workspaceId);
     const [update] = useUpdateOutreachSequenceMutation();
     const [pool, setPool] = useState(seq.mailbox_ids);
     const [name, setName] = useState(seq.name);
     const preset = gapPreset(seq.min_gap_seconds, seq.max_gap_seconds);
     const [customGap, setCustomGap] = useState(preset === 'custom');
     const savedMin = String(Math.round(seq.min_gap_seconds / 60));
     const savedMax = String(Math.round(seq.max_gap_seconds / 60));
     const [minGap, setMinGap] = useState(savedMin);
     const [maxGap, setMaxGap] = useState(savedMax);
     const poolKey = seq.mailbox_ids.join(',');

     useEffect(() => {
          setName(seq.name);
          setMinGap(savedMin);
          setMaxGap(savedMax);
     }, [seq.name, savedMin, savedMax]);

     // The pool is kept locally, so two quick clicks build on each other and not on stale server data
     useEffect(() => setPool(poolKey ? poolKey.split(',') : []), [poolKey]);

     /** @param data - Changed settings. */
     const save = async (data: SettingsPatch) => {
          try {
               await update({ id: seq.id, workspaceId, data }).unwrap();
               toast.success('Zapisano');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     /** @param value - Chosen gap option. */
     const onGapChange = (value: GapPreset) => {
          setCustomGap(value === 'custom');
          if (value !== 'custom') void save({ min_gap_seconds: GAP_PRESETS[value].min, max_gap_seconds: GAP_PRESETS[value].max });
     };

     const gapError = customGapError(minGap, maxGap);

     /** Saves the custom gap once the user changed it and both ends make a valid pair. */
     const saveCustomGap = () => {
          if (gapError || (minGap === savedMin && maxGap === savedMax)) return;
          void save({ min_gap_seconds: Number(minGap) * 60, max_gap_seconds: Number(maxGap) * 60 });
     };

     /** @param id - Mailbox. @param checked - Whether it is in the pool now. */
     const togglePool = (id: string, checked: boolean) => {
          const next = checked ? [...pool.filter((m) => m !== id), id] : pool.filter((m) => m !== id);
          setPool(next);
          void save({ mailbox_ids: next });
     };

     return (
          <SendingCard title="Ustawienia wysyłki">
               <fieldset disabled={!editable} className="grid gap-4 p-4 sm:grid-cols-2">
                    <Field label="Nazwa kampanii" htmlFor="w-name">
                         <Input id="w-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== seq.name && void save({ name })} />
                    </Field>
                    <Field label="Typ kampanii" htmlFor="w-kind" help={seq.status === 'active' ? 'Typ zmienisz po wstrzymaniu wysyłki.' : 'Oferta idzie osobną kampanią do osób, które się zgodziły.'}>
                         <Select id="w-kind" value={seq.kind} disabled={seq.status === 'active'} onChange={(e) => void save({ kind: e.target.value as OutreachSequenceKind })}>
                              <option value="consent_request">{SEQUENCE_KIND.consent_request}</option>
                              <option value="offer">{SEQUENCE_KIND.offer}</option>
                         </Select>
                    </Field>
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                         <span className="text-caption font-medium text-fg-muted">Skrzynki</span>
                         {mailboxes.length === 0 ? (
                              <p className="text-small text-fg-subtle">Żadna skrzynka nie jest jeszcze podłączona.</p>
                         ) : (
                              <ul className="flex flex-col gap-2">
                                   {mailboxes.map((mb) => (
                                        <MailboxRow key={mb.id} mailbox={mb} workspaceId={workspaceId} checked={pool.includes(mb.id)} admin={admin} onToggle={(checked) => togglePool(mb.id, checked)} />
                                   ))}
                              </ul>
                         )}
                         <Link href={`/outreach/${workspaceId}?tab=mailboxes`} className="self-start text-small text-accent hover:underline">
                              {mailboxes.length === 0 ? 'Podłącz skrzynkę' : 'Dodaj kolejną skrzynkę'}
                         </Link>
                    </div>
                    <div className="flex flex-col gap-3">
                         <Field label="Odstęp między mailami" htmlFor="w-gap">
                              <Select id="w-gap" value={customGap ? 'custom' : preset} onChange={(e) => onGapChange(e.target.value as GapPreset)}>
                                   <option value="2-8">{GAP_PRESETS['2-8'].label}</option>
                                   <option value="5-15">{GAP_PRESETS['5-15'].label}</option>
                                   <option value="custom">Własny</option>
                              </Select>
                         </Field>
                         {customGap && (
                              <div className="grid grid-cols-2 gap-3">
                                   <Field label="Od (min)" htmlFor="w-gap-min">
                                        <Input id="w-gap-min" type="number" min={1} max={60} value={minGap} onChange={(e) => setMinGap(e.target.value)} onBlur={saveCustomGap} />
                                   </Field>
                                   <Field label="Do (min)" htmlFor="w-gap-max">
                                        <Input id="w-gap-max" type="number" min={1} max={60} value={maxGap} onChange={(e) => setMaxGap(e.target.value)} onBlur={saveCustomGap} />
                                   </Field>
                                   {gapError && <p className="col-span-2 text-caption text-danger">{gapError}</p>}
                              </div>
                         )}
                    </div>
                    <Field label="Święta" htmlFor="w-holidays" help={seq.skip_holidays ? 'W dni ustawowo wolne od pracy nic nie wychodzi.' : 'Maile wychodzą także w dni ustawowo wolne od pracy.'}>
                         <Select id="w-holidays" value={seq.skip_holidays ? 'skip' : 'send'} onChange={(e) => void save({ skip_holidays: e.target.value === 'skip' })}>
                              <option value="skip">Pomijaj święta w Polsce</option>
                              <option value="send">Wysyłaj też w święta</option>
                         </Select>
                    </Field>
               </fieldset>
          </SendingCard>
     );
}

/**
 * Checks a custom gap typed by the user (the server takes 30 s to 1 h).
 *
 * @param min - Shortest gap in minutes, as typed.
 * @param max - Longest gap in minutes, as typed.
 * @returns What to fix, or null when the pair can be saved.
 */
export function customGapError(min: string, max: string): string | null {
     const from = Number(min);
     const to = Number(max);
     if (!min.trim() || !max.trim() || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 60) return 'Podaj pełne minuty od 1 do 60.';
     if (from > to) return 'Najkrótszy odstęp nie może być dłuższy niż najdłuższy.';
     return null;
}

/**
 * One mailbox of the space: in the campaign's pool or not, its hours and daily
 * limit. Admins change the limit here; it belongs to the mailbox, so it is
 * shared by all its campaigns.
 *
 * @param props.mailbox - Mailbox.
 * @param props.workspaceId - Space.
 * @param props.checked - Whether the mailbox is in the campaign's pool.
 * @param props.admin - Whether the caller may change the limit.
 * @param props.onToggle - Adds the mailbox to the pool or removes it.
 */
function MailboxRow({ mailbox, workspaceId, checked, admin, onToggle }: { mailbox: OutreachMailbox; workspaceId: string; checked: boolean; admin: boolean; onToggle: (checked: boolean) => void }) {
     const [updateMailbox] = useUpdateOutreachMailboxMutation();
     const [limit, setLimit] = useState(String(mailbox.daily_limit));

     useEffect(() => setLimit(String(mailbox.daily_limit)), [mailbox.daily_limit]);

     const saveLimit = async () => {
          const value = Number(limit);
          if (value === mailbox.daily_limit) return;
          try {
               await updateMailbox({ id: mailbox.id, workspaceId, data: { daily_limit: value } }).unwrap();
               toast.success('Zapisano limit');
          } catch (err) {
               setLimit(String(mailbox.daily_limit));
               toast.error(errorText(err));
          }
     };

     const hours = `w godz. ${mailbox.window_start_hour}:00–${mailbox.window_end_hour}:00`;
     return (
          <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
               <label className="flex min-w-0 items-center gap-2 text-body text-fg">
                    <input type="checkbox" className="size-4 accent-accent" checked={checked} onChange={(e) => onToggle(e.target.checked)} />
                    <span className="truncate">{mailbox.email}</span>
                    {mailbox.status !== 'active' && <Badge tone="warning">{mailbox.status}</Badge>}
               </label>
               {admin ? (
                    <span className="flex items-center gap-2 text-caption text-fg-subtle">
                         Limit
                         <Input size="sm" type="number" min={1} max={500} wrapperClassName="w-20" value={limit} onChange={(e) => setLimit(e.target.value)} onBlur={() => void saveLimit()} aria-label={`Limit dzienny skrzynki ${mailbox.email}`} />
                         maili dziennie, {hours}
                    </span>
               ) : (
                    <span className="text-caption text-fg-subtle">
                         Limit {mailbox.daily_limit} maili dziennie, {hours}
                    </span>
               )}
          </li>
     );
}

/**
 * Steps to add a DKIM key in Google Workspace, the provider the check knows.
 *
 * @param props.domain - Domain the help is for; null keeps the dialog closed.
 * @param props.onClose - Closes the dialog.
 */
function DkimHelpDialog({ domain, onClose }: { domain: string | null; onClose: () => void }) {
     return (
          <Dialog open={domain !== null} onClose={onClose} title={`Jak dodać klucz DKIM dla ${domain ?? 'domeny'}`} footer={<Button variant="primary" onClick={onClose}>Rozumiem</Button>}>
               <ol className="flex list-decimal flex-col gap-2 pl-5 text-body text-fg">
                    <li>W konsoli administratora Google otwórz Aplikacje, potem Google Workspace, Gmail i „Uwierzytelnianie poczty e-mail”.</li>
                    <li>Wybierz domenę {domain} i wygeneruj nowy rekord (klucz 2048 bitów, prefiks selektora „google”).</li>
                    <li>
                         U dostawcy domeny dodaj rekord TXT o nazwie <code className="rounded bg-bg-active px-1">google._domainkey.{domain}</code> z wygenerowaną wartością.
                    </li>
                    <li>Wróć do konsoli i kliknij „Rozpocznij uwierzytelnianie”. Zmiana w DNS bywa widoczna dopiero po kilku godzinach.</li>
               </ol>
               <p className="text-small text-fg-muted">Sprawdzamy selektor „google”. Jeśli poczta tej domeny idzie przez innego dostawcę, klucz może istnieć pod inną nazwą.</p>
          </Dialog>
     );
}
