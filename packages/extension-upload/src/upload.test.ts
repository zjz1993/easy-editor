import {Editor, Node} from '@tiptap/core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {UploadExtension, removeUploadProgress, updateUploadProgress, uploadPluginKey} from './index';
import {dropPaste} from './plugin/pasteDrop';

function uploader(disabled = false) {
  const uploadFiles = vi.fn<(files: File[]) => void>();
  return {current: {props: {disabled}, uploader: {uploadFiles}}};
}

const editors: Editor[] = [];
function mount(refs: Record<string, ReturnType<typeof uploader>> = {}, editable = true) {
  const editor = new Editor({
    editable,
    editorProps: {...refs},
    extensions: [
      Node.create({name: 'doc', content: 'paragraph+'}),
      Node.create({name: 'paragraph', content: 'inline*', group: 'block', renderHTML: () => ['p', 0]}),
      Node.create({name: 'text', group: 'inline'}),
      UploadExtension,
    ],
    content: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '正文'}]}]},
  });
  editors.push(editor);
  return editor;
}

const image = new File(['img'], 'photo.png', {type: 'image/png'});
const video = new File(['clip'], 'clip.mp4', {type: 'video/mp4'});
const pdf = new File(['pdf'], 'report.pdf', {type: 'application/pdf'});

function paste(files: File[], types = ['Files']) {
  return {type: 'paste', clipboardData: {files, types, getData: () => ''}, preventDefault: vi.fn()};
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  editors.splice(0).forEach(editor => editor.destroy());
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('上传进度', () => {
  it('并发更新和移除只影响对应请求，进度不写入文档或触发正文变更', () => {
    const editor = mount();
    const onUpdate = vi.fn();
    editor.on('update', onUpdate);
    const original = editor.getJSON();
    const progress = () => uploadPluginKey.getState(editor.state)?.progressMap;
    updateUploadProgress(editor, 'first', 25);
    updateUploadProgress(editor, 'second', 80);
    const previous = progress();
    updateUploadProgress(editor, 'first', 100);
    expect(previous).toEqual({first: 25, second: 80});
    expect(progress()).toEqual({first: 100, second: 80});
    removeUploadProgress(editor, 'first');
    removeUploadProgress(editor, 'first');
    expect(progress()).toEqual({second: 80});
    removeUploadProgress(editor, 'second');
    expect(progress()).toEqual({});
    expect(editor.getJSON()).toEqual(original);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('两个编辑器使用相同请求标识时进度互相独立', () => {
    const left = mount();
    const right = mount();
    updateUploadProgress(left, 'key', 60);
    updateUploadProgress(right, 'key', 10);
    left.commands.insertContent('新');
    expect(uploadPluginKey.getState(left.state)?.progressMap).toEqual({key: 60});
    expect(uploadPluginKey.getState(right.state)?.progressMap).toEqual({key: 10});
  });
});

describe('粘贴和拖放文件', () => {
  it('混合粘贴按类型分发，同类文件保持顺序且不重复上传', () => {
    const imgUploader = uploader();
    const fileUploader = uploader();
    const videoUploader = uploader();
    const editor = mount({imgUploader, fileUploader, videoUploader});
    const another = new File(['img2'], 'next.jpg', {type: 'image/jpeg'});
    const event = paste([pdf, image, video, another]);
    expect(dropPaste(editor.view, event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(0);
    for (const [ref, expected] of [
      [imgUploader, ['photo.png', 'next.jpg']],
      [videoUploader, ['clip.mp4']],
      [fileUploader, ['report.pdf']],
    ] as const) {
      const upload = ref.current.uploader.uploadFiles;
      expect(upload).toHaveBeenCalledOnce();
      expect(upload.mock.calls[0][0].map(f => f.name)).toEqual(expected);
    }
  });

  it('禁用视频和图片时不把它们当作普通附件', () => {
    const fileUploader = uploader();
    const imgUploader = uploader(true);
    const editor = mount({fileUploader, imgUploader});
    const event = paste([image, video]);
    expect(dropPaste(editor.view, event)).toBe(false);
    vi.advanceTimersByTime(0);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(fileUploader.current.uploader.uploadFiles).not.toHaveBeenCalled();
    expect(imgUploader.current.uploader.uploadFiles).not.toHaveBeenCalled();
  });

  it.each([paste([]), paste([image], ['Files', 'text/rtf'])])('普通文本或 RTF 交给默认粘贴处理 %#', event => {
    const imgUploader = uploader();
    const editor = mount({imgUploader});
    expect(dropPaste(editor.view, event)).toBe(false);
    vi.advanceTimersByTime(0);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(imgUploader.current.uploader.uploadFiles).not.toHaveBeenCalled();
  });

  it('拖放按鼠标位置设置选区，然后再调用上传器', () => {
    const fileUploader = uploader();
    const editor = mount({fileUploader});
    const pos = vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({pos: 2, inside: 0, affinity: 0});
    const event = {type: 'drop', clientX: 30, clientY: 50, dataTransfer: paste([pdf]).clipboardData, preventDefault: vi.fn()};
    expect(dropPaste(editor.view, event)).toBe(true);
    expect(pos).toHaveBeenCalledWith({left: 30, top: 50});
    expect(editor.state.selection.from).toBe(2);
    expect(fileUploader.current.uploader.uploadFiles).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(fileUploader.current.uploader.uploadFiles).toHaveBeenCalledOnce();
  });

  it('只读编辑器不拦截文件上传事件', () => {
    const fileUploader = uploader();
    const editor = mount({fileUploader}, false);
    const event = new Event('paste', {cancelable: true});
    Object.assign(event, {clipboardData: paste([pdf]).clipboardData});
    editor.view.dom.dispatchEvent(event);
    vi.advanceTimersByTime(0);
    expect(fileUploader.current.uploader.uploadFiles).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
