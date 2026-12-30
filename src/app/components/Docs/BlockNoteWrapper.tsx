'use client';

import { useEffect, useMemo, useCallback, useRef } from 'react';
import { useCreateBlockNote, SuggestionMenuController, getDefaultReactSlashMenuItems } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { BlockNoteEditor, filterSuggestionItems } from '@blocknote/core';
import { useTheme } from 'next-themes';
import { CommentControls, type CommentAnchor } from './CommentControls';
import '@blocknote/mantine/style.css';

import { createHighlightPlugin } from 'prosemirror-highlight';
import { createParser } from 'prosemirror-highlight/lowlight';
import { createLowlight, common } from 'lowlight';

const lowlight = createLowlight(common);
const lowlightParser = createParser(lowlight);
const highlightPlugin = createHighlightPlugin({
  parser: lowlightParser,
  languageExtractor: (node) => {
    if (node.type.name === 'codeBlock') return node.attrs.language || null;
    return null;
  },
});

const LANGUAGES = [
  'plaintext', 'typescript', 'javascript', 'python', 'css', 'html',
  'json', 'bash', 'sql', 'yaml', 'go', 'rust', 'java', 'php',
];

interface BlockNoteWrapperProps {
  initialContent?: unknown;
  onChange?: (content: unknown) => void;
  /** Read-only view (public share link): no editing, no slash menu. */
  readOnly?: boolean;
  /** Enables "Komentuj" in the selection toolbar and block menu. */
  onCommentRequest?: (anchor: CommentAnchor) => void;
  commentLabel?: string;
  /** Maps an in-app docs link to another URL (share view: subpages of the link). */
  resolveLink?: (href: string) => string;
  onSaveImmediate?: (content: unknown) => Promise<void>;
  /** Saves pending changes before a link leaves the page. */
  onBeforeNavigate?: () => Promise<void>;
  onCreateSubpage?: () => Promise<{ id: string; title: string } | null>;
  docsBasePath?: string;
}

interface CodeBlockInfo {
  id: string;
  language: string;
  top: number;
}

