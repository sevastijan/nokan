/**
 * Task tools: list, read, create, update, move and comment.
 *
 * @module lib/mcp/tools/tasks
 */

import { AGENT_AUTONOMY, AGENT_TRACKS, type TaskRejection, type TaskView } from '../repository';
import { DOC_COMMENT_PREFIX, bool, dateTime, describe, num, oneOf, optional, str, taskOrDocCommentRef, taskRef, uuid } from '../schema';
import { defineTool, type ToolResult } from '../tool';
import { TASK_LIST_FIELDS, columnRefFields, completedFilter, pickTaskInput, splitRejectedQuery, summarizeTask, taskCard, taskFields, taskLine } from './fields';
import { commentAdded, taskCreated, taskMoved, taskUpdated } from '../notifications';
import { DOC_MENTIONS_QUERY, agentArg, docMentionsAgent, mentionsResult, replyResult } from './docs';
import { DEFAULT_AGENT } from '@/lib/agent-mention';

/** Task of a list, with its latest rejection when the list was filtered by rejections. */
type ListedTask = TaskView & { rejection?: TaskRejection | null };

/**
 * List line of a task, followed by its latest rejection when the list carries one.
 *
 * @param t - Task, optionally with `rejection`
 * @returns One or two lines
 */
function listLine(t: ListedTask): string {
     if (!t.rejection) return taskLine(t);
     return `${taskLine(t)}\n  odrzucone ${t.rejection.at} przez ${t.rejection.by}: ${t.rejection.comment.replace(/\s+/g, ' ')}`;
}

/**
 * Result of list_tasks in summary mode. The cards go to structured content only: repeating
 * them in the text would double the answer, so the text names just the tasks.
 *
 * @param tasks - Tasks from the repository
 * @returns Tool result with short cards
 */
function summaryResult(tasks: ListedTask[]): ToolResult {
     const items = tasks.map((t) => ({ ...summarizeTask(t), ...(t.rejection === undefined ? {} : { rejection: t.rejection }) }));
     return { text: `${tasks.length} zadań (tryb skrócony, karty w structuredContent.items): ${tasks.map((t) => t.key ?? t.id).join(', ')}`, data: { items } };
}

/** Lists tasks on one board or across all boards. */
export const listTasks = defineTool({
     name: 'list_tasks',
     title: 'Lista zadań',
     description:
          'Zadania najwyższego poziomu (bez podzadań), od ostatnio zmienionych. Bez board_id przeszukuje wszystkie dostępne tablice (widok portfela). Filtry łączą się warunkiem AND. Do przeglądania tablic podaj fields: "summary" (krótkie karty bez opisów).',
     kind: 'read',
     input: {
          board_id: optional(uuid()),
          column_id: optional(uuid()),
          column_title: optional(describe(str({ max: 200 }), 'Kolumna po nazwie, np. "Dziś". Wymaga board_id.')),
          agent_track: optional(oneOf(AGENT_TRACKS)),
          agent_autonomy: optional(oneOf(AGENT_AUTONOMY)),
          completed: completedFilter,
          query: optional(describe(str({ max: 200 }), `Fragment tytułu albo klucz zadania, np. NG-12. Wartość rejected:<czas ISO> działa jak rejected_since. Wartość "${DOC_MENTIONS_QUERY}" zwraca zamiast zadań nieobsłużone wzmianki @Midas w komentarzach dokumentacji, a "${DOC_MENTIONS_QUERY}:calliope" wzmianki @Calliope.`)),
          rejected_since: optional(
               describe(dateTime(), 'Tylko zadania odrzucone przez człowieka od tego czasu (ISO 8601, np. 2026-12-04T10:00:00Z). Każdy wynik ma pole rejection: at, by, comment (powód i wycofany wynik).'),
          ),
          limit: optional(describe(num({ min: 1, max: 200, int: true }), 'Maksymalna liczba wyników (domyślnie 50).')),
          fields: optional(
               describe(
                    oneOf(TASK_LIST_FIELDS),
                    'Zakres pól każdego zadania. summary: tryb skrócony do przeglądania tablic (klucz, tytuł, kolumna, status, przypisanie, termin, agent_track, agent_autonomy, estimate_hours; puste pola pominięte), bez opisu, priorytetu, celu, kontekstu, definicji ukończenia i linku wyniku: po nie sięgnij przez get_task. full (domyślnie): pełne karty.'
               )
          ),
     },
     run: async (args, ctx) => {
          const mentionsAgent = docMentionsAgent(args.query);
          if (mentionsAgent) return mentionsResult(await ctx.repo.listDocMentions(args.board_id, args.limit ?? 50, mentionsAgent), mentionsAgent);
          const tasks = await ctx.repo.listTasks({
               boardId: args.board_id,
               columnId: args.column_id,
               columnTitle: args.column_title,
               agentTrack: args.agent_track,
               agentAutonomy: args.agent_autonomy,
               completed: args.completed,
               ...splitRejectedQuery(args.query, args.rejected_since),
               limit: args.limit ?? 50,
          });
          if (!tasks.length) return { text: 'Brak zadań dla tych filtrów.', data: { items: tasks } };
          if (args.fields === 'summary') return summaryResult(tasks);
          return { text: `${tasks.length} zadań:\n${tasks.map(listLine).join('\n')}`, data: { items: tasks } };
     },
});

