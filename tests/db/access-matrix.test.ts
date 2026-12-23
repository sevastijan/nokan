/**
 * Access matrix of the RPC layer (NG-105): every procedure of the registry has
 * an entry saying who may call it and how a person outside the board (or the
 * space) is refused. A procedure without an entry fails the suite.
 *
 * Each attack runs twice, as a MEMBER and as a PROJECT_MANAGER who are on no
 * board of the victim. A refused call must answer 400, 403 or 404 and leave
 * every table as it was; a call that may succeed must neither change a table
 * nor return anything of the victim.
 *
 * @module tests/db/access-matrix
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { call, CallError, createBoard, getDb, prepareDatabase, truncateAll } from './harness';
import { closeDb } from '../../src/server/db/client';
import { procedures } from '../../src/server/rpc/registry';
import { seedWorld, fingerprint, changedTables, leaks, type Actor, type World } from './accessWorld';

/** Builds the arguments of one call from the world and the attacker's own things. */
type Attack = (w: World, me: Actor) => unknown;

/** One row of the matrix. */
interface Entry {
     /** Who may call the procedure, in a few words. */
     rule: string;
     /** Calls that must be refused (400, 403 or 404) without changing anything. */
     denied?: Attack[];
     /** Calls that may succeed but must not change anything nor return the victim's data. */
     harmless?: Attack[];
     /** Why the procedure (or the part no attack covers) is open to every signed-in user. */
     open?: string;
     /** Statuses that count as a refusal of the denied calls; 400, 403 and 404 when not set. */
     expect?: number[];
     /** Set when a PROJECT_MANAGER is allowed what a MEMBER is refused: the attacks then run as a MEMBER only. */
     managerAllowed?: string;
}

const REFUSALS = [400, 403, 404];
const NO_ID = '00000000-0000-4000-8000-000000000000';

/**
 * Entries of procedures that share a rule and a set of calls.
 *
 * @param names - Procedure names
 * @param rule - The rule
 * @param probes - Argument shapes to try
 * @param expect - Statuses that count as a refusal
 * @returns Entries
 */
function gated(names: string[], rule: string, probes: Attack[], expect?: number[]): Record<string, Entry> {
     return Object.fromEntries(names.map((name) => [name, { rule, denied: probes, expect }]));
}

const crmProbes: Attack[] = [
     () => undefined,
     (w) => w.crm.company,
     (w) => w.crm.deal,
     (w) => ({ id: w.crm.company, companyId: w.crm.company, dealId: w.crm.deal, deal_id: w.crm.deal, company_id: w.crm.company, board_id: w.board, contactIds: [w.crm.contact], data: { name: 'x' }, name: 'x' }),
];

const invoicingProbes: Attack[] = [() => undefined, () => NO_ID, () => ({ id: NO_ID, data: {}, paid: true, document: 'xml', token: 'x' })];

const OUTREACH_OWNER_ONLY = ['createOutreachWorkspace', 'getOutreachGoogleClient', 'saveOutreachGoogleClient'];

/**
 * Outreach and newsletter: every call names a real row of the victim's space.
 * The attackers are admins of a space of their own, so a refusal comes from
 * the check of the row's space and not from a missing role. Where a call takes
 * a space or list next to a row id, a second call pairs the attackers' own
 * space or list with the victim's row.
 */
