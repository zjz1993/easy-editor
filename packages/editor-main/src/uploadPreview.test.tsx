import {createRef} from 'react';
import {act, cleanup, fireEvent, render, waitFor} from '@testing-library/react';
import type {Editor as TiptapEditor} from '@tiptap/react';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {uploadPluginKey} from '@textory/extension-upload';
import {mediaUpload} from '../../editor-toolbar/src/utils/mediaUpload';
import Editor, {type EditorRef} from './root';

const preview = 'blob:local-preview';
beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue(preview);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mount(kind: 'image' | 'file' | 'video') {
  const ref = createRef<EditorRef>();
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const onChange = vi.fn();
  const ui = render(<Editor ref={ref} onEditorReady={ready} onChange={onChange} autoFocus={false} />);
  const editor = ready.mock.calls[0][0];
  const upload = mediaUpload(editor, kind);
  const file = new File(['a'], 'item.pdf');
  act(() => { upload.onStart(file); });
  const read = () => ref.current!.getData().content;
  const state = () => uploadPluginKey.getState(editor.state)!;
  return {ui, editor, upload, file, read, state, onChange};
}

it.each(['image', 'video', 'file'] as const)('单人模式 %s 只在本地预览，保存最终地址', async kind => {
  const {ui, upload, file, read, state, onChange} = mount(kind);
  act(() => { upload.onProgress({percent: 44}, file); });
  await waitFor(() => expect(ui.container.textContent).toContain('44%'));
  if (kind !== 'file') expect(ui.container.querySelector('[src="blob:local-preview"]')).toBeTruthy();
  expect(Object.values(state().progressMap)).toEqual([44]);
  const pending = read();
  expect(JSON.stringify(pending)).not.toContain('blob:');
  expect(JSON.stringify(pending.json)).toContain('"src":null');
  expect(JSON.stringify(onChange.mock.calls)).not.toContain('blob:');
  act(() => { upload.onSuccess({data: '/done'}, file); });
  expect(read().html).toContain('/done');
  expect(state().previewMap).toEqual({});
  if (kind !== 'file') {
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(preview);
    const media = await waitFor(() => {
      const element = ui.container.querySelector('[src="/done"]');
      if (!element) throw new Error('Missing uploaded media');
      return element;
    });
    const before = read();
    fireEvent.error(media);
    expect(read()).toEqual(before);
    expect(ui.container.querySelector('[src="/done"]')).toBeNull();
  }
});

it('删除占位释放预览，迟到的进度与完成不能恢复节点', () => {
  const {editor, file, upload, state} = mount('image');
  act(() => { editor.commands.clearContent(); });
  const before = editor.getJSON();
  act(() => {
    upload.onProgress({percent: 70}, file);
    upload.onSuccess({data: '/late'}, file);
  });
  expect(editor.getJSON()).toEqual(before);
  expect(state().progressMap).toEqual({});
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
});

it('失败和销毁都释放本地预览', () => {
  const {editor, file, upload, read} = mount('video');
  act(() => { upload.onError(new Error('failed'), {}, file); });
  expect(JSON.stringify(read().json)).toContain('"isError":true');
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  act(() => { upload.onStart(new File([], 'second.mp4')); });
  act(() => { editor.destroy(); });
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});
