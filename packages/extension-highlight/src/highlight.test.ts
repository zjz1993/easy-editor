import {Highlight} from './highlight';
import {Editor, Node} from '@tiptap/core';
import {afterEach, describe, expect, it} from 'vitest';

const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph', group: 'block', content: 'inline*',
  parseHTML: () => [{tag: 'p'}], renderHTML: () => ['p', 0],
});
const text = Node.create({name: 'text', group: 'inline'});
let editor: Editor;

afterEach(() => editor?.destroy());

function mount(defaultColor?: string) {
  editor = new Editor({
    extensions: [doc, paragraph, text, Highlight.configure({defaultColor})],
    content: '<p>abc</p>',
  });
  editor.commands.setTextSelection({from: 1, to: 4});
}

const shortcut = () => editor.commands.keyboardShortcut('Mod-Shift-h');

describe('多色高亮', () => {
  it('未选颜色时不增加标记，已有颜色时可通过快捷键清除', () => {
    mount();
    shortcut();
    expect(editor.isActive('highlight')).toBe(false);
    editor.commands.setHighlight({color: 'gold'});
    shortcut();
    expect(editor.getHTML()).toBe('<p>abc</p>');
  });

  it('默认颜色用于快捷键，再次触发清除相同颜色', () => {
    mount('gold');
    shortcut();
    expect(editor.getAttributes('highlight').color).toBe('gold');
    shortcut();
    expect(editor.isActive('highlight')).toBe(false);
  });

  it('混合选区统一成当前选色，导出再导入保留颜色', () => {
    mount('gold');
    editor.commands.setTextSelection({from: 1, to: 2});
    editor.commands.setHighlight({color: 'lime'});
    editor.commands.setTextSelection({from: 1, to: 4});
    editor.storage.highlight.currentColor = 'tomato';
    shortcut();
    expect(editor.isActive('highlight', {color: 'tomato'})).toBe(true);
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(editor.view.dom.querySelector('mark')?.textContent).toBe('abc');
    expect(editor.view.dom.querySelector('mark')?.dataset.color).toBe('tomato');
  });

  it('按钮设置并记住颜色，清除后快捷键可重新使用该色', () => {
    mount();
    const extension = editor.extensionManager.extensions.find(item => item.name === 'highlight')!;
    const {componentProps} = extension.options.button({editor, extension, t: (key: string) => key});
    componentProps.action('gold');
    expect(componentProps.isActive()).toBe('gold');
    expect(editor.storage.highlight.currentColor).toBe('gold');
    componentProps.action();
    expect(editor.isActive('highlight')).toBe(false);
    shortcut();
    expect(editor.getAttributes('highlight').color).toBe('gold');
  });
});
