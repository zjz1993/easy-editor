import {Editor, Node} from '@tiptap/core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {IImagePropsUploadOption} from '@textory/context';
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
    ],
  });
});
afterEach(() => {
  editor.destroy();
  vi.restoreAllMocks();
});

describe('image paste without a mounted toolbar', () => {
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