const OUTREACH_ATTACKS: Record<string, Attack[]> = {
     updateOutreachWorkspace: [(w) => ({ id: w.outreach.workspace, data: { name: 'x' } })],
     deleteOutreachWorkspace: [(w) => w.outreach.workspace],
     getOutreachMembers: [(w) => w.outreach.workspace],
     addOutreachMember: [(w, me) => ({ workspaceId: w.outreach.workspace, email: me.user.email, role: 'admin' })],
     updateOutreachMemberRole: [(w) => ({ id: w.outreach.member, role: 'viewer' })],
     removeOutreachMember: [(w) => w.outreach.member],
     getOutreachAuditLog: [(w) => w.outreach.workspace],
     getOutreachMailboxes: [(w) => w.outreach.workspace],
     updateOutreachMailbox: [(w) => ({ id: w.outreach.mailbox, data: { daily_limit: 1 } })],
     getOutreachMailboxAliases: [(w) => w.outreach.mailbox],
     removeOutreachMailbox: [(w) => w.outreach.mailbox],
     checkOutreachMailbox: [(w) => w.outreach.mailbox],
     sendOutreachTestEmail: [(w) => w.outreach.mailbox],
     getOutreachSequences: [(w) => w.outreach.workspace],
     getOutreachSequence: [(w) => w.outreach.sequence],
     createOutreachSequence: [(w) => ({ workspaceId: w.outreach.workspace, name: 'x' })],
     updateOutreachSequence: [(w) => ({ id: w.outreach.sequence, data: { name: 'x' } })],
     saveOutreachSteps: [(w) => ({ sequenceId: w.outreach.sequence, steps: [{ subject: 'x', body: 'x' }] })],
     setOutreachSequenceStatus: [(w) => ({ id: w.outreach.sequence, status: 'active' })],
     deleteOutreachSequence: [(w) => w.outreach.sequence],
     previewOutreachStep: [(w) => ({ sequenceId: w.outreach.sequence, position: 0, contactId: w.crm.contact })],
     getOutreachContactOptions: [(w) => ({ sequenceId: w.outreach.sequence })],
     enrollOutreachContacts: [(w) => ({ sequenceId: w.outreach.sequence, contacts: [{ contactId: w.crm.contact }] })],
     importOutreachRecipients: [(w) => ({ sequenceId: w.outreach.sequence, rows: [{ email: 'x@example.com' }] })],
     getOutreachEnrollments: [(w) => w.outreach.sequence],
     updateOutreachEnrollment: [(w) => ({ id: w.outreach.enrollment, data: { status: 'paused' } })],
     removeOutreachEnrollment: [(w) => w.outreach.enrollment],
     setOutreachContactConsent: [(w) => ({ workspaceId: w.outreach.workspace, contactId: w.crm.contact, status: 'granted' })],
     getOutreachSuppressions: [(w) => w.outreach.workspace],
     addOutreachSuppressions: [(w) => ({ workspaceId: w.outreach.workspace, values: ['x@example.com'] })],
     removeOutreachSuppression: [(w) => ({ workspaceId: w.outreach.workspace, id: w.outreach.suppression }), (w) => ({ workspaceId: w.ownOutreach.workspace, id: w.outreach.suppression })],
     getNewsletterSettings: [(w) => w.outreach.workspace],
     saveNewsletterResendKey: [(w) => ({ workspaceId: w.outreach.workspace, apiKey: 're_attacker_key_0000000000' })],
     saveNewsletterWebhookSecret: [(w) => ({ workspaceId: w.outreach.workspace, secret: 'whsec_attacker_0000000000' })],
     getNewsletterLists: [(w) => w.outreach.workspace],
     createNewsletterList: [(w) => ({ workspaceId: w.outreach.workspace, data: { name: 'x', from_name: 'x', from_email: 'x@example.com', reply_to: 'x@example.com' } })],
     updateNewsletterList: [(w) => ({ id: w.outreach.list, data: { name: 'x' } })],
     deleteNewsletterList: [(w) => w.outreach.list],
     getNewsletterSubscribers: [(w) => ({ listId: w.outreach.list })],
     importNewsletterSubscribers: [(w) => ({ listId: w.outreach.list, consentText: 'x', rows: [{ email: 'x@example.com' }] })],
     unsubscribeNewsletterSubscriber: [(w) => ({ listId: w.outreach.list, id: w.outreach.subscriber }), (w) => ({ listId: w.ownOutreach.list, id: w.outreach.subscriber })],
     deleteNewsletterSubscriber: [(w) => ({ listId: w.outreach.list, id: w.outreach.subscriber }), (w) => ({ listId: w.ownOutreach.list, id: w.outreach.subscriber })],
     getNewsletterIssues: [(w) => w.outreach.list],
     createNewsletterIssue: [(w) => ({ listId: w.outreach.list, subject: 'x' })],
     ...Object.fromEntries(
          ['getNewsletterIssue', 'updateNewsletterIssue', 'deleteNewsletterIssue', 'previewNewsletterIssue', 'sendNewsletterTest', 'sendNewsletterIssue'].map((name) => [
               name,
               [(w: World) => ({ listId: w.outreach.list, id: w.outreach.issue, data: { subject: 'x' } }), (w: World) => ({ listId: w.ownOutreach.list, id: w.outreach.issue, data: { subject: 'x' } })],
          ]),
     ),
};

