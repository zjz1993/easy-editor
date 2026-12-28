# @textory/standalone

Textory 的 UMD/CDN 入口包，用于非 React 环境通过 `<script>` 标签引入编辑器。

把 `@textory/editor` 连同 React、Tiptap 打成浏览器脚本，暴露全局 `Textory.create(element, options)`。适合 Vue / Angular / 原生 JS 项目、静态页面、CMS 模板和低代码平台。React 项目请直接用 [`@textory/editor`](../editor-main/README.md)。

## 产物

| 文件 | 全局变量 | 用途 | 体积（minified） |
| --- | --- | --- | --- |
| `dist/textory.standalone.min.js` | `Textory` | 单文件编辑器，自带 React | 约 2.5 MB |
| `dist/textory.externals.min.js` | `Textory` | 编辑器，React / ReactDOM 由页面提供 | 约 2.3 MB |
| `dist/textory.collab.min.js` | `Textory`、`TextoryCollab` | 普通编辑器 + 多人协同 | 约 2.4 MB |
| `dist/textory.min.css` | — | 编辑器主题样式，三个编辑器入口都要引 | 约 84 KB |
| `dist/textory.collab.min.css` | — | 协同样式（在线成员、远端光标） | 约 2 KB |
| `dist/render.min.js` | `TextoryRender` | 渲染侧：展示编辑器产出的 HTML，含高亮与大纲 | 约 187 KB |
| `dist/highlight.min.js` | `TextoryHighlight` | 渲染侧：只做代码块语法高亮 | 约 163 KB |
| `dist/highlight.min.css` | — | 代码高亮配色 | 约 4 KB |
| `dist/outline.min.js` | `TextoryOutline` | 渲染侧：只挂标题导航面板 | 约 8 KB |

体积取自当前构建，未 gzip，会随版本变化。`render.min.js` 内联了高亮与大纲，不需要再引另外两个脚本。`outline.min.js` 复用主题样式里的 class，只需引 `textory.min.css`。

## 快速开始

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <!-- 样式放 head 里，防首屏闪烁 -->
  <link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/textory.min.css">
</head>
<body>
  <div id="editor"></div>

  <script src="https://unpkg.com/@textory/standalone/dist/textory.standalone.min.js"></script>
  <script>
    const instance = Textory.create(document.getElementById('editor'), {
      content: '<h1>你好 Textory</h1><p>开始编辑…</p>',
      placeholder: '请输入',
      onChange(html) {
        console.log('内容变了：', html);
      },
    });
  </script>
</body>
</html>
```

生产环境请锁定版本号，例如 `@textory/standalone@0.1.0/dist/textory.standalone.min.js`。不写版本会拿到最新版，可能引入破坏性变更。

> 页面已经引入了 React（哪怕是别的组件在用）时不要用 standalone 版，它自带 React，会形成双实例。改用 externals 版或 npm 包。

## Externals 版（页面已有 React）

```html
<link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/textory.min.css">

<!-- 顺序固定：React → ReactDOM → Textory -->
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@textory/standalone/dist/textory.externals.min.js"></script>
```

脚本从 `window.React` 和 `window.ReactDOM`（含 `createRoot`）读取 React，需要 React 18。

## 多人协同入口

`textory.collab.min.js` 同时提供普通编辑器 `Textory` 和协同编辑器 `TextoryCollab`，协同服务由业务方另行提供。

```html
<link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/textory.min.css">
<link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/textory.collab.min.css">

<!-- 顺序固定：React → ReactDOM → Textory 协同入口 → provider → 业务代码 -->
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@textory/standalone/dist/textory.collab.min.js"></script>
<script src="/provider.js"></script>
<script>
  const doc = new TextoryCollab.Y.Doc();
  const provider = new HocuspocusProvider({
    url: 'wss://example.com/collab-ws',
    name: 'doc-1',          // 文档 ID
    document: doc,
  });
  const instance = TextoryCollab.create(document.getElementById('editor'), {
    doc,
    provider,
    user: {name: '小林'},
  });

  // 离开页面时释放
  instance?.destroy();
  provider.destroy();
  doc.destroy();
