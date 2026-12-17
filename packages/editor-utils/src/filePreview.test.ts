import {describe, expect, it} from 'vitest';
import {BLOCK_TYPES as B} from './constants';
import {
  isFileNode, isImageExt, isImageNode, isPreviewableImage, isVideoExt, isVideoNode,
  MAX_UPLOAD_IMAGE_SIZE, parseFileName,
} from './filePreview';
import {schema} from './testSchema';

describe('预览节点识别', () => {
  it.each([
    [B.IMG, isImageNode],
    [B.VIDEO, isVideoNode],
    [B.FILE, isFileNode],
  ] as const)('%s 支持节点、节点类型和名称，拒绝其他媒体和普通对象', (name, matches) => {
    for (const type of [B.IMG, B.VIDEO, B.FILE, B.P]) {
      expect(matches(schema.node(type))).toBe(type === name);
      expect(matches(schema.nodes[type])).toBe(type === name);
      expect(matches(type)).toBe(type === name);
    }
    expect(matches({name, type: {name}})).toBe(false);
  });
});

describe('文件预览', () => {
  it('图片扩展名忽略大小写，拒绝完整文件名、MIME 和不支持的格式', () => {
    for (const ext of ['PNG', 'Jpg', 'jpeg', 'GIF']) expect(isImageExt(ext)).toBe(true);
    for (const ext of ['a.jpg', 'image/png', 'svg', '']) expect(isImageExt(ext)).toBe(false);
  });

  it('视频兼容常见扩展名和 MIME 子类型，要求完整匹配', () => {
    for (const ext of ['MP4', 'WebM', 'mov', 'quicktime', 'x-msvideo', 'x-m4v']) {
      expect(isVideoExt(ext)).toBe(true);
    }
    for (const ext of ['mp4a', 'video/mp4', 'jpg', '']) expect(isVideoExt(ext)).toBe(false);
  });

  it('达到预览上限时仍可预览，多一个字节即拒绝', () => {
    const limit = MAX_UPLOAD_IMAGE_SIZE * 1024 * 1024;
    expect(isPreviewableImage({size: limit})).toBe(true);
    expect(isPreviewableImage({size: limit + 1})).toBe(false);
  });

  it.each([
    ['报告.修订版.PDF', '报告.修订版', 'PDF'],
    ['README', 'README', ''],
    ['note.', 'note', ''],
    ['.env', '', 'env'],
  ])('按最后一个点拆分 %s 并保留大小写', (file, name, ext) => {
    expect(parseFileName(file)).toEqual([name, ext]);
  });

  it('缺失文件名时不产生伪扩展名', () => {
    expect(parseFileName(null)).toEqual([]);
  });
});
