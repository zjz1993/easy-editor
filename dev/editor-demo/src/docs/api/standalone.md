---
title: Standalone API
category: API
order: 3
description: Textory.create 工厂与 instance 句柄
---

# `@textory/standalone` API

UMD bundle 暴露的全局对象 `window.Textory` 与 npm 安装类型后 `import { Textory } from '@textory/standalone'` 等价。

## `Textory.create(element, options)`

创建一个编辑器实例,挂载到指定 DOM。

### 参数

| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `element` | `HTMLElement` | 是 | 挂载容器。多次 create 同一 element 行为未定义,请先 `destroy()` 旧的。 |
| `options` | [`TextoryOptions`](#textoryoptions) | 否 | 配置项 |

### 返回

[`TextoryInstance`](#textoryinstance) —— 同步返回,但内部 Tiptap editor 可能尚未就绪(`instance.editor === null`)。命令方法会自动排队,`onCreate` 触发后 flush。

## `TextoryOptions`

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `content` | `string \| JSONContent` | `''` | 初始内容(HTML 字符串或 Tiptap JSON) |
| `editable` | `boolean` | `true` | 是否可编辑 |
| `placeholder` | `string` | `'请输入'` | 占位提示 |
| `autoFocus` | `boolean` | `false` | 是否自动聚焦 |
| `title` | `string` | — | 标题(若 `titleProps.showTitle` 开启) |
| `features` | [`FeatureFlags`](./types.md#featureflags) | 全开 | 功能开关。仅在 mount 时生效,运行时修改不重载扩展 |
| **回调** | | | |
| `onChange` | `(html: string) => void` | — | 内容变化时触发(简化签名,仅 html) |
| `onCreate` | `() => void` | — | 编辑器就绪后触发 |
| `onFocus` | `() => void` | — | |
| `onBlur` | `() => void` | — | |
| `onError` | `(error: Error) => void` | — | 内部未捕获异常时触发 |
| **上传(双轨)** | | | |
| `upload` | [`UploadAdapters`](#uploadadapters) | — | 简化版,传 File 返 URL |
| `imageProps` | `Partial<IImageProps>` | — | 完整配置,与 React 版一致;同时设置时优先于 `upload.image` |
| `videoProps` | `Partial<IVideoProps>` | — | 同上 |
| `fileProps` | `Partial<IFileProps>` | — | 同上 |
| **其他(透传)** | | | |
| `exportProps` | `Partial<ExportProps>` | — | 导出 word 配置 |
| `titleProps` | `Partial<ITitleProps>` | — | 标题配置 |
| `className` | `string` | — | 容器 className |
| `style` | `CSSProperties` | — | 容器 style |
| `transformContent` | `(json: JSONContent) => JSONContent` | — | JSON content 预处理钩子 |

## `UploadAdapters`

```ts
interface UploadAdapters {
  image?: (file: File) => string | Promise<string>;
  video?: (file: File) => string | Promise<string>
                              | { url: string; poster?: string }
                              | Promise<{ url: string; poster?: string }>;
  file?: (file: File) => string | Promise<string>;
}
```

适合 80% CDN 场景。需要 progress / 多文件 / 错误细粒度控制时,走 `imageProps` / `videoProps` / `fileProps` escape hatch。

## `TextoryInstance`

### 基础命令

| 方法 | 返回 | 说明 |
|------|------|------|
| `getHTML()` | `string` | 当前 HTML |
| `setHTML(html)` | `void` | 替换内容。直接调 Tiptap `setContent`,跳过 React state 同步链路 |
| `getJSON()` | `JSONContent` | 当前 Tiptap JSON |
| `setJSON(json)` | `void` | 替换内容(JSON 形态) |
| `focus()` | `void` | 聚焦 |
| `blur()` | `void` | 失焦 |
| `clear()` | `void` | 清空 |

### 动态更新

| 方法 | 说明 |
|------|------|
| `setOptions(partial)` | 部分更新 options。等价 React 版改 props 触发 re-render。内部 setState 实现,所有可变字段都支持。 |

### 生命周期

| 方法 | 说明 |
|------|------|
| `destroy()` | 卸载编辑器,释放 React root + Tiptap 实例。之后再调用任何方法仅 `console.warn`,不 throw 不静默。 |

### Escape hatch

| 属性 | 类型 | 说明 |
|------|------|------|
| `editor` | `Editor \| null` | 原始 Tiptap `Editor` 实例。mount 完成前为 `null`,`destroy()` 后置为 `null`。**兼容性不保证跨 Tiptap 大版本**。 |

```js
const instance = Textory.create(el, {...});
// 等到 editor 就绪后(instance.editor 非 null):
instance.editor.chain().focus().toggleBold().run();
instance.editor.extensionManager.extensions;  // 自定义查询
```

## 时序

```
Textory.create(el, opts)
  │
  ├─ 同步返回 instance(instance.editor === null)
  ├─ ReactDOM.createRoot(el).render(<Container/>) (异步)
  │
  ├─ 用户调用 instance.setHTML(...) → push 到命令队列
  │
  ├─ React mount 完成
  ├─ Editor 组件 onEditorReady 触发
  ├─ instance.editor = editor
  ├─ flush 命令队列
  └─ opts.onCreate?.()
```

`setOptions` 与 `destroy` 立即生效,不排队。

## 失效保护

```js
const instance = Textory.create(el, {...});
instance.destroy();
instance.getHTML();  // console.warn: [Textory] instance destroyed; "getHTML" ignored
                     // 返回 undefined(不强 throw)
```

## 不支持的 API

以下 React 版字段在 UMD 版**不开放**:

- `extensions` —— 自定义 Tiptap 扩展追加。需要请走 `@textory/editor` npm 包。
- `locale` —— 仅中文 locale 实现,开放会让 UI 出现 key 字符串。

需要这些能力的高级场景,请使用 React 版 `<Editor>`。

## TextoryCollab.create

用普通 HTML 页面接入多人编辑时，加载 `textory.collab.min.js`。它同时提供普通编辑器 `Textory.create` 和协同编辑器 `TextoryCollab.create`。同一页面只选一个编辑器入口，避免重复加载 standalone 或 externals。

### 加载顺序

下面的文件路径以本地静态资源目录为例。React 和 ReactDOM 使用同一版本的 React 18 UMD，两个 CSS 和编辑器脚本取自同一版本的 `@textory/standalone/dist`。最后的 `provider.js` 由业务方构建，示例用 Hocuspocus 4.10。

```html
<link rel="stylesheet" href="/assets/textory.min.css">
<link rel="stylesheet" href="/assets/textory.collab.min.css">
<div id="editor"></div>
<script src="/assets/react.production.min.js"></script>
<script src="/assets/react-dom.production.min.js"></script>
<script src="/assets/textory.collab.min.js"></script>
<script src="/assets/provider.js"></script>
<script>
  const doc = new TextoryCollab.Y.Doc()
  const provider = new HocuspocusProvider({
    url: 'wss://example.com/collab-ws',
    name: 'team-notes',
    document: doc,
  })
  const instance = TextoryCollab.create(document.querySelector('#editor'), {
    doc, provider, user: {name: 'Alice'}, titleProps: {showTitle: true},
  })

  function unmount() {
    instance?.destroy()
    provider.destroy()
    doc.destroy()
  }
</script>
```

替换为自己的服务地址并配置鉴权。离开文档时调用 `unmount()`。缺 React、ReactDOM.createRoot 或与已加载的入口冲突时，新脚本会输出明确的 `console.warn` 并停止加载。修正顺序后需重新加载脚本。使用自动加载器时先检查 `window.TextoryCollab` 和 provider 是否可用。

### 让 provider 复用 Yjs

脚本向外提供 `TextoryCollab.Y`。构建 provider 时，把它和其传递依赖中的每个 `yjs` 导入指向这个对象。直接加载内联了 Yjs 的第三方脚本仍会创建第二份运行时。仓库的 `dev/standalone-demo/build-provider.mjs` 演示了 esbuild 的映射方式，也会检查输出依赖图。核心插件如下。

```js
const sharedYjs = {
  name: 'share-yjs',
  setup(api) {
    api.onResolve({filter: /^yjs$/}, () => ({path: 'yjs', namespace: 'shared'}))
    api.onLoad({filter: /.*/, namespace: 'shared'}, () => ({
      contents: 'module.exports = window.TextoryCollab.Y;',
    }))
  },
}
```

### 选项与实例

用 `import type {TextoryCollabAPI, CollabOptions, CollabInstance} from '@textory/standalone'` 引入类型。加载协同脚本后通过 `window.TextoryCollab` 使用工厂。

| 字段 | 用法 |
| --- | --- |
| `doc`、`provider` | 必填。使用 `new TextoryCollab.Y.Doc()`，且 `provider.awareness.doc === doc`。绑定错误会告警并返回 `undefined` |
| `field` | 正文字段名，默认 `default`。它与 doc、provider 都在创建时确定。切换会话先销毁旧实例 |
| `user`、`presence` | 用户信息与成员栏，默认显示。可用 `setOptions({presence: false})` 关闭成员栏 |
| `editable` | 默认允许编辑，首次同步前保持只读。运行时可用 `setOptions({editable: false})` 撤销界面编辑权限，服务端仍须校验写权限 |
| `seedContent`、`seedTitle`、`onSeedError` | 只在文档未初始化且为空时播种，失败后可更换种子。协同不接受 `content`、`title` |
| 其它选项 | 沿用 TextoryOptions 的工具栏、上传、样式和回调。`onChange(html)` 可能来自本地或远端，持久化请保存 Yjs 更新 |

成功时同步返回 `CollabInstance`，包含 `getHTML`、`getJSON`、`focus`、`blur`、`setOptions`、`destroy` 和 `editor`。实例不提供 `setHTML`、`setJSON`、`clear`。就绪前可排队聚焦和失焦，读取时返回空字符串或空对象。`onCreate` 表示编辑器已挂载，网络同步状态由 provider 提供。`destroy()` 不销毁传入的 provider 和 doc。

### 本地验证

先按[协同指南](/docs/guide/collaboration)启动参考服务并构建工作区。运行 `corepack pnpm --filter standalone-demo build:provider`，再启动编辑器 demo，访问 `http://localhost:5173/standalone-demo/collab.html?room=example`。可以在左右两栏分别输入、选择文字，查看另一栏的实时变化。参考服务和 provider 只用于开发示例。
