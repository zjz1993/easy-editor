import {createRef} from 'react';
import {act, cleanup, fireEvent, render, waitFor} from '@testing-library/react';
import {Extension} from '@tiptap/core';
import type {Editor as TiptapEditor} from '@tiptap/react';
import {afterEach, expect, it, vi} from 'vitest';
import Editor, {type EditorRef} from './root';

const importWORD = vi.hoisted(() => vi.fn());
vi.mock('@textory/extension-import-word', () => ({importWORD}));
const collaboration = Extension.create({name: 'collaboration'});
const features = {fileUpload: false, videoUpload: false};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  importWORD.mockClear();
});

it.each([true, false])('隔离协同历史、内容回填、媒体 schema 和导入模式 %s', async collaborative => {
  const ref = createRef<EditorRef>();
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const extensions = collaborative ? [collaboration] : [];
  const props = {ref, features, extensions, onEditorReady: ready, autoFocus: false};
  const ui = render(<Editor {...props} content="<p>old</p>" />);
  const editor = ready.mock.calls[0][0];
  const names = editor.extensionManager.extensions.map(e => e.name);
  expect(names.includes('undoRedo')).toBe(!collaborative);
  for (const name of ['file', 'video']) expect(Boolean(editor.schema.nodes[name])).toBe(collaborative);
  ui.rerender(<Editor {...props} content="<p>new</p>" />);
  expect(editor.getText()).toBe(collaborative ? '' : 'new');
  await ref.current!.import(new File([], 'test.docx'));
  expect(importWORD).toHaveBeenCalledWith(expect.objectContaining({mode: collaborative ? 'insert' : 'replace'}));
});

it('保留内置扩展，忽略运行时替换', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const extras = [Extension.create({name: 'paragraph'}), Extension.create({name: 'probe'})];
  const ui = render(<Editor onEditorReady={ready} extensions={extras} />);
  const editor = ready.mock.calls[0][0];
  expect(editor.extensionManager.extensions.filter(e => e.name === 'paragraph')).toHaveLength(1);
  expect(editor.schema.nodes.paragraph).toBeDefined();
  expect(warn.mock.calls.flat().join(' ')).toContain('paragraph');
  warn.mockClear();
  ui.rerender(<Editor onEditorReady={ready} extensions={[collaboration]} />);
  expect(warn).toHaveBeenCalled();
  expect(editor.extensionManager.extensions.some(e => e.name === 'probe')).toBe(true);
  expect(editor.extensionManager.extensions.some(e => e.name === 'collaboration')).toBe(false);
});

it.each([true, false])('切换权限时更新工具栏、附件和节点能力 %s', async collaborative => {
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const extensions = collaborative ? [collaboration] : [];
  const props = {onEditorReady: ready, extensions, autoFocus: false};
  const ui = render(<Editor {...props} editable={false} />);
  const editor = ready.mock.calls[0][0];
  act(() => { editor.commands.setFile({name: 'a', src: '/a'}); });
  await waitFor(() => expect(ui.container.querySelector('.textory-file-card__download')).toBeTruthy());
  const toolbar = () => ui.container.querySelector('.textory-toolbar');
  expect(toolbar()).toBeNull();
  ui.rerender(<Editor {...props} editable />);
  expect(toolbar()).toBeTruthy();
  expect(ui.container.querySelector('.textory-file-card__remove')).toBeTruthy();
  for (const kind of ['image', 'file', 'video']) {
    expect(editor.schema.nodes[kind].spec.selectable).toBe(collaborative);
  }
  expect(editor.schema.nodes.image.spec.draggable).toBe(collaborative);
  if (collaborative) {
    act(() => {
      editor.commands.setImage({src: '/image'});
      editor.commands.setVideo({src: '/video'});
    });
    const selected = new Set<string>();
    editor.state.doc.descendants((node, position) => {
      if (!['image', 'file', 'video'].includes(node.type.name)) return;
      act(() => { editor.commands.setNodeSelection(position); });
      const selection = editor.state.selection;
      expect(selection.from).toBe(position);
      expect(selection.to).toBe(position + node.nodeSize);
      selected.add(node.type.name);
    });
    expect(selected.size).toBe(3);
  }
  ui.rerender(<Editor {...props} editable={false} />);
  expect(toolbar()).toBeNull();
  expect(ui.container.querySelector('.textory-file-card__download')).toBeTruthy();
});

it('标题只把实际输入及输入前显示值交给 onTitleInput', () => {
  const onTitleInput = vi.fn();
  const onTitleChange = vi.fn();
  const titleProps = {onTitleInput, onTitleChange};
  const ui = render(<Editor title="A" titleProps={{...titleProps, canEditTitle: false}} />);
  const field = ui.container.querySelector('textarea')!;
  expect(field.disabled).toBe(true);
  ui.rerender(<Editor title="A" titleProps={titleProps} />);
  expect(field.disabled).toBe(false);
  fireEvent.change(field, {target: {value: 'AB'}});
  fireEvent.change(field, {target: {value: 'ABC'}});
  expect(onTitleInput.mock.calls).toEqual([['AB', 'A'], ['ABC', 'AB']]);
  expect(onTitleChange).toHaveBeenLastCalledWith('ABC');
  ui.rerender(<Editor title="XA" titleProps={titleProps} />);
  expect(field.value).toBe('XA');
  expect(onTitleInput).toHaveBeenCalledTimes(2);
  expect(onTitleChange).toHaveBeenLastCalledWith('XA');
});

it('未配置 onChange 时不自动序列化，显式读取仍返回最新正文', () => {
  const ref = createRef<EditorRef>();
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  render(<Editor ref={ref} onEditorReady={ready} autoFocus={false} />);
  const editor = ready.mock.calls[0][0];
  const html = vi.spyOn(editor, 'getHTML');
  act(() => { editor.commands.insertContent('正文'); });
  const json = vi.spyOn(editor.state.doc, 'toJSON');
  act(() => { editor.emit('blur', {editor, event: new FocusEvent('blur'), transaction: editor.state.tr}); });
  expect(html).not.toHaveBeenCalled();
  expect(json).not.toHaveBeenCalled();
  expect(ref.current!.getData().content.html).toContain('正文');
});

it('权限刷新不会保存正文', () => {
  const onChange = vi.fn();
  const ref = createRef<EditorRef>();
  const ui = render(<Editor ref={ref} onChange={onChange} editable={false} />);
  ui.rerender(<Editor ref={ref} onChange={onChange} editable />);
  ref.current!.getData();
  expect(onChange).not.toHaveBeenCalled();
});
