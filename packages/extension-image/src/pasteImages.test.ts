import {Editor, Node} from '@tiptap/core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {IImagePropsUploadOption} from '@textory/context';
import {UploadExtension, uploadPluginKey} from '@textory/extension-upload';
import AttachmentExtension from './Attachment.ts';
import {pasteImages} from './pasteImages.ts';

vi.mock('./ImageView.tsx', () => ({default: () => null}));

let editor: Editor;
const screenshot = '企业微信截图_1.png';
const readText = vi.fn<() => Promise<string>>();
function paste(text = '', names = [screenshot], trusted = true) {
  return {
    isTrusted: trusted,
    clipboardData: {
      types: text ? ['Files', 'text/plain'] : ['Files'],
      files: names.map(name => new File(['img'], name, {type: 'image/png'})),
      getData: (format: string) => format === 'text/plain' ? text : '',
    },
    preventDefault: vi.fn(),
  } as unknown as ClipboardEvent;
}

function content() {
  return editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', '[img]');
}

beforeEach(() => {
  readText.mockReset();
  vi.spyOn(navigator.clipboard, 'readText').mockImplementation(readText);
  editor = new Editor({
    extensions: [
      Node.create({name: 'doc', content: 'paragraph+'}),
      Node.create({name: 'paragraph', content: 'inline*', group: 'block', renderHTML: () => ['p', 0]}),
      Node.create({name: 'text', group: 'inline'}),
      AttachmentExtension,
      UploadExtension,
    ],
  });
});
afterEach(() => {
  editor.destroy();
  vi.restoreAllMocks();
});

