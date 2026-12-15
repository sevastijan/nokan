/**
 * A tiny XML writer: elements with escaped text, no attributes beyond what
 * FA(3) needs. Keeps the builder free of string concatenation mistakes.
 *
 * @module ksef/fa3/xml
 */

/** An element: name, optional attributes, text or children. */
export interface XmlNode {
     name: string;
     attrs?: Record<string, string>;
     text?: string;
     children?: Array<XmlNode | null | undefined | false>;
}

/**
 * Escapes text and attribute values.
 *
 * @param value - Raw text.
 * @returns Escaped text.
 */
export function escapeXml(value: string): string {
     return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Shorthand for an element.
 *
 * @param name - Element name.
 * @param content - Text, or children.
 * @param attrs - Attributes.
 * @returns The node.
 */
export function el(name: string, content?: string | number | Array<XmlNode | null | undefined | false>, attrs?: Record<string, string>): XmlNode {
     if (Array.isArray(content)) return { name, attrs, children: content };
     return { name, attrs, text: content === undefined ? undefined : String(content) };
}

/**
 * Serialises a node tree with two-space indentation.
 *
 * @param node - Root.
 * @param depth - Current depth.
 * @returns XML text.
 */
export function serialize(node: XmlNode, depth = 0): string {
     const pad = '  '.repeat(depth);
     const attrs = Object.entries(node.attrs ?? {})
          .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
          .join('');
     const children = (node.children ?? []).filter((c): c is XmlNode => !!c);
     if (children.length) return `${pad}<${node.name}${attrs}>\n${children.map((c) => serialize(c, depth + 1)).join('\n')}\n${pad}</${node.name}>`;
     if (node.text === undefined || node.text === '') return `${pad}<${node.name}${attrs}/>`;
     return `${pad}<${node.name}${attrs}>${escapeXml(node.text)}</${node.name}>`;
}