const MATRIX: Record<string, Entry> = {
     // ---- Boards ---------------------------------------------------------
     addBoard: { rule: 'self', denied: [(w) => ({ title: 'x', user_id: w.victim.id })], open: 'anyone creates a board of their own' },
     getBoard: { rule: 'board access', denied: [(w) => w.board] },
     getMyBoards: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     removeBoard: { rule: 'board owner', denied: [(w) => ({ boardId: w.board })] },
     updateBoardTitle: { rule: 'board access', denied: [(w) => ({ boardId: w.board, title: 'x' })] },
     updateBoardKey: { rule: 'board owner, or a manager on the board', denied: [(w) => ({ boardId: w.board, key: 'HACK' })] },
     addMemberToBoard: { rule: 'board access', denied: [(w, me) => ({ boardId: w.board, userId: me.user.id })] },
     getBoardMembers: { rule: 'board access', denied: [(w) => w.board] },
     removeMemberFromBoard: { rule: 'board access; others only by the owner or a manager', denied: [(w) => ({ boardId: w.board, userId: w.colleague.id })] },
     getAllBoards: { rule: 'management roles', denied: [() => undefined], managerAllowed: 'managers list the titles and counts of all boards (admin page)' },
     getFavoriteBoards: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     reorderFavoriteBoards: { rule: 'self', denied: [(w) => ({ userId: w.victim.id, boardIds: [w.board] })] },
     toggleBoardFavorite: { rule: 'self, board access', denied: [(w, me) => ({ boardId: w.board, userId: me.user.id }), (w) => ({ boardId: w.board, userId: w.victim.id })] },
     getBoardNotes: { rule: 'board access', denied: [(w) => w.board] },
     saveBoardNotes: { rule: 'board access', denied: [(w) => ({ boardId: w.board, content: { html: 'x' } })] },
     getBoardOrder: { rule: 'self', denied: [(w) => w.victim.id] },
     saveBoardOrder: { rule: 'self', denied: [(w) => ({ userId: w.victim.id, boardIds: [] })] },

     // ---- Columns --------------------------------------------------------
     addColumn: { rule: 'board access', denied: [(w) => ({ board_id: w.board, title: 'x', order: 9 })] },
     removeColumn: { rule: 'board access', denied: [(w) => ({ columnId: w.columns[0] })] },
     updateColumnOrder: { rule: 'board access', denied: [(w) => ({ columnId: w.columns[0], order: 9 })] },
     reorderColumns: { rule: 'board access', denied: [(w) => ({ boardId: w.board, columnIds: [...w.columns].reverse() })], harmless: [(w, me) => ({ boardId: me.board, columnIds: [...w.columns].reverse() })] },
     updateColumnTitle: { rule: 'board access', denied: [(w) => ({ columnId: w.columns[0], title: 'x' })] },

     // ---- Tasks ----------------------------------------------------------
     getUserTasks: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     addTask: {
          rule: 'board access; column, parent and status on that board',
          denied: [
               (w) => ({ column_id: w.columns[0], title: 'x' }),
               (w, me) => ({ column_id: w.columns[0], board_id: me.board, title: 'x' }),
               (w, me) => ({ column_id: me.column, board_id: w.board, title: 'x' }),
               (w, me) => ({ column_id: me.column, parent_id: w.story, title: 'x' }),
               (w, me) => ({ column_id: me.column, status_id: w.status, title: 'x' }),
               (w, me) => ({ column_id: me.column, recurrence_column_id: w.columns[1], title: 'x' }),
          ],
     },
     addStarterTask: {
          rule: 'board access; column on that board',
          denied: [(w) => ({ templateTaskId: w.templateTask, boardId: w.board, columnId: w.columns[0], order: 0 }), (w, me) => ({ templateTaskId: w.templateTask, boardId: me.board, columnId: w.columns[0], order: 0 })],
     },
     resolveTaskKey: { rule: 'board access', denied: [(w) => ({ key: w.taskKey })] },
     getTaskById: { rule: 'board access', denied: [(w) => ({ taskId: w.task })] },
     getDashboardOverview: { rule: 'boards of the caller only', harmless: [(w, me) => [w.board, me.board]] },
     getTasksWithDates: { rule: 'board access', denied: [(w) => w.board] },
     removeTask: { rule: 'board access', denied: [(w) => ({ taskId: w.task, columnId: w.columns[0] })] },
     updateTask: {
          rule: 'board access; a new board, column, parent or status must be reachable and on the task board',
          denied: [
               (w) => ({ taskId: w.task, data: { title: 'x' } }),
               (w, me) => ({ taskId: me.task, data: { board_id: w.board } }),
               (w, me) => ({ taskId: me.task, data: { board_id: w.board, column_id: w.columns[0] } }),
               (w, me) => ({ taskId: me.task, data: { column_id: w.columns[0] } }),
               (w, me) => ({ taskId: me.task, data: { parent_id: w.story } }),
               (w, me) => ({ taskId: me.task, data: { status_id: w.status } }),
               (w, me) => ({ taskId: me.task, data: { recurrence_column_id: w.columns[1] } }),
          ],
     },
     reorderTasks: {
          rule: 'board access; tasks, columns and status of that board only',
          denied: [
               (w) => ({ boardId: w.board, tasks: [{ id: w.task, sort_order: 5 }] }),
               (w, me) => ({ boardId: me.board, tasks: [{ id: me.task, sort_order: 0, column_id: w.columns[0] }] }),
               (w, me) => ({ boardId: me.board, tasks: [], statusChange: { taskId: me.task, statusId: w.status } }),
          ],
          harmless: [(w, me) => ({ boardId: me.board, tasks: [{ id: w.task, sort_order: 9 }], statusChange: { taskId: w.task, statusId: me.status } })],
     },
     rejectTask: { rule: 'board access; column on the task board', denied: [(w) => ({ taskId: w.task, reason: 'x' }), (w, me) => ({ taskId: me.task, columnId: w.columns[0] })] },
     updateTaskCompletion: { rule: 'board access', denied: [(w) => ({ taskId: w.task, completed: true })] },
     updateTaskDates: { rule: 'board access', denied: [(w) => ({ taskId: w.task, start_date: null, end_date: null })] },
     getPriorities: { rule: 'signed in', open: 'one priority list for the whole workspace' },
     addPriority: { rule: 'signed in', open: 'workspace priority list, edited from the task view by anyone (reported in NG-105)' },
     updatePriority: { rule: 'signed in', open: 'workspace priority list, edited from the task view by anyone (reported in NG-105)' },
     deletePriority: { rule: 'signed in', open: 'workspace priority list, edited from the task view by anyone (reported in NG-105)' },
     getSubtasks: { rule: 'board access', denied: [(w) => ({ storyId: w.story })] },
     addSubtask: {
          rule: 'board access; column on the story board',
          denied: [(w) => ({ storyId: w.story, title: 'x', boardId: w.board, columnId: w.columns[0] }), (w, me) => ({ storyId: me.story, title: 'x', boardId: me.board, columnId: w.columns[0] })],
     },
     updateSubtaskCompletion: {
          rule: 'board access; the story is the subtask parent',
          denied: [(w) => ({ subtaskId: w.subtask, completed: true, storyId: w.story }), (w, me) => ({ subtaskId: me.subtask, completed: true, storyId: w.story })],
     },
     removeSubtask: { rule: 'board access; the story is the subtask parent', denied: [(w) => ({ subtaskId: w.subtask, storyId: w.story }), (w, me) => ({ subtaskId: me.subtask, storyId: w.story })] },
     reorderSubtasks: { rule: 'board access', denied: [(w) => ({ storyId: w.story, subtaskIds: [w.subtask] })], harmless: [(w, me) => ({ storyId: me.story, subtaskIds: [w.subtask] })] },
     updateTaskType: { rule: 'board access', denied: [(w) => ({ taskId: w.task, type: 'bug' })] },

     // ---- Collaborators, comments, history -------------------------------
     getTaskCollaborators: { rule: 'board access', denied: [(w) => w.task] },
     addTaskCollaborator: { rule: 'board access', denied: [(w, me) => ({ taskId: w.task, userId: me.user.id })] },
     removeTaskCollaborator: { rule: 'board access', denied: [(w) => ({ taskId: w.task, userId: w.colleague.id })] },
     updateTaskCollaborators: { rule: 'board access', denied: [(w, me) => ({ taskId: w.task, collaboratorIds: [me.user.id] })] },
     getTaskComments: { rule: 'board access', denied: [(w) => w.task] },
     addTaskComment: { rule: 'board access; parent on the same task', denied: [(w) => ({ taskId: w.task, content: 'x' }), (w, me) => ({ taskId: me.task, content: 'x', parentId: w.comment })] },
     deleteTaskComment: { rule: 'board access, then author or manager', denied: [(w) => ({ commentId: w.comment })] },
     getTaskSnapshots: { rule: 'board access', denied: [(w) => w.task] },
     restoreTaskSnapshot: { rule: 'board access; snapshot of that task', denied: [(w) => ({ taskId: w.task, snapshotId: w.snapshot }), (w, me) => ({ taskId: me.task, snapshotId: w.snapshot })] },

     // ---- Notifications ---------------------------------------------------
     addNotification: {
          rule: 'about a task or board the caller and the recipient can open',
          denied: [
               (w) => ({ user_id: w.colleague.id, type: 'mention', task_id: w.task, board_id: w.board, message: 'x' }),
               (w) => ({ user_id: w.colleague.id, type: 'mention', board_id: w.board, message: 'x' }),
               (w) => ({ user_id: w.victim.id, type: 'mention', message: 'x' }),
               (w, me) => ({ user_id: w.victim.id, type: 'mention', task_id: me.task, board_id: me.board, message: 'x' }),
               (w, me) => ({ user_id: w.victim.id, type: 'mention', task_id: me.task, board_id: w.board, message: 'x' }),
          ],
     },
     getNotifications: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     deleteNotification: { rule: 'own rows only', harmless: [(w) => ({ id: w.notification })] },
     markNotificationRead: { rule: 'own rows only', harmless: [(w) => ({ id: w.notification })] },
     getNotificationPreferences: { rule: 'self', denied: [(w) => w.victim.id] },
     updateNotificationPreferences: { rule: 'self', denied: [(w) => ({ userId: w.victim.id, preferences: { push_enabled: false } })] },

     // ---- People ----------------------------------------------------------
     getTeamMembersByBoardId: { rule: 'board access', denied: [(w) => w.board] },
     getCurrentUser: { rule: 'self', harmless: [() => undefined] },
     getUserRole: { rule: 'signed in', open: 'role of an account by e-mail; the UI asks for the own role only (reported in NG-105)' },
     getAllUsers: { rule: 'signed in', open: 'people directory of the workspace, used by the member, chat and board pickers (reported in NG-105)' },
     updateUser: { rule: 'self', denied: [(w) => ({ userId: w.victim.id, updates: { custom_name: 'x' } })] },

     // ---- Templates -------------------------------------------------------
     getBoardTemplates: { rule: 'signed in', open: 'one template list for the whole workspace' },
     deleteBoardTemplate: { rule: 'signed in', open: 'workspace template list, anyone may remove a custom template (reported in NG-105)' },
     addBoardTemplate: { rule: 'signed in', open: 'workspace template list' },
     createBoardFromTemplate: { rule: 'self', denied: [(w) => ({ title: 'x', templateId: w.template, user_id: w.victim.id })], open: 'anyone creates a board of their own' },

     // ---- Wiki ------------------------------------------------------------
     getWikiPages: { rule: 'signed in', open: 'workspace wiki (pages without a board) is shared by every account (reported in NG-105)' },
     getWikiBoardPages: { rule: 'board access', denied: [(w) => w.board] },
     getWikiPageById: { rule: 'board access', denied: [(w) => w.page] },
     createWikiPage: { rule: 'signed in; parent in the workspace wiki', denied: [(w) => ({ title: 'x', parent_id: w.page })], open: 'workspace wiki is shared by every account (reported in NG-105)' },
     createWikiBoardPage: { rule: 'board access; parent in the same wiki', denied: [(w) => ({ title: 'x', board_id: w.board }), (w, me) => ({ title: 'x', board_id: me.board, parent_id: w.page })] },
     updateWikiPage: { rule: 'board access', denied: [(w) => ({ id: w.page, data: { title: 'x' } })] },
     deleteWikiPage: { rule: 'board access', denied: [(w) => w.page] },
     reorderWikiPages: {
          rule: 'board access; pages of one wiki',
          denied: [(w) => ({ pages: [{ id: w.page, parent_id: null, sort_order: 3 }] }), (w, me) => ({ pages: [{ id: me.page, parent_id: w.page, sort_order: 0 }] })],
     },
     getWikiComments: { rule: 'board access', denied: [(w) => w.page] },
     createWikiComment: { rule: 'board access; parent on the same page', denied: [(w) => ({ page_id: w.page, content: 'x' }), (w, me) => ({ page_id: me.page, parent_id: w.pageComment, content: 'x' })] },
     deleteWikiComment: { rule: 'board access, then author or manager', denied: [(w) => w.pageComment] },
     resolveWikiThread: { rule: 'board access', denied: [(w) => ({ id: w.pageComment, resolved: true })] },
     getWikiShareSettings: { rule: 'board access', denied: [(w) => w.page] },
     setWikiPageSharing: { rule: 'board access', denied: [(w) => ({ id: w.page, enabled: true })] },
     sendWikiShareLink: { rule: 'board access', denied: [(w) => ({ id: w.page, emails: ['x@example.com'] })] },

     // ---- Calendar --------------------------------------------------------
     calendarGetUserBoards: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     calendarGetColumnsByBoardId: { rule: 'board access', denied: [(w) => w.board] },
     calendarGetTasksByBoardsAndDate: { rule: 'boards of the caller only', harmless: [(w, me) => ({ boardIds: [w.board, me.board], start: '2026-06-01', end: '2026-06-30' })] },

     // ---- Chat ------------------------------------------------------------
     getUserChannels: { rule: 'self', denied: [(w) => w.victim.id], harmless: [(_w, me) => me.user.id] },
     getChannelMessages: { rule: 'channel member', denied: [(w) => ({ channelId: w.channel })] },
     getThreadMessages: { rule: 'channel member', denied: [(w) => ({ parentId: w.message })] },
     getChannelMembers: { rule: 'channel member', denied: [(w) => w.channel] },
     createDmChannel: { rule: 'self', denied: [(w) => ({ currentUserId: w.victim.id, otherUserId: w.colleague.id })], open: 'anyone may open a conversation with anyone in the directory' },
     createGroupChannel: { rule: 'self', denied: [(w) => ({ name: 'x', memberIds: [], createdBy: w.victim.id })], open: 'anyone may start a group with people from the directory' },
     sendMessage: {
          rule: 'self, channel member; parent in the same channel',
          denied: [
               (w, me) => ({ channelId: w.channel, userId: me.user.id, content: 'x' }),
               (w) => ({ channelId: w.channel, userId: w.victim.id, content: 'x' }),
               (w, me) => ({ channelId: me.channel, userId: me.user.id, content: 'x', parentId: w.message }),
          ],
     },
     editMessage: { rule: 'channel member, author', denied: [(w) => ({ messageId: w.message, content: 'x', channelId: w.channel })] },
     deleteMessage: { rule: 'channel member, author', denied: [(w) => ({ messageId: w.message, channelId: w.channel })] },
     toggleReaction: { rule: 'self, channel member', denied: [(w, me) => ({ messageId: w.message, userId: me.user.id, emoji: '+1', channelId: w.channel })] },
     markChannelRead: { rule: 'self, channel member', denied: [(w, me) => ({ channelId: w.channel, userId: me.user.id })] },
     addChannelMember: { rule: 'channel member', denied: [(w, me) => ({ channelId: w.channel, userId: me.user.id, currentUserId: me.user.id })] },
     removeChannelMember: { rule: 'channel member; others only by a channel admin', denied: [(w, me) => ({ channelId: w.channel, userId: w.colleague.id, currentUserId: me.user.id })] },
     renameChannel: { rule: 'channel member', denied: [(w, me) => ({ channelId: w.channel, name: 'x', currentUserId: me.user.id })] },
     pinMessage: { rule: 'channel member', denied: [(w, me) => ({ messageId: w.message, userId: me.user.id, channelId: w.channel })] },
     unpinMessage: { rule: 'channel member', denied: [(w) => ({ messageId: w.message, channelId: w.channel })] },
     getPinnedMessages: { rule: 'channel member', denied: [(w) => w.channel] },

     // ---- CRM and invoices: one role check before any argument is read ----
     ...gated(
          [
               'getCrmCompanies',
               'getCrmCompanyById',
               'createCrmCompany',
               'updateCrmCompany',
               'deleteCrmCompany',
               'getCrmContactsByCompany',
               'createCrmContact',
               'updateCrmContact',
               'deleteCrmContact',
               'getCrmDeals',
               'getCrmDealById',
               'createCrmDeal',
               'updateCrmDeal',
               'deleteCrmDeal',
               'getCrmDealPartners',
               'addCrmDealPartner',
               'removeCrmDealPartner',
               'getCrmActivities',
               'createCrmActivity',
               'deleteCrmActivity',
               'linkCrmDealToBoard',
               'setCrmDealContacts',
               'getCrmExchangeRates',
               'getCrmDealSources',
               'addCrmDealSource',
          ],
          'workspace owner',
          crmProbes,
          [403],
     ),
     getInvoicingAccess: { rule: 'signed in', harmless: [() => undefined] },
     ...gated(
          [
               'getInvoiceSeller',
               'saveInvoiceSeller',
               'setInvoiceKsefToken',
               'clearInvoiceKsefToken',
               'getInvoiceSeries',
               'createInvoiceSeries',
               'updateInvoiceSeries',
               'deleteInvoiceSeries',
               'listInvoices',
               'getInvoice',
               'createInvoiceDraft',
               'updateInvoiceDraft',
               'deleteInvoiceDraft',
               'issueInvoice',
               'setInvoicePaid',
               'retryInvoiceKsef',
               'getInvoicePdf',
               'sendInvoiceEmail',
               'getInvoiceKsefDocument',
          ],
          'accounts on the invoicing allow-list',
          invoicingProbes,
          [404],
     ),
     getOutreachAccess: { rule: 'signed in', harmless: [() => undefined] },
     getOutreachWorkspaces: { rule: 'spaces of the caller only', harmless: [() => undefined] },
     ...gated(OUTREACH_OWNER_ONLY, 'workspace owner', [() => undefined, () => ({ name: 'x', clientId: 'x', clientSecret: 'x' })], [403]),
     // The space of the row decides: 404 for a non-member, 403 for a role that is too low
     ...Object.fromEntries(Object.entries(OUTREACH_ATTACKS).map(([name, denied]) => [name, { rule: 'member of the outreach space of the row, with the needed role', denied, expect: [403, 404] }])),
};

