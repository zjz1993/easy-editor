# @textory/editor-collab

Textory 的多人实时协同编辑包。提供 `<CollabEditor>` 组件、`useCollaboration` hook、在线成员条，以及从 Yjs 文档读取标题、正文 JSON 和纯文本的工具。

正文和标题存在同一个 Yjs 文档里，由 Yjs 合并多端修改。本包只负责编辑器一侧：连接、权限、光标和首次初始化。**鉴权、持久化和房间管理由服务端负责。**

## 安装

本包依赖 `@textory/editor`，两者版本需要配套安装。

```bash
npm install @textory/editor @textory/editor-collab yjs y-protocols
```

peer 依赖：

| 包 | 版本 |
| --- | --- |
| `@tiptap/core`、`@tiptap/pm`、`@tiptap/extension-collaboration` | `^3.35.2` |
| `@tiptap/y-tiptap` | `^3.3.2` |
| `react` | `^18 \|\| ^19` |
| `yjs` | `^13.6.32` |
| `y-protocols` | `^1.0.7` |

`@textory/editor` 自己的 peer 依赖（React、React DOM、Tiptap 主线包、`docx`）见它的 [README](../editor-main/README.md)。

## 快速开始

```tsx
import {useEffect, useState} from 'react';
import {Doc} from 'yjs';
import {HocuspocusProvider} from '@hocuspocus/provider';
import {CollabEditor, type CollabProvider} from '@textory/editor-collab';
import '@textory/editor/theme/normal.css';
import '@textory/editor-collab/style.css';

export function SharedNote({id, username}: {id: string; username: string}) {
  const [session, setSession] = useState<{doc: Doc; provider: CollabProvider}>();

  useEffect(() => {
    const doc = new Doc();
    const provider = new HocuspocusProvider({
      url: 'wss://example.com/collab-ws',
      name: id,       // 文档 ID
      document: doc,
    });
    setSession({doc, provider: provider as HocuspocusProvider & CollabProvider});
    return () => {
      provider.destroy();
      doc.destroy();
    };
  }, [id]);

  if (!session) return null;
  return <CollabEditor {...session} user={{name: username}} autoFocus={false} />;
}
```

两个窗口使用相同的 `id` 和不同的 `username` 即可协同。

## provider 契约

`provider` 需要满足 `CollabProvider`，`HocuspocusProvider` 和 `y-websocket` 的实例都满足：

| 成员 | 要求 |
| --- | --- |
| `awareness` | y-protocols 的 `Awareness`，且 `provider.awareness.doc === doc` |
| `synced` | 是否已与服务器完成同步，挂载时读取一次当前值 |
| `on` / `off` | 支持 `'synced'` 和 `'status'` 两个事件 |

## CollabEditor

| prop | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `doc` | `Y.Doc` | 必填 | 协同文档 |
| `provider` | `CollabProvider` | 必填 | 必须与 `doc` 相连 |
| `user` | `{name, avatarUrl?, color?}` | — | 光标旁显示的名字；`color` 需为 `#rrggbb` |
| `field` | `string` | `'default'` | 正文所在的 root 类型名 |
| `editable` | `boolean` | `true` | 编辑权限，运行时可变 |
| `seedContent` | `string \| JSONContent` | — | 仅在文档未初始化且为空时导入一次 |
| `seedTitle` | `string` | — | 同上 |
| `onSeedError` | `(error: Error) => void` | — | 种子无法解析时调用，文档未被改动 |
| `transformContent` | `(content: JSONContent) => JSONContent` | — | 种子 JSON 的预处理 |
| `presence` | `boolean` | `true` | 是否渲染默认的在线成员条 |

其余 props 与 `<Editor>` 相同并透传，但**不接受 `content`、`title`、`extensions`**：内容来自协同文档，初始内容用 `seedContent` / `seedTitle`。组件支持 `ref`，类型与 `<Editor>` 的 `EditorRef` 相同。

行为：

- 首次同步完成前编辑器只读。
- 首次同步后断线可以继续编辑，修改暂存在当前页面，重连时合并。刷新或关闭页面会丢失尚未同步的修改。
- `editable={false}` 时不发布光标和选区，也不显示远端光标；内容变化照常可见。
- 撤销和重做按人隔离，只撤销本端的修改。
- 标题存在 `doc.getText('textory:title')`。`titleProps.canEditTitle` 默认跟随 `editable`，传 `false` 可只锁标题。
- 切换 `doc`、`field` 或 `provider` 时会新建会话并重建编辑器。外部 provider 和 doc 的销毁与重建由调用方负责。
- 同一个 `provider.awareness` 上同时只支持一个会话。

## 一次性初始化与迁移

`seedContent` / `seedTitle` 只在文档未初始化（`doc.getMap('textory').get('initialized') !== true`）且为空（标题为空、正文只有空段落）时写入一次，然后打上初始化标记。

