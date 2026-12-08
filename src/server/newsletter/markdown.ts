/**
 * Small Markdown renderer for newsletter issues: headings (#, ##, ###),
 * paragraphs, line breaks, "-" and "1." lists, **bold**, *italic*, links
 * [text](https://...) and bare https URLs. Everything is escaped first and raw
 * HTML is never passed through, so an issue cannot inject markup. Styles are
 * inline because mail clients drop style sheets.
 *
 * @module server/newsletter/markdown
 */

import { esc } from '@/server/outreach/publicPage';

const LINK_STYLE = 'color:#1a1a1a;text-decoration:underline';

/**
 * Inline formatting of one escaped line.
 *
 * @param text - Raw text.
 * @returns HTML.
 */
function inline(text: string): string {
     const links: string[] = [];
     const keep = (html: string) => `\u0000${links.push(html) - 1}\u0000`;
     let out = esc(text)
          .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => keep(`<a href="${url}" style="${LINK_STYLE}">${label}</a>`))
          .replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_m, pre: string, url: string) => `${pre}${keep(`<a href="${url}" style="${LINK_STYLE}">${url}</a>`)}`);
     out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
     return out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => links[Number(i)]);
}

/**
 * Renders Markdown to e-mail HTML.
 *
 * @param markdown - Issue body.
 * @returns HTML fragment.
 */
export function markdownToHtml(markdown: string): string {
     const blocks = markdown.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
     return blocks
          .map((block) => {
               const heading = /^(#{1,3})\s+(.+)$/.exec(block);
               if (heading && !block.includes('\n')) {
                    const size = [24, 20, 17][heading[1].length - 1];
                    return `<h${heading[1].length} style="font-size:${size}px;line-height:1.3;margin:24px 0 12px">${inline(heading[2])}</h${heading[1].length}>`;
               }
               const lines = block.split('\n');
               if (lines.every((l) => /^[-*]\s+/.test(l))) return `<ul style="margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${inline(l.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`;
               if (lines.every((l) => /^\d+[.)]\s+/.test(l))) return `<ol style="margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${inline(l.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
               return `<p style="margin:0 0 16px">${lines.map(inline).join('<br>')}</p>`;
          })
          .join('');
}

/**
 * Plain-text part of an issue: Markdown with links written out.
 *
 * @param markdown - Issue body.
 * @returns Text.
 */
export function markdownToText(markdown: string): string {
     return markdown
          .replace(/\r\n?/g, '\n')
          .replace(/^#{1,3}\s+/gm, '')
          .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2')
          .trim();
}
