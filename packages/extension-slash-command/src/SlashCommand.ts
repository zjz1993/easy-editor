import {type Editor, Extension} from '@tiptap/core';
import {ReactRenderer} from '@tiptap/react';
import Suggestion from '@tiptap/suggestion';
import {BLOCK_TYPES} from '@textory/editor-utils';

import {SlashMenu, type SlashMenuRef} from './SlashMenu';
import {SlashCommandRegistry} from './SlashCommandRegistry';
import {basicCommands} from './commands/index.ts';
import type {SlashItem} from './types';

export type {SlashItem};

export interface SlashCommandOptions {
  /** 菜单命令集合，整体替换默认的 basicCommands */
  items: SlashItem[];
  /** 触发字符 */
  char: string;
}

export const SlashCommand = Extension.create<SlashCommandOptions>({
  name: 'slashCommand',

  addOptions() {
    return {
      items: basicCommands,
      char: '/',
    };
  },

  addProseMirrorPlugins() {
    const registry = new SlashCommandRegistry();
    registry.registerMany(this.options.items);

    return [
      Suggestion({
        editor: this.editor,
        char: this.options.char,
        startOfLine: true,

        // 代码块与行内代码里的 `/` 是正文内容，不唤起菜单。
        allow: ({state, range}) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.name === BLOCK_TYPES.CODE) {
            return false;
          }

          const codeMark = state.schema.marks[BLOCK_TYPES.CODE_INLINE];
          const marks = state.storedMarks ?? $from.marks();

          return !codeMark || !marks.some(mark => mark.type === codeMark);
        },

        items: ({query}) => {
          return registry.search(query, {editor: this.editor});
        },

        command: ({editor, range, props}) => {
          props.command({
            editor,
            range,
          });
        },

        render: () => {
          let component: ReactRenderer<SlashMenuRef> | null = null;
          let unmount: (() => void) | null = null;

          return {
            onStart: (props) => {
              component = new ReactRenderer(SlashMenu, {
                props,
                editor: this.editor,
              });

              unmount = props.mount(component.element);
            },

            onUpdate: (props) => {
              component?.updateProps(props);
            },

            // Escape 由 @tiptap/suggestion 插件自身拦截并触发 onExit，无需在此处理
            onKeyDown: (props) => {
              return component?.ref?.onKeyDown(props) ?? false;
            },

            onExit: () => {
              unmount?.();
              unmount = null;

              component?.destroy();
              component = null;
            },
          };
        },
      }),
    ];
  },
});
