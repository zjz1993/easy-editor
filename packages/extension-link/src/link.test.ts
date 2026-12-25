import {Editor, Mark, Node, type JSONContent} from '@tiptap/core';
import {afterEach, describe, expect, it, vi} from 'vitest';
import CustomLink from './customLink';
import {isAllowedUri, type LinkOptions} from './link';

vi.mock('./LinkToolbar.tsx', () => ({default: () => null}));

const url = 'https://example.org/docs?a=1&b=2';
let editor: Editor;

function mount(content: string | JSONContent = '<p></p>', options: Partial<LinkOptions> = {}) {
  editor = new Editor({
    extensions: [
      Node.create({name: 'doc', content: 'block+'}),
      Node.create({name: 'paragraph', group: 'block', content: 'inline*', renderHTML: () => ['p', 0], parseHTML: () => [{tag: 'p'}]}),
      Node.create({name: 'text', group: 'inline'}),
      Mark.create({name: 'code', code: true, renderHTML: () => ['code', 0]}),
      CustomLink.configure(options),
    ],
    content,
  });
}

function links() {
  return Array.from(editor.view.dom.querySelectorAll('a'), a => [a.textContent, a.getAttribute('href')]);
}

afterEach(() => {
  editor?.destroy();
  vi.restoreAllMocks();
});

describe('链接编辑与回显', () => {
  it('解析 HTML 实体并保留显式跳转目标', () => {
    mount('<p>查看<a href="https://example.org/docs?a=1&amp;b=2" target="_self">文档</a></p>');
    expect(links()).toEqual([['文档', url]]);
    expect(editor.getHTML()).toContain('target="_self"');
    expect(editor.getHTML()).toContain('a=1&amp;b=2');
  });

  it.each([null, 'https://example.com/preferred'])('兼容旧 JSON 的 link 字段，优先使用 href %#', href => {
    mount({type: 'doc', content: [{type: 'paragraph', content: [
      {type: 'text', text: '文档', marks: [{type: 'link', attrs: {link: url, href}}]},
    ]}]});
    expect(links()).toEqual([['文档', href ?? url]]);
    const anchor = editor.view.dom.querySelector('a')!;
    expect(anchor.hasAttribute('link')).toBe(false);
    expect(anchor.relList.contains('noopener')).toBe(true);
  });

  it('设置链接只替换选中文字，取消时保留文字', () => {
    mount('<p>甲旧乙</p>');
    editor.commands.setTextSelection({from: 2, to: 3});
    editor.commands.setLink({href: url, text: '新文档'});
    expect(editor.getText()).toBe('甲新文档乙');
    expect(links()).toEqual([['新文档', url]]);
    editor.commands.unsetLink();
    expect(links()).toEqual([]);
    expect(editor.getText()).toBe('甲新文档乙');
  });

  it('切换链接标记不改变正文', () => {
    mount('<p>资料</p>');
    editor.commands.selectAll();
    editor.commands.toggleLink({href: url});
    expect(links()).toEqual([['资料', url]]);
    editor.commands.toggleLink({href: url});
    expect(links()).toEqual([]);
    expect(editor.getText()).toBe('资料');
  });

  it('自定义地址过滤规则同时作用于解析和切换命令', () => {
    mount('<p><a href="https://other.example">资料</a></p>', {
      isAllowedUri: href => href === url,
    });
    expect(links()).toEqual([]);
    editor.commands.selectAll();
    expect(editor.commands.toggleLink({href: 'https://other.example'})).toBe(false);
    expect(editor.getText()).toBe('资料');
    expect(editor.commands.toggleLink({href: url})).toBe(true);
    expect(links()).toEqual([['资料', url]]);
  });

  it('自定义协议仅在显式允许后可用', () => {
    expect(isAllowedUri('notes://record/1')).toBeFalsy();
    expect(isAllowedUri('notes://record/1', [{scheme: 'notes'}])).toBeTruthy();
  });
});

