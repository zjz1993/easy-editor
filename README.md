# Textory

Textory 是基于 [Tiptap](https://tiptap.dev/) 的 React 富文本编辑器。它可以加载 HTML 或 Tiptap JSON，编辑时同时返回两种格式，并支持导入和导出 Word 文档（`.docx`）。

[本地运行 Demo](#本地开发) · [主包使用指南](./packages/editor-main/README.md) · [npm](https://www.npmjs.com/package/@textory/editor)

## 安装

在已有的 React 18 或 19 项目中任选一条命令。项目需要支持 ESM 和 CSS 导入。

```bash
npm install @textory/editor
# 或
pnpm add @textory/editor
# 或
yarn add @textory/editor
```

默认安装 npm 的 `latest` 版本。试用预发布版时，将包名换成 `@textory/editor@beta`。可以用 `npm view @textory/editor dist-tags` 查看两个标签对应的版本。

本页对应仓库当前源码。已发布版本的 API 请以对应版本的 README 为准。当前主包要求 Tiptap `^3.35.2` 和 `docx >=9.6.1 <9.7.2`。

## 快速开始

把下面的代码放进 React 项目的 `App.tsx`。主题 CSS 需要单独引入一次。编辑正文后，打开浏览器控制台查看 HTML、JSON 和标题。

```tsx
import Editor from '@textory/editor';
import '@textory/editor/theme/normal.css';

export default function App() {
  return (
    <Editor
      content="<p>本周计划</p><p>整理会议记录，确认下次评审时间。</p>"
      placeholder="开始输入正文…"
      onChange={({ html, json }, title) => {
        console.log({ html, json, title });
      }}
    />
  );
}
```

正文连续输入时，`onChange` 会在停顿约 300 毫秒后触发。失去焦点时，编辑器会立即处理尚未通知的正文变更。

## 常用功能

- **写作与排版**　输入 `/` 打开斜杠菜单，使用标题、引用、任务列表、代码块和表格组织正文。支持 Markdown 输入和粘贴。
- **长文编辑**　通过大纲定位章节，查找和替换正文，统计字符数和词数。
- **文档交换**　从工具栏导入或导出 `.docx`，通过 `exportProps` 配置导出水印。
- **媒体与附件**　可接入自己的图片、视频和附件上传服务。

## 接入指南

- [Spring Boot + React/Vite 多人协同示例](./examples/springboot-react-collab-demo/README.md) · 注册登录、共享文档、实时编辑和 H2 持久化
- [保存和恢复正文、功能开关及完整 peer 依赖表](./packages/editor-main/README.md)
- [React 组件 API](./dev/editor-demo/src/docs/api/editor.md) · [完整接入示例](./dev/editor-demo/src/sections/EditorDemo.tsx)
- [图片上传](./dev/editor-demo/src/docs/guide/image-upload.md) · [视频上传](./dev/editor-demo/src/docs/guide/video-upload.md) · [Word 导出](./dev/editor-demo/src/docs/guide/export.md)
- [通过 script 标签使用独立版](./dev/editor-demo/src/docs/guide/script-tag.md)

## 本地开发

仓库要求 Node.js ≥ 20.19，使用 pnpm 9.13.0。在仓库根目录执行以下命令。

```bash
nvm use 20.19.0
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm start
```

打开终端中 Vite 输出的本地地址即可试用编辑器。首次使用 nvm 时可先执行 `nvm install 20.19.0`。

| 命令 | 用途 |
| --- | --- |
| `corepack pnpm test` | 运行单元测试 |
| `corepack pnpm check:external` | 检查构建依赖外置配置 |
| `corepack pnpm --filter @textory/extension-bold build` | 单独构建加粗扩展 |
| `corepack pnpm start:standalone` | 启动独立脚本版示例 |

## 主要包

| 包名                             | 目录                          | 说明                                |
| -------------------------------- | ----------------------------- | ----------------------------------- |
| `@textory/editor`                | `packages/editor-main`        | 主入口，组合所有扩展                |
| `@textory/context`               | `packages/editor-context`     | React Context、类型与 hooks         |
| `@textory/editor-common`         | `packages/editor-common`      | 共享工具、常量、通用组件            |
| `@textory/editor-toolbar`        | `packages/editor-toolbar`     | 模块化工具栏                        |
| `@textory/styles`                | `packages/editor-style`       | 共享 SCSS 样式                      |
| `@textory/extension-bold`        | `packages/extension-bold`     | 加粗                                |
| `@textory/extension-code-block`  | `packages/extension-code-block` | 代码块（基于 lowlight）             |
| `@textory/extension-image`       | `packages/extension-image`    | 图片插入、上传与预览                |
| `@textory/extension-indent`      | `packages/extension-indent`   | 缩进                                |
| `@textory/extension-link`        | `packages/extension-link`     | 超链接                              |
| `@textory/extension-outline`     | `packages/extension-outline`  | 文档大纲                            |
| `@textory/extension-table`       | `packages/extension-table`    | 表格 + 浮动菜单                     |
| `@textory/extension-task-item`   | `packages/extension-task-item` | 任务列表                            |

## License

[MIT](./LICENSE)
