import {message} from '@textory/editor-common-ui';
import type {RcFile} from 'rc-upload/es/interface';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  checkMaxSize, getFilesFromEvent, isRichTextFormatMIME, isWindows, parseMIMEType, smartClipboardCopy,
} from './clipboard';
import {schema} from './testSchema';

vi.mock('@textory/editor-common-ui', () => ({
  message: {success: vi.fn(), error: vi.fn()},
  doDownloadByUrl: vi.fn(),
  isEsc: vi.fn(),
}));
vi.mock('react-intl-universal', () => ({
  default: {get: (key: string, params?: {maxSize: number}) =>
    params ? `${key}:${params.maxSize}` : key},
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('smartClipboardCopy', () => {
  function mockClipboard() {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', {clipboard: {write}});
    vi.stubGlobal('ClipboardItem', class {
      constructor(readonly data: Record<string, Blob>) {}
    });
    return write;
  }

  it('同时写入原 HTML 和可粘贴到电子表格的纯文本', async () => {
    const html = '<style>p {}</style><script>ignored()</script>' +
      '<table><tr><th>A&nbsp;B</th><td><b>C</b></td></tr><tr><td>D</td></tr></table>';
    const write = mockClipboard();
    await smartClipboardCopy(html);
    expect(write).toHaveBeenCalledOnce();
    const [{data}] = write.mock.calls[0][0];
    expect(await data['text/html'].text()).toBe(html);
    expect(await data['text/plain'].text()).toBe('A B\tC\t\nD');
    expect(message.success).toHaveBeenCalledWith('common.copy.success');
  });

  it('调用者显式传空文本时不回填 HTML 内容', async () => {
    const write = mockClipboard();
    await smartClipboardCopy('<p>内容</p>', '');
    const [{data}] = write.mock.calls[0][0];
    expect(await data['text/plain'].text()).toBe('');
  });

  it('剪贴板拒绝写入时只显示错误提示', async () => {
    mockClipboard().mockRejectedValueOnce(new Error('denied'));
    await smartClipboardCopy('text');
    expect(message.error).toHaveBeenCalledWith('common.copy.fail');
    expect(message.success).not.toHaveBeenCalled();
  });

  it.each(['成功', '返回失败', '抛错'])('旧浏览器复制%s后移除临时输入框', async outcome => {
    vi.stubGlobal('navigator', {});
    const body = document.createElement('body');
    const execCommand = vi.fn(() => {
      if (outcome === '抛错') throw new Error('denied');
      return outcome === '成功';
    });
    const select = vi.spyOn(HTMLTextAreaElement.prototype, 'select');
    vi.stubGlobal('document', {body, createElement: document.createElement.bind(document), execCommand});
    await smartClipboardCopy('<p>A</p>', 'B');
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(select.mock.instances[0]).toHaveProperty('value', 'B');
    expect(body.childElementCount).toBe(0);
    if (outcome === '成功') expect(message.error).not.toHaveBeenCalled();
    else expect(message.error).toHaveBeenCalledWith('common.copy.fail');
  });
});

describe('getFilesFromEvent', () => {
  const view = {state: {schema}, dom: {editor: {schema}}};
  const file = new File(['abc'], 'test.txt');
  const event = (data = {}) => ({
    nativeEvent: null, dataTransfer: null,
    clipboardData: {types: [], files: [], items: [], getData: () => '', ...data},
  });

  it('缺失传输数据或没有文件时不拦截粘贴', () => {
    expect(getFilesFromEvent(null, view)).toBeUndefined();
    expect(getFilesFromEvent({...event(), clipboardData: null}, view)).toEqual([]);
    expect(getFilesFromEvent(event(), view)).toEqual([]);
  });

  it('React 原生拖放事件按顺序提取 files，避免与 items 重复', () => {
    const other = new File([], 'b');
    const dataTransfer = event({files: [file, other], items: [{kind: 'file'}]}).clipboardData;
    expect(getFilesFromEvent({...event(), nativeEvent: {dataTransfer}}, view)).toEqual([file, other]);
  });

  it('回退到 items 时跳过字符串和读取失败的文件', () => {
    const items = [
      {kind: 'string'},
      {kind: 'file', getAsFile: () => null},
      {kind: 'file', getAsFile: () => file},
    ];
    expect(getFilesFromEvent(event({items}), view)).toEqual([file]);
  });

  it('带 RTF 的混合内容交给富文本处理', () => {
    const data = event({types: ['text/html', 'Text/RTF'], files: [file]});
    expect(getFilesFromEvent(data, view)).toEqual([]);
    expect(isRichTextFormatMIME('text/rtf-extra')).toBe(false);
  });

  it('Excel 表格优先于附带文件，保留单元格内容', () => {
    const html = '<table class="excel"><tr><td>001</td></tr></table>';
    const data = event({getData: (type: string) => type === 'text/html' ? html : '', files: [file]});
    const [table] = getFilesFromEvent(data, view);
    expect(table.type.name).toBe('table');
    expect(table.textContent).toBe('001');
  });

  it('普通 HTML 含 excel 字样时仍能提取附件', () => {
    const data = event({getData: () => '<p>excel</p>', files: [file]});
    expect(getFilesFromEvent(data, view)).toEqual([file]);
  });
});

describe('剪贴板文件限制', () => {
  const file = Object.assign(new File([new Uint8Array(1024)], 'a'), {uid: 'a'}) as RcFile;

  it('按 KB 判定上限，零表示无限制', async () => {
    await expect(checkMaxSize(file, 1)).resolves.toBe(file);
    await expect(checkMaxSize(file, 0)).resolves.toBe(file);
    await expect(checkMaxSize(file, 0.5)).rejects.toThrow('clipboard.file.size.exceed:0.5');
  });

  it('区分合法与格式错误的 MIME', () => {
    expect(parseMIMEType('image/png')).toEqual(['image', 'png']);
    expect(parseMIMEType('text')).toEqual(['', '']);
    expect(parseMIMEType('a/b/c')).toEqual(['', '']);
    expect(parseMIMEType(null)).toBe('');
  });

  it('区分 Windows 与其他平台', () => {
    vi.stubGlobal('navigator', {userAgent: 'Mozilla/5.0 (Windows NT 10.0)'});
    expect(isWindows()).toBe(true);
    vi.stubGlobal('navigator', {userAgent: 'Mozilla/5.0 (Macintosh)'});
    expect(isWindows()).toBe(false);
  });
});
