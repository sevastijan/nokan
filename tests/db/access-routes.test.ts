/**
 * Access table of the HTTP routes outside the RPC layer (NG-105): every
 * `route.ts` under `src/app/api` has an entry with its rule. Routes that take
 * a board, task, channel or page are attacked by a MEMBER and a
 * PROJECT_MANAGER who are on no board of the victim: the answer must be 400,
 * 401, 403 or 404, carry nothing of the victim and leave every table as it was.
 * A route without an entry fails the suite.
 *
 * @module tests/db/access-routes
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { getDb, prepareDatabase, truncateAll } from './harness';
import { closeDb } from '../../src/server/db/client';
import { runAsUser } from '@/server/auth/current-user';
import { FileStorage } from '@/server/storage/storage';
import { hashToken } from '@/app/lib/public-api/token-utils';
import { seedWorld, fingerprint, changedTables, leaks, MARK, type Actor, type World } from './accessWorld';
import * as settings from '@/app/api/app-settings/route';
import * as boardAvatars from '@/app/api/board-avatars/route';
import * as tokens from '@/app/api/board-settings/[boardId]/api-tokens/route';
import * as chatUpload from '@/app/api/chat/upload/route';
import * as leads from '@/app/api/crm/leads/route';
import * as files from '@/app/api/files/[bucket]/[...path]/route';
import * as invitation from '@/app/api/invitations/[token]/route';
import * as invitations from '@/app/api/invitations/board/route';
import * as invite from '@/app/api/invitations/send/route';
import * as email from '@/app/api/notifications/email/route';
import * as googleStart from '@/app/api/outreach/google/start/route';
import * as push from '@/app/api/push/send/route';
import * as typing from '@/app/api/realtime/typing/route';
import * as slackDisconnect from '@/app/api/slack/disconnect/route';
import * as slackInstall from '@/app/api/slack/install/route';
import * as slackIntegration from '@/app/api/slack/integration/route';
import * as slackSend from '@/app/api/slack/send/route';
import * as statuses from '@/app/api/statuses/route';
import * as upload from '@/app/api/upload/route';
import * as boardAvatar from '@/app/api/upload-board-avatar/route';
import * as taskImage from '@/app/api/upload-task-image/route';
import * as role from '@/app/api/users/[id]/role/route';

/** One request of an attacker: a label and the handler call. */
type Call = [label: string, run: () => Promise<Response>];

/** One row of the table. */
interface Entry {
     /** Who may call the route, in a few words. */
     rule: string;
     /** Requests that must be refused without changing anything. */
     denied?: (w: World, me: Actor) => Call[];
     /** Requests that may succeed but must not change anything nor return the victim's data. */
     harmless?: (w: World, me: Actor) => Call[];
     /** Why the route (or the part no attack covers) is open, or where else it is tested. */
     open?: string;
}

const REFUSALS = [400, 401, 403, 404];
const API_DIR = path.resolve(__dirname, '../../src/app/api');
const dir = mkdtempSync(path.join(tmpdir(), 'nokan-access-'));

/**
 * @param method - HTTP method
 * @param url - Path and query
 * @param json - JSON body
 * @returns Request
 */
const req = (method: string, url: string, json?: unknown) => new NextRequest(`http://localhost${url}`, { method, body: json === undefined ? undefined : JSON.stringify(json) });

/**
 * @param url - Path
 * @param fields - Form fields; a file part named `file` is added
 * @returns Multipart POST request with a small PNG
 */
function form(url: string, fields: Record<string, string>): NextRequest {
     const fd = new FormData();
     for (const [key, value] of Object.entries(fields)) fd.append(key, value);
     fd.append('file', new File([new Uint8Array([137, 80, 78, 71])], 'x.png', { type: 'image/png' }));
     return new NextRequest(`http://localhost${url}`, { method: 'POST', body: fd });
}

/** Token of the victim's board, created with the world. */
let tokenId = '';

