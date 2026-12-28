# 已知代码欠账清单

> 与 `test-backlog.md`（补测追踪）同级的债务登记。仅记录、不修复；修复时把对应条目移除并在 PR 说明。
> 来源：2026-08-18 Markdown 支持 spec（`.ai/specs/2026-08-18-markdown-paste-input/spec.md` §5）实现过程中的侦察结论。

## 1. `BLOCK_TYPES` / `MARK_TYPES` 常量与实际 schema 节点名不一致

`packages/editor-utils/src/constants.ts` 中的以下常量值与编辑器实际挂载的节点/mark 名不符。
使用处按常量判断会永远落空（如 `editor.isActive(BLOCK_TYPES.QUOTE)` 恒为 false）：

| 常量 | 常量值 | 实际节点名 | 实际来源 |
| --- | --- | --- | --- |
| `BLOCK_TYPES.TR` | `'table_row'` | `tableRow` | `@tiptap/extension-table-row` 默认名 |
| `MARK_TYPES.U` | `'underlined'` | `underline` | `@tiptap/extension-underline` 默认名 |

`BLOCK_TYPES.QUOTE`（`'quote'`）已于 2026-12-28 改为 `'blockquote'`，并补了 `packages/editor-main/src/hooks/useEditorExtensions.test.tsx` 防止回退：Indent 与 wrapBlockExtensions 的 `types` 列表现在都覆盖引用块，标题下拉能识别引用块。

影响面（grep 确认）：

- `editor-utils/src/convertToTable.ts`：`schema.nodes.tableRow ?? schema.nodes[BLOCK_TYPES.TR]`，已有 `tableRow` 优先，实际不受影响
- `extension-drag-handle/src/DragHandle.tsx`：`TABLE_INNER_TYPES` 里的 `BLOCK_TYPES.TR` 永不命中。行的祖先一定包含 `table`，所以表格内不显示手柄的行为不受影响
- `MARK_TYPES.U` 除常量定义外没有使用处

修复方向：把常量值改回实际名（最小改动，需全量 grep 确认无下游依赖字面值）。两处当前都不影响行为，可与其它常量清理一并处理。

## 2. demo features 文档表格缺行（部分 feature 未写入文档）

`dev/editor-demo/src/docs/api/editor.md`「功能开关（features）」表格缺 `characterCount`、`importWord`、`textBubbleToolbar` 三行（代码已支持、文档未同步）。`api/types.md` 的 FEATURES 表同样只列了 4 项。2026-08-18 的 markdown 行已补，其余待后续顺手补齐。