</script>
```

注意事项：

- **provider 不能自带 Yjs。** 构建 provider 时要把所有 `yjs` 导入映射到 `window.TextoryCollab.Y`，否则两份 Yjs 构造器无法互通。仓库里的示例见 [`dev/standalone-demo/build-provider.mjs`](../../dev/standalone-demo/build-provider.mjs)。
- 脚本启动时检查前置依赖。React 18、ReactDOM 的 `createRoot` 缺失，或 `Textory` / `TextoryCollab` 已经存在时，只 `console.warn`，不挂载任何内容。
- 同一页面不要再加载 `textory.standalone.min.js` 或 `textory.externals.min.js`。协同入口本身已提供 `Textory.create`。
- `doc` 和 `provider` 由调用方创建和销毁，`provider.awareness.doc` 必须就是传入的 `doc`。
- 校验不通过时 `TextoryCollab.create` 返回 `undefined` 并 `console.warn`。
- 协同实例没有 `setHTML`、`setJSON`、`clear`；`setOptions` 不能改 `doc`、`provider`、`field`，要改请销毁后重建。初始内容用 `seedContent` / `seedTitle`，只在文档未初始化且为空时写入一次。
- 协同行为、provider 契约和初始化迁移见 [`@textory/editor-collab`](../editor-collab/README.md)。

## 渲染侧脚本

编辑器产出的 HTML 需要在详情页重新展示时使用。`TextoryRender` 一个脚本同时完成容器包装、代码高亮和标题导航：

```html
<link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/textory.min.css">
<link rel="stylesheet" href="https://unpkg.com/@textory/standalone/dist/highlight.min.css">
<script src="https://unpkg.com/@textory/standalone/dist/render.min.js"></script>
<script>
  const view = TextoryRender.create('#post', {
    html: savedHtml,       // 通常是 instance.getHTML() 的结果
    headerOffsetPx: 60,    // 吸顶导航高度
  });
