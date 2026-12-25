---
title: 多人协同编辑
category: 指南
order: 11
description: 用两个账号一起写文档，再把协同编辑接到自己的 React 页面
---

# 多人协同编辑

小林和小周同时打开「周会记录」。小林改标题，小周写正文，两人都能看到对方的修改和光标。要实现这个效果，**两个浏览器要连到同一个协同服务，打开同一个文档 ID**。每个人用自己的账号登录。

[先在左右两栏试写](../../collab)。在左栏输入一行字，去右栏接着写，再按一次撤销。右栏刚写的内容会撤销，左栏写的还在。这个演示只在当前页面同步，刷新就会清空。

想体验登录和保存，按下面的步骤跑一遍。想直接看代码，跳到 [React 接入](#react-接入)。已有 Hocuspocus 服务的项目看 [Hocuspocus 接入](#hocuspocus-接入)，普通 HTML 页面看 [script 标签接入](../api/standalone#textorycollabcreate)。

## 先跑通两个账号

完整项目在 `examples/springboot-react-collab-demo/`。前端用 React + Vite，后端用 Spring Boot，数据存在本机 H2 文件里。**只启动这两个进程即可**，这里不需要运行 `start:collab`。

准备 JDK 21、Maven 3.8+ 和 Node.js 20.19+。先在仓库根目录执行一次下面的命令，生成编辑器包和样式。已经构建过当前版本可以跳过。

```bash
nvm use 20.19.0
corepack pnpm install --frozen-lockfile
corepack pnpm build
```

**终端一**，从仓库根目录启动后端。用 `mvn -v` 确认 Maven 使用 Java 21。

```bash
cd examples/springboot-react-collab-demo/backend
mvn package
java -jar target/shared-docs-1.0.0.jar
```

**终端二**，从仓库根目录启动前端。

```bash
nvm use 20.19.0
corepack pnpm --filter shared-docs dev
```

1. 在普通窗口打开 [共享文档](http://127.0.0.1:5188/)，注册账号，点击「新建文档」。等右上角显示「已同步」，把标题改为「周会记录」。
2. 复制这篇文档的地址，在**隐私窗口**打开，用另一个账号注册或登录。普通窗口的两个标签页会共用登录状态。
3. 在第二个窗口写一行正文。回到第一个窗口，应当能看到这行字和对方的光标。刷新后，标题和正文仍在。

示例中所有注册用户都能查看和编辑全部文档。请用测试内容体验。

## React 接入

已有登录页和文档列表时，先看示例的 `frontend/src/main.tsx`。打开「周会记录」时，页面只需把**文档 ID 和登录用户**交给 `Room`。如果沿用示例后端，可以直接复用 `Room.tsx` 和 `provider.ts`。

```ts
// doc 是列表里选中的记录，user 是当前登录用户
<Room key={doc.id} id={doc.id} user={user} />
```

| 步骤 | 在示例里怎么做 | 用在哪里 |
| --- | --- | --- |
| 找到文档 | 从 `GET /api/documents` 返回的列表中取出选中记录的 `id` | 两个人打开同一条记录，就进入同一个房间 |
| 确认当前用户 | 从 `GET /api/me` 拿到 `username` | 让其他人在光标旁看到“小林” |
| 建立连接 | 用文档 ID 创建 `SpringProvider` | 接收已有内容，把新修改发给其他人 |

**一个房间就是一篇文档。** 文档改名后 ID 不变。创建新文档时由后端生成新 ID，打开已有文档时复用原来的 ID。

### 第一步，准备依赖和连接

以下路径都相对示例的 `frontend/` 目录。如果直接运行仓库示例，这一步已经配好了。

- 在自己的 React 项目中，参考 `package.json` 引入 `@textory/editor`、`@textory/editor-collab`、`@textory/editor-common`、`yjs` 和 `y-protocols`。示例用 `workspace:^` 引用仓库里的 Textory 包。移出仓库时，换成你能安装到的、支持协同功能的配套版本。
- 复用 `src/provider.ts`。它导出的 `SpringProvider` 负责连接示例后端、收发修改、同步光标和断线重连。它是示例自己的代码，导入路径是 `./provider`。
- 开发时把下面两条代理规则合并到 `vite.config.ts` 的 `server.proxy` 中。登录请求和协同连接都经过同一个站点，浏览器会自动携带登录 Cookie。

```ts
import {defineConfig} from 'vite'

export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8088',
      '/ws': {target: 'ws://127.0.0.1:8088', ws: true},
    },
  },
})
```

### 第二步，把连接交给编辑器

打开 `src/Room.tsx`。其中最重要的是这三个参数。

- `doc` 是当前浏览器里这篇文档的副本，标题和正文都在里面。Yjs 会把两个人的修改合并起来。
- `provider` 负责让这个副本跟服务器保持同步。示例已经在 `provider.doc` 上创建了副本，直接传给编辑器即可。
- `user.name` 是光标旁显示的名字。真正的登录身份由服务器根据会话判断。

下面是精简版 `Room.tsx`。把它和 `provider.ts` 放在同一个目录。示例使用 `intl` 显示断线、登录过期等提示，已有项目可换成自己的提示组件和文案。

```ts
import {useEffect, useState} from 'react'
import {CollabEditor} from '@textory/editor-collab'
import {IntlComponent as intl} from '@textory/editor-common'
import {SpringProvider} from './provider'
import '@textory/editor/theme/normal.css'
import '@textory/editor-collab/style.css'

interface RoomProps {
  id: string
  user: {username: string}
}

export default function Room({id, user}: RoomProps) {
  const [provider, setProvider] = useState<SpringProvider>()
  const [notice, setNotice] = useState('')

  useEffect(() => {
    // 打开文档时建立连接，离开时释放连接和文档副本。
    const connection = new SpringProvider(id, setNotice)
    setProvider(connection)
    return () => connection.destroy()
  }, [id])

  if (!provider) return null

  return (
    <main>
      {notice && <p role="alert">{intl.get(notice)}</p>}
      <CollabEditor
        doc={provider.doc}
        provider={provider}
        user={{name: user.username}}
        editable={!notice || notice === 'shared.pending'}
        autoFocus={false}
      />
    </main>
  )
}
```

### 第三步，在文档页使用它

如果页面已经拿到了文档和用户，直接用本节开头的 `<Room />` 即可。如果用户是从同事分享的链接进入，先从地址 `/documents/{id}` 取出 ID，再向后端查询当前用户和文档。

下面用示例里的 `src/api.ts` 发请求。把函数放到 `src/DocumentPage.tsx` 中，在页面加载时调用 `await loadDocument(id)`，将返回的元素交给 React 渲染。登录后继续打开原来的地址即可。

```ts
import Room from './Room'
import {api, type DocumentInfo, type User} from './api'

export async function loadDocument(id: string) {
  const user = await api<User | undefined>('me')
  if (!user) return null // 调用方此时显示登录页
  const doc = await api<DocumentInfo>('documents/' + encodeURIComponent(id))
  return <Room key={doc.id} id={doc.id} user={user} />
}
```

这里的 `key` 很重要。用户从「周会记录」切换到「项目计划」时，React 会先卸载旧房间，关闭旧连接，再为新文档建立连接。正常打字时 ID 不变，连接也会一直复用。

## 后端怎么保存文档

以小林输入一个字为例，整个过程如下。

1. 编辑器把这个字写到小林浏览器的 `doc` 中。Yjs 生成一小段数据，描述这次修改。
2. `provider.ts` 通过 `/ws/documents/{id}` 把修改发给 Spring Boot。
3. 后端的 `Rooms.java` 接收消息，调用 `Documents.java` 保存修改，随后通知小林保存成功，并把修改发给小周。
4. 小周浏览器里的 Yjs 合并修改，编辑器自动显示新内容。下次打开时，服务器会按顺序发回保存过的修改，恢复整篇文档。

因此，**不需要在 `onChange` 里反复上传整篇 HTML**。如果你原来用普通 `Editor`，可以按下表调整。

| 之前的做法 | 切到协同编辑后 |
| --- | --- |
| 用 `content`、`title` 打开已有文档 | 用原文档 ID 连接，等服务端发回内容 |
| 新文档预填标题和正文 | 给 `CollabEditor` 传 `seedTitle`、`seedContent`，只在首次初始化空文档时使用 |
| 用 `onChange` 保存全文 | 服务端保存 Yjs 更新。`onChange` 仍可用于生成预览 |
| 设置只读 | 传 `editable={false}`，同时在服务端限制写入。只锁标题可传 `titleProps={{canEditTitle: false}}` |

示例数据库默认保存在 `backend/data/docs.mv.db`。列表里的标题只是预览，实际标题和正文一起同步。在线成员和光标只在连接期间传递。实际部署前还要加上文档访问权限，并定期合并历史更新，避免打开长文档时回放过久。

## 常见问题

| 看到的现象 | 先检查什么 |
| --- | --- |
| 两边都能打字，但互相看不到 | 对比两个窗口的文档 ID 和后端地址。两人要打开同一篇文档，分别点「新建」会得到两个 ID |
| 一直不能输入 | 第一次同步完成前编辑器只读。检查登录是否过期、后端是否启动，以及 Vite 是否为 WebSocket 设置了 `ws: true` |
| 两边显示同一个名字 | 用普通窗口和隐私窗口分别登录。检查 `user.name` 是否来自当前登录账号 |
| 断网后还能输入，刷新却丢了字 | 首次同步后，断线时的修改暂存在页面内存中。保持页面打开，等重连并确认保存后再关闭 |
| 刷新后什么都没了 | 左右双栏示例只在页面内同步。联网项目要使用稳定的文档 ID，并在服务端保存和恢复 Yjs 数据 |
| 提示加载了多份 Yjs | 检查依赖树，确保 React、Tiptap、Yjs、y-protocols 各自只加载一份，且 `provider.awareness.doc === doc` |

## Hocuspocus 接入

如果你已经用了上面的 Spring Boot 示例，可以跳过本节。这里介绍另一套后端，适合希望直接使用现成 JavaScript 协同服务的项目。

| 后端 | 前端连接方式 | 服务端保存方式 |
| --- | --- | --- |
| Spring Boot 示例 | `SpringProvider` 连接 `/ws/documents/{id}` | H2 保存每次修改 |
| Hocuspocus 参考服务 | `HocuspocusProvider` 连接 `/collab-ws`，用 `name` 指定文档 ID | 每个房间保存一个 Yjs 快照文件 |

两套服务的消息格式不同，前端要配套使用。两种方案都把 `doc`、`provider` 和当前用户传给 `CollabEditor`。

### 本地联网示例

按本文开头的步骤安装依赖并构建仓库后，在两个终端从仓库根目录分别启动文档站和参考服务。Hocuspocus 4.10.0 要求 Node 22+，这里用 Node 24 举例。

```bash
# 终端一
nvm use 20.19.0
corepack pnpm start
```

```bash
# 终端二
nvm use 24.18.0
corepack pnpm start:collab
```

打开[联网房间](http://localhost:5173/collab/live/demo)，点「新窗口加入」。如果 Vite 分配了其他端口，请替换链接中的 `5173`。地址最后的 `demo` 就是房间名，可换成 1 至 80 个英文字母、数字、短横线或下划线。

- 取消「允许编辑」或在地址末尾加 `?readonly`，体验只读。只读用户能看见内容变化，不显示或发布光标和选区。
- 点「模拟断线」，两边分别输入，再点「重新连接」，检查双方的修改是否都保留。
- 等待保存后关闭两个窗口，重启参考服务，再打开原房间。也可以查看[文档数据](http://localhost:5173/collab-api/docs/demo)或[服务状态](http://localhost:5173/collab-api/health)。

### 在自己的 React 项目里连接

在已有 Textory 协同依赖的项目中安装 `@hocuspocus/provider@4.10.0`。参考 `dev/editor-demo/vite.config.ts`，将 `/collab-ws` 代理到 `ws://127.0.0.1:12365` 并开启 `ws: true`。下面的代码可以放在 `SharedNote.tsx`，完整页面见 `dev/editor-demo/src/pages/CollabLivePage.tsx`。

```ts
import {useEffect, useState} from 'react'
import {Doc} from 'yjs'
import {HocuspocusProvider} from '@hocuspocus/provider'
import {CollabEditor, type CollabProvider} from '@textory/editor-collab'
import '@textory/editor/theme/normal.css'
import '@textory/editor-collab/style.css'

function connect(id: string) {
  const doc = new Doc()
  const url = new URL('/collab-ws', window.location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const provider = new HocuspocusProvider({
    url: url.href,
    name: id,       // 这里填文档 ID
    document: doc,
  })
  if (!provider.awareness) throw new Error('Awareness required')
  return {doc, provider: provider as HocuspocusProvider & CollabProvider}
}

interface NoteProps {
  id: string
  username: string
}

export function SharedNote({id, username}: NoteProps) {
  const [session, setSession] = useState<ReturnType<typeof connect>>()

  useEffect(() => {
    const next = connect(id)
    setSession(next)
    return () => {
      next.provider.destroy()
      next.doc.destroy()
    }
  }, [id])

  if (!session) return null
  return <CollabEditor {...session} user={{name: username}} autoFocus={false} />
}
```

调用时传入 `<SharedNote key={id} id={id} username={username} />`。两个窗口使用相同的 `id` 和不同的 `username`。版本参考为 Tiptap 3.35.2、@tiptap/y-tiptap 3.3.2、Yjs 13.6.32 和 y-protocols 1.0.7。

> 参考服务只用于本机调试，没有账号鉴权。它默认监听 `127.0.0.1:12365`，快照保存在 `dev/collab-server/.data/`。可用 `COLLAB_DATA_DIR` 更改目录。改端口时两个进程要设置相同的 `COLLAB_PORT`。服务在编辑停顿 250 毫秒后保存快照，连续编辑时最多等待 1500 毫秒。「已同步」表示已经完成连接同步，不能保证最后一次修改已写入磁盘。

## 一次性初始化与迁移

如果只需要创建空文档，可以跳过本节。已有 HTML 或 JSON 的项目，先在原编辑器中打开内容，再用 `buildSeedUpdate` 把正文和标题一起转成 Yjs 数据。

Hocuspocus 示例的「创建文档副本」按钮就是这样做的。复制成功后点「打开副本」，两篇文档可以独立编辑。下列 HTTP 接口由仓库的参考服务提供，Vite 把 `/collab-api` 代理到 `http://127.0.0.1:12365`。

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

同一篇旧文档始终使用同一个目标 ID，在任何客户端进入新房间前提交初始数据。收到 409 时先核对已有文档，避免覆盖。正式迁移应由服务端保证同一 ID 只初始化一次。仅让多个浏览器同时传入 `seedContent` 可能重复插入。

要测试初始化失败，在全新房间的地址末尾加 `?seed=invalid`，再点击「使用示例内容重试」。已经有内容的房间会保留原文。

## 自定义布局

需要自己放置成员列表或连接状态时，再用 `useCollaboration`。它接收前面创建的 `doc` 和 `provider`，返回普通 `Editor` 需要的参数。把 `applyTitleInput` 绑定到 `onTitleInput`，避免把远端回显当成本地输入再次发送。

```ts
import Editor from '@textory/editor'
import {useCollaboration, type UseCollaborationOptions} from '@textory/editor-collab'
import '@textory/editor/theme/normal.css'
import '@textory/editor-collab/style.css'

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

`state.peers` 是在线成员，`state.status` 是连接状态。只想隐藏默认状态条时，给 `CollabEditor` 传 `presence={false}` 即可。`field` 默认是 `default`，只选择正文字段，同一份文档的标题和初始化标记仍然共用。

## Node 派生视图

要在服务端生成摘要、搜索文本或预览，可以从已经恢复的 Y.Doc 中读取以下数据。

```ts
import type {Doc} from 'yjs'
import {collabDocTitle, collabDocToJSON, collabDocToText} from '@textory/editor-collab/derive'

export function preview(doc: Doc) {
  return {
    title: collabDocTitle(doc),
    json: collabDocToJSON(doc),
    text: collabDocToText(doc),
  }
}
```

JSON 可能省略编辑器自动补齐的默认属性。需要逐字段对比时，可在客户端用 `editor.schema.nodeFromJSON(json).toJSON()` 补齐。纯文本用两个换行分隔顶层块。需要 HTML 时，可从在线编辑器的 `ref.current.getData()` 获取。恢复协同编辑时仍要使用 Yjs 数据。

## Playwright 自动回归

以下命令在仓库根目录执行，需要 Node 22+ 和本机 Chrome。

**Spring Boot 示例**会在当前数据库里创建两个测试账号和文档。想隔离测试数据，可以在 `backend/` 目录用下面的命令代替平时启动后端的命令。

```bash
java -jar target/shared-docs-1.0.0.jar \
  --spring.datasource.url=jdbc:h2:file:./target/checkdb
```

前后端都启动后，回到仓库根目录运行双账号测试。

```bash
nvm use 24.18.0
corepack pnpm exec playwright test --config examples/springboot-react-collab-demo/playwright.config.ts
```

**Hocuspocus 示例**只需提前构建工作区，测试会自行启动服务。使用 Playwright 自带的 Chromium 时可以省略 `PLAYWRIGHT_CHANNEL=chrome`。

```bash
nvm use 24.18.0
corepack pnpm run test:collab-types
PLAYWRIGHT_PORT=5183 PLAYWRIGHT_CHANNEL=chrome corepack pnpm run test:collab
```

保持 5183 和 12366 端口空闲即可。每个联网用例使用随机房间，快照保存在 `dev/collab-server/.data/e2e/`。测试结束后，Playwright 会停止自己启动的服务。

| 测试文件（位于 `test/`） | 检查内容 |
| --- | --- |
| `collaboration.spec.ts` | 两个独立浏览器上下文并发输入、标题冲突、按人撤销与重做、光标、在线成员、权限、断线重连、初始化重试、迁移、复杂内容、刷新恢复及大文档输入耗时 |
| `standalone-collab.spec.ts` | 脚本顺序和前置依赖、普通与协同实例共存、双端同步和销毁，以及图片、视频、附件上传 |
| `input.spec.ts`、`toolbar.spec.ts`、`undo-redo.spec.ts` | 普通编辑器输入、加粗、撤销和重做 |

上传用例使用模拟存储和真实 WebSocket，业务文件服务的鉴权和保存需要单独验证。要测试参考服务重启后的快照恢复，运行 `corepack pnpm --filter collab-server test`。
