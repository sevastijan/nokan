/**
 * Reads manual test scenarios from documentation pages and stores them as cases.
 *
 * Document format: a heading opens a section, a checklist item is a scenario
 * ("**KL-01 · P1 · Dodaj klienta** (Biuro)"), its numbered children are the steps,
 * a bullet "Zanim zaczniesz: ..." is the preparation and "Ma być: ..." the expected result.
 * A step "Zrzut ekranu: ..." is a place for a screenshot.
 * In steps **bold** marks names seen on the screen and `code` the exact text to type.
 *
 * @module server/testing/scenarios
 */

import type { Db } from '@/server/db/client';
import { normalizeStep } from '@/lib/test-steps';
import { badRequest, notFound } from '@/server/rpc/errors';

/** One scenario read from a document. */
export interface ParsedCase {
     code: string;
     part: string;
     section: string;
     title: string;
     role: string | null;
     priority: number;
     internal: boolean;
     before: string | null;
     steps: string[];
     expected: string;
}

/** Stored BlockNote block, reduced to what the parser reads. */
interface Block {
     type?: string;
     content?: unknown;
     children?: Block[];
}

const HEADER = /^([A-Z][A-Z0-9]{0,5}-\d{1,3}[a-z]?)\s*·\s*P([1-3])\s*·\s*([\s\S]+)$/;
const EXPECTED = /^\**\s*Ma być:?\s*\**:?\s*/i;
const BEFORE = /^\**\s*Zanim zaczniesz:?\s*\**:?\s*/i;
/** Sections with this prefix hold private modules and are never picked by default. */
const INTERNAL = /^Moduł prywatny/i;

/**
 * Inline content as text with ** and ` markers kept.
 *
 * @param content - BlockNote inline content
 * @returns Marked text
 */
function marked(content: unknown): string {
     if (typeof content === 'string') return content;
     if (!Array.isArray(content)) return '';
     return content
          .map((run: { type?: string; text?: string; styles?: { bold?: boolean; code?: boolean }; content?: unknown }) => {
               if (run.type === 'link') return marked(run.content);
               const text = run.text ?? '';
               if (!text.trim()) return text;
               if (run.styles?.code) return `\`${text}\``;
               return run.styles?.bold ? `**${text}**` : text;
          })
          .join('')
          // Neighbouring bold runs (split by the editor) read as one
          .replace(/\*\*\*\*/g, '')
          .trim();
}

/** @returns Text with a capital first letter, also inside ** */
function sentence(text: string): string {
     return text.replace(/^(\**)(\p{Ll})/u, (_all, marks: string, letter: string) => marks + letter.toUpperCase());
}

/**
 * Reads one checklist item.
 *
 * @param block - Checklist block
 * @param part - Name of the part (page)
 * @param section - Name of the section (heading)
 * @returns The scenario, or null when the item is an ordinary checkbox
 */
function parseCase(block: Block, part: string, section: string): ParsedCase | null {
     const line = marked(block.content);
     const bold = /^\*\*([\s\S]+?)\*\*\s*([\s\S]*)$/.exec(line);
     const header = HEADER.exec((bold ? bold[1] : line).trim());
     if (!header) return null;
     const role = bold ? /^\(([^)]+)\)/.exec(bold[2])?.[1] : undefined;
     const steps: string[] = [];
     let before: string | null = null;
     let expected = '';
     for (const child of block.children ?? []) {
          const text = marked(child.content);
          if (!text) continue;
          if (EXPECTED.test(text)) expected = sentence(text.replace(EXPECTED, '').trim());
          else if (BEFORE.test(text)) before = sentence(text.replace(BEFORE, '').trim());
          else steps.push(normalizeStep(text));
     }
     return { code: header[1], part, section, title: header[3].trim(), role: role?.trim() ?? null, priority: Number(header[2]), internal: INTERNAL.test(section), before, steps, expected };
}

/**
 * Reads the scenarios of one page.
 *
 * @param title - Page title, e.g. "1. Web: scenariusze testowe"
 * @param content - Stored BlockNote document
 * @returns Scenarios in document order
 */
export function parseScenarioPage(title: string, content: unknown): ParsedCase[] {
     const part = title.replace(/^\d+[.)]\s*/, '').replace(/:\s*scenariusze testowe\s*$/i, '').trim();
     const cases: ParsedCase[] = [];
     let section = part;
     for (const block of Array.isArray(content) ? (content as Block[]) : []) {
          if (block.type === 'heading') section = marked(block.content).replace(/\*\*|`/g, '') || part;
          else if (block.type === 'checkListItem') {
               const parsed = parseCase(block, part, section);
               if (parsed) cases.push(parsed);
          }
     }
     return cases;
}

/**
 * Loads scenarios from a page and its direct subpages into the board. Known codes are
 * updated, new ones added, and codes missing from the documents are switched off
 * (results already given stay readable).
 *
 * @param db - Prisma client
 * @param boardId - Board (access already checked)
 * @param pageId - Root page of the documents
 * @returns How many scenarios were read
 * @throws RpcError 400 when there is nothing to read or a code repeats
 */
export async function importScenarios(db: Db, boardId: string, pageId: string): Promise<{ count: number }> {
     const select = { title: true, content: true } as const;
     const root = await db.wiki_pages.findFirst({ where: { id: pageId, board_id: boardId }, select });
     if (!root) throw notFound('Nie ma takiego dokumentu na tej tablicy.');
     const children = await db.wiki_pages.findMany({ where: { parent_id: pageId, board_id: boardId }, orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }], select });
     const cases = [root, ...children].flatMap((page) => parseScenarioPage(page.title, page.content));
     if (cases.length === 0) throw badRequest('W tym dokumencie nie ma scenariuszy.');
     const codes = cases.map((c) => c.code);
     const twice = codes.find((code, i) => codes.indexOf(code) !== i);
     if (twice) throw badRequest(`Kod ${twice} występuje w dokumentach dwa razy.`);
     const broken = cases.find((c) => c.steps.length === 0 || !c.expected);
     if (broken) throw badRequest(`Scenariusz ${broken.code} nie ma kroków albo wyniku „Ma być”.`);

     await db.$transaction([
          db.test_cases.updateMany({ where: { board_id: boardId, code: { notIn: codes } }, data: { active: false } }),
          ...cases.map((c, sort_order) => {
               const data = { ...c, sort_order, active: true, updated_at: new Date() };
               return db.test_cases.upsert({ where: { board_id_code: { board_id: boardId, code: c.code } }, create: { ...data, board_id: boardId }, update: data });
          }),
     ]);
     return { count: cases.length };
}
