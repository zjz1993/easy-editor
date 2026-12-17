import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {CodeBlock, detectLanguage} from './CodeBlock';
import {exportCode} from './utils';

let editor: Editor;

function mount(content = '<p>abc</p>') {
  editor = new Editor({extensions: [StarterKit.configure({codeBlock: false}), CodeBlock], content});
}

afterEach(() => {
  editor?.destroy();
  vi.restoreAllMocks();
});

describe('代码块编辑', () => {
  it('连续段落合并成一个代码块，保留空行和语言', () => {
    mount('<p>one</p><p></p><p>two</p>');
    editor.commands.selectAll();
    editor.commands.toggleCodeBlock({language: 'typescript'});
    const block = editor.state.doc.firstChild!;
    expect(block.type.name).toBe('codeBlock');
    expect(block.attrs.language).toBe('typescript');
    expect(block.textContent).toBe('one\n\ntwo');
  });

  it('只选中两段的中间部分时保留两侧未选文字', () => {
    mount('<p>abc</p><p>def</p>');
    editor.commands.setTextSelection({from: 2, to: 8});
    editor.commands.toggleCodeBlock();
    expect(editor.state.doc.child(0).textContent).toBe('a');
    expect(editor.state.doc.child(1).textContent).toBe('bc\nde');
    expect(editor.state.doc.child(2).textContent).toBe('f');
  });

  it('单段切换回普通段落保留代码文本', () => {
    mount();
    editor.commands.toggleCodeBlock();
    expect(editor.isActive('codeBlock')).toBe(true);
    editor.commands.toggleCodeBlock();
    expect(editor.state.doc.firstChild!.type.name).toBe('paragraph');
    expect(editor.state.doc.textContent).toBe('abc');
  });

  it('普通段落的 Tab 不应插入代码缩进', () => {
    mount();
    editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    expect(editor.getText()).toBe('abc');
  });

  it('代码块内光标处 Tab 插入两个空格', () => {
    mount('<pre><code>abc</code></pre>');
    editor.commands.setTextSelection(2);
    editor.commands.keyboardShortcut('Tab');
    expect(editor.state.doc.child(0).textContent).toBe('a  bc');
  });

  it('跨空行缩进仅处理非空行，选区末端跟随原文本', () => {
    mount('<pre><code>ab\n\ncd\nef</code></pre>');
    editor.commands.setTextSelection({from: 1, to: 7});
    editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    expect(editor.state.doc.child(0).textContent).toBe('  ab\n\n  cd\nef');
    expect(editor.state.selection.from).toBe(3);
    expect(editor.state.selection.to).toBe(11);
  });

  it('嵌套代码块反向选择多行时保留外层引用和选择方向', () => {
    mount('<blockquote><pre><code>ab\ncd</code></pre></blockquote>');
    editor.commands.setTextSelection({from: 7, to: 2});
    editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    const quote = editor.state.doc.child(0);
    expect(quote.type.name).toBe('blockquote');
    expect(quote.child(0).type.name).toBe('codeBlock');
    expect(quote.textContent).toBe('  ab\n  cd');
    expect(editor.state.selection.anchor).toBeGreaterThan(editor.state.selection.head);
  });

  it.each([
    ['{"a":1}', 'json'], ['name: test', 'yaml'], ['- apple', 'yaml'], ['<main>hi</main>', 'xml'],
    ['SELECT id FROM docs', 'sql'], ['.card { padding: 0 }', 'css'], ['public class A {}', 'java'],
    ['type ID = number', 'typescript'], ['const a = 1', 'javascript'],
  ])('识别 %s 的语言', (code, language) => {
    expect(detectLanguage(code)).toBe(language);
  });

  it.each([['typescript', 'ts'], ['unknown', 'txt']])('导出 %s 保留原文并释放临时 URL', async (language, ext) => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:demo');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    exportCode('甲\n乙', language);
    const link = click.mock.instances[0] as HTMLAnchorElement;
    expect(link.download).toBe('code-block.' + ext);
    expect(link.isConnected).toBe(false);
    expect(await (create.mock.calls[0][0] as Blob).text()).toBe('甲\n乙');
    expect(revoke).toHaveBeenCalledWith('blob:demo');
  });
});