const BlockNoteWrapper = ({ initialContent, onChange, readOnly = false, onCommentRequest, commentLabel = 'Komentuj', resolveLink, onSaveImmediate, onBeforeNavigate, onCreateSubpage, docsBasePath = '/docs' }: BlockNoteWrapperProps) => {
  const { resolvedTheme } = useTheme();
  const parsedContent = useMemo(() => {
    if (!initialContent) return undefined;
    try { return JSON.parse(JSON.stringify(initialContent)); } catch { return undefined; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const editor = useCreateBlockNote({
    initialContent: parsedContent,
    uploadFile: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/docs/upload', { method: 'POST', body: formData });
      const data = await res.json();
      return data.url;
    },
    _tiptapOptions: { extensions: [] },
  });

  // Custom slash menu items
  const getSlashMenuItems = useCallback(
    (editor: BlockNoteEditor<any>) => {
      const defaults = getDefaultReactSlashMenuItems(editor);
      const pageItem = {
        title: 'Podstrona',
        onItemClick: async () => {
          if (!onCreateSubpage) return;
          const subpage = await onCreateSubpage();
          if (subpage) {
            const cursor = editor.getTextCursorPosition().block;
            // Replace current block with a paragraph containing the link
            editor.updateBlock(cursor, {
              type: 'paragraph',
              content: [
                { type: 'text', text: '📄 ', styles: {} },
                {
                  type: 'link',
                  href: `${docsBasePath}/${subpage.id}`,
                  content: [{ type: 'text', text: subpage.title, styles: {} }],
                },
              ],
            } as any);
            // Save immediately
            if (onSaveImmediate) {
              await onSaveImmediate(editor.document);
            }
            // Redirect to subpage
            window.location.href = `${docsBasePath}/${subpage.id}`;
          }
        },
        aliases: ['page', 'subpage', 'strona', 'podstrona', 'link'],
        group: 'Inne',
        icon: <span style={{ fontSize: 14 }}>📄</span>,
        subtext: 'Utwórz podstronę i wstaw link',
      };
      return [...defaults, pageItem];
    },
    [onCreateSubpage, docsBasePath],
  );

  // Register highlight plugin
  useEffect(() => {
    if (!editor) return;
    try {
      const pmEditor = (editor as unknown as { _tiptapEditor: { view: { state: { plugins: unknown[] }; updateState: (s: unknown) => void } } })._tiptapEditor;
      if (pmEditor?.view) {
        const state = pmEditor.view.state;
        const newState = (state as unknown as { reconfigure: (config: { plugins: unknown[] }) => unknown }).reconfigure({
          plugins: [...(state.plugins as unknown[]), highlightPlugin],
        });
        pmEditor.view.updateState(newState);
      }
    } catch { /* optional */ }
  }, [editor]);

  // Content change handler
  useEffect(() => {
    if (!editor || !onChange) return;
    const unsubscribe = editor.onChange(() => onChange(editor.document));
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [editor, onChange]);

  // Latest flush for the link handler below (registered once).
  const beforeNavigateRef = useRef(onBeforeNavigate);
  beforeNavigateRef.current = onBeforeNavigate;
  const resolveLinkRef = useRef(resolveLink);
  resolveLinkRef.current = resolveLink;

  // Intercept clicks on /docs/ links to navigate in same tab
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      const href = target?.getAttribute('href');
      if (target && href && (href.startsWith('/docs/') || href.startsWith('/board/') || href.startsWith('/t/'))) {
        e.preventDefault();
        e.stopPropagation();
        const go = () => { window.location.href = resolveLinkRef.current ? resolveLinkRef.current(href) : href; };
        const flush = beforeNavigateRef.current;
        if (flush) void flush().finally(go);
        else go();
      }
    };
    const el = document.querySelector('.docs-editor');
    if (el) el.addEventListener('click', handleClick as EventListener);
    return () => {
      if (el) el.removeEventListener('click', handleClick as EventListener);
    };
  }, []);

  // Inject language selectors directly into code block DOM
  const editorRef = useRef(editor);
  editorRef.current = editor;

  useEffect(() => {
    if (!editor) return;

    const inject = () => {
      document.querySelectorAll('.docs-editor .bn-block-content[data-content-type="codeBlock"]').forEach((block) => {
        if (block.querySelector('.code-lang-sel')) return;
        const outer = block.closest('.bn-block-outer');
        const blockId = outer?.getAttribute('data-id');
        if (!blockId) return;

        const lang = block.getAttribute('data-language') || 'plaintext';
        const wrapper = document.createElement('div');
        wrapper.className = 'code-lang-wrapper';

        const sel = document.createElement('select');
        sel.className = 'code-lang-sel';
        LANGUAGES.forEach((l) => {
          const o = document.createElement('option');
          o.value = l; o.textContent = l;
          if (l === lang) o.selected = true;
          sel.appendChild(o);
        });
        const chevron = document.createElement('span');
        chevron.className = 'code-lang-chevron';
        chevron.textContent = '▾';

        sel.onmousedown = (e) => e.stopPropagation();
        sel.onclick = (e) => e.stopPropagation();
        sel.onchange = () => {
          try { editorRef.current?.updateBlock(blockId, { props: { language: sel.value } } as any); } catch {}
          setTimeout(inject, 200);
        };

        wrapper.appendChild(sel);
        wrapper.appendChild(chevron);
        block.appendChild(wrapper);
      });
    };

    const t1 = setTimeout(inject, 500);
    const t2 = setTimeout(inject, 1500);
    const t3 = setTimeout(inject, 3000);
    const interval = setInterval(inject, 2000);
    editor.onEditorContentChange(() => setTimeout(inject, 300));
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearInterval(interval); };
  }, [editor]);

  return (
    <div className="docs-editor">
      <BlockNoteView editor={editor} theme={resolvedTheme === 'dark' ? 'dark' : 'light'} slashMenu={false} editable={!readOnly} formattingToolbar={!onCommentRequest} sideMenu={!onCommentRequest}>
        {onCommentRequest && <CommentControls onCommentRequest={onCommentRequest} label={commentLabel} />}
        {!readOnly && (
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (query) => filterSuggestionItems(getSlashMenuItems(editor) as any, query)}
          />
        )}
      </BlockNoteView>

      <style>{`
        /* ── Base ── */
        .docs-editor .bn-container,
        .docs-editor .bn-editor,
        .docs-editor .bn-block-group,
        .docs-editor .bn-block-outer,
        .docs-editor .mantine-Paper-root {
          background: transparent !important;
          background-color: transparent !important;
        }
        .docs-editor .bn-block,
        .docs-editor .bn-block-content,
        .docs-editor [class*="BlockContent"],
        .docs-editor [class*="blockContent"],
        .docs-editor [data-content-type="table"] {
          background-color: transparent;
        }
        .docs-editor .bn-container, .docs-editor .bn-editor { font-family: inherit !important; }

        /* ── Highlight colours of the dark theme; the light one keeps BlockNote's ── */
        .docs-editor .bn-container[data-color-scheme=dark] {
          --bn-colors-highlights-gray-text: #94a3b8;
          --bn-colors-highlights-brown-text: #c4a882;
          --bn-colors-highlights-red-text: #fb7185;
          --bn-colors-highlights-orange-text: #fb923c;
          --bn-colors-highlights-yellow-text: #facc15;
          --bn-colors-highlights-green-text: #2ad4ab;
          --bn-colors-highlights-blue-text: #38bdf8;
          --bn-colors-highlights-purple-text: #a78bfa;
          --bn-colors-highlights-pink-text: #f472b6;
          --bn-colors-highlights-gray-background: rgba(148,163,184,0.12);
          --bn-colors-highlights-brown-background: rgba(196,168,130,0.12);
          --bn-colors-highlights-red-background: rgba(251,113,133,0.12);
          --bn-colors-highlights-orange-background: rgba(251,146,60,0.12);
          --bn-colors-highlights-yellow-background: rgba(250,204,21,0.12);
          --bn-colors-highlights-green-background: rgba(42,212,171,0.12);
          --bn-colors-highlights-blue-background: rgba(56,189,248,0.12);
          --bn-colors-highlights-purple-background: rgba(167,139,250,0.12);
          --bn-colors-highlights-pink-background: rgba(244,114,182,0.12);
        }
        /* Force background colors with higher specificity */
        .docs-editor [data-background-color="gray"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="gray"]) { background-color: rgba(148,163,184,0.12) !important; }
        .docs-editor [data-background-color="brown"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="brown"]) { background-color: rgba(196,168,130,0.12) !important; }
        .docs-editor [data-background-color="red"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="red"]) { background-color: rgba(251,113,133,0.12) !important; }
        .docs-editor [data-background-color="orange"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="orange"]) { background-color: rgba(251,146,60,0.12) !important; }
        .docs-editor [data-background-color="yellow"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="yellow"]) { background-color: rgba(250,204,21,0.12) !important; }
        .docs-editor [data-background-color="green"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="green"]) { background-color: rgba(42,212,171,0.12) !important; }
        .docs-editor [data-background-color="blue"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="blue"]) { background-color: rgba(56,189,248,0.12) !important; }
        .docs-editor [data-background-color="purple"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="purple"]) { background-color: rgba(167,139,250,0.12) !important; }
        .docs-editor [data-background-color="pink"], .docs-editor .bn-block:has(>.bn-block-content[data-background-color="pink"]) { background-color: rgba(244,114,182,0.12) !important; }
        /* Remove double background on parent .bn-block — only keep it on .bn-block-content */
        .docs-editor .bn-block:has(>.bn-block-content[data-background-color]) { background-color: transparent !important; }
        .docs-editor .bn-editor { padding: 0 !important; padding-inline: 0 !important; color: var(--fg); }
        .docs-editor .bn-block-outer:first-child { margin-top: 0 !important; padding-top: 0 !important; }
        .docs-editor .bn-block-outer { margin-left: 0 !important; padding-left: 0 !important; }

        /* ── Code blocks ── */
        .docs-editor .bn-block-content[data-content-type="codeBlock"] {
          background: var(--bg-hover) !important;
          border: none !important;
          border-radius: 0.75rem !important;
          overflow: visible !important;
          position: relative !important;
        }
        .docs-editor .bn-block-content[data-content-type="codeBlock"] pre {
          background: transparent !important;
          border: none !important;
          padding: 2.25rem 1.25rem 1.25rem !important;
          font-size: 0.8125rem !important;
          font-family: 'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace !important;
          line-height: 1.7 !important;
          color: var(--fg) !important;
        }
        /* Hide BlockNote's native select if present */
        .docs-editor .bn-block-content[data-content-type="codeBlock"] > div > select {
          display: none !important;
        }

        /* Language selector wrapper — inside code block */
        .code-lang-wrapper {
          position: absolute;
          top: 8px;
          left: 12px;
          z-index: 10;
          display: flex;
          align-items: center;
          gap: 2px;
        }
        .code-lang-sel {
          background: transparent;
          border: none;
          color: var(--fg-muted);
          font-size: 0.7rem;
          padding: 0.15rem 0.25rem;
          cursor: pointer;
          outline: none;
          font-family: 'JetBrains Mono', 'Fira Code', monospace;
          appearance: none;
          -webkit-appearance: none;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          transition: color 0.15s;
        }
        .code-lang-sel:hover,
        .code-lang-sel:focus {
          color: var(--accent-text);
        }
        .code-lang-sel option {
          background: var(--bg-surface);
          color: var(--fg);
          font-family: inherit;
          padding: 0.25rem;
        }
        .code-lang-chevron {
          color: var(--border-control);
          font-size: 0.65rem;
          margin-left: -2px;
          pointer-events: none;
          transition: color 0.15s;
        }
        .code-lang-sel:hover + .code-lang-chevron {
          color: var(--accent-text);
        }

        /* Syntax highlighting */
        [data-theme="dark"] .docs-editor .hljs-keyword { color: #c084fc !important; }
        [data-theme="dark"] .docs-editor .hljs-string { color: #2ad4ab !important; }
        [data-theme="dark"] .docs-editor .hljs-number, [data-theme="dark"] .docs-editor .hljs-literal { color: #f59e0b !important; }
        [data-theme="dark"] .docs-editor .hljs-comment { color: #94a3b8 !important; font-style: italic !important; }
        [data-theme="dark"] .docs-editor .hljs-function, [data-theme="dark"] .docs-editor .hljs-title { color: #60a5fa !important; }
        [data-theme="dark"] .docs-editor .hljs-built_in, [data-theme="dark"] .docs-editor .hljs-type { color: #f472b6 !important; }
        [data-theme="dark"] .docs-editor .hljs-variable, [data-theme="dark"] .docs-editor .hljs-params { color: #fb923c !important; }
        [data-theme="dark"] .docs-editor .hljs-operator, [data-theme="dark"] .docs-editor .hljs-punctuation { color: #94a3b8 !important; }
        [data-theme="dark"] .docs-editor .hljs-attr { color: #2ad4ab !important; }
        [data-theme="dark"] .docs-editor .hljs-tag { color: #c084fc !important; }
        [data-theme="dark"] .docs-editor .hljs-name { color: #f472b6 !important; }
        [data-theme="dark"] .docs-editor .hljs-property { color: #60a5fa !important; }

        /* Inline code */
        .docs-editor .bn-inline-content code {
          background: var(--bg-hover) !important;
          color: var(--fg) !important;
          padding: 0.125rem 0.5rem !important;
          border-radius: 0.375rem !important;
          font-size: 0.85em !important;
          font-family: 'JetBrains Mono','Fira Code',monospace !important;
          border: none !important;
        }

        /* ── Page link tiles (paragraphs starting with 📄) ── */
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]),
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]) {
          background: var(--bg-hover) !important;
          border: 1px solid var(--border) !important;
          border-radius: 0.5rem !important;
          padding: 0.625rem 0.875rem !important;
          transition: all 0.15s !important;
          cursor: pointer !important;
          width: fit-content !important;
          display: inline-flex !important;
          align-items: center !important;
          margin: 0.5rem 0 !important;
        }
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]):hover,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]):hover {
          background: var(--bg-active) !important;
          border-color: var(--accent-text) !important;
        }
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]) a,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]) .bn-inline-content,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]) a,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]) .bn-inline-content {
          color: var(--fg) !important;
          text-decoration: none !important;
          font-weight: 500 !important;
          transition: color 0.15s !important;
          cursor: pointer !important;
        }
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]):hover a,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]):hover a {
          color: var(--accent-text) !important;
        }
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"])::after,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"])::after {
          content: '→' !important;
          color: var(--fg-muted) !important;
          font-size: 0.875rem !important;
          margin-left: auto !important;
          padding-left: 0.5rem !important;
        }
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href^="/docs/"]):hover::after,
        .docs-editor .bn-block-content[data-content-type="paragraph"]:has(.bn-inline-content > a[href*="/docs/"]):hover::after {
          color: var(--accent-text) !important;
        }

        /* ── Headings ── */
        .docs-editor [data-content-type="heading"] {
          margin-top: 1.5rem !important; margin-bottom: 0.5rem !important;
        }
        .docs-editor [data-content-type="heading"] .bn-inline-content {
          font-style: normal !important; font-weight: 700 !important;
          letter-spacing: -0.02em !important; line-height: 1.3 !important;
        }
        .docs-editor [data-content-type="heading"][data-level="1"] .bn-inline-content { font-size: 1.5rem !important; }
        .docs-editor [data-content-type="heading"][data-level="2"] .bn-inline-content { font-size: 1.25rem !important; }
        .docs-editor [data-content-type="heading"][data-level="3"] .bn-inline-content { font-size: 1.0625rem !important; }
        .docs-editor [data-content-type="paragraph"] .bn-inline-content {
          font-size: 1.0625rem !important; color: var(--fg); line-height: 1.6 !important;
        }

        /* ── Links ── */
        .docs-editor a { color: var(--accent-text) !important; text-decoration: underline !important; }

        /* ── Blockquote ── */
        /* ── Quote ── */
        .docs-editor [data-content-type="quote"] {
          background: transparent !important;
          border: none !important;
          border-left: 3px solid var(--fg) !important;
          border-radius: 0 !important;
          padding: 0.25rem 1.25rem !important;
          color: var(--fg) !important;
          font-style: normal !important;
          position: relative !important;
        }
        .docs-editor [data-content-type="quote"] blockquote {
          background: transparent !important;
          border: none !important;
          padding: 0 !important;
          margin: 0 !important;
          color: inherit !important;
        }

        /* ── Lists ── */
        .docs-editor [data-content-type="bulletListItem"] .bn-inline-content,
        .docs-editor [data-content-type="numberedListItem"] .bn-inline-content,
        .docs-editor [data-content-type="checkListItem"] .bn-inline-content {
          font-size: 1.0625rem !important; color: var(--fg); line-height: 1.6 !important;
        }
        .docs-editor .bn-block-content[data-content-type="bulletListItem"]::before { color: var(--accent-text) !important; }
        .docs-editor .bn-block-content[data-content-type="numberedListItem"]::before { color: var(--accent-text) !important; }
        .docs-editor [data-content-type="checkListItem"] input[type="checkbox"] {
          appearance: none !important; -webkit-appearance: none !important;
          width: 18px !important; height: 18px !important;
          border: 2px solid var(--border-control) !important; border-radius: 4px !important;
          background: transparent !important; cursor: pointer !important;
          position: relative !important; flex-shrink: 0 !important;
        }
        .docs-editor [data-content-type="checkListItem"] input[type="checkbox"]:hover { border-color: var(--accent-text) !important; }
        .docs-editor [data-content-type="checkListItem"] input[type="checkbox"]:checked {
          background: var(--accent-text) !important; border-color: var(--accent-text) !important;
        }
        .docs-editor [data-content-type="checkListItem"] input[type="checkbox"]:checked::after {
          content: '' !important; position: absolute !important; left: 5px !important; top: 1px !important;
          width: 5px !important; height: 10px !important;
          border: solid var(--bg-surface) !important; border-width: 0 2px 2px 0 !important; transform: rotate(45deg) !important;
        }
        .docs-editor [data-content-type="checkListItem"]:has(input:checked) .bn-inline-content {
          text-decoration: line-through !important; color: var(--fg-muted) !important;
        }
        .docs-editor [data-content-type="checkListItem"] .bn-block-content {
          display: flex !important; align-items: center !important; gap: 0.5rem !important;
        }

        /* ── Tables ── */
        .docs-editor table { border-collapse: collapse !important; }
        .docs-editor th, .docs-editor td {
          border: 1px solid var(--border) !important; padding: 0.5rem 0.75rem !important;
          font-size: 0.875rem !important; color: var(--fg) !important;
        }
        .docs-editor th { background: var(--bg-hover) !important; font-weight: 600 !important; }
        .docs-editor td { background: transparent !important; }

        /* ── Menus ── */
        .docs-editor .bn-slash-menu, .docs-editor .bn-suggestion-menu,
        .docs-editor [class*="suggestionMenu"], .docs-editor .mantine-Menu-dropdown,
        .docs-editor [role="menu"], .docs-editor [role="listbox"] {
          background: var(--bg-surface) !important; border: 1px solid var(--border) !important;
          border-radius: 0.75rem !important; box-shadow: 0 12px 32px rgba(0,0,0,0.18) !important;
        }
        .docs-editor [role="option"], .docs-editor .mantine-Menu-item {
          color: var(--fg) !important; background: transparent !important;
        }
        .docs-editor [role="option"]:hover, .docs-editor [role="option"][data-hovered="true"],
        .docs-editor .mantine-Menu-item:hover { background: var(--bg-hover) !important; }

        /* ── Toolbar ── */
        .docs-editor [class*="Toolbar"] {
          background: var(--bg-surface) !important; border: 1px solid var(--border) !important; border-radius: 0.5rem !important;
        }
        .docs-editor [class*="Toolbar"] button { color: var(--fg-muted) !important; background: transparent !important; }
        .docs-editor [class*="Toolbar"] button:hover { background: var(--bg-hover) !important; color: var(--fg) !important; }
        .docs-editor [class*="Toolbar"] button[data-active="true"] { color: var(--accent-text) !important; }

        /* ── Side menu ── */
        .docs-editor .bn-side-menu, .docs-editor [class*="sideMenu"] { background: transparent !important; }
        .docs-editor .bn-side-menu button { color: var(--fg-muted) !important; }
        .docs-editor .bn-side-menu button:hover { color: var(--fg) !important; background: var(--border) !important; }
        .docs-editor [class*="dragHandleMenu"] { background: var(--bg-surface) !important; border: 1px solid var(--border) !important; }

        /* ── Placeholder ── */
        .docs-editor .bn-block-content::before, .docs-editor .bn-inline-content::before,
        .docs-editor [class*="isEmpty"]::before { color: var(--fg-muted) !important; font-style: normal !important; }

        /* ── Images ── */
        .docs-editor [data-content-type="image"] img { border-radius: 0.5rem !important; }

        /* ── Panels ── */
        .docs-editor [class*="linkToolbar"], .docs-editor [class*="filePanel"] {
          background: var(--bg-surface) !important; border: 1px solid var(--border) !important;
        }
        .docs-editor [class*="linkToolbar"] input, .docs-editor [class*="filePanel"] input {
          background: var(--border) !important; border: 1px solid var(--border-control) !important; color: var(--fg) !important;
        }
        .docs-editor .mantine-Popover-dropdown, .docs-editor .mantine-Tooltip-tooltip {
          background: var(--bg-surface) !important; border: 1px solid var(--border) !important; color: var(--fg) !important;
        }
      `}</style>
    </div>
  );
};

export default BlockNoteWrapper;