let world: World;

/**
 * @returns What the victim's board shows: its tasks with their column, status and parent
 */
async function fingerprintOfVictim(): Promise<unknown> {
     return getDb().tasks.findMany({ where: { OR: [{ board_id: world.board }, { column_id: { in: world.columns } }, { status_id: world.status }, { parent_id: world.story }] }, select: { id: true, board_id: true, column_id: true, status_id: true, parent_id: true }, orderBy: { id: 'asc' } });
}

before(async () => {
     await prepareDatabase();
     await truncateAll();
     world = await seedWorld();
});
after(closeDb);

test('every procedure of the registry has an entry in the access matrix', () => {
     const names = Object.keys(procedures);
     assert.deepEqual(
          names.filter((n) => !MATRIX[n]),
          [],
          'procedures without an entry',
     );
     assert.deepEqual(
          Object.keys(MATRIX).filter((n) => !names.includes(n)),
          [],
          'entries of procedures that no longer exist',
     );
     for (const [name, entry] of Object.entries(MATRIX)) {
          assert.ok(entry.rule, `${name}: rule`);
          assert.ok(entry.denied?.length || entry.harmless?.length || entry.open, `${name}: needs an attack or a reason for being open`);
     }
});

test('no procedure is public and none answers a caller without a session', async () => {
     for (const [name, proc] of Object.entries(procedures as Record<string, { public?: boolean }>)) {
          assert.ok(!proc.public, `${name} is public`);
          await assert.rejects(
               call(name, undefined, null),
               (err) => err instanceof CallError && err.status === 401,
               `${name} without a session`,
          );
     }
});

