# AGENTS.md

本文件为各类 AI 编码代理（Codex、Claude Code、ZCode 等）在本仓库中协作时提供指引。

## 项目概述

Textory 是一个基于 [Tiptap](https://www.tiptap.dev/) 的模块化富文本编辑器，采用 TypeScript + pnpm workspaces 的 monorepo 架构。每个功能以独立扩展包的形式存在，便于按需组合与扩展。

## 环境前置（必读）

**所有开发命令执行前，必须先切换到 Node.js 20+（推荐 20.19 或更高）。**

仓库 `package.json` 的 `engines.node: ">=20.19"`，且 demo 走 rolldown，依赖 Node 20+ 的 `node:util` `styleText` API。Node 18 会导致 `pnpm install` 警告、`pnpm start` 崩溃。

使用 [nvm](https://github.com/nvm-sh/nvm) 切换：

```bash
nvm install 20.19.0      # 首次安装
nvm use 20.19.0          # 切到当前 shell
nvm alias default 20.19.0 # 设为默认
node -v             # 验证 >= v20.19
```

每次新开 shell 开始工作前先 `nvm use 20.19.0` 再执行 `pnpm install` / `pnpm start` / `pnpm build`。

## 常用命令

### 构建 / 启动

```bash
pnpm install          # 安装依赖
pnpm start            # 启动 demo（dev/editor-demo）
pnpm build            # 构建所有 @textory/* 发布包
pnpm clean            # 清空所有包的 dist 与 .turbo
```

### 单包操作

每个包均提供以下脚本：

- `pnpm run clean`：清理 `dist`、`.turbo`
- `pnpm run dev`：watch 模式（基于 `tsup --watch`）
- `pnpm run build`：生产构建

针对某个包操作：

```bash
pnpm --filter @textory/extension-bold build
pnpm --filter @textory/editor dev
```

### 发布流程（基于 changesets）

```bash
# 进入 beta 预发布模式（只需一次）
pnpm pre:enter

# 写一条 changeset
pnpm changeset

# 版本号自增 + 构建 + 发布 beta
pnpm release:beta

# 在其他项目中验证
# pnpm add @textory/editor@beta

# 转正
pnpm pre:exit
pnpm release
```

发布前可执行 `pnpm check:external`，校验 tsup 的 external 配置是否覆盖到所有应当外置的依赖。

## Monorepo 结构

### 核心包

| 包名                      | 目录                       | 说明                              |
| ------------------------- | -------------------------- | --------------------------------- |
| `@textory/editor`         | `packages/editor-main`     | 主入口，组合所有扩展              |
| `@textory/context`        | `packages/editor-context`  | React Context、类型、hooks        |
| `@textory/editor-common`  | `packages/editor-common`   | 共享工具、常量、通用组件          |
| `@textory/editor-common-ui` | `packages/editor-common-ui` | 共享 UI 组件                    |
| `@textory/editor-toolbar` | `packages/editor-toolbar`  | 模块化工具栏                      |
| `@textory/editor-utils`   | `packages/editor-utils`    | 共享工具函数                      |
| `@textory/styles`         | `packages/editor-style`    | 共享 SCSS 样式                    |
| `@textory/standalone`     | `packages/standalone`      | UMD/CDN script 引入的独立产物     |

### 扩展包

- `@textory/extension-bold`：加粗
- `@textory/extension-character-count`：字数统计
- `@textory/extension-code-block`：代码块（基于 lowlight）
- `@textory/extension-drag-handle`：块级节点拖动
- `@textory/extension-export`：内容导出
- `@textory/extension-file`：文件插入
- `@textory/extension-fontsize`：字号
- `@textory/extension-highlight`：高亮
- `@textory/extension-image`：图片插入、上传与预览
- `@textory/extension-import-word`：Word 文档导入
- `@textory/extension-indent`：缩进
- `@textory/extension-link`：超链接
- `@textory/extension-outline`：文档大纲
- `@textory/extension-table`：表格 + 浮动菜单
- `@textory/extension-task-item`：任务列表
- `@textory/extension-upload`：上传
- `@textory/extension-video`：视频插入

### Demo

`dev/editor-demo`：基于 Vite 的本地调试应用，是 `pnpm start` 的入口。

## 构建系统

- **tsup**：构建单包，仅输出 ESM
- **Turbo**：编排 monorepo 任务，按依赖图顺序构建
- **pnpm 9.13.0**：包管理器，内部依赖使用 `workspace:^`
- **esbuild-sass-plugin**：在构建时编译 SCSS

### tsup 公共配置

所有包继承 `tsup.config.base.ts`：

- 入口：`src/index.ts`
- 输出：ESM + `.d.mts`
- 外置（external）：React、Tiptap、`@textory/*` 以及大型工具库
- Platform：browser，Target：ES2018
- 资源：`.png/.jpg/.svg` 以 data URL 内联
- SCSS：编译为单独 CSS 文件

### 样式与 JS 分离（@textory/editor）

`@textory/editor` 把样式与 JS 拆开发布，用户通过子路径单独引入：

```ts
import Editor from '@textory/editor';             // JS
import '@textory/editor/theme/normal.css';        // CSS
```

实现要点：

- SCSS 源继续放在 `@textory/styles` 包
- `@textory/editor` 把 `@textory/styles` 作为 `devDependency`（构建期需要，用户运行时不需要装）
- editor 的 `build` 脚本在 tsup 之后追加 `node scripts/copy-theme.mjs`，把 `node_modules/@textory/styles/dist/index.css` 拷贝到 `dist/theme/normal.css`
- 通过 `package.json` 的 `exports` 字段暴露子路径：
  ```json
  "exports": {
    ".": { "types": "./dist/index.d.mts", "import": "./dist/index.mjs" },
    "./theme/normal.css": "./dist/theme/normal.css"
  }
  ```
- `files: ["dist"]` 已经覆盖 `dist/theme/normal.css`，发布时会被带上

后续若要加主题（dark/compact 等），在 `@textory/styles` 里加对应 SCSS，再在 `copy-theme.mjs` 里多加一条拷贝，并在 `exports` 里追加对应子路径即可。

## 架构要点

### 扩展组合

`packages/editor-main/src/root.tsx` 负责组装全部扩展：

1. 以 Tiptap `StarterKit` 为基础（关闭部分内置功能，如 `bold`、`codeBlock`、`underline`、`link`）
2. 注入自定义扩展（Bold、CodeBlock、Image、Link、Table、TaskItem、Indent、Outline 等）
3. 使用 `wrapBlockExtensions()` 统一包裹块级扩展
4. 扩展名以 `BLOCK_TYPES` 常量为准（位于 `@textory/editor-common`）

### 状态管理

- 顶层用 `@textory/context` 的 `EditorProvider` 包裹
- Props 通过 React Context 分发到子组件
- 核心 hooks：
  - `useEditorInstance()`：取 Tiptap editor 实例
  - `useEditorProps()`：合并默认值后的 props
  - `useTiptapWithSync()`：与外部 props 同步

### 扩展包目录约定

```
packages/extension-xxx/
├── src/
│   ├── index.ts        # 对外导出
│   └── xxx.ts          # 实现
├── package.json
└── tsup.config.ts      # 继承 base 配置
```

扩展通常：

1. 继承对应的 Tiptap 基础扩展
2. 默认导出配置好的 Extension
3. peerDependencies 尽量精简，仅声明 `@tiptap/core` 与具体用到的 Tiptap 扩展

### 工具栏架构

- 每个格式化按钮是独立组件，按需挂载
- 使用 `rc-overflow` 处理溢出
- 工具栏根据当前激活的 mark/node 动态刷新

### BLOCK_TYPES 常量

所有块类型集中在 `@textory/editor-common`：

- 用于扩展配置、Schema content 表达式、列表处理等
- 例：`P`、`H`、`UL`、`OL`、`CL`、`CLI`、`LI`、`QUOTE`、`HR`、`TL`、`IMG`、`TABLE`
- 扩展名必须与这些常量保持一致

## 编码规范

### package.json

- 内部依赖统一使用 `workspace:^`（或 `workspace:*` 用于样式）
- React 与 Tiptap 系列放在 `peerDependencies`，避免运行时多实例
- `dependencies` 仅放该包运行时实际需要的内部 `@textory/*` 与小型工具库
- `devDependencies` 放类型声明、`tsup`、`typescript` 等
- 扩展包设置 `"sideEffects": false`
- 仅通过 `module` 字段导出 ESM，不输出 CJS

### TypeScript

- 全量严格模式
- 类型与实现一同导出
- 函数组件使用 `FC`
- 为 props 定义清晰的 interface

### 样式

- 使用 SCSS
- 共享样式放在 `@textory/styles`
- 单包可在自己的 `src` 下放 SCSS，构建时自动编译
- **颜色必须引用变量，禁止硬编码色值**：写样式文件时凡涉及颜色，优先引用 `packages/editor-style/src/colors/colors.scss` 中定义的颜色变量（SCSS 变量），不要直接写 `#fff`、`rgb(...)` 等颜色值。若现有变量不满足需求，先在该文件中新增变量再引用

## 新增扩展的步骤

1. 在 `packages/extension-xxx/` 新建包，参考 `extension-bold` 等简单样例
2. 在 `package.json` 中声明 `peerDependencies`（必须包含 `@tiptap/core` 以及用到的具体 Tiptap 扩展）
3. 同时在 `devDependencies` 中复制一份相同版本的 Tiptap 包，方便本地类型解析
4. `tsup.config.ts` 继承 `tsup.config.base.ts`
5. 在 `packages/editor-main/package.json` 的 `dependencies` 中以 `workspace:^` 加入
6. 在 `packages/editor-main/src/root.tsx` 引入并放入 `extensions` 数组

## 重要约束

- **新需求必须走 spec 模式**：先按 `.ai/specs/TEMPLATE.md` 起草 spec 并经用户确认，才能写实现代码；交付时逐条报告验收结果。详见 [`.ai/spec-workflow.md`](./.ai/spec-workflow.md)
- 仅输出 ESM，不输出 CJS
- 内部依赖必须使用 `workspace:^`
- 扩展 `name` 必须与 `BLOCK_TYPES` 常量匹配
- 列表实现为自定义版本，与 Tiptap 默认不同
- 表格内置 BubbleMenu
- 构建期图片以 data URL 形式内联
- **所有面向用户可见的字符串必须走 intl**：禁止在 JSX / 组件 props 里硬编码中文（或任何文案），统一把键值对加到 `packages/editor-common/src/locales/zh_cn.ts`，使用处通过 `intlStr` / `intl.get(key)` 读取。新增功能时先扩 locale 再用，避免遗漏
- **改 editor 属性后必须同步 demo**：任何对 `<Editor>` props 形态的变更（新增 prop、改默认值、改类型、新增 features 字段、改 commands 等），必须同步更新 `dev/editor-demo/` 下的相关文件：
  - `src/sections/EditorDemo.tsx`：mock 完整接入示例
  - `src/docs/api/editor.md` + `src/docs/api/types.md`：API 表与类型表
  - `src/docs/guide/*.md`：如有新增 guide 主题，更新 `intro.md` 导航
  - `src/docs/api/extensions.md`：如涉及扩展包 props 变化

  验证 checklist：build 通过 → demo 启动无 console error → 文档侧 grep 能搜到新 prop 名

## 依赖外置（external）规则

### 为什么要 external

external 意味着依赖不会被打进 `dist`，而是运行时从用户的 `node_modules` 引入。这样能：

1. **避免 React 双实例**：React 必须是单例，否则 hooks / context 会失效
2. **降低包体积**：依赖在多个包间共享而非重复打包
3. **版本一致性**：用户掌控依赖版本
4. **利于 tree-shaking**：未打包的依赖可被用户打包器进一步优化

### 必须外置（MUST external）

| 类别         | 原因                 | 例子                                              |
| ------------ | -------------------- | ------------------------------------------------- |
| React 生态   | 必须为单例           | `react`、`react-dom`、`use-sync-external-store`   |
| 有状态库     | 内部维护状态、版本敏感 | `@tiptap/*`、`prosemirror-*`                      |
| 内部包       | 避免循环依赖         | `@textory/*`                                      |

错误示例：

```typescript
// ❌ 如果 React 被打进包里：
// @textory/editor/dist/index.mjs 自带 React 实例 A
// 用户项目使用 React 实例 B
// 结果：hooks 报错、Context 失效，常见错误：
// "Hooks can only be called inside the body of a function component"

// ✅ 如果 React 被外置：
// 所有包共享用户 node_modules 中的同一个 React 实例
```

### 建议外置（SHOULD external）

体积较大或使用频繁的库建议外置，避免每个包重复打包：

| 类型         | 阈值/特征             | 例子                                       |
| ------------ | --------------------- | ------------------------------------------ |
| 大型库       | > 50KB                | `lodash-es`、`date-fns`                    |
| UI 框架      | 常用                  | `framer-motion`、`@floating-ui/react`      |
| 工具库       | 通用                  | `classnames`、`ahooks`、`rc-*`             |
| 开发工具     | 生产环境不需要        | `@types/*`（tsup 自动排除）                |

### 可选外置（MAY external）

根据具体情况决定，不强求：

| 类型         | 决策要素                       | 例子                       |
| ------------ | ------------------------------ | -------------------------- |
| 小工具       | < 5KB 且无依赖                 | `uuid`、`nanoid`           |
| 单包专用     | 仅被一个包使用                 | 自定义 parser、formatter   |
| 纯函数       | 无副作用、无状态               | 哈希、校验函数             |

### 不应外置（MUST NOT external）

通常应直接打进包里：

- 包内部实现细节（< 5KB）
- 包私有工具函数
- 无外部复用价值的小辅助函数

### 当前 external 配置

位于 `tsup.config.base.ts`：

```typescript
external: [
  // React 生态（必须）
  "react", "react-dom",
  "use-sync-external-store",
  "use-sync-external-store/shim",
  "use-sync-external-store/shim/index.js",

  // Tiptap 与内部包（必须）
  /^@tiptap\/.*/,
  /^@textory\/.*/,

  // 第三方库（建议）
  "lowlight", /^lowlight\/.*/,
  "classnames",
  "framer-motion",
  "ahooks",
  /^rc-.*/,
  "lodash-es",
  "react-intl-universal",
  "@floating-ui/react",
  "react-hook-form",
  "uuid",
  "linkifyjs", /^linkifyjs\/.*/
]
```

### 决策流程

新增依赖时按以下顺序判断：

```
是否 peerDependency？
├─ 是 → 必须 external
└─ 否
   ├─ 是 React / Tiptap / 有状态库？
   │  ├─ 是 → 必须 external
   │  └─ 否
   ├─ 体积 > 50KB 或被广泛使用？
   │  ├─ 是 → 建议 external
   │  └─ 否
   ├─ < 5KB 且仅当前包使用？
   │  ├─ 是 → 可以打进包里
   │  └─ 否 → 可选 external
```

### 不外置的代价

**包体积**：

```
未外置：每包约 500 KB
外置：每包约 25~80 KB
节省：80%~95%
```

**运行时风险**：

- React hooks 失效
- Context 找不到
- 多实例导致状态不一致

### 同步 external 与 package.json

新增依赖后必须同步：

1. 若依赖是 React/Tiptap/有状态库 → 同时加进 `peerDependencies` 和 tsup `external`
2. 若依赖是大型工具库（> 50KB） → 加进 tsup `external` 即可，可放在 `dependencies` 中
3. 若依赖是小型纯工具（< 5KB） → 可直接打进包里，无需 external

校验命令：

```bash
pnpm check:external
```

## 改动后的验证

**每次完成代码编辑（新功能、修 bug、重构 React/TS 代码）后，必须运行 `react-doctor` 检查**：覆盖 lint、可访问性、包体积、架构的扫描与回归检查。若发现问题需修复后再复检，不允许跳过此步骤直接汇报完成。纯文档、样式或配置改动可豁免。

1. 构建受影响的包：`pnpm --filter @textory/包名 build`
2. 全量构建：`pnpm build`
3. 启动 demo 实测：`pnpm start`
4. 发布前校验 external：`pnpm check:external`

## `.ai` 文件夹（必读）

仓库根目录的 `.ai/` 文件夹存放 AI 代理在本仓库长期遵循的设计/性能约束。**任何涉及编辑器集成、性能、渲染的改动前，必须先读对应文档**，避免引入已知反模式。

当前文档：

- [协同参考服务与联调](./.ai/specs/2026-12-10-collaboration/spec.md#47-参考-server-与-demop2) — Hocuspocus 4.10.0 服务端要求 Node 22+。先按仓库流程构建工作区，启动 `pnpm start:collab` 或运行 Playwright 前再切换到 Node 22+（本地验证用 24.18.0）。编辑器本身仍支持 20.19。
- [开源接入评估](./.ai/docs/open-source-readiness.md) — 记录功能优先级建议、发布前检查和接入场景。后续每项新功能均按下述 spec 流程开发。
- [`tiptap-performance-guide.md`](./.ai/tiptap-performance-guide.md) — Tiptap 官方性能指南总结。涉及编辑器组件结构、`useEditor`、`useEditorState`、NodeView、flushSync 等，**改动编辑器相关代码前必读**。
- [`performance-issues.md`](./.ai/performance-issues.md) — 本仓库已知性能问题清单（按 P0/P1/P2/P3 分级）。改动 Toolbar、`useTiptapWithSync`、`root.tsx`、OutlineView 等组件前先查这份清单，避免与既有问题冲突。修复完一项后，请把对应 `[ ]` 改成 `[x]` 并在文末「修复记录」表格补一行。
- [`standalone-umd.md`](./.ai/standalone-umd.md) — `@textory/standalone` 包（UMD/CDN script 引入）的设计决策与构建约束。涉及 UMD 构建、`Textory.create()` API、浏览器入口（standalone/externals/collab）策略、esbuild 脚本时**必读**。改动 `packages/standalone/` 目录或相关构建脚本前先对照本文「反模式」清单。协同页只加载 collab 编辑器入口，独立 provider 必须复用 `TextoryCollab.Y`。
- [`docs/drag-handle.md`](./.ai/docs/drag-handle.md) — `@textory/extension-drag-handle` 包的设计约束。block 节点拖动由 drag-handle 统一处理，image 保持 inline 原生拖。改动 `packages/extension-drag-handle/`、Video/File 原生拖拽代码、`root.tsx` 渲染层前**必读**。
- [`spec-workflow.md`](./.ai/spec-workflow.md) + [`specs/TEMPLATE.md`](./.ai/specs/TEMPLATE.md) — **Spec 模式开发流程**。新需求（新功能、交互改版、涉及多包或 props 形态变更）必须先按模板起草 `.ai/specs/<日期>-<短名>/spec.md`，经 `grill-with-docs` 盘问补齐开放问题、用户确认后才能写实现代码；交付时逐条报告验收 checklist 结果。修 typo、明确的单点 bugfix、纯文档等可豁免。
- [`legacy-content-compat.md`](./.ai/legacy-content-compat.md) — 旧编辑器（@digit-fe/digit-editor-new）JSON/HTML 的兼容层 `adaptLegacyContent` 的映射表与约束。新增节点/mark 或改表格、列表相关代码前**必读**（`BLOCK_TYPES.TR/TD` 的值与 schema 不一致等陷阱在里面）。
- [`test-backlog.md`](./.ai/test-backlog.md) — **单测补测追踪清单**。测试体系为根目录 Vitest（`pnpm test` / `test:coverage`，80% 门槛已启用）。涉及核心逻辑的改动应附带 `*.test.ts` 用例；补完一个包后更新此清单。

新增规则：当本仓库出现新的长期约束（架构、性能、发布等），请把要点写进 `.ai/` 下的 Markdown，并在本节追加条目，不要只在对话里口头约定。
