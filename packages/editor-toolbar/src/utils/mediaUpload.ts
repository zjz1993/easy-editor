import type {Editor} from '@tiptap/core';
import {v4 as uuid} from 'uuid';
import {
  removeUploadProgress, startUpload, updateUploadProgress, uploadPluginKey,
} from '@textory/extension-upload';

type MediaKind = 'image' | 'video' | 'file';

// rc-upload passes the original File even if the toolbar renders again.
const requests = new WeakMap<File, string>();

export function mediaUpload(
  editor: Editor,
  kind: MediaKind,
  onStart?: () => void,
  onEnd?: () => void,
) {
  function currentKey(file: File) {
    const key = requests.get(file);
    if (!key || editor.isDestroyed) return;
    const state = uploadPluginKey.getState(editor.state);
    return state && Object.prototype.hasOwnProperty.call(state.previewMap, key) ? key : undefined;
  }

  function finish(file: File, src?: string) {
    const key = currentKey(file);
    requests.delete(file);
    if (!key) return;
    if (editor.isEditable) {
      const attrs = src ? {src, isError: false} : {isError: true};
      const chain = editor.chain().setMeta('addToHistory', false);
      if (kind === 'image') chain.updateImageByUploadKey(key, attrs).run();
      if (kind === 'video') chain.updateVideoByUploadKey(key, attrs).run();
      if (kind === 'file') chain.updateFileByUploadKey(key, attrs).run();
    }
    removeUploadProgress(editor, key);
    if (src) onEnd?.();
  }

  return {
    onStart(file: File) {
      if (editor.isDestroyed || !editor.isEditable) return;
      const uploadKey = uuid();
      const metadata = {uploadKey, name: file.name, size: file.size};
      const chain = editor.chain().focus();
      // Do not await image decoding. A synchronous upload may complete immediately.
      if (kind === 'image') chain.setImage({uploadKey}).run();
      if (kind === 'video') chain.setVideo(metadata).run();
      if (kind === 'file') {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
        chain.setFile({...metadata, ext}).run();
      }
      requests.set(file, uploadKey);
      startUpload(editor, uploadKey, kind === 'file' ? undefined : file);
      onStart?.();
    },
    onProgress(event: {percent?: number}, file: File) {
      const key = currentKey(file);
      if (key) updateUploadProgress(editor, key, event.percent ?? 0);
    },
    onSuccess(response: {data: string}, file: File) {
      finish(file, response.data);
    },
    onError(_error: Error, _response: unknown, file: File) {
      finish(file);
    },
  };
}