for (const [name, entry] of Object.entries(MATRIX)) {
     if (!entry.denied?.length && !entry.harmless?.length) continue;
     test(`${name}: a person outside the board gets nothing and changes nothing (${entry.rule})`, async () => {
          const attackers: Array<[string, Actor]> = entry.managerAllowed ? [['member', world.member]] : [['member', world.member], ['manager', world.manager]];
          let state = await fingerprint();
          for (const [who, me] of attackers) {
               for (const [index, attack] of (entry.denied ?? []).entries()) {
                    const args = attack(world, me);
                    const label = `${name} as ${who}, refused call #${index + 1} ${JSON.stringify(args)}`;
                    let answer: unknown;
                    let status = 200;
                    try {
                         answer = await call(name, args, me.user);
                    } catch (err) {
                         if (!(err instanceof CallError)) throw err;
                         status = err.status;
                         answer = err.message;
                    }
                    const now = await fingerprint();
                    assert.deepEqual(changedTables(state, now), [], `${label}: changed tables`);
                    state = now;
                    assert.ok((entry.expect ?? REFUSALS).includes(status), `${label}: answered ${status} ${JSON.stringify(answer)?.slice(0, 200)}`);
                    assert.deepEqual(leaks(world, args, answer), [], `${label}: the refusal names the victim's data`);
               }
               for (const [index, attack] of (entry.harmless ?? []).entries()) {
                    const args = attack(world, me);
                    const label = `${name} as ${who}, harmless call #${index + 1} ${JSON.stringify(args)}`;
                    let answer: unknown;
                    try {
                         answer = await call(name, args, me.user);
                    } catch (err) {
                         if (!(err instanceof CallError) || !REFUSALS.includes(err.status)) throw err;
                         answer = err.message;
                    }
                    const now = await fingerprint();
                    assert.deepEqual(changedTables(state, now), [], `${label}: changed tables`);
                    state = now;
                    assert.deepEqual(leaks(world, args, answer), [], `${label}: returned the victim's data`);
               }
          }
     });
}

