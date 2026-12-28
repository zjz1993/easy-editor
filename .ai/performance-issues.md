# Textory 已知性能问题清单

> 基于 Tiptap 官方性能指南对照本仓库代码梳理得到。
> 配套阅读：`./tiptap-performance-guide.md`
>
> 修复完一项请打勾并简述做法；新增问题请追加到对应优先级末尾。

## 优先级说明

- 🔴 **P0** — 直接违反官方文档点名建议，每次按键/光标移动都触发大范围重渲染，体感最直接
- 🟠 **P1** — 架构层面的问题，长期影响可维护性 + 边际性能开销
- 🟡 **P2** — 需要特定场景（大文档、多 NodeView）才会暴露
- 🟢 **P3** — 微优化，时间充裕再做

---

## 🔴 P0

### P0-1 `useEditorStateTrigger` 强制重渲染整个 Toolbar

**位置**：`packages/editor-toolbar/src/hook/useEditorStateTrigger.ts:4-20`

```ts
const update = () => setTick(tick => tick + 1);
editor.on('selectionUpdate', update);
editor.on('transaction', update);   // 每个 transaction 都触发
```

**问题**：
- 每次 transaction（按键、光标移动、拖拽等）都会让整个 Toolbar 重渲染
- 触发 `packages/editor-toolbar/src/toolbar.tsx:54` 的 `menuArray` useMemo 重新计算
- useMemo 内部有十几处 `editor.can().chain().focus().xxx().run()`，链式探测非常昂贵
- 所有按钮组件跟随重渲染

**官方依据**：文档明确建议用 `useEditorState` + selector 替代强制重渲染。

**修复方向**：
- 方案 A（推荐）：改用 `useEditorState`，selector 只返回 Toolbar 真正关心的派生值
- 方案 B（保底）：保留 trigger，但把 `transaction` 监听收紧到 `selectionUpdate` + `update`（doc update），过滤掉无关 transaction

- [x] 已修复（2026-07-20）：删除 `useEditorStateTrigger`，Toolbar 改用 `useEditorState`，每个 leaf 按钮各自订阅自身 isActive

---

### P0-2 `useEditor` 没设 `shouldRerenderOnTransaction: false`

**位置**：`packages/editor-main/src/hooks/useTiptapWithSync.ts:26-35`

**问题**：
- 既没设 `immediatelyRender`，也没设 `shouldRerenderOnTransaction`
- 默认行为是每个 transaction 都重渲染 `EditorContent` 所在的组件树
- 与 P0-1 叠加 = 双重重渲染

**官方依据**：v2.5+ 提供这两个 option 正是为了让用户接管渲染时机。

**修复方向**：
```ts
useEditor({
  ...,
  immediatelyRender: false,              // 避免 SSR/首屏 flushSync 警告
  shouldRerenderOnTransaction: false,    // 让 useEditorState 接管
});
```
**前提**：所有依赖 editor state 的子组件都用 `useEditorState` 订阅（与 P0-1 一并改造）。

- [x] 已修复（2026-07-20）：`useTiptapWithSync` 加 `shouldRerenderOnTransaction: false`。**未**加 `immediatelyRender: false` —— 该选项会让首次渲染时 editor 为 null，破坏 TableBubbleMenu 等假设 editor 非 null 的组件；纯 CSR 项目无收益，详见 P0-2 注意事项。

---

## 🟠 P1

### P1-1 编辑器根组件混入无关 UI

**位置**：`packages/editor-main/src/root.tsx:208-231`

**问题**：同一个组件里塞了：
- `EditorToolbar`
- `EditorContent` + `OutlineView`
- `MessageContainer`
- `TableBubbleMenu`
- `EditorFilePreview`

外加 `useIntlLoaded`、`initialFeaturesRef`、`useEditorProps` 等 state。父级任一 props 变化，整棵树都走 reconciliation。

**官方依据**：文档第 1 节「Isolate the editor in a separate component」。

**修复方向**：把 `EditorContent` 抽成独立子组件（只接收 editor 实例），其余 UI 各自独立组件，靠 Context 拿 editor。

