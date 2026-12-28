import {Editor, Mark, Node} from '@tiptap/core';
import {SuggestionPluginKey} from '@tiptap/suggestion';
import {afterEach, describe, expect, it} from 'vitest';
import {SlashCommand} from './SlashCommand';

// 精简 schema：只保留触发判定涉及的节点与标记，避免把整个编辑器装进单测。
const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph',
  group: 'block',
  content: 'inline*',
  parseHTML: () => [{tag: 'p'}],
  renderHTML: () => ['p', 0],
});
const text = Node.create({name: 'text', group: 'inline'});
const codeBlock = Node.create({
  name: 'codeBlock',
  group: 'block',
  content: 'text*',
  code: true,
  marks: '',
  parseHTML: () => [{tag: 'pre'}],
  renderHTML: () => ['pre', ['code', 0]],
});
const code = Mark.create({
  name: 'code',
  parseHTML: () => [{tag: 'code'}],
  renderHTML: () => ['code', 0],
});

let editor: Editor;

afterEach(() => editor?.destroy());

function mount(content: string) {
  editor = new Editor({
    extensions: [
      doc,
      paragraph,
      text,
      codeBlock,
      code,
      // 用字面标题，避免依赖 intl 初始化
      SlashCommand.configure({
        items: [{id: 'heading', title: 'Heading', command: () => {}}],
      }),
    ],
    content,
  });
}

function typeSlashAtEnd() {
  editor.commands.focus('end');
  editor.commands.insertContent('/');
  return SuggestionPluginKey.getState(editor.state)?.active ?? false;
}

describe('斜杠菜单触发范围', () => {
  it('段落行首输入 / 唤起菜单', () => {
    mount('<p></p>');
    expect(typeSlashAtEnd()).toBe(true);
  });

  it('代码块内输入 / 不唤起', () => {
    mount('<pre><code></code></pre>');
    expect(typeSlashAtEnd()).toBe(false);
    expect(editor.getHTML()).toContain('/');
  });

  it('行内代码内输入 / 不唤起', () => {
    mount('<p></p>');
    // 空段落先打上行内代码标记再输入，`/` 位于行首，仍会命中触发条件
    editor.commands.toggleMark('code');
    editor.commands.insertContent('/');
    expect(editor.getHTML()).toBe('<p><code>/</code></p>');
    expect(SuggestionPluginKey.getState(editor.state)?.active ?? false).toBe(false);
  });
});