test('the checked references still work inside the caller\'s own boards', async () => {
     const me = world.member;
     const db = getDb();

     const created = await call<{ id: string }>('addTask', { column_id: me.column, board_id: me.board, title: 'own', parent_id: me.story, status_id: me.status, recurrence_column_id: me.column }, me.user);
     const starter = await call<{ id: string }>('addStarterTask', { templateTaskId: world.templateTask, boardId: me.board, columnId: me.column, order: 1 }, me.user);
     const sub = await call<{ id: string }>('addSubtask', { storyId: me.story, title: 'own sub', boardId: me.board, columnId: me.column }, me.user);
     await call('updateSubtaskCompletion', { subtaskId: sub.id, completed: true, storyId: me.story }, me.user);
     await call('removeSubtask', { subtaskId: sub.id, storyId: me.story }, me.user);
     await call('reorderTasks', { boardId: me.board, tasks: [{ id: starter.id, sort_order: 3, column_id: me.column }], statusChange: { taskId: starter.id, statusId: me.status } }, me.user);

     // A save that repeats the stored references and changes a text passes
     await call('updateTask', { taskId: created.id, data: { title: 'renamed', column_id: me.column, parent_id: me.story, status_id: me.status } }, me.user);

     // Moving to another board of the caller needs a column on it
     const second = await createBoard(me.user, { title: 'Attacker second board' });
     await assert.rejects(call('updateTask', { taskId: starter.id, data: { board_id: second.id } }, me.user), (err) => err instanceof CallError && err.status === 400);
     await assert.rejects(call('updateTask', { taskId: starter.id, data: { board_id: second.id, column_id: me.column } }, me.user), (err) => err instanceof CallError && err.status === 400);
     await call('updateTask', { taskId: starter.id, data: { board_id: second.id, column_id: second.columnIds[0] } }, me.user);
     const moved = await db.tasks.findUniqueOrThrow({ where: { id: starter.id }, select: { board_id: true, column_id: true } });
     assert.deepEqual(moved, { board_id: second.id, column_id: second.columnIds[0] });

     // A move leaves behind what belongs to the old board, also when the client repeats the stored values
     const references = { board_id: true, column_id: true, status_id: true, parent_id: true, recurrence_column_id: true } as const;
     await db.tasks.update({ where: { id: created.id }, data: { recurrence_column_id: me.column } });
     await call('updateTask', { taskId: created.id, data: { board_id: second.id, column_id: second.columnIds[0], status_id: me.status, parent_id: me.story } }, me.user);
     assert.deepEqual(await db.tasks.findUniqueOrThrow({ where: { id: created.id }, select: references }), {
          board_id: second.id,
          column_id: second.columnIds[0],
          status_id: null,
          parent_id: null,
          recurrence_column_id: null,
     });
     // A status named in the move has to be on the target board: one of the board the task leaves is refused
     const secondStatus = await db.statuses.create({ data: { board_id: second.id, label: 'Second' } });
     await assert.rejects(
          call('updateTask', { taskId: created.id, data: { board_id: me.board, column_id: me.column, status_id: secondStatus.id } }, me.user),
          (err) => err instanceof CallError && err.status === 400,
     );
     await call('updateTask', { taskId: created.id, data: { board_id: me.board, column_id: me.column, status_id: me.status } }, me.user);
     assert.deepEqual(await db.tasks.findUniqueOrThrow({ where: { id: created.id }, select: references }), {
          board_id: me.board,
          column_id: me.column,
          status_id: me.status,
          parent_id: null,
          recurrence_column_id: null,
     });
});

