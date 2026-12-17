import type {JSONContent} from '@tiptap/core';
import {message} from '@textory/editor-common-ui';
import JSZip from 'jszip';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {generateDOCX} from './generator';
import {exportWORD} from './index';

vi.mock('@textory/editor-common-ui', () => ({
  IntlComponent: {get: (key: string) => key},
  message: {warning: vi.fn(), error: vi.fn()},
}));

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const src = `data:image/png;base64,${png}`;
const text = (value: string) => ({type: 'text', text: value});
const para = (value: string) => ({type: 'paragraph', content: [text(value)]});

async function unpack(content: JSONContent[], watermark?: {image: string}) {
  const bytes = await generateDOCX({type: 'doc', content}, {
    title: '项目周报',
    outputType: 'arraybuffer',
    watermark,
  });
  const zip = await JSZip.loadAsync(bytes, {checkCRC32: true});
  async function xml(path: string) {
    const file = zip.file(path);
    if (!file) throw new Error(`Missing ${path}`);
    return new DOMParser().parseFromString(await file.async('string'), 'application/xml');
  }
  const doc = await xml('word/document.xml');
  const rels = await xml('word/_rels/document.xml.rels');
  const targets = new Map(Array.from(rels.getElementsByTagName('Relationship'), node =>
    [node.getAttribute('Id'), node.getAttribute('Target')] as const));
  const links = Array.from(doc.getElementsByTagName('w:hyperlink'), node => ({
    label: node.textContent,
    href: targets.get(node.getAttribute('r:id')),
  }));
  return {doc, zip, xml, links, targets};
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('生成 Word 文档', () => {
  it('标题写入文档属性和正文，保留二级标题、行内格式和换行', async () => {
    const {doc, xml} = await unpack([
      {type: 'heading', attrs: {level: 2}, content: [text('里程碑')]},
      {type: 'paragraph', content: [
        {...text('重点'), marks: [{type: 'bold'}, {type: 'italic'}, {type: 'underline'},
          {type: 'strike'}, {type: 'textStyle', attrs: {color: 'rgb(18, 52, 86)'}}]},
        {type: 'hardBreak'}, text('下一行'),
      ]},
    ]);
    const meta = await xml('docProps/core.xml');
    expect(meta.getElementsByTagName('dc:title')[0].textContent).toBe('项目周报');
    const paragraphs = doc.getElementsByTagName('w:p');
    expect(paragraphs[0].textContent).toBe('项目周报');
    expect(paragraphs[1].getElementsByTagName('w:pStyle')[0].getAttribute('w:val')).toBe('Heading2');
    const body = paragraphs[2];
    for (const tag of ['b', 'i', 'u', 'strike', 'br']) expect(body.getElementsByTagName('w:' + tag)).toHaveLength(1);
    expect(body.getElementsByTagName('w:color')[0].getAttribute('w:val')).toBe('123456');
    expect(body.textContent).toBe('重点下一行');
  });

  it('链接、附件和无封面视频各自关联正确目标，未上传的文件保留名称', async () => {
    const href = 'https://example.org/?a=1&b=2';
    const {doc, links} = await unpack([
      {type: 'paragraph', content: [{...text('资料'), marks: [{type: 'link', attrs: {href}}]}]},
      {type: 'file', attrs: {name: '表格.xlsx', src: 'https://example.org/a.xlsx'}},
      {type: 'file', attrs: {name: '上传中.pdf'}},
      {type: 'video', attrs: {name: '演示', src: 'https://example.org/demo.mp4'}},
    ]);
    expect(links).toEqual([
      {label: '资料', href},
      {label: '表格.xlsx', href: 'https://example.org/a.xlsx'},
      {label: expect.stringContaining('演示'), href: 'https://example.org/demo.mp4'},
    ]);
    expect(doc.documentElement.textContent).toContain('上传中.pdf');
  });

  it('自定义起始编号和嵌套项目符号分别使用正确的编号定义', async () => {
    const {doc, xml} = await unpack([{type: 'orderedList', attrs: {start: 5}, content: [
      {type: 'listItem', content: [para('主项'), {type: 'bulletList', content: [
        {type: 'listItem', content: [para('子项')]},
      ]}]},
      {type: 'listItem', content: [para('下一项')]},
    ]}]);
    const numbering = await xml('word/numbering.xml');
    const value = (parent: Element, tag: string) => parent.getElementsByTagName(tag)[0].getAttribute('w:val');
    const definitions = Array.from(doc.getElementsByTagName('w:numPr'), props => {
      const id = value(props, 'w:numId');
      const num = Array.from(numbering.getElementsByTagName('w:num')).find(n => n.getAttribute('w:numId') === id)!;
      const abstractId = value(num, 'w:abstractNumId');
      const abstract = Array.from(numbering.getElementsByTagName('w:abstractNum'))
        .find(n => n.getAttribute('w:abstractNumId') === abstractId)!;
      const level = Number(value(props, 'w:ilvl'));
      const rule = abstract.getElementsByTagName('w:lvl')[level];
      return {level, format: value(rule, 'w:numFmt'), start: value(rule, 'w:start')};
    });
    expect(definitions).toEqual([
      {level: 0, format: 'decimal', start: '5'},
      expect.objectContaining({level: 1, format: 'bullet'}),
      {level: 0, format: 'decimal', start: '5'},
    ]);
  });

  it('保留表格行列、表头和列宽，连续表格之间有空段落', async () => {
    const table = {type: 'table', attrs: {cols: [80, 120]}, content: [
      {type: 'tableRow', content: [
        {type: 'tableHeader', content: [para('项目')]},
        {type: 'tableHeader', content: [para('状态')]},
      ]},
      {type: 'tableRow', content: [
        {type: 'tableCell', content: [para('评审')]},
        {type: 'tableCell', content: [para('通过')]},
      ]},
    ]};
    const {doc} = await unpack([table, table]);
    const tables = doc.getElementsByTagName('w:tbl');
    expect(tables).toHaveLength(2);
    expect(tables[0].nextElementSibling?.localName).toBe('p');
    expect(tables[0].getElementsByTagName('w:tr')).toHaveLength(2);
    expect(Array.from(tables[0].getElementsByTagName('w:tc'), c => c.textContent))
      .toEqual(['项目', '状态', '评审', '通过']);
    expect(Array.from(tables[0].getElementsByTagName('w:gridCol'), c => c.getAttribute('w:w')))
      .toEqual(['1200', '1800']);
  });

  it('行内图片关联的媒体文件与输入字节相同，图文顺序不变', async () => {
    const {doc, zip, targets} = await unpack([{type: 'paragraph', content: [
      text('前'), {type: 'image', attrs: {src, width: 120, height: 60}}, text('后'),
    ]}]);
    const p = doc.getElementsByTagName('w:p')[1];
    expect(Array.from(p.getElementsByTagName('w:r'), node => node.textContent)).toEqual(['前', '', '后']);
    const id = p.getElementsByTagName('a:blip')[0].getAttribute('r:embed');
    const media = zip.file('word/' + targets.get(id));
    expect(await media?.async('base64')).toBe(png);
  });

  it('图片请求失败仍能导出前后正文和占位说明', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const {doc} = await unpack([para('之前'), {type: 'image', attrs: {src: 'https://example.org/x.png'}}, para('之后')]);
    expect(doc.documentElement.textContent).toContain('之前图片加载失败之后');
    expect(doc.getElementsByTagName('w:drawing')).toHaveLength(0);
  });

  it('多行代码保留缩进，不因末尾换行多出一行', async () => {
    const {doc} = await unpack([{type: 'codeBlock', content: [text('if (ok)\n  save()\n')]}]);
    const code = doc.getElementsByTagName('w:p')[1];
    expect(code.getElementsByTagName('w:br')).toHaveLength(1);
    expect(code.textContent).toBe('if (ok)  save()');
  });

  it('勾选与未勾选的任务可区分，保持任务顺序', async () => {
    const {doc} = await unpack([{type: 'taskList', content: [
      {type: 'taskItem', attrs: {checked: true}, content: [para('设计')]},
      {type: 'taskItem', attrs: {checked: false}, content: [para('开发')]},
    ]}]);
    expect(doc.documentElement.textContent).toContain('☑ 设计☐ 开发');
  });

  it('图片水印放在页眉，正文不包含水印图片', async () => {
    const {doc, xml} = await unpack([para('正文')], {image: src});
    expect(doc.getElementsByTagName('w:headerReference')).toHaveLength(1);
    expect(doc.getElementsByTagName('w:drawing')).toHaveLength(0);
    const header = await xml('word/header1.xml');
    expect(header.getElementsByTagName('w:drawing')).toHaveLength(1);
  });

  it('缺少文档标题时提示并跳过下载', async () => {
    const onExportStarted = vi.fn();
    const onExportComplete = vi.fn();
    await exportWORD({data: {content: {type: 'doc', content: [para('正文')]}}, onExportStarted, onExportComplete});
    expect(message.warning).toHaveBeenCalledWith('export.warning.missing_required');
    expect(onExportStarted).not.toHaveBeenCalled();
    expect(onExportComplete).not.toHaveBeenCalled();
  });
});
