---
title: 多人协同编辑
category: 指南
order: 11
description: 接入 Yjs、同步标题和正文、切换编辑权限
---

# 多人协同编辑

打开[本地双端示例](/collab)，在左边改标题或正文，观察右边的变化。在右边输入几个字后撤销，左边的修改会保留。取消「允许右侧编辑」后，右边仍接收更新，选区对其他成员不可见。

示例使用两个独立的 Y.Doc，在同一页面内交换文档和在线状态。刷新页面会清空示例数据。生产环境由应用提供连接、鉴权、持久化和重连服务。服务端也要校验写权限。

使用普通 HTML 页面时，请参阅 [Standalone 协同脚本](/docs/api/standalone#textorycollabcreate)，按顺序加载 React、编辑器和 provider。

## 本地联网示例

使用工作区根目录启动两个进程。编辑器要求 Node 20.19 或以上，参考服务依赖的 Hocuspocus 4.10.0 要求 Node 22 或以上。以下命令使用本地已安装的 Node 24，pnpm 由 Corepack 按仓库版本选择。

```bash
# 终端一，首次运行先生成服务端需要的 derive 入口
nvm use 20.19.0
corepack pnpm install
corepack pnpm build
corepack pnpm start

# 终端二
nvm use 24.18.0
corepack pnpm start:collab
```

1. 访问 [本地联网房间](http://localhost:5173/collab/live/demo)，点击「新窗口加入」。在一个窗口输入正文和标题，另一个窗口会收到修改。将 URL 末尾的 `demo` 换成新的房间名可打开独立文档。名称支持 1 至 80 个英文字母、数字、短横线和下划线。
2. 取消「允许编辑」或在 URL 后添加 `?readonly`。该页仍显示成员和文档更新，不显示或发布选区。可以用 `?name=Alice` 指定显示名。
3. 首次同步后点击「模拟断线」，在两个窗口分别输入文字。点击「重新连接」，两端都保留各自的修改。离线变更暂存在内存里，重新连接前关闭窗口会丢失尚未同步的内容。
4. 等双方完成同步，关闭两个窗口，在终端二按 Ctrl+C 后重启服务。重新打开原房间验证恢复。也可以访问 [派生 JSON](http://localhost:5173/collab-api/docs/demo) 检查结果。
5. 使用未打开过的房间和 `?seed=invalid` 可体验错误恢复。出现提示后点击「使用示例内容重试」。已有内容的房间会忽略种子。

参考服务仅监听本机 127.0.0.1，默认端口 12365。Vite 将 `/collab-ws` 和 `/collab-api` 代理到该服务。自定义端口时两个进程都要设置相同的 `COLLAB_PORT`。默认数据目录为 `dev/collab-server/.data/`，也可通过 `COLLAB_DATA_DIR` 指定绝对路径。每个房间保存一份二进制 Yjs 快照，写入防抖 250ms，最长等待 1500ms。状态条显示的「已同步」指连接同步完成，无法保证进程异常中断前所有修改都已落盘。

> 本机示例没有账号鉴权。页面中的编辑权限开关用于体验客户端行为。生产服务需要单独校验每次加入、写入和迁移的权限。静态托管只提供同页演示，联网模式需要自行配置 WebSocket 和 HTTP 路由。

## Playwright 自动回归

首次运行先按上文安装依赖并构建工作区。测试需要 Node 22+，以下命令使用本机 Chrome。安装过 Playwright Chromium 时可以省略 `PLAYWRIGHT_CHANNEL=chrome`。

```bash
nvm use 24.18.0
corepack pnpm run test:collab-types
PLAYWRIGHT_PORT=5183 PLAYWRIGHT_CHANNEL=chrome corepack pnpm run test:collab
```

命令自动启动测试页面和参考服务。保持 5183 和 12366 端口空闲即可，日常使用的 5173、12365 服务可以继续运行。每个联网用例使用随机房间，快照保存在 `dev/collab-server/.data/e2e/`。测试结束后，Playwright 会停止自己启动的服务。

| 测试文件（位于 `test/`） | 检查内容 |
| --- | --- |
| `collaboration.spec.ts` | 两个独立浏览器上下文并发输入、标题冲突、按人撤销与重做、光标、在线成员、权限、断线重连、初始化重试、迁移、复杂内容、刷新恢复及大文档输入耗时 |
| `standalone-collab.spec.ts` | 脚本顺序和前置依赖、普通与协同实例共存、双端同步和销毁，以及图片、视频、附件上传 |
| `input.spec.ts`、`toolbar.spec.ts`、`undo-redo.spec.ts` | 普通编辑器输入、加粗、撤销和重做 |

上传用例通过公开的 `upload` 选项接入测试服务，从工具栏选择文件，再由 Playwright 拦截文件请求。测试先暂停响应，检查远端占位和两端 JSON、HTML 中的本地地址隔离，再返回文件 URL，核对最终内容。协同数据经真实 WebSocket 传输。业务存储服务的鉴权、落盘和防盗链需要在接入环境另测。

刷新用例会关闭另一端，重载当前页面，核对标题、表格、列表、代码块及完整 JSON。要另外验证服务端重启和快照恢复，运行 `corepack pnpm --filter collab-server test`。

## 一次性初始化与迁移

在已有房间中点击「创建文档副本」，浏览器用当前编辑器的 schema 生成完整的初始更新，将其发送给一个尚未打开的新房间。成功后点击「打开副本」。原文档和副本之后各自编辑。

批量迁移要为同一篇文档使用固定的目标 ID。先提交初始更新，再让任何客户端连接目标房间。服务端只处理 Yjs 更新，无需解析富文本 HTML。

```ts
import type {Editor} from '@tiptap/core'
import {buildSeedUpdate} from '@textory/editor-collab'

async function initialize(id: string, source: Editor, title: string) {
  const content = source.isEmpty ? undefined : source.getJSON()
  const update = buildSeedUpdate({content, title}, source.schema)
  const response = await fetch('/collab-api/docs/' + encodeURIComponent(id) + '/seed', {
    method: 'POST',
    headers: {'Content-Type': 'application/octet-stream'},
    body: new Uint8Array(update),
  })
  if (response.status === 409) return 'occupied'
  if (response.status !== 201) throw new Error(`HTTP ${response.status}`)
  return 'created'
}
```

| 本机接口 | 行为 |
| --- | --- |
| `POST /collab-api/docs/:id/seed` | 只接收完整且带初始化标记的二进制更新。成功返回 201，房间已加载、正在加载或已有文件时返回 409。非法更新返回 400，超过 8 MiB 返回 413，媒体类型不符返回 415。 |
| `GET /collab-api/docs/:id` | 返回 `title`、`json`、`text`、`initialized`。优先读取在线状态，否则读取磁盘快照。不存在时返回 404。 |
| `GET /collab-api/health` | 服务就绪返回 200。 |

本机单进程示例先写完整临时文件，再用同目录硬链接排他创建目标文件。相同 ID 的并发提交只有一个能成功。收到 409 时请核对原文档，避免覆盖已有内容。生产集群可使用数据库唯一约束或对象存储的条件创建，并协调在线房间的加载时序。

## React 接入

工作区中使用 `@textory/editor-collab`，保持同一份 React、Tiptap、Yjs、y-protocols 依赖。当前验证版本为 Tiptap 3.35.2、@tiptap/y-tiptap 3.3.2、Yjs 13.6.32 和 y-protocols 1.0.7。

```tsx
import {CollabEditor, type CollabEditorProps} from '@textory/editor-collab'
import '@textory/editor/theme/normal.css'
import '@textory/editor-collab/style.css'

export function SharedNote({doc, provider, user, editable}: CollabEditorProps) {
  return (
    <CollabEditor
      doc={doc}
      provider={provider}
      user={user}
      editable={editable}
      autoFocus={false}
      seedTitle="团队周会"
      seedContent="<p>本周进展</p>"
      onSeedError={error => console.warn(error)}
    />
  )
}
```

在会话创建时构造 provider，避免在 JSX 每次渲染时新建连接。示例代码见 `dev/editor-demo/src/pages/CollabLivePage.tsx`。同一会话内保持 `doc` 和 `provider` 引用稳定，确保 `provider.awareness.doc === doc`。组件在卸载时移除监听和本地在线状态，应用负责释放 provider 与文档。建议在会话外层按文档 ID 设置 React key。更换 `doc`、`field` 或 `provider` 会重新创建内部编辑器。

- 首次同步完成前保持只读。同步完成后按 `editable` 控制权限，断线期间可继续编辑，重新连接后由 provider 合并更新。
- `titleProps.canEditTitle={false}` 可单独锁定标题。`presence={false}` 隐藏状态条。用户颜色使用六位十六进制字符串。
- `field` 默认值为 `default`，仅选择正文字段。同一文档内所有字段共用标题和初始化标记。
- 正文和标题从共享文档读取。只在首次初始化时传 `seedContent` 和 `seedTitle`。已有正文或标题会保留。种子失败后传入修正的值即可重试。未互相发现的客户端可能同时初始化，严格一次的迁移需在服务端按文档原子接收 `buildSeedUpdate(seed, editor.schema)` 的结果。
- 输入时只删除实际看到的文字。标题版本无法定位时，组件保留可复制的草稿。输入法组合期间恰逢远端回显，浏览器可能中断组合。

## 自定义布局

```tsx
import Editor from '@textory/editor'
import {useCollaboration, type UseCollaborationOptions} from '@textory/editor-collab'

export function CustomNote(options: UseCollaborationOptions) {
  const state = useCollaboration(options)
  return <>
    {state.pendingTitle !== undefined && <output>{state.pendingTitle}</output>}
    <Editor
      key={state.editorKey}
      extensions={state.extensions}
      editable={state.canEdit}
      title={state.title}
      titleProps={{canEditTitle: state.canEdit, onTitleInput: state.applyTitleInput}}
    />
  </>
}
```

把 `applyTitleInput` 绑定到用户输入通道。不要在 `onTitleChange` 中重复写入共享标题，该回调也会收到远端回显。

## Node 派生视图

```ts
import {collabDocTitle, collabDocToJSON, collabDocToText} from '@textory/editor-collab/derive'

const title = collabDocTitle(doc)
const json = collabDocToJSON(doc)
const text = collabDocToText(doc)
```

派生 JSON 只含 Yjs 保存的属性，可能省略 schema 补齐的默认值。需要逐字段对比时在客户端通过 `editor.schema.nodeFromJSON(json).toJSON()` 归一化。纯文本递归收集文字，以两个换行分隔顶层块。HTML 可从在线编辑器的 `ref.current.getData()` 获取。持久化请保存 Yjs 更新，保留协同历史和初始化标记。
