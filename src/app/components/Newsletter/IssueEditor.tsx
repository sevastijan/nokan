'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, MoreHorizontal, Newspaper, Play, Send, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, IconButton, buttonVariants } from '@/components/ui';
import { usePageHeader } from '@/components/layout';
import { useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import { useCancelNewsletterScheduleMutation, useDeleteNewsletterIssueMutation, useGetNewsletterIssueQuery, useGetNewsletterListsQuery, usePreviewNewsletterIssueQuery, useScheduleNewsletterIssueMutation, useSendNewsletterIssueMutation, useSendNewsletterTestMutation, useUpdateNewsletterIssueMutation } from '@/app/store/newsletterApi';
import type { NewsletterAudience, NewsletterIssueDraft } from '@/app/types/newsletterTypes';
import { useSettled } from '@/app/hooks/useSettled';
import { saveStateLabel } from '@/lib/draftAutosave';
import Loader from '@/app/components/Loader';
import ActionMenu from '@/app/components/Outreach/ActionMenu';
import { can, errorText } from '@/app/components/Outreach/shared';
import { ISSUE_STATUS, issueHref, issueStats } from './IssuesSection';
import { IssueEditorView } from './IssueEditorView';
import { draftProblems, issuePrimaryAction, listOptionLabel, toInput, type IssueFieldId } from './issueDraft';
import { audienceOptions, defaultScheduleValue, scheduleConfirmation, scheduleProblem, scheduledNotice } from './issueSchedule';
import { ScheduleForm, type ScheduleMode } from './ScheduleForm';
import { formatWarsaw, warsawInstant } from '@/lib/warsawTime';
import { useIssueDraft } from './useIssueDraft';

/** Pause in typing before the preview is rendered again. */
const PREVIEW_DELAY_MS = 400;
/** How often an issue that is planned or going out is read again. */
const SENDING_POLL_MS = 10_000;

/**
 * Sends a picture to the server.
 *
 * @param listId - List of the issue.
 * @param file - PNG or JPG.
 * @param alt - Its description.
 * @returns Public address and the trimmed description.
 * @throws Error with the server's reason when the picture is refused.
 */
async function uploadPicture(listId: string, file: File, alt: string): Promise<{ url: string; alt: string }> {
     const form = new FormData();
     form.append('listId', listId);
     form.append('alt', alt);
     form.append('file', file);
     const res = await fetch('/api/newsletter/issue-image', { method: 'POST', body: form });
     const body = (await res.json().catch(() => null)) as { url?: string; alt?: string; error?: string } | null;
     if (!res.ok || !body?.url) throw new Error(body?.error ?? 'Nie udało się wgrać zdjęcia');
     return { url: body.url, alt: body.alt ?? alt };
}

/**
 * One newsletter issue on its own page: template, fields, recipients, phone
 * preview, test mail and sending now or at a planned hour. Name, status, save
 * state and the single primary action are in the top bar. Sending and planning
 * ask for confirmation with the number of people and the hour (Polish time);
 * a planned issue can be taken back until it starts.
 *
 * @param props.workspaceId - Space.
 * @param props.listId - List of the issue.
 * @param props.issueId - Issue.
 */
export default function IssueEditor({ workspaceId, listId, issueId }: { workspaceId: string; listId: string; issueId: string }) {
     const router = useRouter();
     const { data: workspaces = [], isLoading: loadingSpaces } = useGetOutreachWorkspacesQuery();
     const workspace = workspaces.find((w) => w.id === workspaceId);
     const canSend = can(workspace?.my_role, 'sender');
     const { data: lists = [] } = useGetNewsletterListsQuery(workspaceId, { skip: !workspace });
     const list = lists.find((l) => l.id === listId);
     const [live, setLive] = useState(false);
     const { data: issue, isError: issueMissing } = useGetNewsletterIssueQuery({ listId, id: issueId }, { skip: !canSend, pollingInterval: live ? SENDING_POLL_MS : 0 });
     // A planned issue starts by itself, so it is watched like one that is going out
     const changing = issue?.status === 'sending' || issue?.status === 'scheduled';
     if (live !== changing) setLive(changing);

     const editable = canSend && issue?.status === 'draft';
     const editor = useIssueDraft(listId, issue, editable);
     const draft = editor.draft;
     const problems = useMemo(() => (draft && editable ? draftProblems(draft) : []), [draft, editable]);

     // The preview follows the typing after a short pause; a sent issue shows what was sent
     const typed = useSettled(draft && editable ? JSON.stringify(toInput(draft)) : '', PREVIEW_DELAY_MS);
     const { data: preview, isError: previewFailed } = usePreviewNewsletterIssueQuery({ listId, id: issueId, ...(typed ? { draft: JSON.parse(typed) as NewsletterIssueDraft } : {}) }, { skip: !issue || !draft });
     // The last rendered mail stays while the next one loads, so the frame does not blink
     const [shown, setShown] = useState(preview);
     if (preview && preview !== shown) setShown(preview);

     const [save] = useUpdateNewsletterIssueMutation();
     const [remove] = useDeleteNewsletterIssueMutation();
     const [sendTest, { isLoading: testing }] = useSendNewsletterTestMutation();
     const [send, { isLoading: sendingIssue }] = useSendNewsletterIssueMutation();
     const [schedule, { isLoading: scheduling }] = useScheduleNewsletterIssueMutation();
     const [unschedule, { isLoading: unscheduling }] = useCancelNewsletterScheduleMutation();
     const sending = sendingIssue || scheduling || unscheduling;
     const [openField, setOpenField] = useState<IssueFieldId | null>(null);
     const [uploading, setUploading] = useState(false);
     /** The planning window: when to send, and the clock it was opened at (an hour must be after it). */
     const [plan, setPlan] = useState<{ mode: ScheduleMode; value: string; openedAt: Date } | null>(null);
     const [fullPreview, setFullPreview] = useState(false);
     const listHref = `/outreach/${workspaceId}?tab=newsletter`;

     /**
      * Saves what is typed before an action that reads the saved issue.
      *
      * @returns Whether the server has everything typed.
      */
     const saved = async (): Promise<boolean> => {
          if (problems.length) return toast.error(`Najpierw popraw: ${problems[0]}`), false;
          if (!(await editor.flush())) return toast.error('Nie udało się zapisać wydania'), false;
          return true;
     };

     /** Sends the saved issue to the caller's own address. */
     const sendToSelf = async () => {
          if (!(await saved())) return;
          try {
               toast.success(`Test wysłany na ${(await sendTest({ listId, id: issueId }).unwrap()).to}`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać testu'));
          }
     };

     /** Queues the issue for everyone in its audience now; resumes a failed one. */
     const sendNow = async () => {
          try {
               const res = await send({ listId, id: issueId, workspaceId }).unwrap();
               toast.success(issue?.status === 'failed' ? `Wznowiono, w kolejce ${res.queued} nowych` : `Wysyłka ruszyła: ${res.queued} osób`);
               setPlan(null);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać'));
          }
     };

     /** Plans the issue for the hour typed in the window. */
     const scheduleAt = async (at: string) => {
          try {
               const res = await schedule({ listId, id: issueId, at, workspaceId }).unwrap();
               toast.success(`Zaplanowano na ${formatWarsaw(new Date(res.scheduled_at))} czasu polskiego`);
               setPlan(null);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się zaplanować wysyłki'));
          }
     };

     /** Takes a planned issue back to a draft. */
     const takeBack = async () => {
          try {
               await unschedule({ listId, id: issueId, workspaceId }).unwrap();
               toast.success('Planowanie cofnięte, wydanie jest znów szkicem');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się cofnąć planowania'));
          }
     };

     /** Opens the planning window, once everything typed is saved. */
     const askToSend = async () => {
          if (!(await saved())) return;
          if (!draft?.body.trim()) return void toast.error('Wydanie nie ma treści');
          const openedAt = new Date();
          setPlan({ mode: 'later', value: defaultScheduleValue(openedAt), openedAt });
     };

     /** Changes who the issue goes to. @param audience - Audience picked in the form. */
     const changeAudience = async (audience: NewsletterAudience) => {
          if (audience === issue?.audience || !(await saved())) return;
          try {
               await save({ listId, id: issueId, data: { audience } }).unwrap();
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się zmienić odbiorców'));
          }
     };

     /** Moves the draft to another list of the space. @param target - List picked in the form. */
     const moveToList = async (target: string) => {
          if (target === listId || !(await saved())) return;
          try {
               await save({ listId, id: issueId, data: { list_id: target } }).unwrap();
               router.replace(issueHref({ id: target, workspace_id: workspaceId }, issueId));
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się zmienić listy'));
          }
     };

     /** Uploads a picture and puts it into the issue. @param file - PNG or JPG. @param alt - Its description. */
     const upload = async (file: File, alt: string) => {
          setUploading(true);
          try {
               editor.changeContent({ image: await uploadPicture(listId, file, alt) });
          } catch (err) {
               toast.error(err instanceof Error ? err.message : 'Nie udało się wgrać zdjęcia');
          } finally {
               setUploading(false);
          }
     };

     const action = issue ? issuePrimaryAction(issue.status, canSend) : null;
     usePageHeader(
          {
               title: draft?.subject.trim() || issue?.subject || 'Wydanie',
               compactOnMobile: true,
               crumbs: [{ label: 'Mailing', href: '/outreach' }, ...(workspace ? [{ label: workspace.name, href: listHref }] : [])],
               titleAddon: issue && <Badge tone={ISSUE_STATUS[issue.status].tone}>{ISSUE_STATUS[issue.status].label}</Badge>,
               actions: (
                    <>
                         {editable && editor.state !== 'idle' && (
                              <span role="status" className={editor.state === 'error' || editor.state === 'invalid' ? 'text-caption text-danger' : 'text-caption text-fg-subtle'}>
                                   {saveStateLabel(editor.state)}
                              </span>
                         )}
                         {editable && (
                              <ActionMenu
                                   trigger={<IconButton aria-label="Więcej: usuń" icon={<MoreHorizontal />} />}
                                   items={[{ label: 'Usuń szkic', icon: <Trash2 />, danger: true, onSelect: () => void remove({ listId, id: issueId }).unwrap().then(() => router.replace(listHref), (err) => toast.error(errorText(err, 'Nie udało się usunąć'))) }]}
                              />
                         )}
                    </>
               ),
               primaryAction: action ? (
                    <Button
                         variant={action.kind === 'unschedule' ? 'secondary' : 'primary'}
                         leadingIcon={action.kind === 'send' ? <Send /> : action.kind === 'unschedule' ? <Undo2 /> : <Play />}
                         disabled={sending}
                         onClick={() => void (action.kind === 'send' ? askToSend() : action.kind === 'unschedule' ? takeBack() : sendNow())}
                    >
                         {action.label}
                    </Button>
               ) : undefined,
          },
          [issue?.id, issue?.status, issue?.subject, issue?.audience, draft?.subject, draft?.body, workspace?.id, workspace?.name, canSend, editable, editor.state, sending, problems.length],
     );

     if (loadingSpaces) return <Loader />;
     if (!canSend) return <Notice title="Wydania widzą osoby z rolą nadawcy" description="Poproś administratora przestrzeni o rolę nadawcy." href={listHref} />;
     if (issueMissing) return <Notice title="Nie ma takiego wydania" description="Mogło zostać usunięte albo przeniesione na inną listę." href={listHref} />;
     if (!issue || !draft) return <Loader />;

     const recipients = shown?.recipients ?? 0;
     const planProblem = plan?.mode === 'later' ? scheduleProblem(plan.value, plan.openedAt) : null;
     const planAt = plan?.mode === 'later' && !planProblem ? warsawInstant(plan.value) : null;
     return (
          <div className="flex min-h-0 flex-1 flex-col">
               {issue.status === 'scheduled' && issue.scheduled_at && (
                    <p role="status" className="flex items-center gap-2 border-b border-border-subtle px-4 py-2 text-small text-fg-muted md:px-6">
                         <CalendarClock aria-hidden className="size-4 shrink-0 text-fg-subtle" />
                         {scheduledNotice(new Date(issue.scheduled_at), shown ? recipients : null)}
                    </p>
               )}
               {issue.status !== 'draft' && issue.status !== 'scheduled' && (
                    <p className="border-b border-border-subtle px-4 py-2 text-small tabular-nums text-fg-muted md:px-6">
                         {issueStats(issue)}
                         {issue.deliveries.queued ? ` · w kolejce ${issue.deliveries.queued}` : ''}
                    </p>
               )}
               {issue.last_error && <p className="bg-danger-soft px-4 py-2 text-small text-danger md:px-6">{issue.last_error}</p>}
               <IssueEditorView
                    draft={draft}
                    editable={editable}
                    canSend={canSend}
                    lists={lists.map((l) => ({ id: l.id, label: listOptionLabel(l) }))}
                    listId={listId}
                    audiences={audienceOptions(shown?.audiences ?? null)}
                    audience={issue.audience}
                    brandName={list?.name ?? ''}
                    problems={problems}
                    saveError={editor.error}
                    openField={openField}
                    preview={shown ?? null}
                    previewState={shown ? 'ready' : previewFailed ? 'failed' : 'loading'}
                    testing={testing}
                    uploading={uploading}
                    onTemplate={editor.pickTemplate}
                    onList={(target) => void moveToList(target)}
                    onAudience={(audience) => void changeAudience(audience)}
                    onChange={editor.change}
                    onContent={editor.changeContent}
                    onOpenField={setOpenField}
                    onUpload={(file, alt) => void upload(file, alt)}
                    onSendTest={() => void sendToSelf()}
                    onFullPreview={() => setFullPreview(true)}
               />
               <Dialog
                    open={!!plan}
                    onClose={() => setPlan(null)}
                    title="Zaplanuj wysyłkę"
                    footer={
                         <>
                              <Button onClick={() => setPlan(null)}>Anuluj</Button>
                              <Button
                                   variant="primary"
                                   leadingIcon={plan?.mode === 'now' ? <Send /> : <CalendarClock />}
                                   disabled={sending || !shown || recipients === 0 || !!planProblem}
                                   onClick={() => void (plan?.mode === 'later' ? scheduleAt(plan.value) : sendNow())}
                              >
                                   {plan?.mode === 'now' ? 'Wyślij teraz' : 'Zaplanuj'}
                              </Button>
                         </>
                    }
               >
                    {plan && (
                         <ScheduleForm
                              mode={plan.mode}
                              value={plan.value}
                              problem={planProblem}
                              summary={!shown || planProblem ? null : recipients > 0 ? scheduleConfirmation({ subject: draft.subject.trim(), recipients, audience: issue.audience, listName: list?.name ?? '', at: planAt }) : 'W tej grupie odbiorców nie ma teraz nikogo, do kogo można wysłać.'}
                              onMode={(mode) => setPlan({ ...plan, mode })}
                              onValue={(value) => setPlan({ ...plan, value })}
                         />
                    )}
               </Dialog>
               <Dialog open={fullPreview} onClose={() => setFullPreview(false)} size="detail" title="Pełny podgląd" description={shown?.subject}>
                    {shown && <iframe title="Pełny podgląd maila" sandbox="" srcDoc={shown.html} className="h-[70dvh] w-full rounded-md border border-border bg-white" />}
               </Dialog>
          </div>
     );
}

/**
 * Shown instead of the editor when there is nothing to edit, with the way back.
 *
 * @param props.title - What happened.
 * @param props.description - What to do about it.
 * @param props.href - Newsletter tab of the space.
 */
function Notice({ title, description, href }: { title: string; description: string; href: string }) {
     return (
          <div className="flex flex-col items-center gap-4 p-6">
               <EmptyState icon={<Newspaper />} title={title} description={description} />
               <Link href={href} className={buttonVariants()}>
                    Wróć do newslettera
               </Link>
          </div>
     );
}
