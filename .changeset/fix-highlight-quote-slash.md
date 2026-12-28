---
'@textory/editor': minor
'@textory/editor-utils': minor
'@textory/editor-toolbar': patch
'@textory/extension-slash-command': patch
'@textory/styles': patch
'@textory/standalone': patch
---

fix: 修正高亮色板勾选、引用块节点名与斜杠菜单触发范围

- 高亮色板的勾选改为比对 `highlight` 标记的颜色。原先比对文字颜色，未设置文字颜色时永远没有勾选。
- `BLOCK_TYPES.QUOTE` 的值从 `'quote'` 改为 `'blockquote'`，与实际 schema 节点名一致。引用块现在能被标题下拉识别、参与缩进，并保留原有的上下间距。HTML 序列化与存量数据不变，仍是 `blockquote`。
- 斜杠菜单在代码块和行内代码内输入 `/` 不再唤起。
- standalone 普通入口 `Textory.create` 接入 `onFocus` / `onBlur` 回调，此前仅类型声明、运行时不触发。
- 各包补充 `repository` 与 `description`；`@textory/standalone` 与 `@textory/editor-collab` 新增 README。
