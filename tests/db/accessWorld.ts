/**
 * Fixture and probes of the access matrix: two people who share nothing (an
 * attacker and a victim), everything the victim owns, a fingerprint of the
 * whole database and a detector of the victim's data in an answer.
 *
 * @module tests/db/accessWorld
 */

import { randomUUID } from 'node:crypto';
import type { CurrentUser } from '../../src/server/auth/current-user';
import { call, createBoard, createTask, createUser, getDb } from './harness';

/** Text put into every row of the victim that has a text column. */
export const MARK = 'SECRET-B';

/** A caller with a board, a chat channel and a wiki page of their own. */
export interface Actor {
     user: CurrentUser;
     /** Second person on the caller's own board and channel. */
     friend: CurrentUser;
     board: string;
     column: string;
     status: string;
     task: string;
     story: string;
     subtask: string;
     page: string;
     channel: string;
     message: string;
}

/** Everything the attacks point at. */
export interface World {
     /** Attacker with the default role, on no board of the victim. */
     member: Actor;
     /** Attacker with the PROJECT_MANAGER role, on no board of the victim. */
     manager: Actor;
     /** Victim: owner of the board under attack. */
     victim: CurrentUser;
     /** Second person on the victim's board and channel. */
     colleague: CurrentUser;
     /** Workspace owner: holds the CRM and the outreach space. */
     boss: CurrentUser;
     board: string;
     boardKey: string;
     columns: string[];
     status: string;
     task: string;
     taskKey: string;
     story: string;
     subtask: string;
     comment: string;
     snapshot: string;
     attachment: string;
     attachmentPath: string;
     notification: string;
     invitation: string;
     page: string;
     pageComment: string;
     channel: string;
     message: string;
     chatAttachmentPath: string;
     templateTask: string;
     template: string;
     priority: string;
     crm: { company: string; contact: string; deal: string; activity: string };
     /** Outreach and newsletter rows of the boss's space; the attackers are not in it. */
     outreach: { workspace: string; member: string; mailbox: string; sequence: string; enrollment: string; suppression: string; list: string; subscriber: string; issue: string };
     /** A second outreach space where both attackers are admins, with a newsletter list of its own. */
     ownOutreach: { workspace: string; list: string };
     /** Ids and texts of the victim that must never reach an attacker. */
     secrets: string[];
}

/**
 * Creates the victim's outreach space with one row of everything a procedure
 * can be pointed at: member, mailbox, sequence with a step, enrolled contact,
 * suppression, newsletter list, subscriber and issue.
 *
 * @param boss - Workspace owner
 * @param contactId - CRM contact to enroll
 * @returns Ids of the rows
 */
async function seedOutreach(boss: CurrentUser, contactId: string): Promise<World['outreach']> {
     const db = getDb();
     const mark = MARK.toLowerCase();
     const workspace = await call<{ id: string }>('createOutreachWorkspace', { name: `${MARK} space` }, boss);
     const [member] = await call<Array<{ id: string }>>('getOutreachMembers', workspace.id, boss);
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: workspace.id, provider: 'gmail', email: `${mark}-mailbox@example.com`, credentials: 'v1:a:b:c' } });
     const sequence = await call<{ id: string }>('createOutreachSequence', { workspaceId: workspace.id, name: `${MARK} sequence` }, boss);
     await call('saveOutreachSteps', { sequenceId: sequence.id, steps: [{ subject: `${MARK} subject`, body: `${MARK} body` }] }, boss);
     const enrollment = await db.outreach_enrollments.create({ data: { sequence_id: sequence.id, contact_id: contactId, enrolled_by: boss.id } });
     await call('addOutreachSuppressions', { workspaceId: workspace.id, values: [`${mark}-blocked@example.com`] }, boss);
     const suppression = await db.outreach_suppressions.findFirstOrThrow({ where: { workspace_id: workspace.id } });
     const list = await call<{ id: string }>('createNewsletterList', { workspaceId: workspace.id, data: { name: `${MARK} list`, from_name: MARK, from_email: `${mark}-news@example.com`, reply_to: `${mark}-news@example.com` } }, boss);
     await call('importNewsletterSubscribers', { listId: list.id, consentText: `${MARK} consent`, rows: [{ email: `${mark}-reader@example.com` }] }, boss);
     const subscriber = await db.newsletter_subscribers.findFirstOrThrow({ where: { list_id: list.id } });
     const issue = await call<{ id: string }>('createNewsletterIssue', { listId: list.id, subject: `${MARK} issue` }, boss);
     return {
          workspace: workspace.id,
          member: member.id,
          mailbox: mailbox.id,
          sequence: sequence.id,
          enrollment: enrollment.id,
          suppression: suppression.id,
          list: list.id,
          subscriber: subscriber.id,
          issue: issue.id,
     };
}