- [x] 已修复（2026-07-24）：root.tsx 拆出三个 `memo` 化子组件 —— `EditorStage`（EditorContent + OutlineView）、`BubbleLayer`（TableBubbleMenu）、`FilePreviewLayer`（EditorFilePreview），均只接收 `editor` 实例（EditorStage 额外接 `autoFocus` / `isOutlineEnabled`）。同时给 `@textory/context` 的 `EditorProvider` 用 `useMemo` 包裹 context value，避免 provider 父级 re-render 时（例如 `isTitleFocused` 切换）所有 `useEditorContext` 消费者跟随重渲染。`EditorToolbar` 与 `DocTitle` 保留在 root 中 —— 前者消费 `isTitleFocused`，后者生产。

---

### P1-2 `onUpdate` 回调直接触发外部 setState（flushSync 风险 + 每键全文序列化）

**位置**：
- `packages/editor-main/src/root.tsx` — `onChange?.(editor.getHTML())`
- `packages/extension-outline/src/OutlineView.tsx` — `editor.on('update', syncData)` → `setTreeData`
- `packages/extension-table/src/components/tableBubbleMenu/index.tsx` — `shouldShow` 里直接 `setSelectedState`

**问题**：
- Tiptap 同步 dispatch，回调里直接 setState 可能撞上 React 渲染周期，触发 flushSync 警告。
- `root.tsx` 的 `onUpdate` 每键执行 `getHTML()` + `toJSON()`，大文档（尤其巨型表格）下是打字卡顿主因之一。
- `tableBubbleMenu` 的 `shouldShow` 在折叠光标（打字）时不走 tiptap 防抖，每个事务同步执行且包含整列遍历。

**修复方向**：
- 在 `onChange` 外层包 `queueMicrotask`，或在文档里要求调用方自行包裹。

- [x] 已修复（2026-08-19）：
  - `root.tsx`：onChange 序列化防抖 300ms（`flushOnChange`），blur / `getData()` / 卸载时同步 flush，`contentRef` 不再读到旧值；
  - `OutlineView`：`syncData` 防抖 300ms（初始同步保持立即）；
  - `tableBubbleMenu`：`shouldShow` 对非 `CellSelection` 提前返回，普通打字不再触发整列遍历与每键 setState。

---

### P1-3 extensions 数组每次渲染都新建

**位置**：`packages/editor-main/src/hooks/useEditorExtensions.ts`（原 root.tsx）+ `packages/editor-main/src/hooks/useTiptapWithSync.ts:69-78`

**问题**：
- `extensions` 在 root.tsx 每次 render 重建
- 传入 `useTiptapWithSync` 后，useEffect (`useTiptapWithSync.ts:69`) 依赖 `[extensions, editor]`
- Tiptap 3.35.2 中 `editor.setOptions({ extensions })` 更新视图选项，无法热替换扩展或重建 schema
- 实际上 features 只在 mount 时生效（`useFeaturesWarning` 有警告），extensions 完全可以一次定型

**修复方向**：用 `useMemo` 包裹 extensions 数组，依赖项只放真正影响配置的值。

- [x] 已修复（2026-08-20）：扩展组装整体迁入 `hooks/useEditorExtensions.ts` 并 `useMemo` 化，依赖仅含 features 布尔值与 imageProps/fileProps/videoProps/placeholder/title/onCharacterCount 等真实配置项。2026-12-25 删除了无效的扩展回填 effect。外部扩展只在创建时读取。

### P1-4 字数统计每个 transaction 全文计数

**位置**：
- `packages/extension-character-count/src/character-count.ts` — `onUpdate` 每键跑 `textBetween` + 两个全文正则
- `packages/editor-main/src/components/CharacterCount/index.tsx` — 监听 `transaction`（含纯光标移动）每事务调 `storage.characters()`

**问题**：计数是 O(全文) 操作，4 万字级别文档逐键执行明显拖慢打字；`transaction` 监听还覆盖了与文档无关的事务。

**修复方向**：计数与回调防抖；展示组件按 doc 引用跳过无关事务。

