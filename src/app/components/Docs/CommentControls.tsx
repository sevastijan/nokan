'use client';

import {
     BlockColorsItem,
     DragHandleMenu,
     FormattingToolbar,
     FormattingToolbarController,
     RemoveBlockItem,
     SideMenu,
     SideMenuController,
     TableColumnHeaderItem,
     TableRowHeaderItem,
     getFormattingToolbarItems,
     useBlockNoteEditor,
     useComponentsContext,
     useDictionary,
     useExtensionState,
} from '@blocknote/react';
import { SideMenuExtension } from '@blocknote/core';
import { MessageSquarePlus } from 'lucide-react';

/** Place on the page a new comment is about. */
export interface CommentAnchor {
     blockId: string;
     /** Selected text, or the block's text when a whole block is commented. */
     quote: string;
     /** Viewport rectangle of the selection or block, to place the comment box. */
     rect: DOMRect | null;
}

/** Longest quote taken from a selection. */
const MAX_QUOTE = 500;

/**
 * Viewport rectangle of a block element.
 *
 * @param blockId - BlockNote block id
 * @param root - Editor root to search in
 * @returns Rectangle or null
 */
function blockRect(blockId: string, root: Element | null | undefined): DOMRect | null {
     const el = root?.querySelector(`[data-node-type="blockContainer"][data-id="${CSS.escape(blockId)}"]`);
     return el ? el.getBoundingClientRect() : null;
}

interface CommentControlsProps {
     onCommentRequest: (anchor: CommentAnchor) => void;
     label: string;
}

/**
 * "Comment" button added to the formatting toolbar (shown on a text selection).
 *
 * @param props - Callback and label
 * @returns Toolbar button
 */
function CommentToolbarButton({ onCommentRequest, label }: CommentControlsProps) {
     const editor = useBlockNoteEditor();
     const Components = useComponentsContext();
     if (!Components) return null;
     return (
          <Components.FormattingToolbar.Button
               mainTooltip={label}
               label={label}
               icon={<MessageSquarePlus size={16} />}
               onClick={() => {
                    const block = editor.getSelection()?.blocks[0] ?? editor.getTextCursorPosition().block;
                    const sel = window.getSelection();
                    const rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
                    const text = editor.getSelectedText().replace(/\s+/g, ' ').trim().slice(0, MAX_QUOTE);
                    onCommentRequest({ blockId: block.id, quote: text, rect });
               }}
          />
     );
}

/**
 * "Comment" item of the block menu (drag handle), for any block: text, image, table.
 *
 * @param props - Callback and label
 * @returns Menu item, nothing while no block is hovered
 */
function CommentBlockItem({ onCommentRequest, label }: CommentControlsProps) {
     const editor = useBlockNoteEditor();
     const Components = useComponentsContext();
     const block = useExtensionState(SideMenuExtension, { editor, selector: (state) => state?.block });
     if (!Components || !block) return null;
     return (
          <Components.Generic.Menu.Item
               className="bn-menu-item"
               onClick={() => {
                    const el = editor.domElement;
                    const text = (el?.querySelector(`[data-node-type="blockContainer"][data-id="${CSS.escape(block.id)}"] .bn-block-content`)?.textContent ?? '').replace(/\s+/g, ' ').trim();
                    onCommentRequest({ blockId: block.id, quote: text.slice(0, MAX_QUOTE), rect: blockRect(block.id, el) });
               }}
          >
               {label}
          </Components.Generic.Menu.Item>
     );
}

/**
 * Editor parts that let people comment on a place in the page: a button in the
 * selection toolbar and an item in every block's menu. Render inside BlockNoteView
 * created with `formattingToolbar={false}` and `sideMenu={false}`.
 *
 * @param props - Callback receiving the anchor, and the label
 * @returns Toolbar and side menu controllers
 */
export function CommentControls({ onCommentRequest, label }: CommentControlsProps) {
     const dict = useDictionary();
     return (
          <>
               <FormattingToolbarController
                    formattingToolbar={() => (
                         <FormattingToolbar>
                              {getFormattingToolbarItems()}
                              <CommentToolbarButton key="comment" onCommentRequest={onCommentRequest} label={label} />
                         </FormattingToolbar>
                    )}
               />
               <SideMenuController
                    sideMenu={(props) => (
                         <SideMenu
                              {...props}
                              dragHandleMenu={() => (
                                   <DragHandleMenu>
                                        <CommentBlockItem onCommentRequest={onCommentRequest} label={label} />
                                        <RemoveBlockItem>{dict.drag_handle.delete_menuitem}</RemoveBlockItem>
                                        <BlockColorsItem>{dict.drag_handle.colors_menuitem}</BlockColorsItem>
                                        <TableRowHeaderItem>{dict.drag_handle.header_row_menuitem}</TableRowHeaderItem>
                                        <TableColumnHeaderItem>{dict.drag_handle.header_column_menuitem}</TableColumnHeaderItem>
                                   </DragHandleMenu>
                              )}
                         />
                    )}
               />
          </>
     );
}