/**
 * Creates a second outreach space in which the attackers are admins, so that
 * an attack can pair a space or list of their own with a row of the victim.
 *
 * @param boss - Workspace owner
 * @param admins - Attackers
 * @returns Ids of the space and its newsletter list
 */
async function seedOwnOutreach(boss: CurrentUser, admins: CurrentUser[]): Promise<World['ownOutreach']> {
     const workspace = await call<{ id: string }>('createOutreachWorkspace', { name: 'Attackers space' }, boss);
     for (const admin of admins) await call('addOutreachMember', { workspaceId: workspace.id, email: admin.email, role: 'admin' }, boss);
     const list = await call<{ id: string }>('createNewsletterList', { workspaceId: workspace.id, data: { name: 'Attackers list', from_name: 'Attackers', from_email: 'attackers-news@example.com', reply_to: 'attackers-news@example.com' } }, boss);
     return { workspace: workspace.id, list: list.id };
}

/**
 * Creates a caller with one board (two columns, a status, a task, a story with
 * a subtask), a board wiki page and a group channel with one message.
 *
 * @param role - Workspace role
 * @param label - Text for titles
 * @returns The caller and the ids of what they own
 */
async function createActor(role: 'MEMBER' | 'PROJECT_MANAGER', label: string): Promise<Actor> {
     const db = getDb();
     const user = await createUser({ role, name: label });
     const friend = await createUser({ name: `${label} friend` });
     const board = await createBoard(user, { title: `${label} board`, members: [friend] });
     const status = await db.statuses.create({ data: { board_id: board.id, label: `${label} status` } });
     const task = await createTask(board.id, board.columnIds[0], { title: `${label} task` });
     const story = await createTask(board.id, board.columnIds[0], { title: `${label} story`, type: 'story' });
     const subtask = await createTask(board.id, board.columnIds[0], { title: `${label} subtask`, parent_id: story });
     const page = await db.wiki_pages.create({ data: { title: `${label} page`, board_id: board.id, created_by: user.id } });
     const channel = await db.chat_channels.create({
          data: { type: 'group', name: `${label} channel`, created_by: user.id, chat_channel_members: { create: [{ user_id: user.id, role: 'admin' }, { user_id: friend.id }] } },
     });
     const message = await db.chat_messages.create({ data: { channel_id: channel.id, user_id: user.id, content: `${label} message` } });
     return { user, friend, board: board.id, column: board.columnIds[0], status: status.id, task, story, subtask, page: page.id, channel: channel.id, message: message.id };
}

/**
 * Seeds the world. Call once per file, on an empty database.
 *
 * @returns Ids of everything
 */