test('restoring a snapshot keeps the task inside its board', async () => {
     const db = getDb();
     const me = world.member;
     const before = await fingerprintOfVictim();
     const version = async (snapshot: Record<string, string>, n: number) => (await db.task_snapshots.create({ data: { task_id: me.task, version: n, changed_by: me.user.id, snapshot, changed_fields: ['title'] } })).id;

     // A snapshot that points at the victim's column, status and story restores the rest only
     const foreign = await version({ title: 'restored title', column_id: world.columns[1], status_id: world.status, parent_id: world.story }, 50);
     const own = await db.tasks.findUniqueOrThrow({ where: { id: me.task }, select: { column_id: true, status_id: true, parent_id: true } });
     await call('restoreTaskSnapshot', { taskId: me.task, snapshotId: foreign }, me.user);
     const select = { title: true, column_id: true, status_id: true, parent_id: true } as const;
     assert.deepEqual(await db.tasks.findUniqueOrThrow({ where: { id: me.task }, select }), { title: 'restored title', ...own });
     assert.deepEqual(await fingerprintOfVictim(), before, 'nothing of the victim moved');

     // A snapshot of the task's own board restores its references too
     const local = await version({ title: 'second restore', status_id: me.status, parent_id: me.story }, 60);
     await call('restoreTaskSnapshot', { taskId: me.task, snapshotId: local }, me.user);
     assert.deepEqual(await db.tasks.findUniqueOrThrow({ where: { id: me.task }, select }), { title: 'second restore', column_id: own.column_id, status_id: me.status, parent_id: me.story });

     // Notifications reach people on the board, with or without a task
     await call('addNotification', { user_id: me.friend.id, type: 'mention', task_id: me.task, board_id: me.board, message: 'hi' }, me.user);
     await call('addNotification', { user_id: me.friend.id, type: 'mention', board_id: me.board, message: 'hi' }, me.user);
     await call('addNotification', { user_id: world.boss.id, type: 'mention', task_id: me.task, message: 'owners can open every board' }, me.user);
     assert.equal(await db.notifications.count({ where: { user_id: { in: [me.friend.id, world.boss.id] } } }), 3);
});
