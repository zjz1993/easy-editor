import {renderHook} from '@testing-library/react';
import {Editor} from '@tiptap/core';
import type {TTextoryEditorProps} from '@textory/context';
import {BLOCK_TYPES} from '@textory/editor-utils';
import {afterEach, describe, expect, it} from 'vitest';
import {useEditorExtensions} from './useEditorExtensions';

// 回归用例：BLOCK_TYPES 里的值必须与真实 schema 的节点名一致。
// 曾因 QUOTE 写成 'quote'（实际节点名是 blockquote）导致引用块识别、缩进和块包裹全部落空。
const INDENT_TYPES = [
  BLOCK_TYPES.P,
  BLOCK_TYPES.H,
  BLOCK_TYPES.CL,
  BLOCK_TYPES.CLI,
  BLOCK_TYPES.OL,
  BLOCK_TYPES.UL,
  BLOCK_TYPES.LI,
  BLOCK_TYPES.QUOTE,
  BLOCK_TYPES.HR,
];

const WRAPPED_TYPES = [
  BLOCK_TYPES.P,
  BLOCK_TYPES.H,
  BLOCK_TYPES.CL,
  BLOCK_TYPES.OL,
  BLOCK_TYPES.UL,
  BLOCK_TYPES.QUOTE,
  BLOCK_TYPES.HR,
  BLOCK_TYPES.TL,
  BLOCK_TYPES.IMG,
  BLOCK_TYPES.FILE,
  BLOCK_TYPES.VIDEO,
];

let editor: Editor;

afterEach(() => editor?.destroy());

function mount(content: string) {
  const {result} = renderHook(() =>
    useEditorExtensions({} as TTextoryEditorProps, {} as TTextoryEditorProps),
  );
  editor = new Editor({extensions: result.current.extensions, content});
  return editor;
}

describe('扩展组装与 BLOCK_TYPES 一致性', () => {
  it.each([...INDENT_TYPES, ...WRAPPED_TYPES])(
    'schema 中存在节点 %s',
    name => {
      mount('<p>x</p>');
      expect(editor.schema.nodes[name]).toBeDefined();
    },
  );

  it('引用块能按 BLOCK_TYPES.QUOTE 识别，HTML 往返后仍是引用块', () => {
    mount('<blockquote><p>x</p></blockquote>');
    editor.commands.setTextSelection(2);
    expect(editor.isActive(BLOCK_TYPES.QUOTE)).toBe(true);

    editor.commands.setContent(editor.getHTML());
    expect(editor.getJSON().content?.[0]?.type).toBe(BLOCK_TYPES.QUOTE);
  });

  it('引用块参与缩进', () => {
    mount('<blockquote><p>x</p></blockquote>');
    editor.commands.setTextSelection(2);
    expect(editor.commands.indent()).toBe(true);
    expect(editor.getJSON().content?.[0]?.attrs?.indent).toBe(1);
  });
});
