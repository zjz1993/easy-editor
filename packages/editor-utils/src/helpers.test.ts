import {EditorState, NodeSelection, TextSelection} from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { BLOCK_TYPES } from './constants';
import {isInListSelection, isInTable, isListNode, isNodeSelection} from './helpers';
import {schema} from './testSchema';

describe('isListNode', () => {
  it('对列表类型字符串返回 true', () => {
    expect(isListNode(BLOCK_TYPES.UL)).toBe(true);
    expect(isListNode(BLOCK_TYPES.OL)).toBe(true);
    expect(isListNode(BLOCK_TYPES.CL)).toBe(true);
  });

  it('对非列表类型字符串返回 false', () => {
    expect(isListNode(BLOCK_TYPES.P)).toBe(false);
    expect(isListNode(BLOCK_TYPES.H)).toBe(false);
    expect(isListNode(BLOCK_TYPES.QUOTE)).toBe(false);
  });

  it('对未知输入返回 false', () => {
    expect(isListNode('not-a-node')).toBe(false);
    expect(isListNode(123)).toBe(false);
    expect(isListNode(null)).toBe(false);
  });
});

const paragraph = schema.node('paragraph', null, schema.text('abc'));
const list = schema.node(BLOCK_TYPES.UL, null, schema.node(BLOCK_TYPES.LI, null, paragraph));
const table = schema.node('table', null,
  schema.node(BLOCK_TYPES.TR, null, schema.node(BLOCK_TYPES.TD, null, paragraph)),
);
const doc = schema.node('doc', null, [paragraph, list, table]);
const listPos = paragraph.nodeSize;
const tablePos = listPos + list.nodeSize;
const inList = listPos + 3; // 列表、列表项、段落
const inCell = tablePos + 4; // 表格、行、单元格、段落
const select = (from: number, to = from) =>
  EditorState.create({doc, selection: TextSelection.create(doc, from, to)});

describe('编辑器选区', () => {
  it('识别列表节点和节点类型，列表项本身不算列表', () => {
    expect(isListNode(list)).toBe(true);
    expect(isListNode(schema.nodes[BLOCK_TYPES.CL])).toBe(true);
    expect(isListNode(list.firstChild)).toBe(false);
    expect(isListNode(schema.nodes[BLOCK_TYPES.LI])).toBe(false);
  });

  it('区分正文光标、列表光标和列表内文本选区', () => {
    expect(isInListSelection(select(1))).toBe(false);
    expect(isInListSelection(select(inList))).toBe(true);
    expect(isInListSelection(select(inList, inList + 2))).toBe(true);
    expect(isInListSelection(select(1, 3))).toBe(false);
  });

  it('从外部选入列表与从列表内选出都属于部分选中', () => {
    expect(isInListSelection(select(1, inList + 1))).toBe(true);
    expect(isInListSelection(select(inList + 1, inCell))).toBe(true);
  });

  it('完整包含列表时不当作列表内部选区', () => {
    const selection = NodeSelection.create(doc, listPos);
    expect(isNodeSelection(selection)).toBe(true);
    expect(isNodeSelection(select(inList).selection)).toBe(false);
    expect(isInListSelection(EditorState.create({doc, selection}))).toBe(false);
    expect(isInListSelection(select(1, inCell))).toBe(false);
  });

  it('根据选区活动端的行祖先判断是否位于表格内', () => {
    expect(isInTable(select(inCell))).toBe(true);
    expect(isInTable(select(1, inCell))).toBe(true);
    expect(isInTable(select(inCell, 1))).toBe(false);
    expect(isInTable(select(inList))).toBe(false);
  });
});
