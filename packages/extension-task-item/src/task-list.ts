import {mergeAttributes, Node} from '@tiptap/core';

export interface TaskListOptions {
  /**
   * The node type name for a task item.
   * @default 'taskItem'
   * @example 'myCustomTaskItem'
   */
  itemTypeName: string;

  /**
   * The HTML attributes for a task list node.
   * @default {}
   * @example { class: 'foo' }
   */
  HTMLAttributes: Record<string, any>;
}

/**
 * This extension allows you to create task lists.
 * @see https://www.tiptap.dev/api/nodes/task-list
 */
export const TaskList = Node.create<TaskListOptions>({
  name: 'checkList',

  addOptions() {
    return {
      itemTypeName: 'checkListItem',
      HTMLAttributes: { class: 'check-list' },
    };
  },

  group: 'block list',

  content() {
    return `${this.options.itemTypeName}+`;
  },

  parseHTML() {
    return [
      {
        tag: `ul[data-type="${this.name}"]`,
        priority: 51,
      },
      {
        // 旧编辑器（@digit-fe/digit-editor-new）的任务列表 data-type 是 check_list。
        // priority 必须高于裸 ul 规则（bulletList 默认 50），否则整个列表被 bulletList 抢走
        tag: 'ul[data-type="check_list"]',
        priority: 51,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'ul',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': this.name,
      }),
      0,
    ];
  },

  // Markdown 序列化（@tiptap/markdown 的 getMarkdown()）：checkList 渲染为
  // 连续的任务列表行，缩进行为与 bulletList 一致
  renderMarkdown: (node, h) => {
    if (!node.content) {
      return '';
    }
    return h.renderChildren(node.content, '\n');
  },
  markdownOptions: {
    indentsContent: true,
  },

  addCommands() {
    return {
      toggleTaskList:
        () =>
        ({ commands }) => {
          return commands.toggleList(this.name, this.options.itemTypeName);
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-9': () => this.editor.commands.toggleTaskList(),
    };
  },
});
