# 单元测试补测追踪清单

测试基础设施于 2026-08-17 落地（见 `.ai/specs/2026-08-17-test-infrastructure/spec.md`）。2026-12-28 改动前实测全仓行覆盖率 55.23%、分支 50.00%、函数 54.64%、语句 54.71%。`pnpm test:coverage` 仍未达到四项各 80% 的门槛。每补完一个包，把 `[ ]` 改成 `[x]` 并在文末补一行完成记录。

## 优先级（P0 最高）

### P0 — 纯逻辑、高风险、易测试

- [x] `editor-utils/src/helpers.ts` — 列表内外选区、节点选择和表格活动端
- [x] `editor-utils/src/convertToTable.ts` — 表头、合并属性、空行与空单元格、列宽、无表格
- [x] `editor-utils/src/clipboard.ts` — 复制和降级、文件提取、RTF、Excel、大小限制
- [x] `editor-utils/src/filePreview.ts` — 节点、扩展名、文件名与图片预览上限
- [x] `editor-common/src/locales` + intl 封装 — 源码静态键、常用动态键、非空文案和插值

### P1 — 扩展核心行为（无头 Tiptap 实例）

- [x] `extension-import-word` / `extension-export` — DOCX 基础格式、编号、表格、超链接、图片、异常文件和生成产物

- [x] `extension-link` — 链接标记、自动识别、粘贴、点击跳转与协议过滤
- [x] `extension-link` — 浮动工具栏编辑、取消链接、删除、只读和选区保护，HTML 导入与导出策略
- [x] `extension-table` — 行列与整表选区、浮动菜单显示条件、复制与回显、背景及列宽调整
- [x] `extension-task-item` / 列表相关 — 任务列表切换、嵌套、拆分、勾选、只读回调、粘贴和 HTML 回显
- [x] `extension-image` / `extension-upload` / `extension-video` / `extension-file` — 上传进度、粘贴拖放分发、失败重传和并发回填
- [x] `extension-indent`、`extension-highlight`、`extension-fontsize`、`extension-code-block` — 多段缩进、多色高亮、字号回显、代码块转换与 Tab 选区、语言识别和下载

### P2 — React 组件（RTL）

- [x] `editor-main/src/save.test.tsx` — 保存与回显，覆盖 getData、标题编辑、防抖和失焦、卸载时的通知

- [ ] `editor-toolbar` — 工具栏按钮激活状态
- [ ] `editor-main/src/components/*` — CharacterCount 等
- [ ] `editor-common-ui` — Button / InputNumber / Modal / Message / Popover 等基础组件

- [x] `editor-collab` — 双端正文、标题映射、光标和权限、初始化、切换文档与离线恢复

### P3 — 集成与外围

- [x] `dev/collab-server/server.test.mjs` 与 `test/collaboration.spec.ts` — 文件恢复、原子迁移和跨浏览器上下文联调

- [ ] `editor-context` — Provider、hooks（useEditorProps 默认值合并等）
- [x] `standalone` — 协同工厂，普通编辑器与协同共存，加载顺序及共享依赖
- [ ] `standalone` — 普通编辑器上传适配器与其余命令队列分支

## 完成记录

