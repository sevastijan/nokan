/**
 * Markdown to BlockNote conversion for documentation pages written over MCP.
 * Produces partial BlockNote blocks (the editor fills ids and default props on
 * load), so pages created by agents open and edit like pages typed by hand.
 * Supported: headings, paragraphs, bullet / numbered / check lists (nested by
 * indentation), fenced code, quotes, pipe tables, images, horizontal rules and
 * inline bold, italic, strikethrough, code and links.
 *
 * @module lib/mcp/markdown-blocks
 */

/** Text styles of an inline run. */
export interface TextStyles {
     bold?: true;
     italic?: true;
     strike?: true;
     code?: true;
}

/** Styled text run. */
export interface TextRun {
     type: 'text';
     text: string;
     styles: TextStyles;
}

/** Link with styled text inside. */
export interface LinkRun {
     type: 'link';
     href: string;
     content: TextRun[];
}

/** Inline content of a block. */
export type Inline = TextRun | LinkRun;

/** Table cell. */
export interface TableCell {
     type: 'tableCell';
     content: Inline[];
}

/** Partial BlockNote block. */
export interface DocBlock {
     type: string;
     props?: Record<string, string | number | boolean>;
     content?: Inline[] | { type: 'tableContent'; headerRows?: number; rows: Array<{ cells: TableCell[] }> };
     children?: DocBlock[];
}

/** Inline markers, longest first so `**` wins over `*`. */
const INLINE_TOKEN = /(\[([^\]]+)\]\(([^)\s]+)\))|(`([^`]+)`)|(\*\*([^*]+)\*\*)|(__([^_]+)__)|(~~([^~]+)~~)|(\*([^*]+)\*)|(_([^_]+)_)/;

/** Only links with these schemes are kept as links. */
const SAFE_HREF = /^(https?:|mailto:|\/|#)/i;

/**
 * Parses inline markdown into styled runs.
 *
 * @param text - One line or paragraph of markdown
 * @param base - Styles inherited from an outer marker
 * @returns Inline runs
 * @example parseInline('a **b**') // [{type:'text',text:'a ',styles:{}},{type:'text',text:'b',styles:{bold:true}}]
 */
export function parseInline(text: string, base: TextStyles = {}): Inline[] {
     const out: Inline[] = [];
     let rest = text;
     while (rest.length) {
          const m = INLINE_TOKEN.exec(rest);
          if (!m) {
               out.push({ type: 'text', text: rest, styles: { ...base } });
               break;
          }
          if (m.index > 0) out.push({ type: 'text', text: rest.slice(0, m.index), styles: { ...base } });
          if (m[1]) {
               const href = m[3];
               const inner = parseInline(m[2], base).flatMap((r) => (r.type === 'text' ? [r] : r.content));
               if (SAFE_HREF.test(href)) out.push({ type: 'link', href, content: inner });
               else out.push(...inner);
          } else if (m[4]) out.push({ type: 'text', text: m[5], styles: { ...base, code: true } });
          else if (m[6] || m[8]) out.push(...parseInline(m[7] ?? m[9], { ...base, bold: true }));
          else if (m[10]) out.push(...parseInline(m[11], { ...base, strike: true }));
          else out.push(...parseInline(m[13] ?? m[15], { ...base, italic: true }));
          rest = rest.slice(m.index + m[0].length);
     }
     return out.filter((r) => r.type === 'link' || r.text.length > 0);
}

/** List item kinds and their markers. */
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(\[( |x|X)\]\s+)?(.*)$/;

/**
 * Splits a pipe table row into trimmed cells.
 *
 * @param line - Table row
 * @returns Cell texts
 */
function tableCells(line: string): string[] {
     return line
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, '|'));
}

/**
 * Width of leading whitespace, tabs counted as 4.
 *
 * @param s - Leading whitespace
 * @returns Indent width
 */
function indentWidth(s: string): number {
     return s.replace(/\t/g, '    ').length;
}

/**
 * Converts markdown into partial BlockNote blocks.
 *
 * @param markdown - Markdown source
 * @returns Blocks ready to store as a page's content
 */
export function markdownToBlocks(markdown: string): DocBlock[] {
     const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
     const blocks: DocBlock[] = [];
     /** Open list items by indent, for nesting. */
     let listStack: Array<{ indent: number; block: DocBlock }> = [];
     let paragraph: string[] = [];

     const flushParagraph = () => {
          if (paragraph.length) blocks.push({ type: 'paragraph', content: parseInline(paragraph.join(' ')) });
          paragraph = [];
     };
     const closeLists = () => {
          listStack = [];
     };

     for (let i = 0; i < lines.length; i++) {
          const line = lines[i];

          if (!line.trim()) {
               flushParagraph();
               continue;
          }

          const fence = /^\s*```\s*([\w+-]*)\s*$/.exec(line);
          if (fence) {
               flushParagraph();
               closeLists();
               const code: string[] = [];
               for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
               blocks.push({ type: 'codeBlock', props: { language: fence[1] || 'text' }, content: [{ type: 'text', text: code.join('\n'), styles: {} }] });
               continue;
          }

          const heading = /^(#{1,6})\s+(.*)$/.exec(line);
          if (heading) {
               flushParagraph();
               closeLists();
               blocks.push({ type: 'heading', props: { level: Math.min(heading[1].length, 3) }, content: parseInline(heading[2].trim()) });
               continue;
          }

          if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
               flushParagraph();
               closeLists();
               blocks.push({ type: 'divider' });
               continue;
          }

          const image = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/.exec(line);
          if (image && /^https?:/i.test(image[2])) {
               flushParagraph();
               closeLists();
               blocks.push({ type: 'image', props: { url: image[2], caption: image[1] } });
               continue;
          }

          if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
               flushParagraph();
               closeLists();
               const rows = [tableCells(line)];
               for (i += 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(tableCells(lines[i]));
               i--;
               const width = rows[0].length;
               blocks.push({
                    type: 'table',
                    content: {
                         type: 'tableContent',
                         headerRows: 1,
                         rows: rows.map((r) => ({ cells: Array.from({ length: width }, (_, c) => ({ type: 'tableCell' as const, content: parseInline(r.at(c) ?? '') })) })),
                    },
               });
               continue;
          }

          const quote = /^\s*>\s?(.*)$/.exec(line);
          if (quote) {
               flushParagraph();
               closeLists();
               const parts = [quote[1]];
               while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) parts.push(lines[++i].replace(/^\s*>\s?/, ''));
               blocks.push({ type: 'quote', content: parseInline(parts.join(' ')) });
               continue;
          }

          const item = LIST_ITEM.exec(line);
          if (item) {
               flushParagraph();
               const indent = indentWidth(item[1]);
               const block: DocBlock = item[3]
                    ? { type: 'checkListItem', props: { checked: item[4].toLowerCase() === 'x' }, content: parseInline(item[5]) }
                    : { type: /\d/.test(item[2]) ? 'numberedListItem' : 'bulletListItem', content: parseInline(item[5]) };
               while (listStack.length && listStack.at(-1)!.indent >= indent) listStack.pop();
               const parent = listStack.at(-1);
               if (parent) (parent.block.children ??= []).push(block);
               else blocks.push(block);
               listStack.push({ indent, block });
               continue;
          }

          // A further line of the open list item continues its text.
          const openItem = listStack.at(-1);
          if (openItem && /^\s+/.test(line) && !paragraph.length) {
               (openItem.block.content as Inline[]).push({ type: 'text', text: ' ', styles: {} }, ...parseInline(line.trim()));
               continue;
          }

          closeLists();
          paragraph.push(line.trim());
     }
     flushParagraph();
     return blocks;
}