const TABLE: Record<string, Entry> = {
     'app-settings': {
          rule: 'read: signed in, secrets blanked; write: workspace owner',
          denied: () => [['PUT', () => settings.PUT(req('PUT', '/api/app-settings', { key: 'slack_client_id', value: 'x' }))]],
          harmless: () => [['GET', () => settings.GET()]],
     },
     'auth/[...nextauth]': { rule: 'public', open: 'sign-in (NextAuth); sessions are reviewed in NG-106' },
     'auth/register': { rule: 'public, rate limited', open: 'anyone may create an account (reported in NG-105)' },
     'board-avatars': { rule: 'signed in', harmless: (w) => [['POST', () => boardAvatars.POST(req('POST', '/api/board-avatars', { boardIds: [w.board] }))]], open: 'avatars are public files' },
     'board-settings/[boardId]/api-tokens': {
          rule: 'board owner, workspace owner, or a manager on the board',
          denied: (w) => {
               const p = { params: Promise.resolve({ boardId: w.board }) };
               const url = `/api/board-settings/${w.board}/api-tokens`;
               return [
                    ['GET', () => tokens.GET(req('GET', url), p)],
                    ['POST', () => tokens.POST(req('POST', url, { name: 'x', permissions: { read: true } }), p)],
                    ['PATCH', () => tokens.PATCH(req('PATCH', `${url}?tokenId=${tokenId}`, { is_active: false }), p)],
                    ['DELETE', () => tokens.DELETE(req('DELETE', `${url}?tokenId=${tokenId}`), p)],
               ];
          },
     },
     'chat/upload': {
          rule: 'channel member; upload by the message author',
          denied: (w) => [
               ['POST', () => chatUpload.POST(form('/api/chat/upload', { channelId: w.channel, messageId: w.message }))],
               ['GET', () => chatUpload.GET(req('GET', `/api/chat/upload?filePath=${encodeURIComponent(w.chatAttachmentPath)}`))],
          ],
     },
     'crm/exchange-rates': { rule: 'signed in', open: 'currency rates of NBP, no workspace data' },
     'crm/leads': { rule: 'CRM API key or an OAuth token of a workspace owner', denied: () => [['POST', () => leads.POST(req('POST', '/api/crm/leads', { company: 'x' }))]] },
     'docs/upload': { rule: 'signed in', open: 'image for a wiki page, stored in the public bucket under a random name' },
     'email-preview': { rule: 'public', open: 'static samples of the e-mail templates, no data' },
     'files/[bucket]/[...path]': {
          rule: 'public buckets only (avatars, task images, wiki images)',
          denied: (w) => [
               ['GET attachments', () => files.GET(req('GET', '/x'), { params: Promise.resolve({ bucket: 'attachments', path: w.attachmentPath.split('/') }) })],
               ['GET chat-attachments', () => files.GET(req('GET', '/x'), { params: Promise.resolve({ bucket: 'chat-attachments', path: w.chatAttachmentPath.split('/') }) })],
          ],
          open: 'images are served to whoever has the random file name (reported in NG-105)',
     },
     'invitations/[token]': {
          rule: 'whoever holds the invitation link',
          denied: (w) => [['GET by invitation id', () => invitation.GET(req('GET', '/x'), { params: Promise.resolve({ token: w.invitation }) })]],
          open: 'the link is the credential: it shows the board name and the invited address',
     },
     'invitations/[token]/accept': { rule: 'signed in, with the invitation link', open: 'the link is the credential (tests/db/invitations.test.ts); the account e-mail is not compared (reported in NG-105)' },
     'invitations/board': {
          rule: 'board access',
          denied: (w) => [
               ['GET', () => invitations.GET(req('GET', `/api/invitations/board?boardId=${w.board}`))],
               ['DELETE', () => invitations.DELETE(req('DELETE', `/api/invitations/board?invitationId=${w.invitation}`))],
          ],
     },
     'invitations/send': { rule: 'board access', denied: (w) => [['POST', () => invite.POST(req('POST', '/api/invitations/send', { boardId: w.board, email: 'guest@example.com', role: 'PROJECT_MANAGER' }))]] },
     mcp: { rule: 'OAuth access token', open: 'covered by NG-106 (tests/mcp, tests/db/mcp-*.test.ts)' },
     'newsletter/subscribe': { rule: 'public', open: 'sign-up form of a list (tests/db/newsletter-subscribe.test.ts)' },
     'newsletter/webhook/[workspaceId]': { rule: 'signed webhook', open: 'signature of the space (tests/db/newsletter-webhook.test.ts)' },
     'notifications/email': {
          rule: 'caller can open the task, recipient can open its board',
          denied: (w, me) => [
               ['POST about a task of the victim', () => email.POST(req('POST', '/api/notifications/email', { type: 'mention', taskId: w.task, taskTitle: 'x', boardId: w.board, recipientId: w.colleague.id }))],
               ['POST to a person outside the board', () => email.POST(req('POST', '/api/notifications/email', { type: 'mention', taskId: me.task, taskTitle: 'x', boardId: me.board, recipientId: w.victim.id }))],
               ['POST naming another board', () => email.POST(req('POST', '/api/notifications/email', { type: 'mention', taskId: me.task, taskTitle: 'x', boardId: w.board, recipientId: w.victim.id }))],
          ],
     },
     'oauth/register': { rule: 'public', open: 'covered by NG-106' },
     'oauth/revoke': { rule: 'token holder', open: 'covered by NG-106' },
     'oauth/token': { rule: 'authorization code or refresh token', open: 'covered by NG-106' },
     'outreach/google/callback': { rule: 'signed state of a space admin', open: 'tests/db/outreach-mailboxes.test.ts' },
     'outreach/google/start': { rule: 'admin of the outreach space', denied: (w) => [['GET', () => googleStart.GET(req('GET', `/api/outreach/google/start?workspaceId=${w.outreach.workspace}`))]] },
     'public/board': { rule: 'board API token', open: 'tests/db/public-api.test.ts' },
     'public/tickets': { rule: 'board API token', open: 'tests/db/public-api.test.ts' },
     'public/tickets/[id]': { rule: 'board API token', open: 'tests/db/public-api.test.ts' },
     'public/tickets/[id]/attachments': { rule: 'board API token', open: 'tests/db/public-api.test.ts' },
     'public/tickets/[id]/comments': { rule: 'board API token', open: 'tests/db/public-api.test.ts' },
     'push/send': { rule: 'workspace owner', denied: (w) => [['POST', () => push.POST(req('POST', '/api/push/send', { userId: w.victim.id, title: 'x', body: 'x', url: 'https://example.com' }))]] },
     'push/subscribe': { rule: 'self', open: 'devices of the caller only (tests/db/routes-settings.test.ts)' },
     realtime: { rule: 'self', open: 'event stream of the caller; routing is tested in tests/db/realtime.test.ts' },
     'realtime/typing': {
          rule: 'channel member',
          denied: (w) => [
               ['POST channel', () => typing.POST(req('POST', '/api/realtime/typing', { channelId: w.channel }))],
               ['POST thread', () => typing.POST(req('POST', '/api/realtime/typing', { channelId: `thread:${w.message}` }))],
          ],
     },
     'rpc/[procedure]': { rule: 'per procedure', open: 'tests/db/access-matrix.test.ts' },
     'slack/callback': { rule: 'signed state of a workspace owner', open: 'tests/db/slack.test.ts' },
     'slack/disconnect': { rule: 'workspace owner', denied: (w) => [['DELETE', () => slackDisconnect.DELETE(req('DELETE', `/api/slack/disconnect?boardId=${w.board}`))]] },
     'slack/install': { rule: 'workspace owner', denied: (w) => [['GET', () => slackInstall.GET(req('GET', `/api/slack/install?boardId=${w.board}`))]] },
     'slack/integration': { rule: 'board access', denied: (w) => [['GET', () => slackIntegration.GET(req('GET', `/api/slack/integration?boardId=${w.board}`))]] },
     'slack/send': { rule: 'board access', denied: (w) => [['POST', () => slackSend.POST(req('POST', '/api/slack/send', { taskId: w.task, changeType: 'status' }))]] },
     statuses: {
          rule: 'board access',
          denied: (w) => [
               ['GET', () => statuses.GET(req('GET', `/api/statuses?board_id=${w.board}`))],
               ['POST', () => statuses.POST(req('POST', '/api/statuses', { board_id: w.board, label: 'x' }))],
               ['PATCH', () => statuses.PATCH(req('PATCH', '/api/statuses', { id: w.status, label: 'x' }))],
               ['DELETE', () => statuses.DELETE(req('DELETE', `/api/statuses?id=${w.status}`))],
          ],
     },
     upload: {
          rule: 'board access',
          denied: (w) => [
               ['POST', () => upload.POST(form('/api/upload', { taskId: w.task }))],
               ['GET', () => upload.GET(req('GET', `/api/upload?filePath=${encodeURIComponent(w.attachmentPath)}`))],
               ['DELETE', () => upload.DELETE(req('DELETE', '/api/upload', { attachmentId: w.attachment }))],
          ],
     },
     'upload-avatar': { rule: 'self', open: 'avatar of the caller only (tests/db/uploads.test.ts)' },
     'upload-board-avatar': { rule: 'board access', denied: (w) => [['POST', () => boardAvatar.POST(form('/api/upload-board-avatar', { boardId: w.board }))]] },
     'upload-task-image': { rule: 'board access', denied: (w) => [['POST', () => taskImage.POST(form('/api/upload-task-image', { taskId: w.task }))]] },
     'users/[id]/role': { rule: 'workspace owner', denied: (_w, me) => [['PUT', () => role.PUT(req('PUT', '/x', { role: 'OWNER' }), { params: Promise.resolve({ id: me.user.id }) })]] },
};

