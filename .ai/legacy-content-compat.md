# 旧编辑器数据兼容层（adaptLegacyContent）

位置：`packages/editor-main/src/utils/adaptLegacyContent.ts`，由 `root.tsx` 接进
`useTiptapWithSync` 的 `transformContent` 管线（内置兼容层在前，用户的
`transformContent` prop 在后）。HTML 字符串不经过它（走各扩展的 parseHTML）。

## 为什么需要它

旧编辑器 `@digit-fe/digit-editor-new` 的 JSON 与本编辑器 schema 名字不同：

| 维度 | 旧编辑器 | 本编辑器 |
| --- | --- | --- |
| 节点名 | `quote` / `hard_break` / `unordered_list` / `ordered_list` / `check_list` / `check_item` / `table_row` / `table_cell` | `blockquote` / `hardBreak` / `unorderedList` / `orderedList` / `checkList` / `checkListItem` / `tableRow` / `tableCell` |
| 下划线 mark | `underlined` | `underline` |
| 字体颜色 mark | `color`（独立 mark） | `textStyle.attrs.color` |
| 链接地址 | `attrs.link`（JSON）/ `link`（CustomLink 的 parseHTML 自己兼容） | `attrs.href` |
| 段落对齐 | `attrs.align` | `attrs.textAlign`（TextAlign 扩展） |
| 列表项 | `list_item`（全局同名，但见下） | `list_item` / `listItem` 并存 |

任何一个名字对不上，ProseMirror 的 `Node.fromJSON` 都会抛错，Tiptap 的
`setContent` 捕获后把**整篇文档**替换成空段落——内容静默丢失（2026-12-31
由 parity 工程实测确认并修复，见 `editor-parity/.ai/docs/legacy-capability-matrix.md`）。

## 关键实现约束

- **`list_item` 按父节点决定去留**：`unorderedList`（本编辑器自定义列表体系，
  content 表达式收 `list_item`）下的 `list_item` 原样保留；StarterKit 的
  `orderedList`/`bulletList`（收 `listItem`）下的转成 `listItem`。两套列表项
  节点在 schema 里并存，不能全局单向映射。
- **无旧特征时返回原引用**：`useTiptapWithSync` 里 `isEqual` 引用比较的短路
  依赖这一点（见 `.ai/performance-issues.md` P3-1），别改成无条件深拷贝。
- **不做善意修正**：只换名字 / 换键，不猜内容；表外类型原样保留交给 schema 报告。
- 旧空文档 `{type:'doc',content:[]}` 在这里补成一个空段落（真空 doc 会踩
  Placeholder 的 `getJSON().content` 为 undefined，那是另一处已修的崩溃点）。

## 新扩展的检查项

给编辑器新增节点/mark 时，如果旧编辑器有对应物但名字不同，**必须**同步
`adaptLegacyContent.ts` 的映射表与 `adaptLegacyContent.test.ts`；HTML 侧则要
检查扩展的 `parseHTML` 是否兼容旧 `data-type`（参考 TaskItem/TaskList 的
`check_item`/`check_list` 别名规则，priority 51）。验证入口：parity 工程
`pnpm parity --grep legacy-data`。

## 已知陷阱

`BLOCK_TYPES.TR`/`TD` 写的 `'table_row'`/`'table_cell'` 与表格扩展的真实
schema 名（`tableRow`/`tableCell`，Tiptap 默认）**不一致**——常量那份值是死值。
改表格相关代码时以运行时 schema 为准（parity 宿主的 `{t:'observe'}` 会返回
schema.nodes 全集，可随时打印核对）。
