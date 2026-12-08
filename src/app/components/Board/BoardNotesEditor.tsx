'use client';

import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { ListItemNode, ListNode } from '@lexical/list';
import { CodeHighlightNode, CodeNode } from '@lexical/code';
import { LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { $getRoot, $getSelection, $insertNodes, EditorState, LexicalEditor, $createParagraphNode, TextNode } from 'lexical';
import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon, BoldIcon, CodeIcon, ItalicIcon, LinkIcon, ListIcon, SaveIcon, UnderlineIcon } from 'lucide-react';
import { $isRangeSelection, FORMAT_TEXT_COMMAND, UNDO_COMMAND, REDO_COMMAND, FORMAT_ELEMENT_COMMAND } from 'lexical';
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, REMOVE_LIST_COMMAND, $isListNode } from '@lexical/list';
import { $createHeadingNode, $createQuoteNode, $isHeadingNode } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import { $isLinkNode } from '@lexical/link';

const editorConfig = {
     namespace: 'BoardNotesEditor',
     theme: {
          root: 'border-none focus:outline-none text-fg',
          link: 'text-accent-text hover:text-accent-text underline cursor-pointer',
          text: {
               bold: 'font-bold',
               italic: 'italic',
               underline: 'underline',
               strikethrough: 'line-through',
               code: 'bg-bg-active px-1 py-0.5 rounded font-mono text-sm',
          },
          paragraph: 'mb-2',
          heading: {
               h1: 'text-3xl font-bold mb-4 mt-6',
               h2: 'text-2xl font-bold mb-3 mt-5',
               h3: 'text-xl font-bold mb-2 mt-4',
          },
          list: {
               ul: 'list-disc ml-6 mb-2',
               ol: 'list-decimal ml-6 mb-2',
               listitem: 'mb-1',
               nested: {
                    listitem: 'list-none',
               },
          },
          quote: 'border-l-4 border-border-control pl-4 italic my-4 text-fg-muted',
          code: 'bg-bg-raised p-4 rounded-lg font-mono text-sm mb-4 block overflow-x-auto',
     },
     onError: (error: Error) => {
          console.error('Lexical Error:', error);
     },
     nodes: [HeadingNode, ListNode, ListItemNode, QuoteNode, CodeNode, CodeHighlightNode, LinkNode],
};

interface ToolbarPluginProps {
     onSave: () => void;
     isSaving: boolean;
}

