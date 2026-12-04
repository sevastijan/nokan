/**
 * Board tools: identity, listing, details and creating agent boards.
 *
 * @module lib/mcp/tools/boards
 */

import { AGENT_BOARD_COLUMNS } from '../repository';
import { bool, describe, optional, str, uuid } from '../schema';
import { defineTool } from '../tool';

/** Who the connection acts as. */
export const whoami = defineTool({
     name: 'whoami',
     title: 'Kim jestem',
     description: 'Zwraca konto Nokana, w imieniu którego działa to połączenie.',
     kind: 'read',
     input: {},
     run: async (_args, ctx) => ({
          text: `Działasz jako ${ctx.user.name ? `${ctx.user.name} <${ctx.user.email}>` : ctx.user.email}.`,
          data: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name },
     }),
});

/** Boards the user can reach. */
export const listBoards = defineTool({
     name: 'list_boards',
     title: 'Lista tablic',
     description: 'Lista tablic, do których użytkownik ma dostęp (własne i zespołowe). Zacznij od tego narzędzia, żeby poznać board_id.',
     kind: 'read',
     input: {},
     run: async (_args, ctx) => {
          const boards = await ctx.repo.listBoards();
          const text = boards.length ? boards.map((b) => `- ${b.title} [klucz ${b.key}] (id: ${b.id})${b.is_owner ? '' : ' - udostępniona'}`).join('\n') : 'Brak tablic.';
          return { text, data: { items: boards } };
     },
});

/** Columns, statuses and priorities of a board. */
export const getBoard = defineTool({
     name: 'get_board',
     title: 'Szczegóły tablicy',
     description: 'Kolumny (w kolejności), statusy tablicy i dostępne priorytety. Użyj przed tworzeniem lub przenoszeniem zadań.',
     kind: 'read',
     input: { board_id: uuid() },
     run: async ({ board_id }, ctx) => {
          const board = await ctx.repo.requireBoard(board_id);
          const [columns, statuses, priorities] = await Promise.all([ctx.repo.listColumns(board_id), ctx.repo.listStatuses(board_id), ctx.repo.listPriorities()]);
          const text = [
               `${board.title} (id: ${board.id}, klucz zadań: ${board.key})`,
               `Kolumny: ${columns.map((c) => `${c.title} (${c.id})`).join(', ') || 'brak'}`,
               `Statusy: ${statuses.map((s) => `${s.label} (${s.id})`).join(', ') || 'brak'}`,
               `Priorytety: ${priorities.map((p) => p.label).join(', ') || 'brak'}`,
          ].join('\n');
          return { text, data: { board, columns, statuses, priorities: priorities.map((p) => p.label) } };
     },
});

/** New board, by default with the agent workflow columns. */
export const createBoard = defineTool({
     name: 'create_board',
     title: 'Nowa tablica',
     description: `Tworzy tablicę należącą do użytkownika. Domyślnie z kolumnami pracy agentów: ${AGENT_BOARD_COLUMNS.join(' / ')}. Użyj jednej tablicy na produkt. Sprawdź list_boards, żeby nie tworzyć duplikatu.`,
     kind: 'write',
     input: {
          title: describe(str({ max: 200 }), 'Nazwa tablicy, zwykle nazwa produktu.'),
          agent_columns: optional(describe(bool(), `true (domyślnie): kolumny ${AGENT_BOARD_COLUMNS.join(', ')}. false: jedna kolumna "Backlog".`)),
     },
     run: async ({ title, agent_columns }, ctx) => {
          const existing = (await ctx.repo.listBoards()).find((b) => b.title.toLocaleLowerCase('pl') === title.toLocaleLowerCase('pl'));
          if (existing) return { text: `Tablica „${existing.title}” już istnieje (id: ${existing.id}). Nic nie utworzono.`, data: { board: existing, created: false } };
          const { board, columns } = await ctx.repo.createBoard(title, agent_columns === false ? ['Backlog'] : AGENT_BOARD_COLUMNS);
          return {
               text: `Utworzono tablicę „${board.title}” (id: ${board.id}) z kolumnami: ${columns.map((c) => c.title).join(', ')}.`,
               data: { board, columns, created: true },
          };
     },
});
