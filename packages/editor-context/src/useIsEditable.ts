import type {Editor} from '@tiptap/core';
import {useEditorState} from '@tiptap/react';

export function useIsEditable(editor: Editor): boolean {
  return useEditorState({editor, selector: ({editor}) => editor.isEditable});
}