</script>
```

`TextoryRender.create(target, options)` 的 `target` 是元素或选择器。常用配置：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `html` | — | 初始 HTML |
| `outline` | `true` | 是否挂标题导航面板 |
| `highlight` | `true` | 是否跑代码高亮 |
| `scrollContainer` | `window` | 滚动容器 |
| `headerOffsetPx` | `0` | 跳转时距顶部的偏移 |
| `outlineWidth` | `240` | 导航面板宽度（px） |
| `preview` | `true` | 点击图片弹出全屏预览 |
| `sanitize` | `true` | 渲染前做 XSS 净化，删除 `script`、`iframe`、`on*` 事件属性和 `javascript:` 协议等 |
| `fromDiscuz` | `false` | 入参是被服务端 `htmlspecialchars` 转义过的内容时设为 `true`，先还原实体 |

返回的实例提供 `getHTML()`、`setHTML(html)`、`refresh()`、`destroy()`、`getOutline()` 和 `getContentEl()`。

也可以单独使用：

- `TextoryHighlight.highlightAll(root?)`：给 `root`（默认 `document`）下所有 `<pre><code>` 应用高亮；`TextoryHighlight.highlightElement(el)` 处理单个元素。
- `TextoryOutline.create({content, mount, ...})`：在 `mount` 元素里挂导航面板，`content` 是含 `h1`–`h6` 的容器。

## API

```js
const instance = Textory.create(element, options);
```

### options

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `content` | `string \| JSONContent` | — | 初始内容 |
| `editable` | `boolean` | `true` | 是否可编辑 |
| `placeholder` | `string` | — | 占位提示 |
| `autoFocus` | `boolean` | `false` | 挂载后自动聚焦 |
| `title` | `string` | — | 标题 |
| `titleProps` | `Partial<ITitleProps>` | — | 标题配置，`showTitle` 默认 `true` |
| `features` | `FeatureFlags` | 见下 | 功能开关，只在创建时生效 |
| `onChange` | `(html: string) => void` | — | 内容变化，参数是 HTML 字符串 |
| `onCreate` | `() => void` | — | 编辑器就绪，排队中的命令在此刻执行 |
| `onFocus` / `onBlur` | `() => void` | — | 编辑器获得 / 失去焦点时触发 |
| `onError` | `(error: Error) => void` | — | 命令或回调抛错时触发 |
| `upload` | `UploadAdapters` | — | 简化上传，见下 |
| `imageProps` / `videoProps` / `fileProps` | 与 React 版一致 | — | 完整上传配置；与 `upload` 同时存在时优先 |
| `exportProps` | `Partial<ExportProps>` | — | Word 导出配置 |
| `className` / `style` | — | — | 根节点样式 |
| `transformContent` | `(content: JSONContent) => JSONContent` | — | JSON 内容预处理 |

### instance

```js
instance.getHTML();            // 就绪前返回 ''
instance.setHTML('<p>…</p>');
instance.getJSON();            // 就绪前返回 {}
instance.setJSON(json);
instance.focus();
instance.blur();
instance.clear();
instance.setOptions({placeholder: '新的提示'});
instance.destroy();            // 卸载并释放 React root
instance.editor;               // 原始 Tiptap Editor，未就绪或已销毁时为 null
```

- `create()` 同步返回，React 挂载是异步的。就绪前调用的命令会排队，在 `onCreate` 触发前执行；`getHTML()` / `getJSON()` 在就绪前只返回空值，需要立刻取内容的逻辑请放在 `onCreate` 里。
- `destroy()` 之后再调用任何方法只会 `console.warn`，不抛错。
- `features` 只在创建时生效，切换需要 `destroy()` 后重新 `create()`。
- `instance.editor` 是 escape hatch，兼容性不保证跨 Tiptap 大版本。

### 上传

```js
Textory.create(el, {
  upload: {
    image: async (file) => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', {method: 'POST', body: fd});
      return (await res.json()).url;
    },
  },
});
```

工具栏上传、粘贴和拖入都会走这个函数。`upload.video` 返回 `{url, poster}` 时只取 `url`，需要封面请用 `videoProps.onPosterUpload`。需要进度、错误细粒度控制时改用 `imageProps` / `videoProps` / `fileProps`，签名与 React 版一致。

### 功能开关

| 键 | 默认 | 作用 |
| --- | --- | --- |
| `outline` | `true` | 文档大纲 |
| `importWord` | `false` | 导入 Word |
| `textBubbleToolbar` | `true` | 文本选中浮动菜单 |
| `fileUpload` | `true` | 文件附件 |
| `videoUpload` | `true` | 视频 |
| `characterCount` | `true` | 字数统计 |
| `markdown` | `true` | Markdown 粘贴与输入 |
| `searchReplace` | `true` | 查找替换 |

## TypeScript 与 ESM

安装为 dev 依赖即可获得类型提示：

```bash
npm i -D @textory/standalone
```

```ts
import type {TextoryOptions} from '@textory/standalone';

declare const Textory: typeof import('@textory/standalone')['Textory'];

const options: TextoryOptions = {
  content: '<p>hi</p>',
  onChange(html) {
    console.log(html);
  },
};

Textory.create(document.getElementById('editor')!, options);
```

也可以 `import {Textory} from '@textory/standalone'`。ESM 入口把 React、Tiptap、`@textory/*`、`docx` 等全部外置，宿主需要自行安装这些依赖。协同、渲染、高亮、大纲只有浏览器脚本产物，没有 ESM 入口。

## 已知限制

| 限制 | 说明 |
| --- | --- |
| 只有中文 locale | 需要其它语言请用 `@textory/editor` |
| 不开放 `extensions` | 自定义扩展请用 `@textory/editor`，或通过 `instance.editor` 操作 |
| npm 包体积约 10 MB | 主要是 4 个约 10 MB 的 source map，只装类型时也会下载 |

## 本地调试

在仓库根目录执行：

```bash
pnpm start:standalone
```

然后打开 http://localhost:5174 ，示例涵盖基础、externals、上传、功能开关、销毁、协同、渲染和高亮。

## License

[MIT](../../LICENSE)
