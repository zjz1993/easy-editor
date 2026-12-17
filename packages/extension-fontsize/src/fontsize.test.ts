import {FontSize} from './fontsize';
import {Editor, Mark, Node} from '@tiptap/core';
import {afterEach, describe, expect, it} from 'vitest';

const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph', group: 'block', content: 'inline*',
  parseHTML: () => [{tag: 'p'}], renderHTML: () => ['p', 0],
});
const text = Node.create({name: 'text', group: 'inline'});
let editor: Editor;

afterEach(() => editor?.destroy());

function mount(content = '<p>abc</p>') {
  const bold = Mark.create({name: 'bold', renderHTML: () => ['strong', 0]});
  editor = new Editor({extensions: [doc, paragraph, text, bold, FontSize], content});
}

describe('字号', () => {
  it('只修改选中文字，清除字号后保留其他标记', () => {
    mount();
    editor.commands.setTextSelection({from: 2, to: 3});
    editor.chain().setMark('bold').setFontSize('18').run();
    expect(editor.getHTML()).toContain('font-size: 18px');
    expect(editor.view.dom.querySelector('span')?.textContent).toBe('b');
    editor.commands.unsetFontSize();
    expect(editor.getHTML()).toBe('<p>a<strong>b</strong>c</p>');
  });

  it('空字符串清除已有字号标记', () => {
    mount();
    editor.commands.selectAll();
    editor.commands.setFontSize('24');
    editor.commands.setFontSize('');
    expect(editor.isActive('fontSize')).toBe(false);
    expect(editor.getHTML()).toBe('<p>abc</p>');
  });

  it.each([['16px', '16'], ['1.5em', '1.5em']])('导入 %s 后再导出保留原单位', (css, size) => {
    mount('<p><span style="font-size: ' + css + '">abc</span></p>');
    expect(editor.state.doc.firstChild!.firstChild!.marks[0]?.attrs.size).toBe(size);
    const html = editor.getHTML();
    expect(html).toContain('font-size: ' + css);
    expect(html).not.toContain('empx');
    const original = editor.getJSON();
    editor.commands.setContent(html);
    expect(editor.getJSON()).toEqual(original);
  });

  it('在字号范围末尾继续输入不继承字号', () => {
    mount();
    editor.commands.setTextSelection({from: 1, to: 3});
    editor.commands.setFontSize('22');
    editor.commands.setTextSelection(3);
    editor.view.dispatch(editor.state.tr.insertText('!'));
    expect(editor.getText()).toBe('ab!c');
    expect(editor.view.dom.querySelector('span')?.textContent).toBe('ab');
  });
});
