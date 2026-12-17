import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {Editor, Node} from '@tiptap/core';
import {EditorContent} from '@tiptap/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import CustomLink from './customLink';

vi.mock('@textory/editor-common', () => ({
  IntlComponent: {get: (key: string) => key},
  Tooltip: ({children}) => children,
  Iconfont: ({type, onClick}) => <button onClick={onClick}>{type}</button>,
}));
vi.mock('@textory/editor-toolbar', () => ({
  LinkPanelPopup: ({text, href, onConfirm, onCancel}) => (
    <div>
      <span>{text} {href}</span>
      <button onClick={onCancel}>cancel</button>
      <button onClick={() => onConfirm({text: '新', href: '/new'})}>confirm</button>
    </div>
  ),
}));

let editor: Editor;
let anchor: HTMLAnchorElement;
const advance = async (ms: number) => {
  await act(async () => {await vi.advanceTimersByTimeAsync(ms);});
};

beforeEach(() => {
  vi.useFakeTimers();
  editor = new Editor({
    extensions: [
      Node.create({name: 'doc', content: 'block+'}),
      Node.create({name: 'paragraph', group: 'block', content: 'inline*',
        renderHTML: () => ['p', 0], parseHTML: () => [{tag: 'p'}]}),
      Node.create({name: 'text', group: 'inline'}),
      CustomLink,
    ],
    content: '<p>前<a href="/old">原文</a>后</p>',
  });
  render(<EditorContent editor={editor}/>);
  anchor = editor.view.dom.querySelector('a')!;
});

afterEach(() => {
  cleanup();
  editor.destroy();
  vi.useRealTimers();
});

async function hover() {
  fireEvent.mouseOver(anchor);
  await advance(0);
  fireEvent.mouseEnter(anchor);
  await advance(500);
}

describe('链接浮动工具栏', () => {
  it('修改后精确替换悬停链接并保留相邻正文', async () => {
    await hover();
    fireEvent.click(screen.getByText('icon-edit'));
    expect(screen.getByText('原文 /old')).toBeTruthy();
    fireEvent.click(screen.getByText('confirm'));
    expect(editor.getText()).toBe('前新后');
    expect(editor.view.dom.querySelector('a')?.getAttribute('href')).toBe('/new');
    expect(screen.queryByText('confirm')).toBeNull();
  });

  it('取消编辑后返回工具栏，文档不变', async () => {
    const before = editor.getJSON();
    await hover();
    fireEvent.click(screen.getByText('icon-edit'));
    fireEvent.click(screen.getByText('cancel'));
    expect(screen.getByText('icon-edit')).toBeTruthy();
    expect(editor.getJSON()).toEqual(before);
  });

  it('光标在链接外也能取消悬停链接并保留文字', async () => {
    await hover();
    fireEvent.click(screen.getByText('icon-unlink'));
    expect(editor.view.dom.querySelector('a')).toBeNull();
    expect(editor.getText()).toBe('前原文后');
  });

  it('删除操作只删除对应链接文本', async () => {
    await hover();
    fireEvent.click(screen.getByText('icon-remove'));
    expect(editor.getText()).toBe('前后');
  });

  it('移入工具栏取消关闭，移出后延迟关闭', async () => {
    await hover();
    const toolbar = screen.getByText('icon-edit').parentElement!;
    fireEvent.mouseLeave(anchor);
    fireEvent.mouseEnter(toolbar);
    await advance(600);
    expect(toolbar.isConnected).toBe(true);
    fireEvent.mouseLeave(toolbar);
    await advance(500);
    expect(toolbar.isConnected).toBe(false);
  });

  it('拖选正文立即关闭工具栏，选区未取消时不再弹出', async () => {
    await hover();
    expect(screen.getByText('icon-edit')).toBeTruthy();
    act(() => {editor.commands.setTextSelection({from: 1, to: 3});});
    expect(screen.queryByText('icon-edit')).toBeNull();
    await hover();
    expect(screen.queryByText('icon-edit')).toBeNull();
  });

  it('只读时不弹出', async () => {
    editor.setEditable(false);
    await hover();
    expect(screen.queryByText('icon-edit')).toBeNull();
  });
});
