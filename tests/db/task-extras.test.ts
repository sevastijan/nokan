/**
 * Collaborators, task history, notifications, notification preferences and push delivery.
 *
 * @module tests/db/task-extras
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, createTask, getDb } from './harness';
import { sendPush } from '@/server/services/push';

useTestDatabase();

test('collaborators: add (idempotent), list, remove, replace set', async () => {
     const owner = await createUser();
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B' });
     const board = await createBoard(owner, { members: [a, b] });
     const task = await createTask(board.id, board.columnIds[0]);

     await call('addTaskCollaborator', { taskId: task, userId: a.id }, owner);
     await call('addTaskCollaborator', { taskId: task, userId: a.id }, owner);
     assert.deepEqual((await call<any[]>('getTaskCollaborators', task, owner)).map((u) => u.name), ['A']);

     await call('updateTaskCollaborators', { taskId: task, collaboratorIds: [b.id], boardId: board.id }, owner);
     assert.deepEqual((await call<any[]>('getTaskCollaborators', task, owner)).map((u) => u.name), ['B']);

     assert.deepEqual(await call('removeTaskCollaborator', { taskId: task, userId: b.id }, owner), { taskId: task, userId: b.id });
     assert.deepEqual(await call('getTaskCollaborators', task, owner), []);
});

test('collaborators: strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0]);
     await expectStatus(call('getTaskCollaborators', task, stranger), 404);
     await expectStatus(call('addTaskCollaborator', { taskId: task, userId: stranger.id }, stranger), 404);
     await expectStatus(call('updateTaskCollaborators', { taskId: task, collaboratorIds: [stranger.id] }, stranger), 404);
});

test('history: updates create versions, listed newest first; restore brings fields back and adds a "restored" version', async () => {
     const owner = await createUser({ name: 'Olga' });
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0], { title: 'v1', due_date: new Date('2026-12-01') });
     await call('updateTask', { taskId: task, data: { title: 'v2', due_date: '2026-12-15' } }, owner);
     await call('updateTask', { taskId: task, data: { title: 'v3' } }, owner);

     const history = await call<any[]>('getTaskSnapshots', task, owner);
     assert.deepEqual(history.map((h) => h.version), [2, 1]);
     assert.equal(history[1].snapshot.title, 'v1');
     assert.equal(history[1].snapshot.due_date, '2026-12-01');
     assert.equal(history[0].changed_by_user.name, 'Olga');

     assert.deepEqual(await call('restoreTaskSnapshot', { taskId: task, snapshotId: history[1].id }, owner), { success: true });
     const row = await getDb().tasks.findUnique({ where: { id: task } });
     assert.equal(row?.title, 'v1');
     assert.equal(row?.due_date?.toISOString().slice(0, 10), '2026-12-01');
     const after = await call<any[]>('getTaskSnapshots', task, owner);
     assert.equal(after[0].version, 3);
     assert.deepEqual(after[0].changed_fields, ['restored']);
     assert.equal(after[0].snapshot.title, 'v3');
});

test('history: a snapshot of another task cannot be restored; strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     const t1 = await createTask(board.id, board.columnIds[0], { title: 'a' });
     const t2 = await createTask(board.id, board.columnIds[0], { title: 'b' });
     await call('updateTask', { taskId: t1, data: { title: 'a2' } }, owner);
     const [snap] = await call<any[]>('getTaskSnapshots', t1, owner);
     await expectStatus(call('restoreTaskSnapshot', { taskId: t2, snapshotId: snap.id }, owner), 404);
     await expectStatus(call('getTaskSnapshots', t1, stranger), 404);
});

test('notifications: add for another user, list newest first, mark read, delete; only own ones', async () => {
     const me = await createUser();
     const boss = await createUser();
     const board = await createBoard(boss, { members: [me] });
     const task = await createTask(board.id, board.columnIds[0]);
     const n1 = await call<any>('addNotification', { user_id: me.id, type: 'assigned', task_id: task, board_id: board.id, message: 'first' }, boss);
     await getDb().notifications.update({ where: { id: n1.id }, data: { created_at: new Date('2020-01-01') } });
     const n2 = await call<any>('addNotification', { user_id: me.id, type: 'comment', message: 'second' }, boss);
     assert.equal(n1.read, false);
     assert.equal(n1.task_id, task);

     assert.deepEqual((await call<any[]>('getNotifications', me.id, me)).map((n) => n.message), ['second', 'first']);
     await expectStatus(call('getNotifications', me.id, boss), 403);

     // Someone else cannot mark or delete my notifications
     await call('markNotificationRead', { id: n1.id }, boss);
     await call('deleteNotification', { id: n1.id }, boss);
     assert.equal((await getDb().notifications.findUnique({ where: { id: n1.id } }))?.read, false);

     assert.deepEqual(await call('markNotificationRead', { id: n1.id }, me), { id: n1.id, user_id: me.id });
     assert.equal((await getDb().notifications.findUnique({ where: { id: n1.id } }))?.read, true);
     await call('deleteNotification', { id: n2.id }, me);
     assert.deepEqual((await call<any[]>('getNotifications', me.id, me)).map((n) => n.message), ['first']);
});

test('notifications about a task need access to it', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0]);
     await expectStatus(call('addNotification', { user_id: owner.id, type: 'x', task_id: task, message: 'm' }, stranger), 404);
});

test('preferences: defaults created on first read (all on), update keeps unknown fields out', async () => {
     const me = await createUser();
     const prefs = await call<any>('getNotificationPreferences', me.id, me);
     assert.equal(prefs.user_id, me.id);
     assert.equal(prefs.email_mention, true);
     assert.equal(prefs.email_new_lead, true);
     assert.equal(prefs.push_enabled, true);
     assert.equal(await getDb().notification_preferences.count(), 1);

     const updated = await call<any>('updateNotificationPreferences', { userId: me.id, preferences: { email_mention: false, push_chat_enabled: false, user_id: 'hack' } }, me);
     assert.equal(updated.email_mention, false);
     assert.equal(updated.push_chat_enabled, false);
     assert.equal(updated.email_new_comment, true);
     assert.equal(updated.user_id, me.id);
     await expectStatus(call('getNotificationPreferences', me.id, await createUser()), 403);
});

test('push: respects preferences, sends to each device and drops expired subscriptions', async () => {
     const me = await createUser();
     await getDb().push_subscriptions.createMany({
          data: [
               { user_id: me.id, endpoint: 'https://push/ok', p256dh: 'k', auth: 'a' },
               { user_id: me.id, endpoint: 'https://push/gone', p256dh: 'k', auth: 'a' },
          ],
     });
     const sent: string[] = [];
     const sender = async (sub: { endpoint: string }) => {
          if (sub.endpoint.endsWith('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
          sent.push(sub.endpoint);
     };
     assert.deepEqual(await sendPush(getDb(), { userId: me.id, title: 't', body: 'b', type: 'notification' }, sender), { sent: 1 });
     assert.deepEqual(sent, ['https://push/ok']);
     assert.equal(await getDb().push_subscriptions.count(), 1);

     await getDb().notification_preferences.create({ data: { user_id: me.id, push_chat_enabled: false } });
     assert.deepEqual(await sendPush(getDb(), { userId: me.id, title: 't', body: 'b', type: 'chat' }, sender), { skipped: 'push_chat_disabled' });
     assert.deepEqual(await sendPush(getDb(), { userId: (await createUser()).id, title: 't', body: 'b', type: 'chat' }, sender), { skipped: 'no_subscriptions' });
});

test('comments: add with replies, list with authors (API comments too), delete own or as manager', async () => {
     const owner = await createUser({ name: 'Olga' });
     const m = await createUser({ name: 'Mia' });
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const board = await createBoard(owner, { members: [m, pm] });
     const task = await createTask(board.id, board.columnIds[0]);
     const c1 = await call<any>('addTaskComment', { taskId: task, content: '  first  ' }, owner);
     await call('addTaskComment', { taskId: task, content: 'reply', parentId: c1.id }, m);
     await getDb().task_comments.create({ data: { task_id: task, content: 'via api', source: 'api', author_email: 'bot@x.io' } });

     const list = await call<any[]>('getTaskComments', task, owner);
     assert.deepEqual(list.map((c) => c.content), ['first', 'reply', 'via api']);
     assert.equal(list[0].author.name, 'Olga');
     assert.equal(list[1].parent_id, c1.id);
     assert.equal(list[2].author.id, 'api');

     await expectStatus(call('addTaskComment', { taskId: task, content: '   ' }, owner), 400);
     await expectStatus(call('deleteTaskComment', { commentId: c1.id }, m), 403);
     await call('deleteTaskComment', { commentId: list[1].id }, m);
     await call('deleteTaskComment', { commentId: c1.id }, pm);
     assert.equal(await getDb().task_comments.count({ where: { task_id: task } }), 1);
     await expectStatus(call('getTaskComments', task, await createUser()), 404);
});

/**
 * Replaces global fetch with a recorder of Slack calls for one test.
 *
 * @returns Recorded request bodies, `settle` (waits for fire-and-forget sends) and `restore`
 */