export async function seedWorld(): Promise<World> {
     const db = getDb();
     const member = await createActor('MEMBER', 'Attacker');
     const manager = await createActor('PROJECT_MANAGER', 'Manager');
     const victim = await createUser({ name: `${MARK} victim`, email: `${MARK.toLowerCase()}-victim@example.com` });
     const colleague = await createUser({ name: `${MARK} colleague`, email: `${MARK.toLowerCase()}-colleague@example.com` });
     const boss = await createUser({ role: 'OWNER', name: 'Boss' });

     const board = await createBoard(victim, { title: `${MARK} board`, members: [colleague], columns: ['To Do', 'Done'] });
     await db.boards.update({ where: { id: board.id }, data: { key: 'VIC' } });
     const status = await db.statuses.create({ data: { board_id: board.id, label: `${MARK} status` } });
     const task = await createTask(board.id, board.columnIds[0], {
          title: `${MARK} task`,
          description: `${MARK} description`,
          start_date: new Date('2026-06-10'),
          end_date: new Date('2026-06-12'),
          due_date: new Date('2026-06-12'),
          created_by: victim.id,
     });
     const story = await createTask(board.id, board.columnIds[0], { title: `${MARK} story`, type: 'story' });
     const subtask = await createTask(board.id, board.columnIds[0], { title: `${MARK} subtask`, parent_id: story });
     const taskRow = await db.tasks.findUniqueOrThrow({ where: { id: task }, select: { number: true } });
     await db.task_collaborators.create({ data: { task_id: task, user_id: colleague.id } });
     const comment = await db.task_comments.create({ data: { task_id: task, user_id: victim.id, content: `${MARK} comment` } });
     const snapshot = await db.task_snapshots.create({ data: { task_id: task, version: 1, changed_by: victim.id, snapshot: { title: `${MARK} old title` }, changed_fields: ['title'] } });
     const attachmentPath = `task-attachments/${task}/${MARK}.txt`;
     const attachment = await db.task_attachments.create({ data: { task_id: task, file_name: `${MARK}.txt`, file_path: attachmentPath, file_size: 3, mime_type: 'text/plain', uploaded_by: victim.id } });
     await db.board_notes.create({ data: { board_id: board.id, content: { html: `<p>${MARK} notes</p>` } } });
     await db.board_favorites.create({ data: { board_id: board.id, user_id: victim.id } });
     await db.board_order.create({ data: { user_id: victim.id, board_ids: [board.id] } });
     await db.notification_preferences.create({ data: { user_id: victim.id } });
     const notification = await db.notifications.create({ data: { user_id: victim.id, type: 'mention', task_id: task, board_id: board.id, message: `${MARK} notification` } });
     const invitation = await db.board_invitations.create({ data: { board_id: board.id, email: `${MARK.toLowerCase()}-guest@example.com`, invited_by: victim.id } });

     const page = await db.wiki_pages.create({ data: { title: `${MARK} page`, board_id: board.id, created_by: victim.id, content: [{ text: `${MARK} content` }] } });
     const pageComment = await db.wiki_comments.create({ data: { page_id: page.id, user_id: victim.id, content: `${MARK} page comment` } });

     const channel = await db.chat_channels.create({
          data: { type: 'group', name: `${MARK} channel`, created_by: victim.id, chat_channel_members: { create: [{ user_id: victim.id, role: 'admin' }, { user_id: colleague.id }] } },
     });
     const message = await db.chat_messages.create({ data: { channel_id: channel.id, user_id: victim.id, content: `${MARK} message`, is_pinned: true, pinned_by: victim.id, pinned_at: new Date() } });
     await db.chat_messages.create({ data: { channel_id: channel.id, user_id: colleague.id, content: `${MARK} reply`, parent_id: message.id } });
     const chatAttachmentPath = `${channel.id}/${MARK}.txt`;
     await db.chat_attachments.create({ data: { message_id: message.id, file_name: `${MARK}.txt`, file_path: chatAttachmentPath, file_size: 3, mime_type: 'text/plain', uploaded_by: victim.id } });

     const template = await db.board_templates.create({ data: { name: 'Shared template', is_custom: true } });
     const templateColumn = await db.template_columns.create({ data: { template_id: template.id, title: 'To Do', order: 0 } });
     const templateTask = await db.template_tasks.create({ data: { template_id: template.id, column_id: templateColumn.id, title: 'Starter' } });
     const priority = await db.priorities.create({ data: { id: randomUUID(), label: 'Shared priority', color: '#000000' } });
     await db.app_settings.create({ data: { key: 'slack_client_secret', value: `${MARK} slack secret` } });

     const company = await db.crm_companies.create({ data: { name: `${MARK} company`, created_by: boss.id } });
     const contact = await db.crm_contacts.create({ data: { company_id: company.id, first_name: MARK, last_name: 'Contact', email: `${MARK.toLowerCase()}-contact@example.com` } });
     const deal = await db.crm_deals.create({ data: { title: `${MARK} deal`, company_id: company.id, contact_id: contact.id, created_by: boss.id } });
     const activity = await db.crm_activities.create({ data: { company_id: company.id, deal_id: deal.id, type: 'note', subject: `${MARK} activity`, created_by: boss.id } });

     const outreach = await seedOutreach(boss, contact.id);
     const ownOutreach = await seedOwnOutreach(boss, [member.user, manager.user]);

     const world: World = {
          member,
          manager,
          victim,
          colleague,
          boss,
          board: board.id,
          boardKey: 'VIC',
          columns: board.columnIds,
          status: status.id,
          task,
          taskKey: `VIC-${taskRow.number}`,
          story,
          subtask,
          comment: comment.id,
          snapshot: snapshot.id,
          attachment: attachment.id,
          attachmentPath,
          notification: notification.id,
          invitation: invitation.id,
          page: page.id,
          pageComment: pageComment.id,
          channel: channel.id,
          message: message.id,
          chatAttachmentPath,
          templateTask: templateTask.id,
          template: template.id,
          priority: priority.id,
          crm: { company: company.id, contact: contact.id, deal: deal.id, activity: activity.id },
          outreach,
          ownOutreach,
          secrets: [],
     };
     world.secrets = [
          MARK,
          MARK.toLowerCase(),
          world.board,
          ...world.columns,
          world.status,
          world.task,
          world.story,
          world.subtask,
          world.comment,
          world.snapshot,
          world.attachment,
          world.notification,
          world.invitation,
          world.page,
          world.pageComment,
          world.channel,
          world.message,
          ...Object.values(world.crm),
          ...Object.values(world.outreach),
     ];
     return world;
}

