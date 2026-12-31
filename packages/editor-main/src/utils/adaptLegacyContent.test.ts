import {describe, expect, it} from 'vitest';
import type {JSONContent} from '@tiptap/core';
import {adaptLegacyContent} from './adaptLegacyContent';

/**
 * 旧编辑器（@digit-fe/digit-editor-new）JSON 兼容层的用例。
 * 形态取自 parity 工程的黄金旧文档（fixtures/legacy-docs/full-sample.json）。
 */

describe('adaptLegacyContent', () => {
  it('节点与 mark 的 snake_case 旧名全部换成 schema 名', () => {
    const legacy: JSONContent = {
      type: 'doc',
      content: [
        {type: 'quote', content: [{type: 'paragraph', content: [{type: 'text', text: '引用'}]}]},
        {
          type: 'unordered_list',
          content: [
            {type: 'list_item', content: [{type: 'paragraph', content: [{type: 'text', text: '项'}]}]},
          ],
        },
        {
          type: 'check_list',
          attrs: {id: 'list-1'},
          content: [
            {type: 'check_item', attrs: {checked: true}, content: [{type: 'paragraph'}]},
          ],
        },
        {
          type: 'table',
          attrs: {cols: [100, 100]},
          content: [
            {
              type: 'table_row',
              content: [
                {type: 'table_cell', attrs: {colspan: 1}, content: [{type: 'paragraph'}]},
                {type: 'table_header', content: [{type: 'paragraph'}]},
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: '下划线', marks: [{type: 'underlined'}]},
            {type: 'hard_break'},
          ],
        },
      ],
    };
    expect(adaptLegacyContent(legacy)).toEqual({
      type: 'doc',
      content: [
        {type: 'blockquote', content: [{type: 'paragraph', content: [{type: 'text', text: '引用'}]}]},
        {
          type: 'unorderedList',
          content: [
            // list_item 原样保留：本编辑器 schema 就有这个节点
            {type: 'list_item', content: [{type: 'paragraph', content: [{type: 'text', text: '项'}]}]},
          ],
        },
        {
          type: 'checkList',
          attrs: {id: 'list-1'},
          content: [
            {type: 'checkListItem', attrs: {checked: true}, content: [{type: 'paragraph'}]},
          ],
        },
        {
          type: 'table',
          attrs: {cols: [100, 100]},
          content: [
            {
              type: 'tableRow',
              content: [
                {type: 'tableCell', attrs: {colspan: 1}, content: [{type: 'paragraph'}]},
                {type: 'tableHeader', content: [{type: 'paragraph'}]},
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: '下划线', marks: [{type: 'underline'}]},
            {type: 'hardBreak'},
          ],
        },
      ],
    });
  });

  it('列表项按父节点决定：unorderedList 下保留 list_item，orderedList 下转 listItem', () => {
    const legacy: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'unordered_list',
          content: [{type: 'list_item', content: [{type: 'paragraph'}]}],
        },
        {
          type: 'ordered_list',
          content: [{type: 'list_item', content: [{type: 'paragraph'}]}],
        },
      ],
    };
    const adapted = adaptLegacyContent(legacy) as JSONContent & {content: Array<{type: string; content: Array<{type: string}>}>};
    expect(adapted.content[0].type).toBe('unorderedList');
    expect(adapted.content[0].content[0].type).toBe('list_item');
    expect(adapted.content[1].type).toBe('orderedList');
    expect(adapted.content[1].content[0].type).toBe('listItem');
  });

  it('attrs.align 换成 textAlign，已有 textAlign 时不覆盖', () => {
    const legacy: JSONContent = {
      type: 'doc',
      content: [{type: 'paragraph', attrs: {align: 'center'}, content: [{type: 'text', text: '居中'}]}],
    };
    expect(adaptLegacyContent(legacy)).toEqual({
      type: 'doc',
      content: [{type: 'paragraph', attrs: {textAlign: 'center'}, content: [{type: 'text', text: '居中'}]}],
    });
    const mixed: JSONContent = {
      type: 'doc',
      content: [{type: 'paragraph', attrs: {align: 'left', textAlign: 'right'}}],
    };
    expect(adaptLegacyContent(mixed)).toEqual({
      type: 'doc',
      content: [{type: 'paragraph', attrs: {align: 'left', textAlign: 'right'}}],
    });
  });

  it('旧 color mark 转成 textStyle，link mark 的 attrs.link 转成 href（其余原样）', () => {
    const legacy: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: '红字', marks: [{type: 'color', attrs: {color: '#ff0000'}}]},
            {type: 'text', text: '链接', marks: [{type: 'link', attrs: {link: 'https://a.com', target: '_blank'}}]},
          ],
        },
      ],
    };
    expect(adaptLegacyContent(legacy)).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {type: 'text', text: '红字', marks: [{type: 'textStyle', attrs: {color: '#ff0000'}}]},
            {type: 'text', text: '链接', marks: [{type: 'link', attrs: {target: '_blank', href: 'https://a.com'}}]},
          ],
        },
      ],
    });
  });

  it('旧空文档（content:[]）补一个空段落，避免违反 block+ 的真空 doc', () => {
    expect(adaptLegacyContent({type: 'doc', content: []})).toEqual({
      type: 'doc',
      content: [{type: 'paragraph'}],
    });
  });

  it('没有旧特征时返回原引用（保住 isEqual 引用短路）', () => {
    const plain: JSONContent = {
      type: 'doc',
      content: [{type: 'paragraph', attrs: {textAlign: 'left'}, content: [{type: 'text', text: '新数据'}]}],
    };
    expect(adaptLegacyContent(plain)).toBe(plain);
  });

  it('子树无改动的分支共享原引用，只在有改动的路径上新建对象', () => {
    const untouched = {type: 'paragraph', content: [{type: 'text', text: '原样'}]};
    const legacy: JSONContent = {
      type: 'doc',
      content: [untouched, {type: 'quote'}],
    };
    const adapted = adaptLegacyContent(legacy) as JSONContent & {content: JSONContent[]};
    expect(adapted.content[0]).toBe(untouched);
    expect(adapted.content[1].type).toBe('blockquote');
  });
});