function recordSlack() {
     const realFetch = globalThis.fetch;
     const bodies: string[] = [];
     globalThis.fetch = (async (_url: string, init: { body: string }) => {
          bodies.push(String(init.body));
          return { json: async () => ({ ok: true }) } as Response;
     }) as unknown as typeof fetch;
     return {
          bodies,
          settle: () => new Promise((resolve) => setTimeout(resolve, 150)),
          restore: () => {
               globalThis.fetch = realFetch;
          },
     };
}

test('history: autosaves of one typing session give one history entry and one Slack message', async () => {
     const owner = await createUser({ name: 'Olga' });
     const board = await createBoard(owner);
     await getDb().slack_integrations.create({ data: { board_id: board.id, active: true, access_token: 'xoxb-test', channel_id: 'C1' } });
     const task = await createTask(board.id, board.columnIds[0], { title: 'Plan', description: 'start' });
     const slack = recordSlack();
     try {
          // What 30 s of typing with pauses sends: several saves of the growing text
          for (const description of ['start a', 'start a b', 'start a b c', 'start a b c d']) {
               await call('updateTask', { taskId: task, data: { description } }, owner);
          }
          await slack.settle();
          let history = await call<any[]>('getTaskSnapshots', task, owner);
          assert.equal(history.length, 1);
          assert.equal(history[0].snapshot.description, 'start', 'the entry keeps the text from before the edit');
          assert.deepEqual(history[0].changed_fields, ['description']);
          assert.equal(slack.bodies.length, 1);
          assert.ok(slack.bodies[0].includes('opis'));
          assert.equal((await getDb().tasks.findUnique({ where: { id: task } }))?.description, 'start a b c d');

          // The title edited in the same session joins the entry (and does not notify Slack, as before)
          await call('updateTask', { taskId: task, data: { title: 'Plan 2' } }, owner);
          history = await call<any[]>('getTaskSnapshots', task, owner);
          assert.equal(history.length, 1);
          assert.deepEqual([...history[0].changed_fields].sort(), ['description', 'title']);
          assert.equal(history[0].snapshot.title, 'Plan');
          await slack.settle();
          assert.equal(slack.bodies.length, 1);
     } finally {
          slack.restore();
     }
});