let tables: string[] | null = null;

/**
 * Fingerprint of every application table: one hash per table over all rows.
 *
 * @returns Table name to hash
 */
export async function fingerprint(): Promise<Map<string, string>> {
     const db = getDb();
     if (!tables) {
          const rows = await db.$queryRaw<Array<{ tablename: string }>>`
               SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`;
          tables = rows.map((r) => r.tablename);
     }
     const sql = tables.map((t) => `SELECT '${t}' AS name, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS hash FROM "${t}" x`).join(' UNION ALL ');
     const rows = await db.$queryRawUnsafe<Array<{ name: string; hash: string }>>(sql);
     return new Map(rows.map((r) => [r.name, r.hash]));
}

/**
 * @param before - Fingerprint before a call
 * @param after - Fingerprint after it
 * @returns Names of the tables whose rows changed
 */
export function changedTables(before: Map<string, string>, after: Map<string, string>): string[] {
     return [...after.keys()].filter((name) => before.get(name) !== after.get(name));
}

/**
 * Finds the victim's data in an answer. Values the caller sent are not a leak
 * when echoed back.
 *
 * @param world - The world
 * @param args - What the caller sent
 * @param answer - What came back
 * @returns The secrets found
 */
export function leaks(world: World, args: unknown, answer: unknown): string[] {
     const sent = JSON.stringify(args ?? null);
     const got = JSON.stringify(answer ?? null);
     return world.secrets.filter((secret) => got.includes(secret) && !sent.includes(secret));
}