- 初始化成功之后的种子变更会被忽略，控制台告警 `Seed ignored after initialization`。
- 成功之前的变更会被采用，解析失败后可换种子重试。
- 多个客户端同时传种子时由在线成员协商，只有一端写入；但两端尚未互相发现时仍可能重复插入。

**要求严格只初始化一次的迁移请在服务端做。** 用 `buildSeedUpdate` 把已有内容转成 Yjs 更新，由服务端保证同一文档只接收一次：

```ts
import type {Editor} from '@tiptap/core';
import {buildSeedUpdate} from '@textory/editor-collab';

function initialize(source: Editor, title: string) {
  const content = source.isEmpty ? undefined : source.getJSON();
  const update = buildSeedUpdate({content, title}, source.schema);
  // 把 update（Uint8Array）发给服务端，由服务端原子地写入目标文档
}
```

`buildSeedUpdate(seed, schema, options?)` 返回带初始化标记的完整 Yjs 更新。`options` 可选 `field`（默认 `'default'`）、`idAttribute`（默认 `'id'`）、`generateId`（默认 `() => crypto.randomUUID()`）和 `transformContent`。正文只有空段落时抛出 `Empty seed content`，内容不合法时抛错。

## 自定义布局

需要自己放置成员列表或连接状态时，用 `useCollaboration` 拿到普通 `<Editor>` 需要的参数：

```tsx
import Editor from '@textory/editor';
import {PresenceBar, useCollaboration, type UseCollaborationOptions} from '@textory/editor-collab';

export function CustomNote(options: UseCollaborationOptions) {
  const state = useCollaboration(options);
  return (
    <>
      <PresenceBar peers={state.peers} status={state.status} />
      {state.pendingTitle !== undefined && <output>{state.pendingTitle}</output>}
      <Editor
        key={state.editorKey}
        extensions={state.extensions}
        editable={state.canEdit}
        title={state.title}
        titleProps={{canEditTitle: state.canEdit, onTitleInput: state.applyTitleInput}}
      />
    </>
  );
}
```

`useCollaboration` 的入参与 `CollabEditor` 的协同 props 相同，返回值：

| 字段 | 说明 |
| --- | --- |
| `extensions` | 创建期扩展数组，传给 `<Editor extensions>` |
| `editorKey` | 传给 `<Editor key>`，身份变化时重建编辑器 |
| `canEdit` | 正文和标题当前是否可编辑 |
| `hasSynced` | 是否完成过首次同步 |
| `status` | `connecting` / `synced` / `reconnecting` / `disconnected` |
| `peers` | 当前在线成员（含自己） |
| `title` | 协同后的标题 |
| `applyTitleInput` | 接到 `titleProps.onTitleInput` 上，把用户输入写入 Y.Text |
| `pendingTitle` | 标题编辑因并发修改无法定位时的草稿，供用户复制 |

`applyTitleInput(value, displayedBefore)` 的两个参数都由 `<Editor>` 的 `onTitleInput` 提供。必须把它绑定到 `onTitleInput`，否则会把远端回显当成本地输入再次发送。

只想隐藏默认状态条时，给 `CollabEditor` 传 `presence={false}` 即可。

## 从文档读取内容

要在服务端生成摘要、搜索文本或预览，可以从已恢复的 Y.Doc 读取：

```ts
import {collabDocTitle, collabDocToJSON, collabDocToText} from '@textory/editor-collab/derive';

export function preview(doc: Doc) {
  return {
    title: collabDocTitle(doc),
    json: collabDocToJSON(doc),
    text: collabDocToText(doc),
  };
}
```

`/derive` 子路径不引入 React 组件和样式。JSON 可能省略编辑器自动补齐的默认属性，纯文本用两个换行分隔顶层块。需要 HTML 时，可从在线编辑器的 `ref.current.getData()` 获取。恢复协同编辑时仍要使用 Yjs 数据。

## 服务端职责

- **保存和恢复 Yjs 更新。** 不要在 `onChange` 里反复上传整篇 HTML。
- **鉴权。** 连接和写入权限由服务端判断，`editable` 只是界面层。
- **房间与文档 ID 一一对应。** 两个人打开同一个 ID 才进入同一个房间。

仓库里有两套参考实现：

- [`examples/springboot-react-collab-demo`](../../examples/springboot-react-collab-demo/README.md)：Spring Boot + React/Vite + H2，含注册登录、文档列表和持久化。
- `dev/collab-server`：Hocuspocus 4.10.0 参考服务，只用于本机调试，没有鉴权。

## 已知限制

- 不做离线缓存。刷新会丢失尚未同步的修改。
- 不提供评论、批注和版本历史。
- `@tiptap/y-tiptap` 独立发版，版本号与 Tiptap 主线不同（当前为 `3.3.2`）。

## License

[MIT](../../LICENSE)
