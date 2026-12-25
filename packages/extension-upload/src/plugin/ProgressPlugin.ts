import {Plugin, PluginKey} from '@tiptap/pm/state';

export interface UploadState {
  progressMap: Record<string, number>;
  /** Only local uploads have entries. Attachments need no object URL. */
  previewMap: Record<string, string | null>;
}

export const uploadPluginKey = new PluginKey<UploadState>('UploadPlugin');
/** @deprecated use uploadPluginKey instead. */
export const attachmentUploadPluginKey = uploadPluginKey;

export const createUploadPlugin = () => UploadProgressPlugin;

function withoutUploads(state: UploadState, keys: string[]): UploadState {
  const progressMap = {...state.progressMap};
  const previewMap = {...state.previewMap};
  for (const key of keys) {
    delete progressMap[key];
    delete previewMap[key];
  }
  return {progressMap, previewMap};
}

export const UploadProgressPlugin = new Plugin<UploadState>({
  key: uploadPluginKey,
  state: {
    init: () => ({progressMap: {}, previewMap: {}}),
    apply(tr, state) {
      const meta = tr.getMeta(uploadPluginKey);
      if (meta?.type === 'start') {
        return {
          progressMap: {...state.progressMap, [meta.id]: 0},
          previewMap: {...state.previewMap, [meta.id]: meta.preview},
        };
      }
      if (meta?.type === 'remove') return withoutUploads(state, [meta.id]);
      if (meta?.type === 'progress') {
        return {...state, progressMap: {...state.progressMap, [meta.id]: meta.progress}};
      }
      // Only inspect the changed document while this client owns placeholders.
      if (!tr.docChanged) return state;
      const missing = new Set(Object.keys(state.previewMap));
      if (!missing.size) return state;
      tr.doc.descendants(node => {
        if (!node.attrs.src && !node.attrs.isError) missing.delete(node.attrs.uploadKey);
        return missing.size > 0;
      });
      return missing.size ? withoutUploads(state, [...missing]) : state;
    },
  },
  view: () => ({
    update(view, previous) {
      const before = uploadPluginKey.getState(previous)?.previewMap;
      const after = uploadPluginKey.getState(view.state)?.previewMap;
      if (!before || before === after) return;
      for (const [key, url] of Object.entries(before)) {
        if (url && url !== after?.[key]) URL.revokeObjectURL(url);
      }
    },
  }),
});
