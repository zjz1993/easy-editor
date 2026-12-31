import {createRef} from 'react';
import {act, cleanup, render} from '@testing-library/react';
import type {Editor as TiptapEditor} from '@tiptap/core';
import type {JSONContent} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import {TaskItem, TaskList} from '@textory/extension-task-item';
import {Table, TableCell, TableHeader, TableRow} from '@textory/extension-table';
import type {TTextoryEditorProps} from '@textory/context';
import {afterEach, describe, expect, it, vi} from 'vitest';
import Editor from './root';

// 隔离 UI 层，保留真实的 content 管线（transformContent → Tiptap schema）。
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
  const {DocMetaExtension} = await import('./extension/DocMeta');
  const {ListItem} = await import('./BulletList/list-item.ts');
  // 与 useEditorExtensions.ts 的真实组装一致：BulletList/ListItem 来自包内 BulletList 目录，
  // 列表项名是 BLOCK_TYPES.LI = 'list_item'（unorderedList 的 content 要它）
  const {default: BulletList} = await import('./BulletList/bullet-list.ts');
  return {
    useEditorExtensions: (props: TTextoryEditorProps) => ({
      extensions: [
        // 与 root.tsx 的真实组装一致：StarterKit 关 underline 后注入同名扩展
        StarterKit.configure({underline: false}),
        BulletList.extend({name: 'unorderedList', content: '(list_item)+'}),
        ListItem.extend({name: 'list_item'}),
        Underline,
        TextAlign.configure({types: ['heading', 'paragraph']}),
        TaskList,
        TaskItem,
        Table,
        TableRow,
        TableHeader,
        TableCell,
        DocMetaExtension.configure({title: props.title ?? ''}),
      ],
    }),
  };
});

function mountEditor(props: TTextoryEditorProps = {}) {
  const ref = createRef<{getData: () => unknown}>();
  const ready = vi.fn<(editor: TiptapEditor) => void>();
  const view = render(<Editor ref={ref as never} content="" onEditorReady={ready} {...props} />);
  const editor = ready.mock.calls[0][0];
  return {...view, editor};
}

/** 旧编辑器（@digit-fe/digit-editor-new）getJSON 的典型形态 */
const legacyDoc: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      attrs: {align: 'left', indent: 0},
      content: [
        {type: 'text', text: '普通，'},
        {type: 'text', text: '下划线', marks: [{type: 'underlined'}]},
      ],
    },
    {type: 'quote', content: [{type: 'paragraph', content: [{type: 'text', text: '引用'}]}]},
    {
      type: 'unordered_list',
      content: [
        {type: 'list_item', content: [{type: 'paragraph', content: [{type: 'text', text: '列表项'}]}]},
      ],
    },
    {
      type: 'ordered_list',
      content: [
        {type: 'list_item', content: [{type: 'paragraph', content: [{type: 'text', text: '有序项'}]}]},
      ],
    },
    {
      type: 'check_list',
      content: [
        {type: 'check_item', attrs: {checked: true}, content: [{type: 'paragraph', content: [{type: 'text', text: '已办'}]}]},
      ],
    },
    {
      type: 'table',
      attrs: {cols: [100, 100]},
      content: [
        {
          type: 'table_row',
          content: [
            {type: 'table_cell', content: [{type: 'paragraph', content: [{type: 'text', text: '格'}]}]},
            {type: 'table_cell', content: [{type: 'paragraph', content: [{type: 'text', text: '子'}]}]},
          ],
        },
      ],
    },
  ],
};

describe('旧编辑器数据兼容', () => {
  afterEach(() => cleanup());

  it('旧空文档 JSON 不再白屏，归一为一个空段落', () => {
    const {editor} = mountEditor({content: {type: 'doc', content: []} as never});
    expect(editor.state.doc.textContent).toBe('');
    expect(editor.getJSON().content).toEqual([{type: 'paragraph', attrs: expect.any(Object)}]);
  });

  it('旧 JSON 灌入后内容不丢、节点与 mark 全部落到 schema 名', () => {
    const {editor} = mountEditor({content: legacyDoc as never});
    expect(editor.state.doc.textContent).toContain('下划线');
    expect(editor.state.doc.textContent).toContain('引用');
    expect(editor.state.doc.textContent).toContain('列表项');
    expect(editor.state.doc.textContent).toContain('已办');
    expect(editor.state.doc.textContent).toContain('格子');
    const json = JSON.stringify(editor.getJSON());
    // list_item 是本编辑器 schema 的正式节点名（BLOCK_TYPES.LI），不算旧名
    expect(json).not.toMatch(/"(quote|unordered_list|check_list|check_item|table_row|table_cell|underlined)"/);
    expect(json).toMatch(/"type":"underline"/);
    expect(editor.isActive({underline: true}) || json.includes('"type":"underline"')).toBe(true);
  });

  it('旧 HTML 的任务列表（data-type=check_list/check_item）解析为 checkList 且勾选保留', () => {
    const html =
      '<ul data-type="check_list">' +
      '<li class="check-list-item" data-checked="true" data-type="check_item"><p>已办</p></li>' +
      '<li class="check-list-item" data-checked="false" data-type="check_item"><p>待办</p></li>' +
      '</ul>';
    const {editor} = mountEditor({content: html});
    const list = editor.state.doc.child(0);
    expect(list.type.name).toBe('checkList');
    expect(list.child(0).type.name).toBe('checkListItem');
    expect(list.child(0).attrs.checked).toBe(true);
    expect(list.child(1).attrs.checked).toBe(false);
  });
});
