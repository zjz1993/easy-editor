import {Iconfont, IntlComponent, PRESET_COLORS} from '@textory/editor-common';
import {chunk} from 'lodash-es';
import type {FC} from 'react';
import {useContext} from 'react';
import {useEditorState} from '@tiptap/react';
import ToolbarContext from '../../context/toolbarContext.ts';

const HighlightPickerDropdown: FC = () => {
  const { editor } = useContext(ToolbarContext);
  // 勾选位置跟随 highlight 标记的颜色，与点击时执行的 setHighlight 对应。
  // 原先比对 textStyle 的 color（文字颜色），会在未设文字颜色时永远没有勾选。
  const { activeColors } = useEditorState({
    editor,
    selector: ({ editor }) => ({
      activeColors: PRESET_COLORS.filter(color =>
        editor.isActive('highlight', { color }),
      ),
    }),
  });
  const isActive = (color: string) => activeColors?.includes(color) ?? false;
  return (
    <div className="textory-color-picker">
      <div className="textory-color-picker-default-btn" onClick={() => {
        editor.chain().focus().unsetHighlight().run();
      }}>{IntlComponent.get('common.reset')}</div>
      {chunk(PRESET_COLORS, 6).map((colorTempArray, index) => {
        const array = colorTempArray.map(color => {
          return (
            <div
              className="color-item"
              key={color}
              style={{ background: color }}
              onClick={() => {
                editor.chain().focus().setHighlight({color}).run();
              }}
            >
              {isActive(color) && (
                <Iconfont type="icon-gou-cu" style={{ color: 'white' }} />
              )}
            </div>
          );
        });
        return (
          <div className="textory-color-picker__color_row" key={index}>
            {array}
          </div>
        );
      })}
    </div>
  );
};
export default HighlightPickerDropdown;
