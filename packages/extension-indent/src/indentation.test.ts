import {Indent} from './index';
import {Editor, Node} from '@tiptap/core';
import {afterEach, describe, expect, it} from 'vitest';

const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph', group: 'block', content: 'inline*',
  parseHTML: () => [{tag: 'p'}], renderHTML: ({HTMLAttributes}) => ['p', HTMLAttributes, 0],
});
const text = Node.create({name: 'text', group: 'inline'});
let editor: Editor;

afterEach(() => editor?.destroy());

function mount(content = '<p>abc</p>', maxLevel = 8) {
  const table = Node.create({name: 'table', group: 'block', content: 'paragraph+', renderHTML: () => ['div', 0]});
  const list = Node.create({name: 'checkList', group: 'block list', content: 'paragraph+', renderHTML: () => ['ul', 0]});
  editor = new Editor({extensions: [doc, paragraph, text, table, list, Indent.configure({maxLevel})], content});
}

describe('缩进', () => {
  it('多级增减限制在配置范围内，边界不重复修改', () => {
    mount(undefined, 3);
    expect(editor.commands.indent({delta: 5})).toBe(true);
    expect(editor.getHTML()).toBe('<p data-indent="3">abc</p>');
    expect(editor.commands.indent()).toBe(false);
    expect(editor.commands.outdent({delta: -6})).toBe(true);
    expect(editor.getHTML()).toBe('<p>abc</p>');
    expect(editor.commands.outdent()).toBe(false);
  });

  it('解析保留有效缩进，忽略越界、负数和非数字', () => {
    mount('<p data-indent="8">a</p><p data-indent="9">b</p><p data-indent="-1">c</p><p data-indent="x">d</p>');
    expect(editor.getHTML()).toBe('<p data-indent="8">a</p><p>b</p><p>c</p><p>d</p>');
  });

  it('多段选区只影响命中段落，拆分后保留缩进', () => {
    mount('<p>aa</p><p>bb</p><p>cc</p>');
    editor.commands.setTextSelection({from: 2, to: 6});
    editor.commands.indent();
    expect(editor.getHTML()).toBe('<p data-indent="1">aa</p><p data-indent="1">bb</p><p>cc</p>');
    editor.commands.setTextSelection(2);
    editor.commands.splitBlock();
    expect(editor.state.doc.child(1).attrs.indent).toBe(1);
  });

  it('全选时跳过表格和列表里的段落', () => {
    mount();
    const p = {type: 'paragraph', content: [{type: 'text', text: 'x'}]};
    editor.commands.setContent({type: 'doc', content: [p, {type: 'table', content: [p]}, {type: 'checkList', content: [p]}]});
    editor.commands.selectAll();
    editor.commands.indent();
    const result = editor.state.doc;
    expect(result.child(0).attrs.indent).toBe(1);
    expect(result.child(1).child(0).attrs.indent).toBe(0);
    expect(result.child(2).child(0).attrs.indent).toBe(0);
  });

  it('退格仅在段首的空选区减少缩进', () => {
    mount('<p data-indent="2">abc</p>');
    editor.commands.setTextSelection(2);
    expect(editor.commands.outdent({backspace: true})).toBe(false);
    editor.commands.setTextSelection({from: 1, to: 3});
    expect(editor.commands.outdent({backspace: true})).toBe(false);
    editor.commands.setTextSelection(1);
    expect(editor.commands.outdent({backspace: true})).toBe(true);
    expect(editor.getHTML()).toBe('<p data-indent="1">abc</p>');
  });

  it('Tab 和 Shift-Tab 增减缩进，预检查不写入文档', () => {
    mount();
    editor.can().indent();
    expect(editor.getHTML()).toBe('<p>abc</p>');
    editor.commands.keyboardShortcut('Tab');
    expect(editor.state.doc.child(0).attrs.indent).toBe(1);
    editor.commands.keyboardShortcut('Shift-Tab');
    expect(editor.state.doc.child(0).attrs.indent).toBe(0);
  });
});
