import type {ReactNode} from 'react';
import {act, cleanup, render} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {UploadExtension} from '@textory/extension-upload';
import {AttachmentExtension} from '@textory/extension-image';
import {FileExtension} from '@textory/extension-file';
import {VideoExtension} from '@textory/extension-video';
import ToolbarContext from '../../editor-toolbar/src/context/toolbarContext';
import ImageButton from '../../editor-toolbar/src/components/ImageButton';
import VideoButton from '../../editor-toolbar/src/components/VideoButton';
import FileButton from '../../editor-toolbar/src/components/FileButton';
import InsertGroupButton from '../../editor-toolbar/src/components/InsertGroupButton';
import type {mediaUpload} from '../../editor-toolbar/src/utils/mediaUpload';

type Entry = ReturnType<typeof mediaUpload> & {uploaderKey?: string};
type MenuItem = {key: string; label: ReactNode; children?: MenuItem[]};
const entries = vi.hoisted(() => new Map<string, Entry>());

// Replace only the menu presentation and transport. Drive callbacks wired by the actual buttons.
vi.mock('@textory/editor-common', async importOriginal => ({
  ...await importOriginal<typeof import('@textory/editor-common')>(),
  Upload: (props: Entry) => {
    entries.set(props.uploaderKey ?? 'imgUploader', props);
    return null;
  },
  Dropdown: ({popup}: {popup: ReactNode}) => popup,
  DropdownList: ({options}: {options: MenuItem[]}) => options[1].label,
}));
vi.mock('../../editor-toolbar/src/components/Menu', () => ({
  default: ({options}: {options: MenuItem[]}) => <>
    {options.flatMap(item => item.children ?? [item]).map(item =>
      <div key={item.key}>{item.label}</div>)}
  </>,
}));
vi.mock('../../editor-toolbar/src/components/ToolbarItemButtonWrapper', () => ({
  default: ({children}: {children: ReactNode}) => children,
}));
vi.mock('../../editor-toolbar/src/components/ImageButton/UploadNetworkImageModal', () => ({default: () => null}));
vi.mock('../../editor-toolbar/src/components/VideoButton/UploadNetworkVideoModal', () => ({default: () => null}));

let editor: Editor;
afterEach(() => {
  cleanup();
  editor.destroy();
  entries.clear();
});

it.each([true, false])('图片、附件、视频入口使用本地预览，插入菜单 %s', grouped => {
  editor = new Editor({extensions: [StarterKit, AttachmentExtension, FileExtension, VideoExtension, UploadExtension]});
  const context = {editor, value: editor.state, view: editor.view, dispatch: editor.view.dispatch,
    imageProps: {}, fileProps: {}, videoProps: {}};
  render(<ToolbarContext.Provider value={context}>
    {grouped ? <InsertGroupButton editor={editor} /> : <>
      <ImageButton editor={editor} /><VideoButton editor={editor} /><FileButton editor={editor} />
    </>}
  </ToolbarContext.Provider>);
  for (const key of ['imgUploader', 'videoUploader', 'fileUploader']) {
    const entry = entries.get(key)!;
    expect(entry).toBeDefined();
    const file = new File(['data'], 'same.png');
    act(() => { entry.onStart(file); });
    expect(JSON.stringify(editor.getJSON())).not.toContain('blob:');
    expect(editor.getHTML()).not.toContain('blob:');
    expect(JSON.stringify(editor.getJSON())).toContain('"src":null');
    act(() => { entry.onSuccess({data: '/' + key}, file); });
    expect(editor.getHTML()).toContain('/' + key);
  }
});
