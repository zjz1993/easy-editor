import {TaskItem, TaskList, type TaskItemOptions} from './index';
import {Editor, Node} from '@tiptap/core';
import {afterEach, describe, expect, it, vi} from 'vitest';

const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph', group: 'block', content: 'inline*',
  parseHTML: () => [{tag: 'p'}], renderHTML: () => ['p', 0],
});
const text = Node.create({name: 'text', group: 'inline'});
let editor: Editor;

afterEach(() => {
  const element = editor.view.dom.parentElement;
  editor.destroy();
  element?.remove();
});

function mount(options: Partial<TaskItemOptions> = {}, content = '<p>甲</p><p>乙</p>') {
  const element = document.body.appendChild(document.createElement('div'));
  editor = new Editor({element, extensions: [doc, paragraph, text, TaskList, TaskItem.configure(options)], content});
}

function tasks(options: Partial<TaskItemOptions> = {}) {
  mount(options);
  editor.commands.selectAll();
  editor.commands.toggleTaskList();
}

const list = () => editor.state.doc.child(0);
const box = () => editor.view.dom.querySelector<HTMLInputElement>('input[type="checkbox"]')!;

describe('任务列表', () => {
  it('整段切换为两个任务再还原，保持原文及顺序', () => {
    tasks();
    expect(list().type.name).toBe('checkList');
    expect(list().childCount).toBe(2);
    expect(list().child(0).type.name).toBe('checkListItem');
    editor.commands.selectAll();
    editor.commands.toggleTaskList();
    expect(editor.getHTML()).toBe('<p>甲</p><p>乙</p>');
  });

  it('勾选写入文档，保存再解析后勾选状态和文本一致', () => {
    tasks();
    box().click();
    expect(list().child(0).attrs.checked).toBe(true);
    expect(list().child(1).attrs.checked).toBe(false);
    const saved = editor.getJSON();
    const html = editor.getHTML();
    expect(html).toContain('data-type="checkListItem"');
    expect(html).toContain('data-checked="true"');
    editor.commands.setContent(html);
    expect(editor.getJSON()).toEqual(saved);
    expect(box().checked).toBe(true);
  });

  it('用户勾选后，外部取消勾选也同步到复选框', () => {
    tasks();
    box().click();
    editor.view.dispatch(editor.state.tr.setNodeMarkup(1, undefined, {checked: false}));
    expect(list().child(0).attrs.checked).toBe(false);
    expect(box().checked).toBe(false);
  });

  it('只读且没有回调时恢复为原状态', () => {
    tasks();
    editor.setEditable(false);
    box().click();
    expect(box().checked).toBe(false);
    expect(list().child(0).attrs.checked).toBe(false);
  });

  it.each([true, false])('只读回调返回 %s 时正确处理勾选', allowed => {
    const onReadOnlyChecked = vi.fn(() => allowed);
    tasks({onReadOnlyChecked});
    const item = list().child(0);
    editor.setEditable(false);
    box().click();
    expect(onReadOnlyChecked).toHaveBeenCalledWith(item, true, 1);
    expect(list().child(0).attrs.checked).toBe(allowed);
    expect(box().checked).toBe(allowed);
  });

  it('Enter 拆分时新任务不继承完成状态', () => {
    tasks();
    box().click();
    editor.commands.setTextSelection(4);
    editor.commands.keyboardShortcut('Enter');
    expect(list().childCount).toBe(3);
    expect(list().child(0).attrs.checked).toBe(true);
    expect(list().child(1).attrs.checked).toBe(false);
    expect(list().child(2).textContent).toBe('乙');
  });

  it('Tab 嵌套第二项，Shift-Tab 提升回同级', () => {
    tasks();
    editor.commands.setTextSelection(3 + list().child(0).nodeSize);
    editor.commands.keyboardShortcut('Tab');
    expect(list().childCount).toBe(1);
    expect(list().child(0).child(1).type.name).toBe('checkList');
    expect(list().child(0).child(1).textContent).toBe('乙');
    editor.commands.keyboardShortcut('Shift-Tab');
    expect(list().childCount).toBe(2);
    expect(list().child(1).textContent).toBe('乙');
  });

  it('禁用嵌套时 Tab 不改变文档', () => {
    tasks({nested: false});
    editor.commands.setTextSelection(3 + list().child(0).nodeSize);
    const before = editor.getJSON();
    editor.commands.keyboardShortcut('Tab');
    expect(editor.getJSON()).toEqual(before);
  });

  it.each([['- [x] 已办', true, '已办'], ['[ ] 待办', false, '待办']] as const)(
    '粘贴 %s 转换为对应状态的任务', (input, checked, label) => {
      mount({}, '<p></p>');
      editor.view.pasteText(input);
      expect(list().type.name).toBe('checkList');
      expect(list().child(0).attrs.checked).toBe(checked);
      expect(list().textContent).toBe(label);
    },
  );

  it('旧编辑器的 HTML（data-type=check_list/check_item）解析为任务列表且勾选状态保留', () => {
    mount(
      {},
      '<ul data-type="check_list"><li class="check-list-item" data-checked="false" data-type="check_item"><p>待办</p></li>' +
        '<li class="check-list-item" data-checked="true" data-type="check_item"><p>已办</p></li></ul>',
    );
    expect(list().type.name).toBe('checkList');
    expect(list().child(0).type.name).toBe('checkListItem');
    expect(list().child(0).attrs.checked).toBe(false);
    expect(list().child(1).attrs.checked).toBe(true);
    expect(list().textContent).toBe('待办已办');
  });

  it('旧编辑器与新编辑器的 data-type 同时出现时优先匹配新格式', () => {
    mount(
      {},
      '<ul data-type="checkList"><li data-type="check_item"><p>甲</p></li><li data-type="checkListItem"><p>乙</p></li></ul>',
    );
    // 两个 li 都应被解析为 checkListItem（check_item 是别名，不是降级路径）
    expect(list().childCount).toBe(2);
    expect(list().child(0).type.name).toBe('checkListItem');
    expect(list().child(1).type.name).toBe('checkListItem');
  });
});
