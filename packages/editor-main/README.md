# @textory/editor

Textory 是基于 [Tiptap](https://tiptap.dev/) 的 React 富文本编辑器。它可以加载 HTML 或 Tiptap JSON，编辑时同时返回两种格式，并支持导入和导出 Word 文档（`.docx`）。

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

## 保存并恢复正文

下面的示例把正文作为 JSON 保存在当前浏览器。通过 `onEditorReady` 获取编辑器实例，点击「保存正文」时调用 `getJSON()` 读取当前文档，无需等待 `onChange`。刷新页面即可恢复正文。

```tsx
import { useRef, useState } from 'react';
import Editor from '@textory/editor';
import '@textory/editor/theme/normal.css';

const draftKey = 'textory:meeting-notes';

export default function App() {
  const readBody = useRef<(() => string) | null>(null);
  const [initialContent] = useState(() => {
    const draft = localStorage.getItem(draftKey);
    return draft ? JSON.parse(draft) : '<p>会议记录</p>';
  });

  function save() {
    const body = readBody.current?.();
    if (body) localStorage.setItem(draftKey, body);
  }

  return (
    <>
      <button type="button" onClick={save}>保存正文</button>
      <Editor
        content={initialContent}
        onEditorReady={(editor) => {
          readBody.current = () => JSON.stringify(editor.getJSON());
        }}
      />
    </>
  );
}
```

示例在浏览器端运行，使用固定的草稿键。编辑多篇文档时，请按文档 ID 区分存储键。如果还需要保存标题，通过 `titleProps.onTitleChange` 单独记录标题变化。

## 常用属性

| 属性 | 说明 |
| --- | --- |
| `content` | 初始正文，接受 HTML 字符串或 Tiptap 的 `JSONContent` 对象。 |
| `onChange` | `(content: { html: string, json: JSONContent }, title: string) => void`。正文变更时，第二个参数传递标题。 |
| `title`、`titleProps` | 设置文档标题和标题输入框行为。 |
| `editable` | 传入 `false` 以只读模式展示正文。 |
| `placeholder`、`autoFocus` | 设置空文档提示和自动聚焦。 |
| `imageProps`、`videoProps`、`fileProps` | 分别配置图片、视频和附件上传。 |
| `onCharacterCount` | 接收 `{ characters, words }`，需要启用字数统计。 |
| `features` | 传入功能开关，例如 `features={{ outline: false, searchReplace: false }}`。 |

功能默认启用。可配置的键有 `outline`、`importWord`、`textBubbleToolbar`、`fileUpload`、`videoUpload`、`characterCount`、`markdown` 和 `searchReplace`。开关在挂载时生效。运行时切换前请保存正文，再用新的 React `key` 重新挂载。

主包导出 `TTextoryEditorProps`、`EditorRef` 和 `FeatureFlags` 类型。需要从外部按钮操作 Word 文档时，可以通过组件引用调用 `ref.current?.import(file)` 或 `ref.current?.export()`。

## 依赖兼容性

已有项目请保持 React 和 React DOM 版本一致，并将 Tiptap 主线包对齐到同一版本。npm 7+ 和 pnpm 8+ 在默认配置下会尝试自动安装缺失的 peer 依赖。如果关闭了自动安装，可以按下表补齐主包直接声明的 `peerDependencies`。

| 依赖 | 支持的版本 |
| --- | --- |
| `react`、`react-dom` | `^18` 或 `^19` |
| `docx` | `>=9.6.1 <9.7.2` |
| `@tiptap/core`、`@tiptap/pm`、`@tiptap/starter-kit`、`@tiptap/markdown`、`@tiptap/react` | `^3.35.2` |
| `@tiptap/extension-horizontal-rule`、`@tiptap/extension-unique-id`、`@tiptap/extension-color`、`@tiptap/extension-highlight`、`@tiptap/extension-paragraph`、`@tiptap/extension-text-align`、`@tiptap/extension-text-style`、`@tiptap/extension-underline` | `^3.35.2` |

本版在 Node.js 20.19 下验证过 `docx@9.7.1`。从 `docx@9.7.2` 开始，其依赖的 `nanoid` 6 要求更高版本的 Node.js。项目已直接安装较新 `docx` 时，请先核对其他功能的版本要求。

## License

MIT
