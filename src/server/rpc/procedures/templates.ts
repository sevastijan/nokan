/**
 * Board templates: saving a board layout as a template and creating boards from it.
 *
 * @module server/rpc/procedures/templates
 */

import type { Board, BoardTemplate } from '@/app/types/globalTypes';
import { procedure } from '../procedure';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertSelf } from '@/server/auth/access';
import { createBoardWithTeam } from '@/server/services/boards';
import { boardSummary } from './boards';

/** Template column with its starter tasks, as sent by the client. */
interface TemplateColumnInput {
     title: string;
     order: number;
     tasks: { title: string; description?: string | null }[];
}

/** Saved template with columns (tasks echo the input). */
interface TemplateDto {
     id: string;
     name: string;
     description?: string | null;
     created_at?: string;
     template_columns: { id: string; title: string; order: number; template_id: string; tasks: { title: string; description?: string | null }[] }[];
}

export const templateProcedures = {
     /** Built-in templates first, then custom ones, by name. */
     getBoardTemplates: procedure<void, BoardTemplate[]>(async ({ db }) => {
          const rows = await db.board_templates.findMany({
               orderBy: [{ is_custom: 'asc' }, { name: 'asc' }],
               include: { template_columns: { select: { id: true, template_id: true, title: true, order: true, created_at: true } } },
          });
          return rows.map(({ template_columns, ...t }) => ({ ...serialize<Omit<BoardTemplate, 'template_columns'>>('board_templates', t), is_custom: t.is_custom ?? true, template_columns: serialize<BoardTemplate['template_columns']>('template_columns', template_columns) }));
     }),

     /** Deletes a custom template; built-in ones stay. */
     deleteBoardTemplate: procedure<string, null>(async ({ db, user }, id) => {
          if (user.role === 'CLIENT') throw forbidden();
          const t = await db.board_templates.findUnique({ where: { id }, select: { is_custom: true } });
          if (!t) throw notFound('Template not found');
          if (t.is_custom === false) throw forbidden('Built-in templates cannot be deleted');
          await db.board_templates.delete({ where: { id } });
          return null;
     }),

     addBoardTemplate: procedure<{ name: string; description?: string | null; columns: TemplateColumnInput[] }, TemplateDto>(async ({ db }, { name, description, columns }) => {
          return db.$transaction(async (tx) => {
               const template = await tx.board_templates.create({ data: { name, description } });
               const created = [];
               for (const [idx, col] of columns.entries()) {
                    const row = await tx.template_columns.create({
                         data: {
                              template_id: template.id,
                              title: col.title,
                              order: col.order ?? idx,
                              template_tasks: { create: (col.tasks || []).map((t, tIdx) => ({ title: t.title, description: t.description || null, template_id: template.id, sort_order: tIdx })) },
                         },
                    });
                    created.push({ id: row.id, title: row.title, order: row.order, template_id: template.id, tasks: col.tasks || [] });
               }
               const s = serialize<{ id: string; name: string; description: string | null; created_at: string }>('board_templates', template);
               return { id: s.id, name: s.name, description: s.description, created_at: s.created_at, template_columns: created };
          });
     }),

     /** New board (with team) copying the template's columns and tasks. */
     createBoardFromTemplate: procedure<{ title: string; templateId: string; user_id: string; memberIds?: string[] }, Board>(async ({ db, user }, { title, templateId, user_id, memberIds = [] }) => {
          assertSelf(user, user_id);
          const templateCols = await db.template_columns.findMany({
               where: { template_id: templateId },
               orderBy: { order: 'asc' },
               include: { template_tasks: { orderBy: { sort_order: 'asc' } } },
          });
          if (templateCols.length === 0) {
               const exists = await db.board_templates.count({ where: { id: templateId } });
               throw exists ? badRequest('No columns found for this template') : notFound('Template not found');
          }

          const { board, columns } = await db.$transaction(async (tx) => {
               const board = await createBoardWithTeam(tx, { title, userId: user_id, memberIds });
               const columns = [];
               for (const [idx, tc] of templateCols.entries()) {
                    const col = await tx.columns.create({ data: { board_id: board.id, title: tc.title, order: tc.order ?? idx } });
                    if (tc.template_tasks.length) {
                         await tx.tasks.createMany({
                              data: tc.template_tasks.map((t) => ({ title: t.title, description: t.description, board_id: board.id, column_id: col.id, sort_order: t.sort_order ?? 0, completed: false })),
                         });
                    }
                    columns.push(col);
               }
               return { board, columns };
          });

          const owner = await db.users.findUnique({ where: { id: user_id }, select: { name: true, email: true } });
          return {
               ...boardSummary(board, owner),
               columns: columns.map((c) => ({ id: c.id, boardId: board.id, title: c.title, order: c.order, tasks: [] })),
          } as Board;
     }),
};