/**
 * @param folder - Directory to walk
 * @returns Route paths (folder of each route.ts) relative to the API directory
 */
function routesIn(folder: string): string[] {
     return readdirSync(folder).flatMap((name) => {
          const full = path.join(folder, name);
          if (statSync(full).isDirectory()) return routesIn(full);
          return name === 'route.ts' ? [path.relative(API_DIR, folder).split(path.sep).join('/')] : [];
     });
}

/**
 * @param folder - Directory to walk
 * @returns Number of files below it
 */
function countFiles(folder: string): number {
     return readdirSync(folder).reduce((sum, name) => {
          const full = path.join(folder, name);
          return sum + (statSync(full).isDirectory() ? countFiles(full) : 1);
     }, 0);
}

let world: World;

before(async () => {
     process.env.STORAGE_DIR = dir;
     await prepareDatabase();
     await truncateAll();
     world = await seedWorld();
     const storage = new FileStorage(dir);
     await storage.write('attachments', world.attachmentPath, Buffer.from(`${MARK} file`));
     await storage.write('chat-attachments', world.chatAttachmentPath, Buffer.from(`${MARK} file`));
     const token = await getDb().board_api_tokens.create({ data: { board_id: world.board, token_hash: hashToken('nk_victim'), token_prefix: 'nk_victi', name: `${MARK} token`, created_by: world.victim.id } });
     tokenId = token.id;
});
after(async () => {
     rmSync(dir, { recursive: true, force: true });
     await closeDb();
});