test('history: a non-text change, another author or a restore each start a new entry and notify again', async () => {
     const owner = await createUser({ name: 'Olga' });
     const mate = await createUser({ name: 'Marek' });
     const board = await createBoard(owner, { members: [mate] });
     await getDb().slack_integrations.create({ data: { board_id: board.id, active: true, access_token: 'xoxb-test', channel_id: 'C1' } });
     const task = await createTask(board.id, board.columnIds[0], { title: 'Plan', description: 'v1' });
     const slack = recordSlack();
     try {
          await call('updateTask', { taskId: task, data: { description: 'v2' } }, owner);
          await call('updateTask', { taskId: task, data: { due_date: '2026-12-31' } }, owner);
          // Typing after the date change is a new edit
          await call('updateTask', { taskId: task, data: { description: 'v3' } }, owner);
          await call('updateTask', { taskId: task, data: { description: 'v4' } }, owner);
          await call('updateTask', { taskId: task, data: { description: 'v5' } }, mate);
          let history = await call<any[]>('getTaskSnapshots', task, owner);
          assert.deepEqual(history.map((h) => h.changed_fields), [['description'], ['description'], ['due_date'], ['description']]);
          assert.deepEqual(history.map((h) => h.snapshot.description), ['v4', 'v2', 'v2', 'v1']);
          assert.deepEqual(history.map((h) => h.changed_by_user.name), ['Marek', 'Olga', 'Olga', 'Olga']);
          await slack.settle();
          assert.equal(slack.bodies.length, 4);

          await call('restoreTaskSnapshot', { taskId: task, snapshotId: history[3].id }, mate);
          await call('updateTask', { taskId: task, data: { description: 'v6' } }, mate);
          history = await call<any[]>('getTaskSnapshots', task, owner);
          assert.deepEqual(history.slice(0, 2).map((h) => h.changed_fields), [['description'], ['restored']]);
     } finally {
          slack.restore();
     }
});

test('history: an old entry is not revived by a write that leaves no history (reorder) before the next edit', async () => {
     const owner = await createUser({ name: 'Olga' });
     const board = await createBoard(owner);
     await getDb().slack_integrations.create({ data: { board_id: board.id, active: true, access_token: 'xoxb-test', channel_id: 'C1' } });
     const task = await createTask(board.id, board.columnIds[0], { title: 'Plan', description: 'v1' });
     const slack = recordSlack();
     try {
          await call('updateTask', { taskId: task, data: { description: 'v2' } }, owner);
          await getDb().task_snapshots.updateMany({ where: { task_id: task }, data: { created_at: new Date(Date.now() - 2 * 24 * 3600 * 1000) } });
          // Dragging the card touches the task row (updated_at) without a history entry
          await call('reorderTasks', { boardId: board.id, tasks: [{ id: task, sort_order: 3 }] }, owner);
          await call('updateTask', { taskId: task, data: { description: 'v3' } }, owner);
          const history = await call<any[]>('getTaskSnapshots', task, owner);
          assert.deepEqual(history.map((h) => h.snapshot.description), ['v2', 'v1']);
          await slack.settle();
          assert.equal(slack.bodies.length, 2);
     } finally {
          slack.restore();
     }
});