| 日期 | 包 / 文件 | 覆盖率 | 备注 |
| ---- | --------- | ------ | ---- |
| 2026-08-19 | `editor-common/src/locales/initIntl.test.ts` + `editor-main/src/const/index.test.ts` | 局部 | intl 同步初始化时序回归（修复 `locales data "null" not exists` 警告时补）；P0「键值完整性（防漏 key）」仍未完成，留待多语言落地时补 |
| 2026-08-19 | `extension-character-count/src/character-count.test.ts` | 局部 | 初始计数即时上报、storage 惰性求值、防抖合并、destroy 清理（配合 P1-4 性能修复） |
| 2026-08-19 | `extension-outline/src/OutlineExtension.test.ts` | 局部 | 大纲初始计算（含嵌套）、防抖重算、destroy 清理（配合 P1-2/P2-1 性能修复） |
| 2026-09-29 | `extension-slash-command/src/SlashCommandRegistry.test.ts` | 局部 | 注册表搜索：visible 过滤、字面/intl 解析标题匹配、keywords 命中、前缀优先排序、空结果（配合 slash 菜单评审修复） |
| 2026-12-15 | `extension-image/src/pasteImages.test.ts` | 局部 | 未挂载工具栏时粘贴图片、企微图文顺序、读取权限、上传回调和编辑状态保护 |
| 2026-12-17 | `editor-main/src/save.test.tsx` | useOnChangePipeline 行 100%，分支 75% | 新增 11 个回归用例，修复直接保存旧文档时正文为空的问题，覆盖 HTML 和 JSON、仅改标题、静默替换、连续输入后立即保存及重新打开。全量 139 个测试通过。 |
| 2026-12-17 | `extension-import-word/src/import.test.ts`、`extension-export/src/export.test.ts` | 导入行 94.5%，导出行 57.72% | 新增 20 个导入、10 个导出用例，解压核对生成的 DOCX 内容和媒体关系。修复导入外部链接时误加 word/ 前缀。全量 169 个测试通过。现有覆盖率统计排除 index.ts。 |
| 2026-12-17 | `upload.test.ts`、`uploadNodes.test.ts`、`pasteImages.test.ts`、`makeCustomRequest.test.ts` | extension-upload 行 90.43%，分支 84.78% | 新增 30 个用例，覆盖同名文件逆序完成、节点删除后回调、失败后删除重传、进度隔离及编辑器销毁。全量 199 个测试通过。 |
| 2026-12-17 | `table.test.ts`、`link.test.ts` | 表格行 68.69%，链接行 47.96% | 新增 17 个表格和 19 个链接用例，全量 235 个测试通过。从本批开始统计 index.ts 中的实现，全仓行覆盖率为 34.74%，与此前口径不同。 |
| 2026-12-17 | `editor-utils` 的 helpers、convertToTable、clipboard、filePreview 和 `editor-common/src/locales` | 各文件行 100%，convertToTable 分支 94.44%，其余分支 100% | 新增 37 个用例，全量 272 个通过。用实际表格扩展验证 Excel 粘贴，兼容新旧行列节点名。修复剪贴板空数据、无效文件、误判 Excel、复制失败提示和临时节点清理，校正预览节点类型和图片大小提示。 |
| 2026-12-17 | P1 链接、任务列表、缩进、高亮、字号和代码块 | 全仓行 41.65%，分支 35.66% | 新增 56 个用例，全量 328 个通过。修复链接编辑误删相邻文字、取消链接范围、任务复选框同步、字号导入与清除、代码块 Tab 作用范围及跨空行选区偏移。 |
| 2026-12-25 | 协同 P0，`collaboration.test.tsx`、`uploadEntries.test.tsx`、`uploadPreview.test.tsx`、链接及 Word 导入 | 本轮未重测覆盖率 | 新增 18 条用例，覆盖扩展冲突与协同守卫、权限切换、标题输入、上传入口与预览回收。40 个文件共 346 条测试通过。 |
| 2026-12-25 | 协同 P1，`editor-collab/src/peers.test.tsx` 和 `title.test.ts` | 本轮未重测覆盖率 | 新增 43 条用例，42 个文件共 389 条通过。使用独立 Y.Doc 和 Awareness 交换更新。 |
| 2026-12-25 | 协同 P2 参考服务与 Playwright | 不计入 Vitest 覆盖率 | Node 集成测试 2 条、双端浏览器测试 5 条通过。全量 Vitest 389 条通过。 |
| 2026-12-25 | 协同 P3 standalone 工厂和脚本入口 | 本轮未重测覆盖率 | 新增 3 条 Vitest、2 条 Playwright，严格编译发布声明。全量 392 条单测、7 条联网测试通过。 |
| 2026-12-25 | 协同 E2E 补测 | 不计入 Vitest 覆盖率 | 新增双端并发与按人撤销、富文本编辑与刷新恢复、图片、视频、附件共 5 条，纳入 3 条单人回归。Chrome 15 条全部通过。上传使用模拟存储和真实 WebSocket。另跑参考服务 2 条测试通过。见[运行指南](../dev/editor-demo/src/docs/guide/collaboration.md#playwright-自动回归)。 |
| 2026-12-28 | `editor-toolbar` 高亮色板、`extension-slash-command` 触发范围、`editor-main/src/hooks/useEditorExtensions.test.tsx` | 本轮未重测覆盖率 | 新增 28 条用例（3 + 3 + 22），全量 46 个文件 420 条通过。三处修复各自去掉后对应用例会失败。`editor-toolbar` 一项只覆盖了高亮色板的勾选状态，其余按钮的激活状态仍未补。 |
| 2026-12-31 | `editor-main/src/utils/adaptLegacyContent.test.ts` + `legacy-content.test.tsx` + `extension-task-item` 旧 HTML 用例 | 本轮未重测覆盖率 | 旧编辑器数据兼容层（节点/mark/attrs 映射、空文档补段、list_item 按父节点分流）+ TaskItem/TaskList 旧 data-type 解析；四处迁移阻断修复的回归网。全量 49 文件 434 条通过。 |