/** Full task card with recent comments. */
export const getTask = defineTool({
     name: 'get_task',
     title: 'Szczegóły zadania',
     description: 'Pełna karta zadania (z polami agentowymi) i ostatnie komentarze. task_id przyjmuje UUID albo klucz zadania (np. NG-12). Przeczytaj przed rozpoczęciem pracy nad zadaniem.',
     kind: 'read',
     input: {
          task_id: taskRef(),
          comments: optional(describe(num({ min: 0, max: 100, int: true }), 'Ile ostatnich komentarzy dołączyć (domyślnie 20).')),
     },
     run: async ({ task_id, comments }, ctx) => {
          const task = await ctx.repo.getTask(task_id);
          const list = comments === 0 ? [] : await ctx.repo.listComments(task.id, comments ?? 20);
          const commentText = list.length ? `\n\nKomentarze:\n${list.map((c) => `- ${c.author} (${c.created_at.slice(0, 16).replace('T', ' ')}): ${c.content}`).join('\n')}` : '';
          return { text: taskCard(task) + commentText, data: { task, comments: list } };
     },
});

/** Creates a task (an agent card). */
export const createTask = defineTool({
     name: 'create_task',
     title: 'Nowe zadanie',
     description:
          'Tworzy zadanie na końcu kolumny (domyślnie pierwszej). Karta dla agenta powinna mieć agent_track, agent_autonomy, agent_goal z metryką, definition_of_done i estimate_hours. Podaj parent_id, żeby utworzyć podzadanie.',
     kind: 'write',
     input: {
          board_id: uuid(),
          title: describe(str({ max: 500 }), 'Tytuł: konkretna czynność, np. "Dodać sekcję FAQ na landingu HeyWesele".'),
          ...columnRefFields,
          ...taskFields,
          parent_id: optional(describe(taskRef(), 'Zadanie nadrzędne (dla podzadania): UUID albo klucz, np. NG-12.')),
     },
     run: async (args, ctx) => {
          const task = await ctx.repo.createTask(
               args.board_id,
               { columnId: args.column_id, columnTitle: args.column_title },
               { ...pickTaskInput(args), title: args.title },
               args.parent_id
          );
          await ctx.notify(taskCreated(task, ctx.user.id));
          return { text: `Utworzono zadanie ${task.key} „${task.title}” w kolumnie ${task.column?.title ?? '?'} (id: ${task.id}): ${task.url}`, data: { task } };
     },
});

/** Updates task fields. */
export const updateTask = defineTool({
     name: 'update_task',
     title: 'Edycja zadania',
     description: 'Zmienia pola zadania. Podaj tylko pola do zmiany; null czyści pole. Do zmiany kolumny użyj move_task.',
     kind: 'write',
     input: {
          task_id: taskRef(),
          title: optional(str({ max: 500 })),
          completed: optional(bool()),
          ...taskFields,
     },
     run: async (args, ctx) => {
          const input = pickTaskInput(args);
          const task = await ctx.repo.updateTask(args.task_id, input);
          for (const p of taskUpdated(task, input, ctx.user.id)) await ctx.notify(p);
          return { text: `Zaktualizowano zadanie ${task.key} „${task.title}” (id: ${task.id}): ${task.url}`, data: { task } };
     },
});

/** Moves a task to another column. */
export const moveTask = defineTool({
     name: 'move_task',
     title: 'Przeniesienie zadania',
     description: 'Przenosi zadanie na koniec innej kolumny tej samej tablicy, np. do kolumny "w toku" na starcie pracy albo do kolumny akceptacji po jej zakończeniu. Nazwy kolumn różnią się między tablicami (np. In Progress, QA, Done): sprawdź je przez get_board.',
     kind: 'write',
     input: { task_id: taskRef(), ...columnRefFields },
     run: async (args, ctx) => {
          const { task, from } = await ctx.repo.moveTask(args.task_id, { columnId: args.column_id, columnTitle: args.column_title });
          const to = task.column?.title ?? '?';
          if (from !== to) await ctx.notify(taskMoved(task, ctx.user.id, from));
          return { text: from === to ? `Zadanie „${task.title}” już jest w kolumnie ${to}.` : `Przeniesiono „${task.title}”: ${from ?? '?'} → ${to}.`, data: { task, from } };
     },
});

/** Adds a comment. */
export const addComment = defineTool({
     name: 'add_comment',
     title: 'Komentarz do zadania',
     description: `Dodaje komentarz jako zalogowany użytkownik (oznaczony jako z MCP). Używaj do raportu z postępu, pytań i podsumowania wyniku. Z task_id "${DOC_COMMENT_PREFIX}<id>" odpowiada w wątku komentarza w dokumentacji (jako agent z parametru agent, domyślnie ${DEFAULT_AGENT}).`,
     kind: 'write',
     input: { task_id: taskOrDocCommentRef(), content: describe(str({ max: 10_000 }), 'Treść komentarza (markdown).'), agent: agentArg() },
     run: async ({ task_id, content, agent }, ctx) => {
          if (task_id.startsWith(DOC_COMMENT_PREFIX)) return replyResult(ctx, task_id.slice(DOC_COMMENT_PREFIX.length), content, agent ?? DEFAULT_AGENT);
          const task = await ctx.repo.getTask(task_id);
          const { id } = await ctx.repo.addComment(task.id, content);
          await ctx.notify(commentAdded(task, ctx.user.id, content));
          return { text: `Dodano komentarz (id: ${id}).`, data: { id } };
     },
});
