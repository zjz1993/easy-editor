# Spec: Spring Boot + React/Vite 多人协同接入最小 Demo

- 日期：2026-12-25
- 状态：done，用户确认后实现并通过验收
- 相关讨论：[Textory 协同接入约定](../2026-12-10-collaboration/spec.md)

## 1. 背景与目标

让第三方开发者用一套 Spring Boot 后端和一个 React + Vite 前端，完成注册、登录、创建、打开和多人编辑文档。示例放在 `examples/springboot-react-collab-demo/`，有独立 README，只通过 Textory 公开包入口接入。只需启动两个进程。

## 2. 非目标

不做邀请、角色管理、私有文档、删除、评论、附件上传、版本历史、跨设备离线缓存和多实例部署。仅面向本机小规模演示。不改编辑器协议或现有联调服务，不要求额外部署 Node 协同服务或数据库。

## 3. 交互 / 视觉描述

- 登录页可切换注册，使用用户名和密码，注册成功自动登录。退出后回到登录页。
- 登录后进入共享文档列表，展示当前账号、退出、新建和已有文档。所有注册用户均可查看、编辑全部文档，列表明确提示共享范围。
- 新建直接打开空白文档。编辑页提供返回列表、标题、富文本正文、在线成员、连接状态及远端光标。另一账号从列表或同一 URL 打开即可共编。使用普通窗口和隐私窗口隔离登录会话。
- 修改自动保存。空标题显示“未命名文档”，仅作占位。表单、网络和文档加载错误有明确提示。

## 4. 技术方案

### 服务端与数据

`backend/` 使用 Java 21、Maven、Spring Boot 3、Spring WebSocket 和内嵌 H2 文件库。密码用 BCrypt 保存，登录使用 HttpOnly Session Cookie。REST 与 WebSocket 共用登录态，握手校验来源、用户与文档存在性。退出时关闭对应会话连接。

- `User(username PRIMARY KEY, passwordHash)`
- `Document(id, titlePreview, updatedAt)`
- `DocumentUpdate(documentId, seq, updateId, bytes)`，按文档及更新 ID 去重，按序读取。
- `POST /api/auth/register`、`POST /api/auth/login` 接收用户名和密码，返回当前用户信息。另有 `GET /api/me`、`POST /api/auth/logout`。
- `GET /api/documents` 返回共享列表，`POST /api/documents` 创建空文档，`GET /api/documents/{id}` 打开文档，`/ws/documents/{id}` 只连接已存在的文档。

### 前端与同步

`frontend/` 使用 React 18、Vite、严格 TypeScript，通过开发代理同源访问 REST 和 WebSocket。使用公开的 `@textory/editor-collab`、编辑器主题、协同 CSS、Yjs 和 y-protocols。仓库中通过 pnpm workspace 接入，在 README 说明独立项目依赖和版本要求。

- 独立编辑组件以文档 ID 为 key，传入同一份 Y.Doc、实现公开 CollabProvider 接口的轻量 WebSocket 适配器及登录用户名。离开时释放连接、监听器、重试定时器和文档。
- 浏览器使用 Yjs 合并标题和正文。Spring Boot 按文档串行处理历史回放和新更新，持久化后确认并广播。回放完成后才标记 synced。远端更新不回传。Awareness 只实时传递，不写入数据库。
- 标题与正文以 Y.Doc 为准，列表使用浏览器从合并结果提取的标题预览，禁止用预览覆盖共享标题。无需每次输入序列化全文。增量日志随编辑次数增长，在 README 说明局限。
- 界面文案通过 intl 读取，按仓库规则维护中文词条。使用 SCSS 和颜色变量。表单有标签，错误可由读屏软件感知。

## 5. 边界情况

重复注册、凭据错误、登录过期、文档不存在分别提示。未登录打开文档链接，登录后返回原文档。首次同步前只读。断线提示未同步，保留当前页内待确认更新，重连后补发并合并，关闭页面可能丢失未同步修改。切换文档不得串写。清空标题或正文后重开保持为空。

## 6. 兼容性影响

不改 Editor 或 CollabEditor 的公共 props，不影响原演示页。前端开发使用 Node 20.19+、pnpm 9.13，Playwright 使用 Node 22+。后端使用 JDK 21。无需外部数据库或额外 polyfill。仅新增样例及必要的工作区、词条和文档配置。

## 7. 验收标准

- [x] README 写明依赖、启动命令、接入代码位置、双账号操作与演示限制。
- [x] 注册、重复注册提示、登录、刷新恢复会话和退出可用。匿名请求无法读取文档或连接协同房间。
- [x] 两个账号均可新建、列出和打开共享文档，改标题后列表更新。不存在的文档有提示。
- [x] 两个独立浏览器会话可同时编辑标题和正文，双方看到在线成员、光标与同步状态。
- [x] 刷新及服务重启后重新登录可恢复文档，清空后不会恢复旧内容。
- [x] 短暂断网重连后修改合并，切换文档无串写。
- [x] 后端 Maven 测试、前端核心逻辑测试、工作区单测、示例与仓库构建、external 检查通过。
- [x] 运行 React Doctor 和浏览器实测，报告各项结果与限制。

## 8. 开放问题

用户确认采用上文的单 Spring Boot 后端、H2 文件库和全员共享文档方案。无待决问题。仓库现有 Hocuspocus 参考服务需要单独的 Node 22+ 进程且默认没有账号鉴权，本方案用 Spring WebSocket 对接公开的 CollabProvider 接口。

## 9. 验收记录

- 2026-12-25 使用 JDK 21、Spring Boot 3.5.16、Node 20.19、pnpm 9.13 构建，Node 24.18 下运行 Playwright。用户名直接作为账号主键。共用文档无需另外分配用户 ID。
- 后端 Maven package 和 2 项测试通过，覆盖鉴权、重复注册、登录、退出、不存在的文档、更新重放去重和标题预览版本。前端 2 项测试通过，覆盖假连接重试、远端更新回传保护、错误提示映射。仓库 Vitest 392 项、29 项构建与 external 检查通过。
- Chrome 双会话 Playwright 通过。两个独立账号测试了标题和正文同步、光标、成员、离线编辑和断线重连、刷新、标题预览和第二篇空文档。另重启服务并用已有账号登录，确认原文档同时包含两端内容，清空后刷新仍为空，匿名 WebSocket 握手被拒绝。使用隔离数据库，默认数据库单独启动并检查注册登录页。
- React Doctor 仓库增量为 74/100，与原基线相同。增量未覆盖未跟踪的新示例，另做前端全量检查，4 个提示修复后复检为 100/100。原 Demo 和示例浏览器检查无控制台错误。
- 已知限制见示例 README。Vite 报告编辑器相关分块超过 500 kB，开发环境读取已有编辑器主题的 index.css.map 时提示文件缺失，样式正常加载。
