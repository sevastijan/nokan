import { useEffect, useState } from 'react';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getSelection, $isRangeSelection, $createParagraphNode, FORMAT_TEXT_COMMAND, UNDO_COMMAND, REDO_COMMAND } from 'lexical';
import { $isListNode, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, REMOVE_LIST_COMMAND } from '@lexical/list';
import { $createHeadingNode, $createQuoteNode, $isHeadingNode } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import { $isLinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link';
import { BoldIcon, CodeIcon, ImageIcon, ItalicIcon, LinkIcon, ListIcon, UnderlineIcon } from 'lucide-react';
import { toast } from 'sonner';
import { uploadImage, insertImageIntoEditor } from '../utils/imageUpload';

interface ToolbarPluginProps {
     taskId?: string;
     uploading: boolean;
     onUploadStart: () => void;
     onUploadEnd: () => void;
}

export function ToolbarPlugin({ taskId, uploading, onUploadStart, onUploadEnd }: ToolbarPluginProps) {
     const [editor] = useLexicalComposerContext();
     const [isBold, setIsBold] = useState(false);
     const [isItalic, setIsItalic] = useState(false);
     const [isUnderline, setIsUnderline] = useState(false);
     const [isCode, setIsCode] = useState(false);
     const [blockType, setBlockType] = useState('paragraph');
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
                         setIsCode(selection.hasFormat('code'));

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

     const formatText = (format: 'bold' | 'italic' | 'underline' | 'code') => {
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

     const insertLink = () => {
          if (!isLink) {
               setShowLinkInput(true);
          } else {
               editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
          }
     };

     const confirmLink = () => {
          if (linkUrl.trim()) {
               let url = linkUrl.trim();
               if (!url.match(/^https?:\/\//i)) {
                    url = 'https://' + url;
               }
               editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
               setLinkUrl('');
               setShowLinkInput(false);
          }
     };

     const handleImageUpload = async (file: File) => {
          onUploadStart();

          try {
               const result = await uploadImage(file, taskId);

               if (!result.success) {
                    toast.error(result.error || 'Nie udało się dodać obrazu');
                    return;
               }

               if (result.imageUrl) {
                    insertImageIntoEditor(editor, result.imageUrl, file.name);
                    toast.success('Obraz dodany');
               }
          } catch (error) {
               console.error('Błąd uploadu obrazu:', error);
               toast.error('Nie udało się dodać obrazu');
          } finally {
               onUploadEnd();
          }
     };

     const triggerImageUpload = () => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.onchange = (e) => {
               const file = (e.target as HTMLInputElement).files?.[0];
               if (file) handleImageUpload(file);
          };
          input.click();
     };

     return (
          <div className="bg-bg-raised/60 rounded-t-lg">
               <div className="flex items-center gap-1 p-2 flex-wrap">
                    <select
                         value={blockType}
                         onChange={(e) => {
                              const value = e.target.value;
                              if (value === 'paragraph') formatParagraph();
                              else if (value === 'h1' || value === 'h2' || value === 'h3') formatHeading(value as 'h1' | 'h2' | 'h3');
                              else if (value === 'quote') formatQuote();
                         }}
                         className="h-8 cursor-pointer rounded-md bg-transparent px-2 text-small text-fg-muted hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                    >
                         <option value="paragraph">Tekst</option>
                         <option value="h1">Nagłówek 1</option>
                         <option value="h2">Nagłówek 2</option>
                         <option value="h3">Nagłówek 3</option>
                         <option value="quote">Cytat</option>
                    </select>

                    <div className="w-px h-5 bg-bg-active mx-1" />

                    <button onClick={() => formatText('bold')} className={`p-1.5 rounded hover:bg-bg-hover transition ${isBold ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`} title="Bold">
                         <BoldIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                         onClick={() => formatText('italic')}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${isItalic ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Italic"
                    >
                         <ItalicIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                         onClick={() => formatText('underline')}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${isUnderline ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Underline"
                    >
                         <UnderlineIcon className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => formatText('code')} className={`p-1.5 rounded hover:bg-bg-hover transition ${isCode ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`} title="Code">
                         <CodeIcon className="w-3.5 h-3.5" />
                    </button>

                    <div className="w-px h-5 bg-bg-active mx-1" />

                    <button
                         onClick={insertLink}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${isLink ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title={isLink ? 'Remove Link' : 'Insert Link'}
                    >
                         <LinkIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                         onClick={triggerImageUpload}
                         disabled={uploading}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${uploading ? 'opacity-50 cursor-not-allowed' : ''} text-fg-muted`}
                         title="Insert Image"
                    >
                         <ImageIcon className="w-3.5 h-3.5" />
                    </button>

                    <div className="w-px h-5 bg-bg-active mx-1" />

                    <button
                         onClick={formatBulletList}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${blockType === 'bullet' ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Bullet List"
                    >
                         <ListIcon className="w-3.5 h-3.5" />
                    </button>
                    <button
                         onClick={formatNumberedList}
                         className={`p-1.5 rounded hover:bg-bg-hover transition ${blockType === 'number' ? 'bg-bg-active text-accent-text' : 'text-fg-muted'}`}
                         title="Numbered List"
                    >
                         <span className="text-xs font-bold">1.</span>
                    </button>

                    <div className="w-px h-5 bg-bg-active mx-1" />

                    <button onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)} className="p-1.5 rounded hover:bg-bg-hover transition text-fg-muted text-sm" title="Undo">
                         ↶
                    </button>
                    <button onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)} className="p-1.5 rounded hover:bg-bg-hover transition text-fg-muted text-sm" title="Redo">
                         ↷
                    </button>
               </div>

               {showLinkInput && (
                    <div className="flex items-center gap-2 p-2 bg-bg-active/50 border-t border-border">
                         <input
                              type="text"
                              value={linkUrl}
                              onChange={(e) => setLinkUrl(e.target.value)}
                              onKeyDown={(e) => {
                                   if (e.key === 'Enter') {
                                        e.preventDefault();
                                        confirmLink();
                                   } else if (e.key === 'Escape') {
                                        setShowLinkInput(false);
                                        setLinkUrl('');
                                   }
                              }}
                              placeholder="example.com lub https://example.com"
                              className="flex-1 px-2 py-1 bg-bg-active text-fg text-xs rounded focus:outline-none focus:ring-2 focus:ring-accent"
                              autoFocus
                         />
                         <button onClick={confirmLink} className="px-2 py-1 bg-fg hover:opacity-90 text-bg-surface text-xs rounded transition">
                              OK
                         </button>
                         <button
                              onClick={() => {
                                   setShowLinkInput(false);
                                   setLinkUrl('');
                              }}
                              className="px-2 py-1 bg-bg-active hover:bg-border-control text-fg text-xs rounded transition"
                         >
                              Anuluj
                         </button>
                    </div>
               )}
          </div>
     );
}
