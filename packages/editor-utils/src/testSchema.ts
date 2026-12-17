import {Schema} from '@tiptap/pm/model';
import {BLOCK_TYPES as B} from './constants';

// 仅保留选区、表格转换和媒体识别所需的节点，使用真实的 ProseMirror 校验和位置计算。
export const schema = new Schema({
  nodes: {
    doc: {content: 'block+'},
    paragraph: {group: 'block', content: 'text*'},
    text: {},
    [B.UL]: {group: 'block', content: B.LI + '+'},
    [B.OL]: {group: 'block', content: B.LI + '+'},
    [B.CL]: {group: 'block', content: B.CLI + '+'},
    [B.LI]: {content: 'paragraph block*'},
    [B.CLI]: {content: 'paragraph block*'},
    [B.TABLE]: {group: 'block', content: B.TR + '+', attrs: {cols: {default: []}}},
    [B.TR]: {tableRole: 'row', content: B.TD + '+', attrs: {rowIndex: {default: 0}}},
    [B.TD]: {
      content: 'paragraph+',
      attrs: {columnIndex: {default: 0}, colspan: {default: 1}, rowspan: {default: 1}},
    },
    [B.IMG]: {group: 'block'},
    [B.FILE]: {group: 'block'},
    [B.VIDEO]: {group: 'block'},
  },
});
