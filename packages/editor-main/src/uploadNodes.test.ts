import {Editor} from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {AttachmentExtension} from '@textory/extension-image';
import {VideoExtension} from '@textory/extension-video';
import {FileExtension} from '@textory/extension-file';
import {UploadExtension} from '@textory/extension-upload';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

// 只隔离 React 视图，保留真实的节点 schema、插入和更新命令。
vi.mock('../../extension-image/src/ImageView.tsx', () => ({default: () => null}));
vi.mock('../../extension-video/src/VideoView.tsx', () => ({default: () => null}));
vi.mock('../../extension-file/src/FileView.tsx', () => ({default: () => null}));

let editor: Editor;
beforeEach(() => {
  editor = new Editor({
    extensions: [StarterKit, UploadExtension, AttachmentExtension, VideoExtension, FileExtension],
  });
});
afterEach(() => {
  editor.destroy();
  vi.restoreAllMocks();
});

describe.each(['image', 'video', 'file'] as const)('%s 上传节点', kind => {
  function insert(key: string) {
    const attrs = {id: 'id-' + key, uploadKey: key, name: 'same', src: kind === 'file' ? '' : 'blob:' + key};
    const commands = editor.commands;
    if (kind === 'image') return commands.setImage(attrs);
    if (kind === 'video') return commands.setVideo(attrs);
    return commands.setFile(attrs);
  }

  function update(key: string, attrs: {src?: string; isError?: boolean}) {
    const commands = editor.commands;
    if (kind === 'image') return commands.updateImageByUploadKey(key, attrs);
    if (kind === 'video') return commands.updateVideoByUploadKey(key, attrs);
    return commands.updateFileByUploadKey(key, attrs);
  }

  function find(key: string) {
    let pos: number | undefined;
    editor.state.doc.descendants((node, offset) => {
      if (node.type.name === kind && node.attrs.uploadKey === key) pos = offset;
    });
    if (pos === undefined) throw new Error(`Missing ${kind}: ${key}`);
    return {pos, node: editor.state.doc.nodeAt(pos)!};
  }

  function remove(key: string) {
    const {pos, node} = find(key);
    editor.commands.deleteRange({from: pos, to: pos + node.nodeSize});
  }

  it('同名文件逆序完成，节点 ID 被重写后仍按请求回填', () => {
    expect(insert('first')).toBe(true);
    expect(insert('second')).toBe(true);
    const {pos, node} = find('first');
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, {...node.attrs, id: 'rewritten'}));
    expect(update('second', {src: '/b'})).toBe(true);
    expect(find('first').node.attrs.src).not.toBe('/b');
    expect(update('first', {src: '/a'})).toBe(true);
    expect(find('first').node.attrs).toMatchObject({id: 'rewritten', src: '/a', isError: false});
    expect(find('second').node.attrs.src).toBe('/b');
  });

  it('上传中删除节点后，迟到的成功和失败均不修改其他文件', () => {
    insert('removed');
    insert('kept');
    remove('removed');
    const doc = editor.getJSON();
    expect(update('removed', {src: '/late'})).toBe(false);
    expect(update('removed', {isError: true})).toBe(false);
    expect(editor.getJSON()).toEqual(doc);
    expect(update('kept', {src: '/kept'})).toBe(true);
    expect(find('kept').node.attrs.src).toBe('/kept');
  });

  it('删除失败占位并重新上传，同名新文件不受旧通知影响', () => {
    insert('old');
    update('old', {isError: true, src: undefined});
    expect(find('old').node.attrs.isError).toBe(true);
    remove('old');
    insert('retry');
    expect(update('retry', {src: '/ok'})).toBe(true);
    expect(update('old', {src: '/stale'})).toBe(false);
    expect(find('retry').node.attrs).toMatchObject({src: '/ok', isError: false});
  });

  it('空请求标识不会覆盖其他节点', () => {
    insert('active');
    const original = editor.getJSON();
    expect(update('', {src: '/unexpected'})).toBe(false);
    expect(editor.getJSON()).toEqual(original);
  });

  if (kind !== 'file') {
    it('替换预览时仅释放对应的临时地址', () => {
      const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      insert('pending');
      insert('done');
      update('done', {src: '/remote'});
      update('done', {src: '/new'});
      expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:done');
      expect(find('pending').node.attrs.src).toBe('blob:pending');
    });
  }
});
