import {act, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {Textory} from './index';
import type {TextoryInstance} from './types';

// happy-dom 的 element.focus() 不派发 focus 事件，这里直接在
// ProseMirror 视图 DOM 上派发 FocusEvent，走 PM → Tiptap → 桥接层完整链路。
const host = document.createElement('div');
let instance: TextoryInstance;

function fireFocusEvent(type: 'focus' | 'blur') {
  instance.editor?.view.dom.dispatchEvent(new FocusEvent(type));
}

afterEach(() => {
  act(() => instance?.destroy());
  vi.restoreAllMocks();
});

it('挂载后 onFocus 与 onBlur 随编辑器焦点触发', async () => {
  const onFocus = vi.fn();
  const onBlur = vi.fn();
  act(() => {
    instance = Textory.create(host, {content: '<p>hi</p>', onFocus, onBlur});
  });
  await waitFor(() => expect(instance.editor).toBeTruthy());

  act(() => fireFocusEvent('focus'));
  expect(onFocus).toHaveBeenCalledTimes(1);
  expect(onBlur).not.toHaveBeenCalled();

  act(() => fireFocusEvent('blur'));
  expect(onBlur).toHaveBeenCalledTimes(1);
});

it('回调读取最新 options，destroy 后解绑', async () => {
  const first = vi.fn();
  const second = vi.fn();
  act(() => {
    instance = Textory.create(host, {content: '<p>hi</p>', onFocus: first});
  });
  await waitFor(() => expect(instance.editor).toBeTruthy());

  act(() => instance.setOptions({onFocus: second}));
  act(() => fireFocusEvent('focus'));
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();

  const editor = instance.editor!;
  act(() => instance.destroy());
  expect(instance.editor).toBeNull();
  editor.view.dom.dispatchEvent(new FocusEvent('focus'));
  expect(second).toHaveBeenCalledTimes(1);
});
