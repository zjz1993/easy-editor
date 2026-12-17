import {createRef} from 'react';
import {act, cleanup, fireEvent, render} from '@testing-library/react';
import type {Editor as TiptapEditor} from '@tiptap/core';
import type {TTextoryEditorProps} from '@textory/context';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import Editor, {type EditorRef} from './root';

// 保留真实的 Tiptap、标题输入框和对外 ref，隔离与保存无关的工具栏和浮层。
vi.mock('@textory/editor-toolbar', () => ({EditorToolbar: () => null}));
vi.mock('@textory/extension-export', () => ({exportWORD: vi.fn()}));
vi.mock('./layers', () => ({
  EditorStage: () => null,
  BubbleLayer: () => null,
  CharacterCountLayer: () => null,
  DragHandleLayer: () => null,
  FilePreviewLayer: () => null,
  SearchLayer: () => null,
  TextBubbleLayer: () => null,
}));
vi.mock('./hooks/useEditorExtensions', async () => {
  const {default: StarterKit} = await import('@tiptap/starter-kit');
  const {DocMetaExtension} = await import('./extension/DocMeta');
  return {
    useEditorExtensions: (props: TTextoryEditorProps) => ({
      extensions: [StarterKit, DocMetaExtension.configure({title: props.title ?? ''})],
    }),
  };
});

function paragraph(text: string) {
  return {
    type: 'doc',
    content: [{type: 'paragraph', content: [{type: 'text', text}]}],
  };
}

function mountDocument(props: TTextoryEditorProps = {}) {
  const ref = createRef<EditorRef>();
  const onChange = vi.fn();
  const onTitleChange = vi.fn();
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const initial = {
    title: '初稿',
    content: '<p>原文</p>',
    titleProps: {showTitle: true, canEditTitle: true, onTitleChange},
    onChange,
    onEditorReady: ready,
    ...props,
  };
  const view = render(<Editor ref={ref} {...initial} />);
  const editor = ready.mock.calls[0][0];
  return {
    ...view,
    editor,
    onChange,
    onTitleChange,
    read: () => ref.current!.getData(),
    update: (next: TTextoryEditorProps) => view.rerender(<Editor ref={ref} {...initial} {...next} />),
    write: (text: string) => act(() => {
      editor.commands.setContent(paragraph(text));
    }),
  };
}

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms); });
}

describe('保存与回显', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it.each(['<p>原文</p>', paragraph('原文')])('直接保存已加载的正文 %#', (content) => {
    const {read, onChange} = mountDocument({content});
    expect(read()).toEqual({
      title: '初稿',
      content: {html: '<p>原文</p>', json: paragraph('原文')},
    });
    advance(350);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('首次读取使用转换后实际显示的 JSON，静默替换后不会读到旧文档', () => {
    const {editor, read, onChange} = mountDocument({
      content: paragraph('旧格式'),
      transformContent: () => paragraph('已转换'),
    });
    expect(read().content).toEqual({html: '<p>已转换</p>', json: paragraph('已转换')});
    act(() => {
      editor.commands.setContent('<p>静默回显</p>', {emitUpdate: false});
    });
    expect(read().content).toEqual({html: '<p>静默回显</p>', json: paragraph('静默回显')});
    advance(350);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('未提供正文回调也能读取初始空文档和最新输入', () => {
    const {read, write} = mountDocument({content: '', onChange: undefined});
    expect(read().content).toEqual({
      html: '<p></p>',
      json: {type: 'doc', content: [{type: 'paragraph'}]},
    });
    write('刚输入');
    expect(read().content.json).toEqual(paragraph('刚输入'));
  });

  it('只修改或清空标题，保留原文且只通知标题回调', () => {
    const {read, getByRole, onChange, onTitleChange} = mountDocument();
    const title = getByRole('textbox');
    fireEvent.change(title, {target: {value: '改稿'}});
    expect(onTitleChange).toHaveBeenCalledWith('改稿');
    expect(read()).toMatchObject({title: '改稿', content: {json: paragraph('原文')}});
    fireEvent.change(title, {target: {value: ''}});
    expect(read().title).toBe('');
    advance(350);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('连续修改只在最后一次输入停顿 300ms 后通知，正文和标题匹配', () => {
    const {write, onChange, read} = mountDocument();
    write('第一版');
    advance(200);
    write('第二版');
    advance(299);
    expect(onChange).not.toHaveBeenCalled();
    advance(1);
    const expected = {html: '<p>第二版</p>', json: paragraph('第二版')};
    expect(onChange).toHaveBeenCalledWith(expected, '初稿');
    expect(read().content).toEqual(expected);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('输入后立即保存并再次读取，只通知一次，保存的 JSON 可以重新打开', () => {
    const {write, read, onChange, unmount} = mountDocument();
    write('已修改');
    const saved = read();
    expect(saved.content.json).toEqual(paragraph('已修改'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(read()).toEqual(saved);
    unmount();
    advance(350);
    expect(onChange).toHaveBeenCalledTimes(1);
    const reopened = mountDocument({content: saved.content.json, title: saved.title});
    expect(reopened.read()).toEqual(saved);
  });

  it.each(['失焦', '卸载'])('%s 时立即通知最后一次输入，定时器不会重复通知', (event) => {
    const {editor, write, onChange, unmount} = mountDocument();
    write('最终稿');
    if (event === '失焦') {
      act(() => { editor.view.dom.dispatchEvent(new FocusEvent('blur')); });
    } else {
      unmount();
    }
    expect(onChange).toHaveBeenCalledWith({html: '<p>最终稿</p>', json: paragraph('最终稿')}, '初稿');
    advance(350);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('外部切换正文和标题后，读取当前文档', () => {
    const {read, update} = mountDocument();
    read();
    update({title: '新文档', content: paragraph('新内容')});
    expect(read()).toEqual({title: '新文档', content: {html: '<p>新内容</p>', json: paragraph('新内容')}});
  });

  it('等待通知期间替换回调，只有最新的回调接收正文', () => {
    const {write, update, onChange} = mountDocument();
    const next = vi.fn();
    write('正文');
    update({onChange: next});
    advance(300);
    expect(onChange).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].json).toEqual(paragraph('正文'));
  });
});