test('every route under src/app/api has an entry in the access table', () => {
     const routes = routesIn(API_DIR).sort();
     assert.deepEqual(
          routes.filter((r) => !TABLE[r]),
          [],
          'routes without an entry',
     );
     assert.deepEqual(
          Object.keys(TABLE).filter((r) => !routes.includes(r)),
          [],
          'entries of routes that no longer exist',
     );
     for (const [route, entry] of Object.entries(TABLE)) assert.ok(entry.rule && (entry.denied || entry.harmless || entry.open), `${route}: needs an attack or a reason for being open`);
});

for (const [route, entry] of Object.entries(TABLE)) {
     if (!entry.denied && !entry.harmless) continue;
     test(`/api/${route}: a person outside the board gets nothing and changes nothing (${entry.rule})`, async () => {
          let state = await fingerprint();
          let stored = countFiles(dir);
          for (const [who, me] of [['member', world.member], ['manager', world.manager]] as Array<[string, Actor]>) {
               const calls: Array<[Call, boolean]> = [...(entry.denied?.(world, me) ?? []).map((c): [Call, boolean] => [c, true]), ...(entry.harmless?.(world, me) ?? []).map((c): [Call, boolean] => [c, false])];
               for (const [[label, run], mustRefuse] of calls) {
                    const res = await runAsUser(me.user, run);
                    const body = await res.text();
                    const where = `/api/${route} ${label} as ${who}`;
                    const now = await fingerprint();
                    assert.deepEqual(changedTables(state, now), [], `${where}: changed tables`);
                    state = now;
                    assert.equal(countFiles(dir), stored, `${where}: stored a file`);
                    stored = countFiles(dir);
                    if (mustRefuse) assert.ok(REFUSALS.includes(res.status), `${where}: answered ${res.status} ${body.slice(0, 200)}`);
                    else assert.ok(res.status < 500, `${where}: answered ${res.status}`);
                    assert.deepEqual(leaks(world, null, body), [], `${where}: returned the victim's data`);
               }
          }
     });
}