describe('链接输入与输出策略', () => {
  it.each(['', 'notes://record/1'])('导入不符合默认策略的地址时只保留正文 %#', href => {
    mount(`<p>甲<a href="${href}">资料</a>乙</p>`);
    expect(editor.getHTML()).toBe('<p>甲资料乙</p>');
  });

  it.each(['href', 'link'])('JSON 的 %s 字段也遵循自定义输出策略', key => {
    mount({type: 'doc', content: [{type: 'paragraph', content: [
      {type: 'text', text: '外部资料', marks: [{type: 'link', attrs: {[key]: 'https://other.example'}}]},
    ]}]}, {isAllowedUri: href => href === url});
    expect(links()).toEqual([['外部资料', '']]);
    expect(editor.getHTML()).not.toContain('other.example');
  });

  it('指定协议允许导入和再次导出，默认校验沿用配置', () => {
    mount('<p><a href="notes://record/1">资料</a></p>', {
      protocols: ['notes'],
      isAllowedUri: (href, ctx) => ctx.defaultValidate(href),
    });
    expect(links()).toEqual([['资料', 'notes://record/1']]);
    expect(editor.getHTML()).toContain('href="notes://record/1"');
  });
});

describe('自动识别与粘贴', () => {
  it.each(['example.org', '(example.org)', '[example.org]'])('在空格后识别 %s，排除括号', input => {
    mount('<p></p>', {defaultProtocol: 'https'});
    editor.commands.insertContent(input);
    expect(links()).toEqual([]);
    editor.commands.insertContent(' ');
    expect(links()).toEqual([['example.org', 'https://example.org']]);
    expect(editor.getText()).toBe(input + ' ');
  });

  it.each(['example.com1 ', '普通文本 ', '   '])('不把非完整网址转换成链接 %#', input => {
    mount();
    editor.view.dispatch(editor.state.tr.insertText(input));
    expect(links()).toEqual([]);
    expect(editor.getText()).toBe(input);
  });

  it('行内代码中的网址不自动转换', () => {
    mount();
    editor.commands.setMark('code');
    editor.commands.insertContent('example.org ');
    expect(links()).toEqual([]);
    expect(editor.getHTML()).toContain('<code>');
  });

  it.each([{autolink: false}, {shouldAutoLink: () => false}])('遵循自动识别开关和过滤规则 %#', options => {
    mount('<p></p>', options);
    editor.commands.insertContent('https://example.org ');
    expect(links()).toEqual([]);
  });

  it('粘贴整段文字时给两个网址分别加标记，保留其余文字', () => {
    mount();
    const line = 'See https://example.org/a and https://example.net/b';
    editor.view.pasteText(line);
    expect(editor.getText()).toBe(line);
    expect(links()).toEqual([
      ['https://example.org/a', 'https://example.org/a'],
      ['https://example.net/b', 'https://example.net/b'],
    ]);
  });
});

describe('链接点击', () => {
  function click(selector: string, button = 0) {
    const target = editor.view.dom.querySelector(selector)!;
    const event = new MouseEvent('click', {button});
    Object.defineProperty(event, 'target', {value: target});
    return editor.view.someProp('handleClick', handler => handler(editor.view, 1, event));
  }

  it('左键按指定目标打开对应链接', () => {
    mount('<p>前文<a href="https://example.org/docs" target="_self">详情</a></p>');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    expect(click('a')).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith('https://example.org/docs', '_self');
  });

  it('右键、正文和只读状态都不由插件打开新窗口', () => {
    mount('<p><a href="https://example.org/docs">详情</a></p>');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    click('a', 2);
    click('p');
    editor.setEditable(false);
    click('a');
    expect(open).not.toHaveBeenCalled();
  });
});

it.each([true, false])('自动链接仅处理本地编辑，远端标记 %s', remote => {
  mount();
  const tr = editor.state.tr.insertText('https://example.org ');
  if (remote) tr.setMeta('y-sync$', {isChangeOrigin: true});
  editor.view.dispatch(tr);
  expect(links()).toHaveLength(remote ? 0 : 1);
});