describe('image paste without a mounted toolbar', () => {
  it('cleans up failed uploads and ignores late progress after retrying with the same filename', async () => {
    const requests: IImagePropsUploadOption[] = [];
    const options = {
      onImageUpload: (request: IImagePropsUploadOption) => { requests.push(request); },
      onImageStartUpload: vi.fn(),
      onImageEndUpload: vi.fn(),
    };
    const progress = () => uploadPluginKey.getState(editor.state)?.progressMap;
    pasteImages(editor, options, paste('', ['same.png']));
    const firstKey = editor.state.doc.firstChild!.firstChild!.attrs.uploadKey;
    requests[0].onProgress?.({percent: 42});
    expect(progress()).toEqual({[firstKey]: 42});
    requests[0].onError?.(new Error('offline'));
    await vi.waitFor(() => expect(options.onImageEndUpload).toHaveBeenCalledOnce());
    expect(progress()).toEqual({});
    expect(editor.state.doc.firstChild!.firstChild!.attrs.isError).toBe(true);

    editor.commands.clearContent();
    pasteImages(editor, options, paste('', ['same.png']));
    const retryKey = editor.state.doc.firstChild!.firstChild!.attrs.uploadKey;
    expect(retryKey).not.toBe(firstKey);
    requests[0].onProgress?.({percent: 95});
    requests[0].onSuccess?.({data: '/stale.png'});
    requests[1].onProgress?.({percent: 18});
    expect(progress()).toEqual({[retryKey]: 18});
    requests[1].onSuccess?.({data: {url: '/retry.png'}});
    await vi.waitFor(() => expect(options.onImageEndUpload).toHaveBeenCalledTimes(2));
    expect(options.onImageStartUpload).toHaveBeenCalledTimes(2);
    expect(editor.state.doc.firstChild!.firstChild!.attrs).toMatchObject({src: '/retry.png', isError: false});
    expect(progress()).toEqual({});
  });

  it('keeps edits made after deleting a pending image and removes its progress', async () => {
    const onImageEndUpload = vi.fn();
    let request: IImagePropsUploadOption;
    pasteImages(editor, {onImageUpload: option => { request = option; }, onImageEndUpload},
      paste('', ['deleted.png']));
    editor.commands.setContent({type: 'doc', content: [
      {type: 'paragraph', content: [{type: 'text', text: 'new draft'}]},
    ]});
    request!.onSuccess?.({data: '/late.png'});
    await vi.waitFor(() => expect(onImageEndUpload).toHaveBeenCalledOnce());
    expect(content()).toBe('new draft');
    expect(uploadPluginKey.getState(editor.state)?.progressMap).toEqual({});
  });

  it('does not dispatch progress or completion transactions after destruction', async () => {
    let request: IImagePropsUploadOption;
    pasteImages(editor, {onImageUpload: option => { request = option; }}, paste('', ['pending.png']));
    const dispatch = vi.spyOn(editor.view, 'dispatch');
    editor.destroy();
    dispatch.mockClear();
    request!.onProgress?.({percent: 75});
    request!.onSuccess?.({data: '/late.png'});
    await Promise.resolve();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('restores WeCom text from a trusted file-only paste and fills the one empty line', async () => {
    readText.mockResolvedValue('标题\r\n甲\r\n\r\n乙');
    const event = paste();
    const upload = vi.fn(() => 'test.png');
    expect(pasteImages(editor, {onImageUpload: upload}, event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(content()).toBe('标题\n甲\n[img]\n乙'));
    expect(upload).toHaveBeenCalledOnce();
    expect(editor.state.doc.child(2).firstChild?.attrs.src).toBe('test.png');
  });

  it('keeps the image locally when clipboard permission is denied', async () => {
    readText.mockRejectedValue(new Error('denied'));
    pasteImages(editor, {}, paste());
    await vi.waitFor(() => expect(editor.state.doc.firstChild?.firstChild?.attrs.src)
      .toMatch(/^data:image\/png;base64,/));
  });

  it('keeps marker order even when callbacks finish in reverse order', async () => {
    const uploads: IImagePropsUploadOption[] = [];
    pasteImages(editor, {onImageUpload: option => {uploads.push(option);}},
      paste('a\uFFFCb\uFFFCc', ['1.png', '2.png']));
    expect(content()).toBe('a[img]b[img]c');
    uploads[1].onSuccess?.({data: 'second.png'});
    uploads[0].onSuccess?.({data: 'first.png'});
    await vi.waitFor(() => {
      expect(editor.state.doc.firstChild?.child(1).attrs.src).toBe('first.png');
      expect(editor.state.doc.firstChild?.child(3).attrs.src).toBe('second.png');
    });
    expect(readText).not.toHaveBeenCalled();
  });

  it('does not split unmarked text or drop it on upload errors', async () => {
    pasteImages(editor, {onImageUpload: async () => {throw new Error();}}, paste('aaabbb'));
    await vi.waitFor(() => expect(editor.state.doc.firstChild?.lastChild?.attrs.isError).toBe(true));
    expect(content()).toBe('aaabbb[img]');
  });

  it('respects upload vetoes without moving other images to rejected slots', () => {
    pasteImages(editor, {
      onImageBeforeUpload: file => file.name === '2.png',
      onImageUpload: () => 'second.png',
    }, paste('a\uFFFCb\uFFFCc', ['1.png', '2.png']));
    expect(content()).toBe('ab[img]c');
  });

  it('does not read unrelated clipboard text for normal screenshots or synthetic events', () => {
    pasteImages(editor, {}, paste('', ['image.png']));
    pasteImages(editor, {}, paste('', [screenshot], false));
    expect(readText).not.toHaveBeenCalled();
    expect(content()).toBe('[img][img]');
  });

  it('does not overwrite edits while the browser is asking for permission', async () => {
    readText.mockResolvedValue('old');
    pasteImages(editor, {}, paste());
    editor.commands.insertContent('new');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(content()).toBe('new');
  });

  it('leaves read-only documents untouched', () => {
    editor.setEditable(false);
    expect(pasteImages(editor, {}, paste())).toBe(false);
    expect(readText).not.toHaveBeenCalled();
  });
});
