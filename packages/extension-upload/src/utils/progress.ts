import type {Editor} from '@tiptap/core';
import {uploadPluginKey} from '../plugin/ProgressPlugin.ts';

export const updateUploadProgress = (
  editor: Editor,
  id: string,
  progress: number,
) => {
  const tr = editor.state.tr;

  tr.setMeta(uploadPluginKey, {
    type: 'progress',

    id,

    progress,
  });

  editor.view.dispatch(tr);
};

export const removeUploadProgress = (editor: Editor, id: string) => {
  const tr = editor.state.tr;

  tr.setMeta(uploadPluginKey, {
    type: 'remove',
    id,
  });

  editor.view.dispatch(tr);
};

/** Register a local preview after inserting the placeholder synchronously. */
export function startUpload(editor: Editor, id: string, file?: File) {
  if (editor.isDestroyed || !uploadPluginKey.getState(editor.state)) return;
  const register = (preview: string | null) => {
    editor.view.dispatch(editor.state.tr.setMeta(uploadPluginKey, {type: 'start', id, preview}));
  };
  if (!file || !URL.createObjectURL) return register(null);
  const preview = URL.createObjectURL(file);
  try {
    register(preview);
  } finally {
    // A filtered transaction never reaches the plugin, so it cannot own the URL.
    if (uploadPluginKey.getState(editor.state)?.previewMap[id] !== preview) {
      URL.revokeObjectURL(preview);
    }
  }
}