- [x] 已修复（2026-08-19）：扩展侧 `onUpdate` 防抖 300ms（`onCreate` 初始计数保持立即，`storage.characters()` 仍为同步惰性求值）；`CharacterCountBar` 按 doc 引用去重 + 防抖，纯光标移动不再计数。单测见 `character-count.test.ts`。

---

## 🟡 P2

### P2-1 OutlineView 滚动计算开销

**位置**：`packages/extension-outline/src/OutlineView.tsx`

**问题**：
- 每次 editor update 同步整棵树
- 滚动时对每个 heading 调 `getBoundingClientRect()` + DOM 查询
- heading 多时（>50）会明显卡顿

**修复方向**：
- `editor.on('update')` 里的 `setTreeData` 包 `queueMicrotask`
- heading 数量超阈值时启用虚拟列表
- `convertOutlineToTree` memo 化

- [x] 部分修复（2026-08-19）：update 侧已处理 —— `OutlineView.syncData` 防抖 300ms（初始同步保持立即），且 `OutlineExtension.onUpdate` 的 `doc.descendants` 全文重算同样防抖并补了 `onCreate` 初始计算；大文档打字不再逐键重建大纲树。滚动侧（`getBoundingClientRect` 逐 heading 查询、>50 heading 虚拟列表）仍开放。

---

### P2-2 React NodeView 使用情况

**位置**：
- `packages/extension-code-block/src/CodeBlockNodeView.tsx`（React）
- `packages/extension-image/src/ImageView.tsx`（React）
- `packages/extension-task-item/src/task-item.ts:100`（原生 ✅）
- `packages/extension-table/src/components/table/TableView.ts:53`（原生 ✅）

**问题**：文档里代码块数量多时，React NodeView 的同步渲染开销会累积。

**修复方向**：CodeBlock 考虑改写成原生 NodeView（外层 DOM，高亮区按需 React）。Image 数量通常少，保留 React 即可。

- [ ] 未修复

---

### P2-3 全代码库零 `React.memo`

**位置**：所有 ToolbarItem 子组件（Bold / Italic / Underline / Strike 等）

**问题**：父级 Toolbar 一重渲染，所有按钮全部跟随。

**修复方向**：给纯展示型按钮加 `React.memo`，配合 P0-1 改造后收益最大化。

- [ ] 未修复

---

### P2-4 HighlightPickerDropdown 检查错位（疑似 bug）

**位置**：`packages/editor-toolbar/src/components/HighlightColorPicker/highlightPickerDropdown.tsx:25`

```ts
// 下拉菜单点击设置的是 highlight，但激活态判断用的是 textStyle
onClick: editor.chain().focus().setHighlight({color}).run();
{editor.isActive('textStyle', { color }) && <Iconfont .../>}
```

**问题**：高亮色块上的「当前选中」勾选位置错乱 —— 因为它比的是 textStyle 的 color（文字颜色），不是 highlight 颜色。

**修复方向**：改成 `editor.isActive('highlight', { color })`。P0 性能改造时保留原行为，bug 单独修。

- [x] 已修复（2026-12-28）：selector 改为 `editor.isActive('highlight', { color })`，与点击时的 `setHighlight` 对应。回归用例见 `packages/editor-toolbar/src/components/HighlightColorPicker/highlightPickerDropdown.test.tsx`（去掉修复后 3 条全红）。

---

## 🟢 P3

### P3-1 content 全量字符串比较

**位置**：`packages/editor-main/src/hooks/useTiptapWithSync.ts:49`

`editor.getHTML()` 与 content 做全量字符串比较，文档大时 O(n)。

**修复方向**：改成比较 JSON 引用或加 hash。

- [ ] 未修复

---

### P3-2 placeholder 同步开销

**位置**：`packages/editor-main/src/hooks/useTiptapWithSync.ts:65`

placeholder 同步通过 `dispatch(empty tr)` 触发重绘，开销不小。

**修复方向**：只在 placeholder 真的变化时才触发。

- [ ] 未修复

---

### P3-3 detectLanguage 阻塞粘贴

**位置**：`packages/extension-code-block/src/CodeBlock.ts:24-102`

