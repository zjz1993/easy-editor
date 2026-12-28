import {Editor, Mark, Node} from '@tiptap/core';
import {act, cleanup, fireEvent, render} from '@testing-library/react';
import {afterEach, describe, expect, it} from 'vitest';
import {initIntl, PRESET_COLORS} from '@textory/editor-common';
import ToolbarContext from '../../context/toolbarContext.ts';
import HighlightPickerDropdown from './highlightPickerDropdown';

initIntl();

// 精简 schema：只保留两个带 color 属性的标记，用来区分「高亮色」与「文字颜色」。
// 不引入 @textory/extension-highlight（不是本包的依赖），这里只验证勾选比对的是哪个标记。
const doc = Node.create({name: 'doc', content: 'block+'});
const paragraph = Node.create({
  name: 'paragraph',
  group: 'block',
  content: 'inline*',
  parseHTML: () => [{tag: 'p'}],
  renderHTML: () => ['p', 0],
});
const text = Node.create({name: 'text', group: 'inline'});
const textStyle = Mark.create({
  name: 'textStyle',
  addAttributes: () => ({color: {default: null}}),
  parseHTML: () => [{tag: 'span'}],
  renderHTML: ({HTMLAttributes}) => ['span', HTMLAttributes, 0],
});
const highlight = Mark.create({
  name: 'highlight',
  addAttributes: () => ({color: {default: null}}),
  parseHTML: () => [{tag: 'mark'}],
  renderHTML: ({HTMLAttributes}) => ['mark', HTMLAttributes, 0],
  addCommands() {
    return {
      setHighlight:
        (attributes: {color: string}) =>
        ({commands}) =>
          commands.setMark(this.name, attributes),
      unsetHighlight:
        () =>
        ({commands}) =>
          commands.unsetMark(this.name),
    };
  },
});

let editor: Editor;

afterEach(() => {
  cleanup();
  editor?.destroy();
});

function mount() {
  editor = new Editor({
    extensions: [doc, paragraph, text, textStyle, highlight],
    content: '<p>abc</p>',
  });
  editor.commands.setTextSelection({from: 1, to: 4});
  return render(
    <ToolbarContext.Provider value={{editor} as never}>
      <HighlightPickerDropdown />
    </ToolbarContext.Provider>,
  );
}

/** 返回每个色块当前是否显示勾选图标，下标与 PRESET_COLORS 对应 */
function checkedSwatches(container: HTMLElement): boolean[] {
  return Array.from(container.querySelectorAll('.color-item')).map(
    item => item.querySelector('.textory-icon') !== null,
  );
}

describe('高亮色板勾选', () => {
  it('点击色块后，勾选只出现在该色块上', () => {
    const {container} = mount();
    const index = 2;
    fireEvent.click(container.querySelectorAll('.color-item')[index]);

    const checked = checkedSwatches(container);
    expect(checked[index]).toBe(true);
    expect(checked.filter(Boolean)).toHaveLength(1);
  });

  it('只设置文字颜色、没有高亮时不出现勾选', () => {
    const {container} = mount();
    act(() => {
      editor.commands.setMark('textStyle', {color: PRESET_COLORS[0]});
    });

    expect(checkedSwatches(container).some(Boolean)).toBe(false);
  });

  it('点击「恢复默认」清除高亮后勾选消失', () => {
    const {container} = mount();
    fireEvent.click(container.querySelectorAll('.color-item')[2]);
    expect(checkedSwatches(container).some(Boolean)).toBe(true);

    fireEvent.click(
      container.querySelector('.textory-color-picker-default-btn')!,
    );
    expect(checkedSwatches(container).some(Boolean)).toBe(false);
  });
});
