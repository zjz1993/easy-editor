# Spec: Tiptap 全量依赖升级

- 日期：2026-12-17
- 状态：done（2026-12-17 已确认并验收）

## 1. 背景与目标

将 Textory 使用的 Tiptap 包升级到 npm 的 latest 稳定版。2026-12-17 查询锁文件与根覆盖规则涉及的 46 个包名，45 个主线包的目标为 3.35.2，独立发版的 @tiptap/y-tiptap 目标为 3.3.2。现有锁文件中主线为 3.28.0，y-tiptap 为 3.0.9。

技术约束为沿用 pnpm 9.13.0、Node 20.19.0、现有 React 和 ESM 外置策略，保持编辑器 API、已有文档格式和编辑行为兼容。

## 2. 非目标

不引入协同编辑等新功能，不切换到预发布版本，不批量升级无关依赖，不发布到 npm。

## 3. 交互 / 视觉描述

用户打开已有文档，编辑列表和表格、拖动块、粘贴 Markdown、撤销和重做时，内容、选区和浮动菜单应与升级前一致。保留现有工具栏、样式和文案。

## 4. 技术方案

- 版本映射示例：根 pnpm.overrides 中 @tiptap/core 从 3.28.0 到 3.35.2，工作区声明从 ^3.28.0 到 ^3.35.2，锁文件解析到 3.35.2。@tiptap/y-tiptap 通过现有间接依赖解析到 3.3.2，满足新版 extension-collaboration 的 ^3.0.7。
- 涉及根 package.json、pnpm-lock.yaml 和 26 个工作区包的 package.json。同步检查 27 个直接引用的 @tiptap 包在 devDependencies 和 peerDependencies 的声明。核对覆盖规则未包含的 markdown、extension-drag-handle-react 及间接依赖，避免混用版本。
- 新版 @tiptap/react 要求 core 与 pm 精确匹配 3.35.2。检查 ProseMirror 覆盖规则与解析结果，确保 model、transform、view 分别满足 ^1.25.12、^1.12.2、^1.42.6，并检查 state、tables 和 yjs 相关 peer 约束。只调整必要依赖。
- 复查 useEditorExtensions、useTiptapWithSync、自定义扩展、菜单和 standalone 构建。保留现有 schema、命令、React Context、渲染选项及样式。若发现需改变公开行为的兼容问题，先更新规格再实施。
- 记录升级前测试基线，升级后对比。发生回归时可将本次清单和锁文件改动一起回退并按原锁文件安装。

## 5. 边界情况

- 空文档和长文档初始化、受控内容回填、只读切换，检查重复更新和焦点跳动。
- 嵌套列表和任务列表的回车、缩进、撤销，跨单元格选区与表格菜单，块拖拽与行内图片原生拖动。
- 已有 JSON 和 HTML 的读取与保存、Markdown 粘贴、斜杠命令、图片上传后唯一 ID 与节点定位。
- React 接入及 standalone 示例均需验证，检查重复扩展、插件冲突、控制台报错和多份 ProseMirror 实例。

## 6. 兼容性影响

已同步提高发布包的 Tiptap peer 最低版本至 3.35.2，与仓库版本一致性检查保持一致。仍锁定 3.28.0 的接入方使用新版 Textory 时需同步升级相关依赖，并在接入文档说明。保留 React 18 / 19 支持、现有浏览器目标和 Node 20.19+，预计无需新增 polyfill 或变更 Editor props。

## 7. 验收标准

- [x] 重新安装可复现，工作区清单、根覆盖规则和锁文件一致，主线解析为 3.35.2，y-tiptap 解析为 3.3.2，无新增 peer 冲突或核心库多版本。
- [x] pnpm check:external 通过，发布包接入说明覆盖版本要求。
- [x] 受影响包与 pnpm build 全量构建通过，含类型声明及 standalone 产物。
- [x] pnpm test 通过，若修改核心逻辑则补充回归用例，若修改 React 或 TypeScript 则运行 react-doctor 并解决新增问题。
- [x] pnpm start 与 standalone 示例实测通过，控制台无错误，逐项复核第 5 节的交互和内容兼容性。

## 8. 开放问题

已确认同步提高发布包的 Tiptap peer 最低版本至 3.35.2。

## 9. 任务清单

1. 记录测试基线，更新清单和锁文件，核查实际安装版本。
2. 同步接入文档，验证构建、外置和单测，处理升级引入的兼容问题。
3. 在浏览器回归 React 和 standalone 示例，记录验收结果。

## 10. 验收记录

1. pnpm 9.13.0 离线冻结安装通过，核对 26 个工作区包的 179 条声明。锁文件解析到 44 个主线包 3.35.2 与 y-tiptap 3.3.2。extension-history 仅在根覆盖规则中，未实际安装。各工作区共用一份 core，拖拽依赖未再报告 peer 冲突。
2. pnpm check:external 通过，README 和快速开始已更新。
3. pnpm build 的 28 项任务均通过，包括声明和 standalone 构建。
4. 升级前后 19 个测试文件的 128 个用例均通过。变更限于依赖清单、锁文件、文档与示例页面图标元数据，无 React 或 TypeScript 源码改动。
5. Chrome 验证 React 示例的 JSON 回填与 HTML 一致性、空文档、500 段内容、只读切换、嵌套列表回车及撤销重做、任务列表缩进、表格跨单元格选择及菜单、块拖拽、行内图片 ID 改写后的上传定位、Markdown 粘贴、斜杠菜单。standalone 示例通过输入、取值、赋值和销毁检查。补充空图标声明后复测控制台无错误。未连接真实上传服务。