function ToolbarPlugin({ onSave, isSaving }: ToolbarPluginProps) {
     const { t } = useTranslation();
     const [editor] = useLexicalComposerContext();
     const [isBold, setIsBold] = useState(false);
     const [isItalic, setIsItalic] = useState(false);
     const [isUnderline, setIsUnderline] = useState(false);
     const [isStrikethrough, setIsStrikethrough] = useState(false);
     const [isCode, setIsCode] = useState(false);
     const [blockType, setBlockType] = useState('paragraph');
     const [fontSize, setFontSize] = useState('16px');
     const [isLink, setIsLink] = useState(false);
     const [showLinkInput, setShowLinkInput] = useState(false);
     const [linkUrl, setLinkUrl] = useState('');

     useEffect(() => {
          return editor.registerUpdateListener(({ editorState }) => {
               editorState.read(() => {
                    const selection = $getSelection();
                    if ($isRangeSelection(selection)) {
                         setIsBold(selection.hasFormat('bold'));
                         setIsItalic(selection.hasFormat('italic'));
                         setIsUnderline(selection.hasFormat('underline'));
                         setIsStrikethrough(selection.hasFormat('strikethrough'));
                         setIsCode(selection.hasFormat('code'));

                         // Check if selection is in a link
                         const node = selection.anchor.getNode();
                         const parent = node.getParent();
                         setIsLink($isLinkNode(parent) || $isLinkNode(node));

                         const anchorNode = selection.anchor.getNode();
                         const element = anchorNode.getKey() === 'root' ? anchorNode : anchorNode.getTopLevelElementOrThrow();

                         const elementKey = element.getKey();
                         const elementDOM = editor.getElementByKey(elementKey);

                         if (elementDOM !== null) {
                              if ($isListNode(element)) {
                                   const parentList = element;
                                   const type = parentList.getListType();
                                   setBlockType(type);
                              } else {
                                   const type = $isHeadingNode(element) ? element.getTag() : element.getType();
                                   setBlockType(type);
                              }
                         }
                    }
               });
          });
     }, [editor]);

     const formatText = (format: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code') => {
          editor.dispatchCommand(FORMAT_TEXT_COMMAND, format);
     };

     const formatParagraph = () => {
          editor.update(() => {
               const selection = $getSelection();
               if ($isRangeSelection(selection)) {
                    $setBlocksType(selection, () => $createParagraphNode());
               }
          });
     };

     const formatHeading = (headingSize: 'h1' | 'h2' | 'h3') => {
          editor.update(() => {
               const selection = $getSelection();
               if ($isRangeSelection(selection)) {
                    $setBlocksType(selection, () => $createHeadingNode(headingSize));
               }
          });
     };

     const formatQuote = () => {
          editor.update(() => {
               const selection = $getSelection();
               if ($isRangeSelection(selection)) {
                    $setBlocksType(selection, () => $createQuoteNode());
               }
          });
     };

     const formatBulletList = () => {
          if (blockType !== 'bullet') {
               editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
          } else {
               editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
          }
     };

     const formatNumberedList = () => {
          if (blockType !== 'number') {
               editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
          } else {
               editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
          }
     };

     const formatAlign = (alignment: 'left' | 'center' | 'right') => {
          editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, alignment);
     };

     const handleFontSizeChange = (newSize: string) => {
          setFontSize(newSize);
          editor.update(() => {
               const selection = $getSelection();
               if ($isRangeSelection(selection)) {
                    const nodes = selection.getNodes();
                    nodes.forEach((node) => {
                         if (node instanceof TextNode) {
                              // Get the parent element to apply style
                              const parentElement = node.getParent();
                              if (parentElement) {
                                   const key = node.getKey();
                                   const domElement = editor.getElementByKey(key);
                                   if (domElement && domElement instanceof HTMLElement) {
                                        // Apply font size directly to DOM element
                                        domElement.style.fontSize = newSize;
                                   }
                              }
                         }
                    });
               }
          });
     };

     const insertLink = () => {
          if (!isLink) {
               setShowLinkInput(true);
          } else {
               editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
          }
     };

     const confirmLink = () => {
          if (linkUrl.trim()) {
               editor.dispatchCommand(TOGGLE_LINK_COMMAND, linkUrl);
               setLinkUrl('');
               setShowLinkInput(false);
          }
     };

     return (
          <div className="border-b border-border bg-bg-raised/50">
               {/* First row - Text formatting */}
               <div className="flex items-center gap-1 p-2 flex-wrap border-b border-border/50">
                    {/* Block type dropdown */}
                    <select
                         value={blockType}
                         onChange={(e) => {
                              const value = e.target.value;
                              if (value === 'paragraph') formatParagraph();
                              else if (value === 'h1' || value === 'h2' || value === 'h3') formatHeading(value);
                              else if (value === 'quote') formatQuote();
                         }}
                         className="px-3 py-1.5 bg-bg-active text-fg text-sm rounded hover:bg-bg-hover transition focus:outline-none focus:ring-2 focus:ring-accent"
                    >
                         <option value="paragraph">{t('board.normal')}</option>
                         <option value="h1">{t('board.heading1')}</option>
                         <option value="h2">{t('board.heading2')}</option>
                         <option value="h3">{t('board.heading3')}</option>
                         <option value="quote">{t('board.quote')}</option>
                    </select>

                    {/* Font size selector */}
                    <select
                         value={fontSize}
                         onChange={(e) => handleFontSizeChange(e.target.value)}
                         className="px-3 py-1.5 bg-bg-active text-fg text-sm rounded hover:bg-bg-hover transition focus:outline-none focus:ring-2 focus:ring-accent"
                         title={t('board.fontSize')}
                    >
                         <option value="12px">12px</option>
                         <option value="14px">14px</option>
                         <option value="16px">16px</option>
                         <option value="18px">18px</option>
                         <option value="20px">20px</option>
                         <option value="24px">24px</option>
                         <option value="28px">28px</option>
                         <option value="32px">32px</option>
                         <option value="36px">36px</option>
                         <option value="48px">48px</option>
                    </select>

                    <div className="w-px h-6 bg-bg-active mx-1" />

                    {/* Text formatting */}
                    <button
                         onClick={() => formatText('bold')}
                         className={`p-2 rounded hover:bg-bg-hover transition ${isBold ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Bold (Ctrl+B)"
                    >
                         <BoldIcon className="w-4 h-4" />
                    </button>
                    <button
                         onClick={() => formatText('italic')}
                         className={`p-2 rounded hover:bg-bg-hover transition ${isItalic ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Italic (Ctrl+I)"
                    >
                         <ItalicIcon className="w-4 h-4" />
                    </button>
                    <button
                         onClick={() => formatText('underline')}
                         className={`p-2 rounded hover:bg-bg-hover transition ${isUnderline ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Underline (Ctrl+U)"
                    >
                         <UnderlineIcon className="w-4 h-4" />
                    </button>
                    <button
                         onClick={() => formatText('strikethrough')}
                         className={`p-2 rounded hover:bg-bg-hover transition ${isStrikethrough ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Strikethrough"
                    >
                         <span className="text-lg font-bold">S</span>
                    </button>
                    <button onClick={() => formatText('code')} className={`p-2 rounded hover:bg-bg-hover transition ${isCode ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`} title="Code">
                         <CodeIcon className="w-4 h-4" />
                    </button>

                    <div className="w-px h-6 bg-bg-active mx-1" />

                    {/* Link */}
                    <button
                         onClick={insertLink}
                         className={`p-2 rounded hover:bg-bg-hover transition ${isLink ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title={isLink ? 'Remove Link' : 'Insert Link'}
                    >
                         <LinkIcon className="w-4 h-4" />
                    </button>

                    <div className="w-px h-6 bg-bg-active mx-1" />

                    {/* Lists */}
                    <button
                         onClick={formatBulletList}
                         className={`p-2 rounded hover:bg-bg-hover transition ${blockType === 'bullet' ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Bullet List"
                    >
                         <ListIcon className="w-4 h-4" />
                    </button>
                    <button
                         onClick={formatNumberedList}
                         className={`p-2 rounded hover:bg-bg-hover transition ${blockType === 'number' ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Numbered List"
                    >
                         <span className="text-sm font-bold">1.</span>
                    </button>

                    <div className="w-px h-6 bg-bg-active mx-1" />

                    {/* Alignment */}
                    <button onClick={() => formatAlign('left')} className="p-2 rounded hover:bg-bg-hover transition text-fg-muted" title="Align Left">
                         <AlignLeftIcon className="w-4 h-4" />
                    </button>
                    <button onClick={() => formatAlign('center')} className="p-2 rounded hover:bg-bg-hover transition text-fg-muted" title="Align Center">
                         <AlignCenterIcon className="w-4 h-4" />
                    </button>
                    <button onClick={() => formatAlign('right')} className="p-2 rounded hover:bg-bg-hover transition text-fg-muted" title="Align Right">
                         <AlignRightIcon className="w-4 h-4" />
                    </button>

                    <div className="w-px h-6 bg-bg-active mx-1" />

                    {/* Undo/Redo */}
                    <button onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)} className="p-2 rounded hover:bg-bg-hover transition text-fg-muted" title="Undo (Ctrl+Z)">
                         ↶
                    </button>
                    <button onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)} className="p-2 rounded hover:bg-bg-hover transition text-fg-muted" title="Redo (Ctrl+Y)">
                         ↷
                    </button>

                    <div className="flex-1" />

                    {/* Save button */}
                    <button
                         onClick={onSave}
                         disabled={isSaving}
                         className="flex items-center gap-2 px-4 py-1.5 bg-accent hover:bg-accent-hover disabled:bg-bg-active disabled:cursor-not-allowed text-accent-fg rounded transition text-sm font-medium"
                    >
                         <SaveIcon className="w-4 h-4" />
                         {isSaving ? t('common.saving') : t('common.save')}
                    </button>
               </div>

               {/* Link input row */}
               {showLinkInput && (
                    <div className="flex items-center gap-2 p-2 bg-bg-active/50">
                         <input
                              type="url"
                              value={linkUrl}
                              onChange={(e) => setLinkUrl(e.target.value)}
                              onKeyDown={(e) => {
                                   if (e.key === 'Enter') {
                                        confirmLink();
                                   } else if (e.key === 'Escape') {
                                        setShowLinkInput(false);
                                        setLinkUrl('');
                                   }
                              }}
                              placeholder="https://example.com"
                              className="flex-1 px-3 py-1.5 bg-bg-active text-fg text-sm rounded focus:outline-none focus:ring-2 focus:ring-accent"
                              autoFocus
                         />
                         <button onClick={confirmLink} className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg text-sm rounded transition">
                              OK
                         </button>
                         <button
                              onClick={() => {
                                   setShowLinkInput(false);
                                   setLinkUrl('');
                              }}
                              className="px-3 py-1.5 bg-bg-active hover:bg-border-control text-fg text-sm rounded transition"
                         >
                              {t('common.cancel')}
                         </button>
                    </div>
               )}
          </div>
     );
}

interface LoadContentPluginProps {
     initialContent: string | null;
}

function LoadContentPlugin({ initialContent }: LoadContentPluginProps) {
     const [editor] = useLexicalComposerContext();
     const [isFirstRender, setIsFirstRender] = useState(true);

     useEffect(() => {
          if (!isFirstRender || !initialContent) return;

          editor.update(() => {
               const parser = new DOMParser();
               const dom = parser.parseFromString(initialContent, 'text/html');
               const nodes = $generateNodesFromDOM(editor, dom);

               const root = $getRoot();
               root.clear();
               root.select();
               $insertNodes(nodes);
          });

          setIsFirstRender(false);
     }, [editor, initialContent, isFirstRender]);

     return null;
}

interface BoardNotesEditorProps {
     initialContent: string | null;
     onSave: (content: string) => void;
     isSaving: boolean;
}

export default function BoardNotesEditor({ initialContent, onSave, isSaving }: BoardNotesEditorProps) {
     const { t } = useTranslation();
     const [editorContent, setEditorContent] = useState<string>('');

     const handleEditorChange = useCallback((editorState: EditorState, editor: LexicalEditor) => {
          editorState.read(() => {
               const htmlContent = $generateHtmlFromNodes(editor);
               setEditorContent(htmlContent);
          });
     }, []);

     const handleSave = useCallback(() => {
          onSave(editorContent);
     }, [editorContent, onSave]);

     return (
          <div className="w-full h-full flex flex-col bg-bg-raised rounded-lg overflow-hidden border border-border">
               <LexicalComposer initialConfig={editorConfig}>
                    <ToolbarPlugin onSave={handleSave} isSaving={isSaving} />
                    <div className="flex-1 overflow-y-auto relative bg-bg-app/50">
                         <RichTextPlugin
                              contentEditable={<ContentEditable className="outline-none p-4 min-h-full" style={{ caretColor: '#33c4a8' }} />}
                              placeholder={<div className="absolute top-4 left-4 text-fg-subtle pointer-events-none">{t('board.notesPlaceholder')}</div>}
                              ErrorBoundary={LexicalErrorBoundary}
                         />
                         <OnChangePlugin onChange={handleEditorChange} />
                         <HistoryPlugin />
                         <ListPlugin />
                         <LinkPlugin />
                         <LoadContentPlugin initialContent={initialContent} />
                    </div>
               </LexicalComposer>
          </div>
     );
}
