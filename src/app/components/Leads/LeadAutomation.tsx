'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { errorText } from '@/app/components/Outreach/shared';
import {
     useAddLeadsToScenarioMutation,
     useGetLeadScenarioCandidatesQuery,
     useGetLeadScenariosQuery,
     useSaveLeadScenarioKeyMutation,
     useSetLeadScenarioActiveMutation,
     useTestLeadScenarioMutation,
     useUpdateLeadScenarioMutation,
} from '@/app/store/leadAutomationApi';
import type { LeadMessageChannel, LeadScenario, LeadScenarioInput } from '@/app/types/leadAutomationTypes';
import { Button, Field, Input, SwitchRow } from '@/components/ui';
import { formatRelativeDate } from '@/lib/format-date';
import { renderLeadTemplate, smsParts, toSmsText } from '@/lib/leadMessages';

const TEXTAREA = 'w-full rounded-xl border border-border-control bg-transparent px-3.5 py-2.5 text-fg focus:border-fg focus:outline-none';

/** Automatic messages of the sales funnels: switch, results, leads to add, texts and connections. */
export function LeadAutomation() {
     const { data: scenarios = [], isLoading } = useGetLeadScenariosQuery(undefined, { pollingInterval: 30_000 });
     if (isLoading) return null;
     if (!scenarios.length) return <p className="text-fg-muted">Nie ma jeszcze żadnego automatu.</p>;
     return (
          <div className="flex max-w-[720px] flex-col gap-14">
               {scenarios.map((scenario) => (
                    <ScenarioPanel key={scenario.id} scenario={scenario} />
               ))}
          </div>
     );
}

