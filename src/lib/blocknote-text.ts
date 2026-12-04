/**
 * Plain text of BlockNote documents, for showing agents and people which part
 * of a page a comment is pinned to.
 *
 * @module lib/blocknote-text
 */

/** Minimal shape of a stored BlockNote block. */
interface StoredBlock {
     id?: string;
     type?: string;
     props?: Record<string, unknown>;
     content?: unknown;
     children?: StoredBlock[];
}

/**
 * Text of inline content (text runs, links, table rows).
 *
 * @param content - Block content in any BlockNote form
 * @returns Concatenated text
 */
function inlineText(content: unknown): string {
     if (typeof content === 'string') return content;
     if (Array.isArray(content)) return content.map(inlineText).join('');
     if (content && typeof content === 'object') {
          const c = content as { text?: unknown; content?: unknown; rows?: unknown[] };
          if (typeof c.text === 'string') return c.text;
          // Tables: cells separated by " | ", rows by " / ".
          if (Array.isArray(c.rows)) return c.rows.map((r) => ((r as { cells?: unknown[] }).cells ?? []).map(inlineText).join(' | ')).join(' / ');
          if (c.content !== undefined) return inlineText(c.content);
     }
     return '';
}

/** What a comment anchor points at. */
export interface BlockInfo {
     id: string;
     type: string;
     text: string;
}

/**
 * Finds a block (at any depth) of a stored document.
 *
 * @param doc - Page content (array of blocks)
 * @param blockId - Block id
 * @param maxText - Longest text returned
 * @returns The block's type and text, or null when it no longer exists
 * @example findBlock(page.content, 'a1b2')?.text
 */
export function findBlock(doc: unknown, blockId: string, maxText = 300): BlockInfo | null {
     const stack: StoredBlock[] = Array.isArray(doc) ? [...(doc as StoredBlock[])] : [];
     while (stack.length) {
          const block = stack.shift()!;
          if (block?.id === blockId) {
               const raw = inlineText(block.content).replace(/\s+/g, ' ').trim();
               const fallback = typeof block.props?.caption === 'string' && block.props.caption ? block.props.caption : typeof block.props?.name === 'string' ? block.props.name : '';
               const text = raw || String(fallback);
               return { id: blockId, type: block.type ?? 'paragraph', text: text.length > maxText ? `${text.slice(0, maxText)}…` : text };
          }
          if (Array.isArray(block?.children)) stack.unshift(...block.children);
     }
     return null;
}
