# Spring Boot + React/Vite 多人协同示例

用两个浏览器账号共同编辑一篇 Textory 文档。Spring Boot 同时提供 REST 和 WebSocket，浏览器用 Yjs 合并修改。只需启动后端和 Vite，H2 随后端启动。

**所有注册用户都能查看、修改全部文档。** 示例适合本机演示，请使用测试账号和非敏感内容。

## 从仓库启动

准备 JDK 21、Maven 3.8+、Node.js 20.19+、pnpm 9.13.0。以下命令都从仓库根目录开始。先用 `mvn -v` 确认 Maven 使用 Java 21。如果使用 jenv，注意它可能覆盖终端的 JAVA_HOME。

首次准备前端依赖及编辑器产物

```sh
nvm use 20.19.0
corepack pnpm install --frozen-lockfile
corepack pnpm build
```

终端一启动后端，默认监听 `127.0.0.1:8088`

```sh
cd examples/springboot-react-collab-demo/backend
mvn package
java -jar target/shared-docs-1.0.0.jar
```

终端二启动前端

```sh
nvm use 20.19.0
corepack pnpm --filter shared-docs dev
```

1. 普通窗口打开 [http://127.0.0.1:5188](http://127.0.0.1:5188)，注册第一个账号，点击「新建文档」，输入标题和正文。
2. 在隐私窗口打开同一地址，注册另一个账号，从列表打开刚才的文档。也可以直接打开文档链接，登录后会返回这篇文档。普通窗口的两个标签页会共用登录态。
3. 两端分别编辑标题和正文，观察在线成员、光标和内容变化。返回列表可看到新标题。
4. 停止服务时在两个终端分别按 Ctrl+C。账号和文档存放在后端工作目录的 `data/docs.mv.db`。从同一目录重启后重新登录即可恢复，无需重新构建未修改的代码。

## 在自己的项目中接入

| 要做的事 | 示例入口 |
| --- | --- |
| 注册、登录、获取当前用户、创建文档 | [main.tsx](frontend/src/main.tsx) 和 [Application.java](backend/src/main/java/demo/Application.java) |
| 将已登录用户名、文档和连接交给编辑器 | [Room.tsx](frontend/src/Room.tsx) |
| 在浏览器中发送更新、处理回放、重连和光标 | [provider.ts](frontend/src/provider.ts) |
| 校验会话、分房间转发消息 | [Rooms.java](backend/src/main/java/demo/Rooms.java) |
| 保存增量与列表标题 | [Documents.java](backend/src/main/java/demo/Documents.java) 和 [schema.sql](backend/src/main/resources/schema.sql) |
| 将 HTTP 与 WebSocket 代理至同一后端 | [vite.config.ts](frontend/vite.config.ts) |

仓库内的 [package.json](frontend/package.json) 用 `workspace:^` 连接本地构建好的 Textory 包。迁出时把这些版本号换成已发布且相互兼容的版本，或使用内部制品库提供的同一批包。先核对所用版本是否提供协同入口。示例使用 React 18、Tiptap 3.35.2、@tiptap/y-tiptap 3.3.2、Yjs 13.6.32、y-protocols 1.0.7，保持这些有状态依赖为单实例。外部项目可直接使用已有的登录页、文档列表和配色。复制整套界面时，还需将 [shared.* 文案](../../packages/editor-common/src/locales/zh_cn.ts) 加入应用语言包，并将 [SCSS](frontend/src/style.scss) 的颜色引用换成应用自己的变量。

最小接入点如下。由挂载文档页的 effect 创建 `new SpringProvider(id, setNotice)`，卸载时调用 `provider.destroy()`。文档切换时用 ID 作为组件 key，完整生命周期见 [Room.tsx](frontend/src/Room.tsx)。

```tsx
import {CollabEditor} from '@textory/editor-collab'
import '@textory/editor/theme/normal.css'
import '@textory/editor-collab/style.css'
import type {SpringProvider} from './provider'

export function SharedEditor({provider, username}: {provider: SpringProvider, username: string}) {
  return <CollabEditor doc={provider.doc} provider={provider} user={{name: username}} />
}
```

### 一次编辑如何保存

1. 注册或登录经 `POST /api/auth/register` 或 `POST /api/auth/login` 提交 JSON 字段 `username`、`password`。密码以 BCrypt 保存。浏览器自动携带 HttpOnly 会话 Cookie。`GET /api/me` 在未登录时返回 204，退出使用 `POST /api/auth/logout`。
2. `GET /api/documents` 读取共享列表，`POST /api/documents` 创建空文档。两个不带业务参数的 POST（退出、新建）都发送 JSON 空对象。打开时先取 `GET /api/documents/{id}`，再连接 `/ws/documents/{id}`。后端校验会话与文档，按序回放后发出 `ready`，前端才开放编辑。
3. 标题和正文都在同一个 Y.Doc 中。前端把本地增量编码为 Base64，通过 `update` 发送。后端提交 H2 事务后广播给其他连接，向发送方返回 `ack`。重连时补发未确认更新，后端按文档和更新 ID 去重。在线成员、光标和选区使用 Awareness，仅实时转发。
4. 列表标题是浏览器从合并后的文档中提取的预览，后端按最新更新 ID 校验。恢复正文时始终回放 Yjs 更新，避免用过期标题或 HTML 覆盖共享内容。

## 验证与限制

后端 `mvn package` 包含测试。前端和浏览器验证从仓库根目录运行，浏览器测试需要两个服务已启动及本机 Chrome，会在当前数据库中创建测试账号和文档。可将后端启动参数加上 `--spring.datasource.url=jdbc:h2:file:./target/checkdb` 隔离测试数据。

```sh
nvm use 20.19.0
corepack pnpm --filter shared-docs test
corepack pnpm --filter shared-docs build
nvm use 24.18.0
corepack pnpm exec playwright test --config examples/springboot-react-collab-demo/playwright.config.ts
```

- 断网时尚未确认的编辑仅保存在当前页面内存中。等待重连后再关闭页面。登录过期时，请先复制未保存的文字再重新登录。
- 单条 WebSocket 文本消息上限为 2 MiB，包含 Base64 开销。示例没有上传服务。
- 示例适合单进程和可信的小团队。所有更新按序保留，首次加载与重连会回放完整日志。真实部署需要按业务加入文档授权、消息校验、限流、快照压缩及备份策略。反向代理应支持同源 WebSocket 升级及 HTTPS。