/** Everything about one funnel. */
function ScenarioPanel({ scenario }: { scenario: LeadScenario }) {
     const [setActive, { isLoading }] = useSetLeadScenarioActiveMutation();
     const toggle = async (active: boolean) => {
          try {
               await setActive({ id: scenario.id, active }).unwrap();
               toast.success(active ? 'Automat działa dla nowych leadów' : 'Automat zatrzymany, nic nie wyjdzie');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <article className="flex flex-col gap-9">
               <header className="flex flex-col gap-2">
                    <h2 className="text-[22px] leading-7 font-[650] text-fg">{scenario.name}</h2>
                    <SwitchRow
                         label={scenario.active ? 'Włączony' : 'Wyłączony'}
                         description={`Mail ${scenario.mail_delay_min} min po zgłoszeniu, SMS po ${scenario.sms_delay_min} min (między ${scenario.sms_from_hour}:00 a ${scenario.sms_to_hour}:00). Tylko leady ze źródła „${scenario.source_prefix}”.`}
                         checked={scenario.active}
                         disabled={isLoading}
                         onChange={toggle}
                    />
               </header>
               <Results scenario={scenario} />
               <Candidates scenario={scenario} />
               <section className="flex flex-col gap-5">
                    <h3 className="text-heading text-fg">Połączenia</h3>
                    <Connection scenario={scenario} channel="mail" />
                    <Connection scenario={scenario} channel="sms" />
               </section>
               <TextsForm scenario={scenario} />
          </article>
     );
}

/** Counts per channel. */
function Results({ scenario }: { scenario: LeadScenario }) {
     const { mail, sms } = scenario.stats;
     const rows = [
          { label: 'Czekają', mail: mail.planned, sms: sms.planned },
          { label: 'Wysłane', mail: mail.sent + mail.delivered, sms: sms.sent + sms.delivered },
          { label: 'Dostarczone', mail: mail.delivered, sms: sms.delivered },
          { label: 'Otwarte', mail: mail.opened, sms: null },
          { label: 'Nie dotarły', mail: mail.failed, sms: sms.failed },
          { label: 'Pominięte', mail: mail.skipped, sms: sms.skipped },
     ];
     return (
          <section className="flex flex-col gap-2">
               <h3 className="text-heading text-fg">Wyniki</h3>
               <table className="w-full max-w-[420px] border-collapse text-left tabular-nums">
                    <thead>
                         <tr className="border-b-2 border-fg">
                              <th className="py-2 font-[650]">Wiadomości</th>
                              <th className="w-20 py-2 text-right font-[650]">E-mail</th>
                              <th className="w-20 py-2 text-right font-[650]">SMS</th>
                         </tr>
                    </thead>
                    <tbody>
                         {rows.map((row) => (
                              <tr key={row.label} className="h-10 border-b border-border">
                                   <td>{row.label}</td>
                                   <td className="text-right">{row.mail}</td>
                                   <td className="text-right">{row.sms ?? ''}</td>
                              </tr>
                         ))}
                    </tbody>
               </table>
          </section>
     );
}

/** Leads that came before the scenario was turned on; the owner decides who gets the messages. */
function Candidates({ scenario }: { scenario: LeadScenario }) {
     const { data: leads = [] } = useGetLeadScenarioCandidatesQuery(scenario.id);
     const [add, { isLoading }] = useAddLeadsToScenarioMutation();
     const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
     const [confirming, setConfirming] = useState(false);
     if (!leads.length) return null;
     const chosen = leads.filter((l) => !left.has(l.deal_id));

     const flip = (id: string) => {
          const next = new Set(left);
          if (!next.delete(id)) next.add(id);
          setLeft(next);
          setConfirming(false);
     };
     const send = async () => {
          try {
               const { planned } = await add({ id: scenario.id, dealIds: chosen.map((l) => l.deal_id) }).unwrap();
               toast.success(`Zaplanowano mail i SMS dla ${planned} leadów`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się zaplanować wysyłki'));
          }
          setConfirming(false);
     };

     return (
          <section className="flex flex-col gap-3">
               <h3 className="text-heading text-fg">Leady bez wiadomości: {leads.length}</h3>
               <p className="text-fg-muted">Zgłosiły się przed włączeniem automatu. Odznacz te, do których nie chcesz pisać.</p>
               <ul className="flex max-h-[360px] flex-col overflow-y-auto rounded-xl border border-border px-4">
                    {leads.map((lead) => (
                         <li key={lead.deal_id} className="border-b border-border last:border-b-0">
                              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                                   <input type="checkbox" checked={!left.has(lead.deal_id)} onChange={() => flip(lead.deal_id)} className="size-5 shrink-0 accent-fg" />
                                   <span className="min-w-0 flex-1">
                                        <span className="block truncate text-fg">{lead.person === lead.company ? lead.person : `${lead.person}, ${lead.company}`}</span>
                                        <span className="block truncate text-small text-fg-muted">{[lead.email ?? 'brak e-maila', lead.phone ?? 'brak telefonu', lead.contacted ? 'był już kontakt' : ''].filter(Boolean).join(' · ')}</span>
                                   </span>
                                   <span className="shrink-0 text-small text-fg-muted">{lead.created_at && formatRelativeDate(lead.created_at)}</span>
                              </label>
                         </li>
                    ))}
               </ul>
               <div className="flex flex-wrap items-center gap-2.5">
                    {confirming ? (
                         <>
                              <Button variant="decision" size="lg" disabled={isLoading} onClick={send}>
                                   Tak, wyślij do {chosen.length}
                              </Button>
                              <Button variant="ghost" size="lg" onClick={() => setConfirming(false)}>
                                   Anuluj
                              </Button>
                         </>
                    ) : (
                         <Button variant="secondary" size="lg" disabled={!scenario.active || !chosen.length} onClick={() => setConfirming(true)}>
                              Wyślij mail i SMS do {chosen.length}
                         </Button>
                    )}
                    {!scenario.active && <span className="text-fg-muted">Najpierw włącz automat.</span>}
               </div>
          </section>
     );
}

/** Words of a connection card. */
const CONNECTION: Record<LeadMessageChannel, { title: string; label: string; help: string; placeholder: string; test: string; testPlaceholder: string }> = {
     mail: { title: 'E-mail przez Resend', label: 'Klucz API Resend', help: 'Resend, API Keys, uprawnienie Full access. Bez niego nie zobaczymy, czy mail dotarł.', placeholder: 're_...', test: 'Wyślij próbny mail na', testPlaceholder: 'twoj@adres.pl' },
     sms: { title: 'SMS przez SerwerSMS', label: 'Token API SerwerSMS', help: 'Panel SerwerSMS, Ustawienia interfejsów, HTTPS API, Tokeny API.', placeholder: 'Token', test: 'Wyślij próbny SMS na', testPlaceholder: '600 100 200' },
};

/** Key of one provider, its state and a test message. */
function Connection({ scenario, channel }: { scenario: LeadScenario; channel: LeadMessageChannel }) {
     const words = CONNECTION[channel];
     const connected = channel === 'mail' ? scenario.mail_connected : scenario.sms_connected;
     const problem = channel === 'mail' ? scenario.mail_problem : scenario.sms_problem;
     const [save, { isLoading: saving }] = useSaveLeadScenarioKeyMutation();
     const [test, { isLoading: testing }] = useTestLeadScenarioMutation();
     const [editing, setEditing] = useState(false);
     const [key, setKey] = useState('');
     const [to, setTo] = useState('');

     const saveKey = async (event: React.FormEvent) => {
          event.preventDefault();
          try {
               const result = await save({ id: scenario.id, channel, key }).unwrap();
               setKey('');
               setEditing(false);
               if (result.problem) toast.warning(result.problem);
               else toast.success('Połączono');
          } catch (err) {
               toast.error(errorText(err));
          }
     };
     const sendTest = async (event: React.FormEvent) => {
          event.preventDefault();
          try {
               toast.success(`Wysłano na ${(await test({ id: scenario.id, channel, to }).unwrap()).to}`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać'));
          }
     };

     return (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
               <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                         <h4 className="font-[650] text-fg">{words.title}</h4>
                         <p className={problem || !connected ? 'text-warning' : 'text-fg-muted'}>{problem ?? (connected ? 'Połączone' : 'Niepołączone')}</p>
                    </div>
                    {connected && !editing && (
                         <Button variant="ghost" onClick={() => setEditing(true)}>
                              Zmień klucz
                         </Button>
                    )}
               </div>
               {(!connected || editing) && (
                    <form onSubmit={saveKey} className="flex flex-col gap-3">
                         <Field label={words.label} htmlFor={`${channel}-key`} help={`${words.help} Zapisujemy go zaszyfrowany i nie pokazujemy ponownie.`}>
                              <Input id={`${channel}-key`} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={words.placeholder} />
                         </Field>
                         <div className="flex gap-2">
                              <Button type="submit" variant="primary" disabled={saving || !key.trim()}>
                                   Połącz
                              </Button>
                              {editing && (
                                   <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                                        Anuluj
                                   </Button>
                              )}
                         </div>
                    </form>
               )}
               {connected && !editing && (
                    <form onSubmit={sendTest} className="flex flex-wrap items-end gap-2">
                         <Field label={words.test} htmlFor={`${channel}-test`} className="min-w-[200px] flex-1">
                              <Input id={`${channel}-test`} value={to} onChange={(e) => setTo(e.target.value)} placeholder={words.testPlaceholder} />
                         </Field>
                         <Button type="submit" variant="secondary" disabled={testing || !to.trim()}>
                              Wyślij próbę
                         </Button>
                    </form>
               )}
          </div>
     );
}

/** Columns of the form, without the connections and results. */
function toForm(s: LeadScenario): LeadScenarioInput {
     const { name, source_prefix, mail_delay_min, mail_from_name, mail_from, mail_reply_to, mail_subject, mail_heading, mail_image_url, mail_footer, mail_body, mail_html, sms_delay_min, sms_sender, sms_body, sms_from_hour, sms_to_hour } = s;
     return { name, source_prefix, mail_delay_min, mail_from_name, mail_from, mail_reply_to, mail_subject, mail_heading, mail_image_url, mail_footer, mail_body, mail_html, sms_delay_min, sms_sender, sms_body, sms_from_hour, sms_to_hour };
}

/** Texts, senders and times of a scenario. */
function TextsForm({ scenario }: { scenario: LeadScenario }) {
     const [form, setForm] = useState(() => toForm(scenario));
     const [save, { isLoading }] = useUpdateLeadScenarioMutation();
     const text = (field: keyof LeadScenarioInput) => ({ id: `scenario-${field}`, value: String(form[field] ?? ''), onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [field]: e.target.value }) });
     const number = (field: keyof LeadScenarioInput) => ({ ...text(field), type: 'number', inputMode: 'numeric' as const, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [field]: Number(e.target.value) }) });
     const sms = toSmsText(renderLeadTemplate(form.sms_body, { imie: 'Aleksandra', firma: 'Firma', mail: true, nowy: true }));

     const submit = async (event: React.FormEvent) => {
          event.preventDefault();
          try {
               await save({ id: scenario.id, data: form }).unwrap();
               toast.success('Zapisano');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <form onSubmit={submit} className="flex flex-col gap-5">
               <h3 className="text-heading text-fg">Treść i czas</h3>
               <p className="text-fg-muted">
                    Możesz wstawić {'{{imie}}'} i {'{{firma}}'}. Tekst między {'{{#nowy}}'} a {'{{/nowy}}'} dostają tylko osoby, z którymi nikt jeszcze nie rozmawiał, a między {'{{#mail}}'} a {'{{/mail}}'} tylko te, do których wyszedł mail.
               </p>
               <Field label="Temat maila" htmlFor="scenario-mail_subject">
                    <Input {...text('mail_subject')} />
               </Field>
               <Field label="Nagłówek maila" htmlFor="scenario-mail_heading">
                    <Input {...text('mail_heading')} />
               </Field>
               <Field label="Zdjęcie pod nagłówkiem" htmlFor="scenario-mail_image_url" help="Adres obrazka JPG lub PNG, szerokość 1200 px.">
                    <Input {...text('mail_image_url')} />
               </Field>
               <Field label="Treść maila" htmlFor="scenario-mail_body" help="Link w osobnym akapicie staje się przyciskiem: [Załóż konto](https://...). Linie „1. **Tytuł.** Opis” stają się listą kroków, a --- linią.">
                    <textarea {...text('mail_body')} rows={18} className={TEXTAREA} />
               </Field>
               <Field label="Stopka maila" htmlFor="scenario-mail_footer">
                    <textarea {...text('mail_footer')} rows={4} className={TEXTAREA} />
               </Field>
               <Field label="Gotowy HTML maila" htmlFor="scenario-mail_html" help="Gdy go wkleisz, mail wygląda dokładnie tak jak ten projekt, a treść wyżej zostaje wersją tekstową. Puste pole oznacza zwykły układ.">
                    <textarea {...text('mail_html')} rows={6} spellCheck={false} className={`${TEXTAREA} font-mono`} />
               </Field>
               <Field label="Treść SMS-a" htmlFor="scenario-sms_body" help={`Wyjdzie bez polskich znaków. Najdłuższa wersja: ${sms.length} znaków, liczona jako ${smsParts(sms)} SMS.`}>
                    <textarea {...text('sms_body')} rows={5} className={TEXTAREA} />
               </Field>
               <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Mail po ilu minutach" htmlFor="scenario-mail_delay_min">
                         <Input {...number('mail_delay_min')} />
                    </Field>
                    <Field label="SMS po ilu minutach" htmlFor="scenario-sms_delay_min">
                         <Input {...number('sms_delay_min')} />
                    </Field>
                    <Field label="SMS najwcześniej o godzinie" htmlFor="scenario-sms_from_hour">
                         <Input {...number('sms_from_hour')} />
                    </Field>
                    <Field label="SMS najpóźniej do godziny" htmlFor="scenario-sms_to_hour">
                         <Input {...number('sms_to_hour')} />
                    </Field>
                    <Field label="Nazwa nadawcy maila" htmlFor="scenario-mail_from_name">
                         <Input {...text('mail_from_name')} />
                    </Field>
                    <Field label="Adres nadawcy maila" htmlFor="scenario-mail_from">
                         <Input {...text('mail_from')} />
                    </Field>
                    <Field label="Odpowiedzi na maila trafiają na" htmlFor="scenario-mail_reply_to">
                         <Input {...text('mail_reply_to')} />
                    </Field>
                    <Field label="Nadawca SMS-a" htmlFor="scenario-sms_sender" help="Do 11 znaków. Nazwę musi zaakceptować SerwerSMS.">
                         <Input {...text('sms_sender')} />
                    </Field>
                    <Field label="Nazwa automatu" htmlFor="scenario-name">
                         <Input {...text('name')} />
                    </Field>
                    <Field label="Źródło leada zaczyna się od" htmlFor="scenario-source_prefix" help="Leady z innych źródeł nic nie dostaną.">
                         <Input {...text('source_prefix')} />
                    </Field>
               </div>
               <Button type="submit" variant="primary" size="lg" className="self-start" disabled={isLoading}>
                    Zapisz
               </Button>
          </form>
     );
}
