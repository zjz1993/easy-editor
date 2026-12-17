import {Editor, Node, type JSONContent} from '@tiptap/core';
import {Table} from './components/table';
import {TableCell} from './components/tableCell';
import {TableHeader} from './components/tableHeader';
import {TableRow} from './components/tableRow';
import {CellSelection, TableMap} from '@tiptap/pm/tables';
import {TextSelection} from '@tiptap/pm/state';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {getFilesFromEvent, smartClipboardCopy} from '@textory/editor-utils';
import {
  copyTableToClipboard, equalizeWidth, findTable, getCellsInColumn, getCellsInRow,
  getSelectedCells, getTableWidth, isColumnSelected, isRowSelected, isTableSelected,
  selectRow, shouldShowTableMenu, toggleSelectTable,
} from './components/utils';
import {TableView, updateColumns} from './components/table/TableView';
import {columnResizingPluginKey, updateColumnWidth} from './components/utils/TableResizePlugin';

vi.mock('@textory/editor-utils', async importOriginal => ({
  ...await importOriginal<typeof import('@textory/editor-utils')>(),
  smartClipboardCopy: vi.fn(),
}));

function paragraph(text: string) {
  return {type: 'paragraph', content: [{type: 'text', text}]};
}

function cell(label: string, widths: number[] | null, header = false) {
  return {
    type: header ? 'tableHeader' : 'tableCell',
    attrs: {colwidth: widths, colspan: widths?.length ?? 1},
    content: [paragraph(label)],
  };
}

const table: JSONContent = {
  type: 'table',
  content: [
    {type: 'tableRow', content: [cell('A', [80], true), cell('B', [160], true), cell('C', [90], true)]},
    {type: 'tableRow', content: [cell('甲', [80]), cell('乙', [160]), cell('丙', [90])]},
  ],
};
let editor: Editor;

beforeEach(() => {
  editor = new Editor({
    extensions: [
      Node.create({name: 'doc', content: 'block+'}),
      Node.create({name: 'paragraph', group: 'block', content: 'inline*', renderHTML: () => ['p', 0], parseHTML: () => [{tag: 'p'}]}),
      Node.create({name: 'text', group: 'inline'}),
      Table, TableCell, TableHeader, TableRow,
    ],
    // 表格前放一段正文，防止把表内相对偏移当成绝对位置。
    content: {type: 'doc', content: [paragraph('表前'), table, paragraph('表后')]},
  });
  const start = editor.state.doc.firstChild!.nodeSize + 1;
  const first = TableMap.get(editor.state.doc.child(1)).map[0];
  editor.commands.setTextSelection(start + first + 2);
});