test('/api/board-settings/[boardId]/api-tokens: a manager who joins the board may manage its tokens', async () => {
     const p = { params: Promise.resolve({ boardId: world.board }) };
     const team = await getDb().teams.findFirstOrThrow({ where: { board_id: world.board }, select: { id: true } });
     const membership = await getDb().team_members.create({ data: { team_id: team.id, user_id: world.manager.user.id } });
     try {
          const res = await runAsUser(world.manager.user, () => tokens.GET(req('GET', `/api/board-settings/${world.board}/api-tokens`), p));
          assert.equal(res.status, 200);
          const body = (await res.json()) as { data: Array<{ id: string; token_hash?: string }> };
          assert.deepEqual(body.data.map((t) => [t.id, t.token_hash]), [[tokenId, undefined]]);
     } finally {
          await getDb().team_members.delete({ where: { id: membership.id } });
     }
});

test('/api/notifications/email and /api/push/send still serve the people they are meant for', async () => {
     // A board member writes to a colleague who turned this kind of e-mail off: accepted, nothing sent
     await getDb().notification_preferences.create({ data: { user_id: world.colleague.id, email_mention: false } });
     const mail = await runAsUser(world.victim, () => email.POST(req('POST', '/api/notifications/email', { type: 'mention', taskId: world.task, taskTitle: 'x', boardId: world.board, recipientId: world.colleague.id })));
     assert.equal(mail.status, 200);
     assert.deepEqual(await mail.json(), { success: true, skipped: true, reason: 'User has disabled this notification type' });

     const anonymous = await runAsUser(null, () => email.POST(req('POST', '/api/notifications/email', { type: 'mention', taskId: world.task, taskTitle: 'x', boardId: world.board, recipientId: world.colleague.id })));
     assert.equal(anonymous.status, 401);
     assert.equal((await runAsUser(null, () => push.POST(req('POST', '/api/push/send', { userId: world.victim.id, title: 'x' })))).status, 401);

     // The workspace owner may push; the victim has no device, so nothing goes out
     const pushed = await runAsUser(world.boss, () => push.POST(req('POST', '/api/push/send', { userId: world.victim.id, title: 'x', body: 'y', type: 'notification' })));
     assert.equal(pushed.status, 200);
     assert.equal(((await pushed.json()) as { success: boolean }).success, true);
});
