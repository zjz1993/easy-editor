import type {Editor} from '@tiptap/core';
import JSZip from 'jszip';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {message} from '@textory/editor-common-ui';
import {docxToHTML, importWORD} from './index';
import {uploadImage} from './converter';

vi.mock('@textory/editor-common-ui', () => ({
  IntlComponent: {get: (key: string) => key},
  message: {warning: vi.fn(), error: vi.fn()},
}));

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

async function fixture(body: string, relationships = '', numbering = '') {
  const zip = new JSZip();
  zip.file('word/document.xml', `
    <w:document xmlns:w="${word}" xmlns:r="${rel}"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
      xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
      <w:body>${body}</w:body>
    </w:document>`);
  if (relationships) {
    zip.file('word/_rels/document.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`);
    zip.file('word/media/pixel.png', png, {base64: true});
  }
  if (numbering) zip.file('word/numbering.xml', `<w:numbering xmlns:w="${word}">${numbering}</w:numbering>`);
  return zip.generateAsync({type: 'arraybuffer'});
}

const para = (text: string, properties = '') =>
  `<w:p><w:pPr>${properties}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
const item = (text: string, id: number) =>
  para(text, `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`);
const drawing = (id: string) => `<w:r><w:drawing><wp:inline>
  <wp:extent cx="952500" cy="476250"/><a:blip r:embed="${id}"/>
</wp:inline></w:drawing></w:r>`;
const imageRel = (id: string, target = 'media/pixel.png') =>
  `<Relationship Id="${id}" Type="${rel}/image" Target="${target}"/>`;

function importOptions(file: File) {
  const setContent = vi.fn();
  const getJSON = vi.fn(() => ({type: 'doc'}));
  return {
    file,
    editor: {commands: {setContent}, getJSON} as unknown as Editor,
    onImportStarted: vi.fn(),
    onImportFailed: vi.fn(),
    onImportComplete: vi.fn(),
  };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('DOCX 转 HTML', () => {
  it.each([['Title', 'h1'], ['heading2', 'h2'], ['Heading9', 'h6'], ['Normal', 'p']])(
    '保留段落样式 %s 和转义后的正文', async (style, tag) => {
      const data = await fixture(para('甲 &amp; 乙 &lt;3', `<w:pStyle w:val="${style}"/>`));
      expect(await docxToHTML(new File([data], 'notes.docx'))).toBe(`<${tag}>甲 &amp; 乙 &lt;3</${tag}>`);
    },
  );

  it('组合字符格式、制表符和换行不会影响后一段', async () => {
    const data = await fixture(`<w:p><w:r><w:rPr><w:b/><w:i/><w:u/><w:strike/>
      <w:color w:val="123456"/><w:highlight w:val="yellow"/></w:rPr>
      <w:t>重点</w:t><w:tab/><w:br/></w:r></w:p>` + para('正文'));
    const html = await docxToHTML(data);
    for (const tag of ['strong', 'em', 'u', 's']) expect(html).toContain(`<${tag}>`);
    expect(html).toContain('color:#123456');
    expect(html).toContain('background-color:');
    expect(html).toContain('重点&nbsp;&nbsp;&nbsp;&nbsp;<br/>');
    expect(html).toMatch(/<p>正文<\/p>$/);
  });

  it('相邻编号合并为有序列表，切换项目符号、取消编号时关闭前一组', async () => {
    const numbers = `<w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0">
      <w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
      <w:num w:numId="3"><w:abstractNumId w:val="7"/></w:num>`;
    const data = await fixture(item('甲', 3) + item('乙', 3) + item('丙', 4) + item('结尾', 0), '', numbers);
    expect(await docxToHTML(data)).toBe('<ol><li>甲</li><li>乙</li></ol><ul><li>丙</li></ul><p>结尾</p>');
  });

  it('表格前和单元格内的列表分别闭合，保留单元格顺序', async () => {
    const data = await fixture(item('表前', 1) + `<w:tbl><w:tr><w:tc>${item('甲', 1)}</w:tc>
      <w:tc>${para('乙')}${para('丙')}</w:tc></w:tr></w:tbl>` + para('表后'));
    expect(await docxToHTML(data)).toBe('<ul><li>表前</li></ul><table><tbody><tr>' +
      '<td><ul><li>甲</li></ul></td><td><p>乙</p><p>丙</p></td></tr></tbody></table><p>表后</p>');
  });

  it('保留外部超链接的原始地址、参数和文字', async () => {
    const data = await fixture(
      '<w:p><w:hyperlink r:id="r1"><w:r><w:t>资料</w:t></w:r></w:hyperlink></w:p>',
      `<Relationship Id="r1" Type="${rel}/hyperlink" TargetMode="External" Target="https://example.org/?a=1&amp;b=2"/>`,
    );
    expect(await docxToHTML(data)).toBe('<p><a href="https://example.org/?a=1&amp;b=2">资料</a></p>');
  });

  it('找不到超链接关系时仍保留可读文字', async () => {
    const data = await fixture('<w:p><w:hyperlink r:id="missing"><w:r><w:t>资料</w:t></w:r></w:hyperlink></w:p>');
    expect(await docxToHTML(data)).toBe('<p>资料</p>');
  });

  it.each(['media/pixel.png', '/word/media/pixel.png', 'word/media/pixel.png'])(
    '从 %s 读取图片字节并换算显示尺寸', async (path) => {
      const data = await fixture(`<w:p>${drawing('p1')}</w:p>`, imageRel('p1', path));
      const html = await docxToHTML(data);
      expect(html).toContain(`src="data:image/png;base64,${png}"`);
      expect(html).toContain('width="100"');
      expect(html).toContain('height="50"');
    },
  );

  it('缺失图片关系和文件时保留相邻文字', async () => {
    const data = await fixture(`<w:p>${drawing('x')}${drawing('y')}<w:r><w:t>后文</w:t></w:r></w:p>`,
      imageRel('y', 'media/missing.png'));
    expect(await docxToHTML(data)).toBe('<p>后文</p>');
  });
});

describe('导入到编辑器', () => {
  it.each(['旧版.doc', '损坏.docx', '缺正文.docx'])('%s 导入失败时不覆盖已有文档', async (name) => {
    const bytes = name === '缺正文.docx'
      ? await new JSZip().file('word/styles.xml', '<styles/>').generateAsync({type: 'arraybuffer'})
      : 'invalid zip';
    const options = importOptions(new File([bytes], name));
    await importWORD(options);
    expect(options.onImportStarted).toHaveBeenCalledOnce();
    expect(options.onImportFailed).toHaveBeenCalledWith(expect.any(Error));
    expect(options.editor.commands.setContent).not.toHaveBeenCalled();
    expect(options.onImportComplete).not.toHaveBeenCalled();
    expect(message.error).toHaveBeenCalledOnce();
  });

  it('单张图片上传失败时保留占位和正文，成功图片使用远程地址', async () => {
    const data = await fixture(`<w:p>${drawing('a')}${drawing('b')}</w:p>` + para('尾段'),
      imageRel('a') + imageRel('b'));
    const options = importOptions(new File([data], '图文.DOCX'));
    const upload = vi.fn().mockResolvedValueOnce('https://example.org/ok.png').mockRejectedValueOnce(new Error('offline'));
    await importWORD({...options, imageUploadHandler: upload});
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0][0].file.type).toBe('image/png');
    const [html, config] = vi.mocked(options.editor.commands.setContent).mock.calls[0];
    expect(html).toContain('https://example.org/ok.png');
    expect(html).toContain('data-import-error="1"');
    expect(html).not.toContain('data:image');
    expect(html).toContain('<p>尾段</p>');
    expect(config).toEqual({emitUpdate: true});
    expect(message.warning).toHaveBeenCalledWith('word.import.image.partial.failed');
    expect(options.onImportComplete).toHaveBeenCalledWith({type: 'doc'});
    expect(options.onImportFailed).not.toHaveBeenCalled();
  });

  it('没有上传函数时提示内嵌图片可能被跳过', async () => {
    const data = await fixture(`<w:p>${drawing('a')}</w:p>`, imageRel('a'));
    const options = importOptions(new File([data], 'image.docx'));
    await importWORD(options);
    expect(message.warning).toHaveBeenCalledWith('word.import.image.skipped');
    expect(options.onImportComplete).toHaveBeenCalledOnce();
  });
});

describe('导入图片上传协议', () => {
  const file = new File(['image'], 'a.png');
  const url = 'https://example.org/a.png';

  it('回调和返回值同时存在时使用第一个成功结果', async () => {
    await expect(uploadImage(({onSuccess}) => {
      onSuccess?.({data: {id: 'a', url}});
      return 'https://example.org/late.png';
    }, file)).resolves.toBe(url);
  });

  it('上传返回空地址时拒绝，避免插入空链接', async () => {
    await expect(uploadImage(() => '', file)).rejects.toThrow();
  });
});

it('插入模式不替换整篇文档', async () => {
  const options = importOptions(new File([await fixture(para('正文'))], 'ok.docx'));
  const insertContent = vi.fn();
  Object.assign(options.editor.commands, {insertContent});
  await importWORD({...options, mode: 'insert'});
  expect(insertContent).toHaveBeenCalledWith('<p>正文</p>');
  expect(options.editor.commands.setContent).not.toHaveBeenCalled();
});
