/**
 * Slack notification payloads for changes made through MCP. They mirror what
 * the UI sends for the same change, tagged so the channel can tell an agent
 * did it.
 *
 * @module lib/mcp/notifications
 */

import type { SlackChangeType, SlackNotificationPayload } from '@/app/types/slackTypes';
import type { TaskInput, TaskView } from './repository';

/** Suffix marking changes made by an agent. */
export const MCP_TAG = '(przez agenta AI)';

/** Agent card fields, grouped into one notification. */
const AGENT_FIELDS = ['agent_track', 'agent_autonomy', 'agent_goal', 'agent_context', 'definition_of_done', 'estimate_hours', 'agent_output_url'] as const;

/**
 * Builds a payload for a task.
 *
 * @param task - Task after the change
 * @param userId - Acting user
 * @param changeType - Slack change type
 * @param details - Human-readable description (Polish)
 * @returns Notification payload
 */
function payload(task: TaskView, userId: string, changeType: SlackChangeType, details: string): SlackNotificationPayload {
     return { boardId: task.board.id, taskId: task.id, taskTitle: task.title, changeType, changedBy: userId, details: `${details} ${MCP_TAG}` };
}

/**
 * @param task - Created task
 * @param userId - Acting user
 * @returns Payload for "task created"
 */
export function taskCreated(task: TaskView, userId: string): SlackNotificationPayload {
     return payload(task, userId, task.parent_id ? 'subtask' : 'task_created', task.parent_id ? `dodał(a) podzadanie: ${task.title}` : 'utworzył(a) zadanie');
}

/**
 * @param task - Moved task
 * @param userId - Acting user
 * @param from - Source column title
 * @returns Payload for a column change
 */
export function taskMoved(task: TaskView, userId: string, from: string | null): SlackNotificationPayload {
     return payload(task, userId, 'status', `przeniósł(a) zadanie: ${from ?? '?'} → ${task.column?.title ?? '?'}`);
}

/**
 * @param task - Commented task
 * @param userId - Acting user
 * @param content - Comment text
 * @returns Payload for a new comment
 */
export function commentAdded(task: TaskView, userId: string, content: string): SlackNotificationPayload {
     const excerpt = content.length > 300 ? `${content.slice(0, 300)}…` : content;
     return { boardId: task.board.id, taskId: task.id, taskTitle: task.title, changeType: 'comment', changedBy: userId, details: `${excerpt}\n_${MCP_TAG}_` };
}

/**
 * One payload per kind of change in an update, in the order the UI would
 * announce them. Several agent-card fields produce a single notification.
 *
 * @param task - Task after the update
 * @param input - Fields that were changed
 * @param userId - Acting user
 * @returns Payloads (empty when nothing notable changed)
 */
export function taskUpdated(task: TaskView, input: TaskInput, userId: string): SlackNotificationPayload[] {
     const out: SlackNotificationPayload[] = [];
     if (input.completed !== undefined) out.push(payload(task, userId, 'status', input.completed ? 'oznaczył(a) jako ukończone' : 'przywrócił(a) zadanie'));
     if (input.status_id !== undefined) out.push(payload(task, userId, 'status', `zmienił(a) status${task.status ? ` na ${task.status.label}` : ''}`));
     if (input.assignee_email !== undefined) {
          out.push(
               input.assignee_email === null
                    ? payload(task, userId, 'unassigned', 'usunął/ęła przypisanie')
                    : payload(task, userId, 'assigned', `przypisał(a) zadanie${task.assignee ? `: ${task.assignee.name || task.assignee.email}` : ''}`)
          );
     }
     if (input.priority !== undefined) out.push(payload(task, userId, 'priority', `zmienił(a) priorytet${task.priority ? ` na ${task.priority}` : ''}`));
     if (input.due_date !== undefined) out.push(payload(task, userId, 'due_date', input.due_date ? `ustawił(a) termin: ${input.due_date}` : 'usunął/ęła termin'));
     if (input.title !== undefined || input.description !== undefined) out.push(payload(task, userId, 'description', input.title !== undefined ? 'zmienił(a) tytuł lub opis' : 'zaktualizował(a) opis'));
     if (AGENT_FIELDS.some((f) => input[f] !== undefined)) {
          const detail = input.agent_output_url ? `dodał(a) wynik pracy: ${input.agent_output_url}` : 'zaktualizował(a) kartę agenta';
          out.push(payload(task, userId, 'description', detail));
     }
     return out;
}
