import {describe, expect, it} from 'vitest';
import {MIN_COL_WIDTH} from './constants';
import {convertToTable} from './convertToTable';
import {schema} from './testSchema';

const parse = (html: string) => convertToTable(html, schema, {schema});

describe('convertToTable', () => {
  it('按表头和正文顺序生成行列，保留合并属性并提取纯文本', () => {
    const table = parse(`
      <table>
        <thead><tr><th rowspan="2"> 类别 </th><th colspan="2">一季度</th></tr></thead>
        <tbody><tr><td><b>甲</b> &amp; 乙 </td><td>  </td></tr></tbody>
      </table>
    `);
    table.check();
    expect(table.childCount).toBe(2);
    const header = table.child(0);
    const row = table.child(1);
    expect(header.attrs.rowIndex).toBe(0);
    expect(row.attrs.rowIndex).toBe(1);
    expect(header.child(0).attrs).toMatchObject({columnIndex: 0, rowspan: 2, colspan: 1});
    expect(header.child(0).textContent).toBe('类别');
    expect(header.child(1).attrs).toMatchObject({columnIndex: 1, rowspan: 1, colspan: 2});
    expect(row.child(0).textContent).toBe('甲 & 乙');
    expect(row.child(1).child(0).eq(schema.node('paragraph'))).toBe(true);
  });

  it('仅转换第一个表格，用最宽行初始化列宽，为空行补一个可编辑单元格', () => {
    const table = parse(`
      <table><tr></tr><tr><td>A</td><td>B</td></tr></table>
      <table><tr><td>C</td></tr></table>
    `);
    table.check();
    expect(table.textContent).toBe('AB');
    expect(table.attrs.cols).toEqual([MIN_COL_WIDTH, MIN_COL_WIDTH]);
    const emptyRow = table.child(0);
    expect(emptyRow.childCount).toBe(1);
    expect(emptyRow.child(0).attrs.columnIndex).toBe(0);
    expect(emptyRow.child(0).child(0).eq(schema.node('paragraph'))).toBe(true);
  });

  it('无表格时报告输入错误', () => {
    expect(() => parse('<p>普通文本</p>')).toThrow('No table found in pasted content');
  });
});