粘贴时跑多个正则 + `lowlight.highlightAuto`，大文本粘贴会卡 UI。

**修复方向**：加长度阈值（>N 跳过自动检测），或丢 Web Worker。

- [ ] 未修复

---

## 修复记录

| 时间 | 问题 | 做法 | 提交 |
| ---- | ---- | ---- | ---- |
| 2026-07-20 | P0-1 + P0-2 | 删除 `useEditorStateTrigger`；Toolbar 与每个 leaf 按钮改用 `useEditorState`；`useTiptapWithSync` 加 `immediatelyRender: false` + `shouldRerenderOnTransaction: false` | （未提交） |
| 2026-07-24 | P1-1 | root.tsx 拆出 `EditorStage` / `BubbleLayer` / `FilePreviewLayer` 三个 `memo` 化子组件；`EditorProvider` 的 context value 用 `useMemo` 包裹 | （未提交） |
| 2026-08-19 | P1-2（大文档打字卡顿） | `root.tsx` onChange 序列化防抖 300ms + blur/getData/卸载 flush；`OutlineView.syncData` 防抖；`tableBubbleMenu.shouldShow` 非 CellSelection 提前返回 | （未提交） |
| 2026-08-19 | P1-4（新增条目） | 字数统计防抖：扩展 `onUpdate` 300ms 防抖 + `CharacterCountBar` 按 doc 引用去重；`OutlineExtension` 全文重算防抖 + 补 `onCreate` 初始计算 | （未提交） |
| 2026-08-20 | P1-3 | 扩展组装迁入 `hooks/useEditorExtensions.ts` 并 `useMemo` 化（依赖仅 features 布尔值与真实配置项）；同批完成 root.tsx 第一/二批拆分（layers/、useOnChangePipeline、useSearchReplaceUI、useFeaturesWarning），root.tsx 513 → 236 行 | （未提交） |
| 2026-08-24 | P1-2 关联（初始加载 flushSync 警告） | `useTiptapWithSync` 的 `lastAppliedContentRef` 初始值改为首渲染 content：初始挂载不再对同一份初始 content 重复 `setContent` 全量重建 doc（该 dispatch 在 commit 的 passive effects 同步 flush 上下文里执行，初始 content 含 React NodeView 时 `ReactNodeViewRenderer` 内部 flushSync 撞上 React 提交上下文，必现 "flushSync was called from inside a lifecycle method" 警告）；同修可选字段 undefined 覆盖 Tiptap 默认 options 的问题（editorProps undefined 构造期崩溃、autofocus undefined 意外自动聚焦） | （未提交） |
| 2026-12-25 | P1-3 | 删除扩展回填，按权限布尔值订阅。保存复用 doc 快照，无回调时跳过序列化。 | （未提交） |
| 2026-12-28 | P2-4 | `highlightPickerDropdown` 的激活判断从 `textStyle` 改为 `highlight`；新增 3 条回归用例。 | （未提交） |

## 协同双端输入基线（2026-12-25）

`test/collaboration.spec.ts` 中的 large document typing baseline 使用两个独立 Chrome 上下文，经 Vite 开发代理连接本机 Hocuspocus 4.10.0。macOS，Node 24.18.0，500 个段落，每段 100 个汉字。写入数据并确认对端显示 500 段后，在第一段开头连续输入不同的 ASCII 字符。每次从调用 `keyboard.insertText` 前计时，到对端通过浏览器动画帧检查到该字符为止。前两次预热不计，后 20 次按最近秩取分位数。

| 轮次 | P50 | P95 | 最大值 |
| --- | ---: | ---: | ---: |
| 首轮 | 26.7 ms | 44.5 ms | 74.5 ms |
| 第二轮 | 62.6 ms | 88.1 ms | 139.2 ms |

包含 Playwright 调度、浏览器渲染调度和本机传输开销。第二轮与本机构建有时间重叠，不能直接据此判断性能回退。基线不作为硬门槛。复测可在 Node 22+ 下执行 `PLAYWRIGHT_PORT=5183 PLAYWRIGHT_CHANNEL=chrome corepack pnpm run test:collab`，测试服务端口为 12366。