afterEach(() => {
  editor.destroy();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function menuVisible() {
  const {state, view} = editor;
  const {from, to} = state.selection;
  return shouldShowTableMenu({editor, view, state, from, to});
}

it('Excel 粘贴生成的行和单元格能直接插入编辑器的实际表格结构', () => {
  const html = '<table class="excel"><tr><td>001</td><td></td></tr></table>';
  const clipboardData = {types: ['text/html'], getData: () => html};
  const [pasted] = getFilesFromEvent({clipboardData, nativeEvent: null, dataTransfer: null}, editor.view);
  editor.commands.setTextSelection(1);
  editor.view.dispatch(editor.state.tr.replaceSelectionWith(pasted));
  editor.state.doc.check();
  const inserted = editor.state.doc.firstChild!;
  expect(inserted.type.name).toBe('table');
  expect(TableMap.get(inserted).width).toBe(2);
  expect(inserted.child(0).child(0).textContent).toBe('001');
  expect(inserted.child(0).child(1).textContent).toBe('');
});

describe('表格选区', () => {
  it('表格外不显示菜单，不拦截复制或改变选区', async () => {
    editor.commands.setTextSelection(1);
    const {state, view} = editor;
    expect(findTable(state.selection)).toBeFalsy();
    expect(getCellsInColumn(0, state.selection)).toEqual([]);
    expect(getCellsInRow(0, state.selection)).toEqual([]);
    expect(toggleSelectTable(state)).toBeNull();
    expect(selectRow(0, state)?.selection.eq(state.selection)).toBe(true);
    expect(getTableWidth(view)).toBe(0);
    expect(await copyTableToClipboard(view)).toBe(false);
    expect(smartClipboardCopy).not.toHaveBeenCalled();
    expect(menuVisible()).toBe(false);
  });

  it('单元格内只有光标时保持文本选区', () => {
    const {selection} = editor.state;
    expect(getSelectedCells(selection)).toBeNull();
    expect(isRowSelected(0, selection)).toBe(false);
    expect(isColumnSelected(0, selection)).toBe(false);
    expect(isTableSelected(selection)).toBe(false);
    expect(menuVisible()).toBe(false);
  });

  it('跨行和跨列查询按给定顺序返回可定位的单元格，跳过越界索引', () => {
    const {selection, doc} = editor.state;
    const cells = getCellsInColumn([2, -1, 0, 3], selection);
    expect(cells.map(c => c.node.textContent)).toEqual(['C', '丙', 'A', '甲']);
    for (const {pos, start, node} of cells) {
      expect(doc.nodeAt(pos)).toBe(node);
      expect(doc.resolve(start).parent).toBe(node);
    }
    expect(getCellsInRow([1, 2], selection).map(c => c.node.textContent)).toEqual(['甲', '乙', '丙']);
  });

  it.each([
    {axis: 'row', labels: ['甲', '乙', '丙']},
    {axis: 'col', labels: ['B', '乙']},
  ] as const)('选择第 2 行或列（$axis）只命中对应单元格', ({axis, labels}) => {
    editor.view.dispatch(selectRow(1, editor.state, axis)!);
    const {selection} = editor.state;
    expect(selection).toBeInstanceOf(CellSelection);
    expect(getSelectedCells(selection)?.map(c => c.node.textContent)).toEqual(labels);
    expect(isRowSelected(1, selection)).toBe(axis === 'row');
    expect(isColumnSelected(1, selection)).toBe(axis === 'col');
    expect(isTableSelected(selection)).toBe(false);
    expect(menuVisible()).toBe(true);
  });

  it.each([['row', -1], ['row', 2], ['col', 3]] as const)('忽略越界的 %s 索引 %i', (axis, index) => {
    const {state} = editor;
    expect(selectRow(index, state, axis)?.selection.eq(state.selection)).toBe(true);
  });

  it('从部分选区切换到整表，再次切换将光标放回首格', () => {
    editor.view.dispatch(selectRow(1, editor.state)!);
    editor.view.dispatch(toggleSelectTable(editor.state)!);
    expect(isTableSelected(editor.state.selection)).toBe(true);
    expect(getSelectedCells(editor.state.selection)).toHaveLength(6);
    editor.view.dispatch(toggleSelectTable(editor.state)!);
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$from.parent.textContent).toBe('A');
    expect(menuVisible()).toBe(false);
  });

  it('设置和清除背景只影响选中的表头及单元格', () => {
    expect(editor.commands.setCellBackground('yellow')).toBe(false);
    editor.view.dispatch(selectRow(1, editor.state, 'col')!);
    expect(editor.commands.setCellBackground('yellow')).toBe(true);
    const backgrounds = () => getCellsInRow([0, 1], editor.state.selection).map(c => c.node.attrs.background);
    expect(backgrounds()).toEqual([null, 'yellow', null, null, 'yellow', null]);
    expect(editor.getHTML()).toContain('data-background-color="yellow"');
    expect(editor.commands.unsetCellBackground()).toBe(true);
    expect(backgrounds().every(color => color === null)).toBe(true);
    expect(editor.getHTML()).not.toContain('data-background-color');
  });

  it('整表复制只含表内数据，重新解析 HTML 后保留表头、列宽和行列顺序', async () => {
    const html = await copyTableToClipboard(editor.view);
    expect(smartClipboardCopy).toHaveBeenCalledExactlyOnceWith(html, 'ABC甲乙丙');
    expect(html).not.toContain('表前');
    if (typeof html !== 'string') throw new Error('Expected table HTML');
    const original = editor.state.doc.child(1);
    editor.commands.setContent(html);
    expect(editor.state.doc.firstChild!.eq(original)).toBe(true);
  });
});

describe('表格列宽', () => {
  it.each([[35, 195], [-120, 100]])('鼠标拖动 %i 像素后整列宽度为 %i', (delta, expected) => {
    const {view} = editor;
    const plugin = columnResizingPluginKey.get(editor.state)!;
    const {pos} = getCellsInColumn(1, editor.state.selection)[0];
    view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, {setHandle: pos}));
    const down = new MouseEvent('mousedown', {clientX: 200, cancelable: true});
    plugin.props.handleDOMEvents!.mousedown!.call(plugin, view, down);
    try {
      expect(down.defaultPrevented).toBe(true);
      const move = new MouseEvent('mousemove', {clientX: 200 + delta, buttons: 1});
      Object.defineProperty(move, 'which', {value: 1});
      window.dispatchEvent(move);
      expect(view.dom.querySelectorAll('col')[1].style.width).toBe(expected + 'px');
      expect(editor.state.doc.nodeAt(pos)?.attrs.colwidth).toEqual([160]);
    } finally {
      window.dispatchEvent(new MouseEvent('mouseup', {clientX: 200 + delta}));
    }
    expect(columnResizingPluginKey.getState(editor.state)?.dragging).toBeFalsy();
    expect(getCellsInColumn(1, editor.state.selection).map(c => c.node.attrs.colwidth))
      .toEqual([[expected], [expected]]);
  });

  it('调整跨列单元格的右边缘只更新对应列', () => {
    editor.commands.setContent({type: 'doc', content: [{
      type: 'table', content: [
        {type: 'tableRow', content: [cell('跨列', [80, 120])]},
        {type: 'tableRow', content: [cell('甲', [80]), cell('乙', [120])]},
      ],
    }]});
    editor.commands.setTextSelection(4);
    const [merged] = getCellsInRow(0, editor.state.selection);
    updateColumnWidth(editor.view, merged.pos, 150);
    expect(editor.state.doc.nodeAt(merged.pos)?.attrs.colwidth).toEqual([80, 150]);
    expect(getCellsInRow(1, editor.state.selection).map(c => c.node.attrs.colwidth)).toEqual([[80], [150]]);
  });

  it('修改第二列同步表头和数据行，其他列不变', () => {
    const cells = getCellsInColumn(1, editor.state.selection);
    updateColumnWidth(editor.view, cells[1].pos, 210);
    for (const i of [0, 1]) {
      expect(getCellsInRow(i, editor.state.selection).map(c => c.node.attrs.colwidth)).toEqual([[80], [210], [90]]);
    }
  });

  it('只均分选中的前两列并保持总宽', () => {
    const row = getCellsInRow(0, editor.state.selection);
    expect(equalizeWidth(editor.view, [row[0].pos, row[1].pos])).toBe(240);
    expect(getCellsInRow(1, editor.state.selection).map(c => c.node.attrs.colwidth)).toEqual([[120], [120], [90]]);
  });

  it('合并单元格按每列宽度渲染，缺省列取最小宽度，列减少时移除旧列', () => {
    const view = new TableView(editor.state.doc.child(1), 45);
    expect(view.table.style.width).toBe('330px');
    const merged = editor.schema.nodeFromJSON({
      type: 'table', content: [{type: 'tableRow', content: [cell('跨列', [80, 100]), cell('未知', null)]}],
    });
    expect(view.update(merged)).toBe(true);
    expect(view.table.style.width).toBe('225px');
    updateColumns(merged, view.colgroup, view.table, 45, 2, 60);
    expect(view.table.style.width).toBe('240px');
    expect(view.update(editor.schema.nodeFromJSON({
      type: 'table', content: [{type: 'tableRow', content: [cell('唯一列', [130])]}],
    }))).toBe(true);
    expect(view.colgroup.children).toHaveLength(1);
    expect(view.table.style.width).toBe('130px');
    expect(view.update(editor.state.doc.firstChild!)).toBe(false);
  });
});
