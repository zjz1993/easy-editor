# 多人协同编辑开发清单

2026-12-25 已确认 [spec](./spec.md)。每期按 §7 独立验收。

## P0 基础包

- [x] 固定单人编辑的保存与上传基线，增加协同守卫回归用例。
- [x] 实现创建期扩展插槽、同名保护、历史和受控回填隔离、稳定媒体 schema。
- [x] Word 支持插入，忽略远端自动链接事务。
- [x] 订阅编辑权限，更新标题输入通道、工具栏及四种节点视图。
- [x] 统一上传入口，隔离本地预览与加载错误，验证释放和迟到回调。
- [x] 更新 demo、API 和兼容性说明。运行单测、构建、external、React Doctor 与浏览器验证。

## P1 协同包

- [x] 建立独立 Y.Doc 双端夹具，验证同步、只读光标双通道、权限、重连、按人撤销和会话切换。
- [x] 实现临时文档初始化、原子提交、候选人退出与失败重试。
- [x] 按显示版本绑定标题，覆盖 18 个交错场景及新增边界，T8 期望 AZXD。
- [x] 交付 useCollaboration、CollabEditor、成员状态条与派生函数，验证类型、依赖和体积。

## P2 联调

- [x] 同页双端示例提前在 P1 提供，位于 `/collab`。
- [x] 提供带持久化的参考服务、原子迁移示例和真实双端页面。
- [x] Playwright 覆盖网络与权限切换，记录性能基线，完善接入指南。

## P3 独立脚本

- [x] 用真实产物验证依赖共享、文档同步和光标，回写 §4.8。
- [x] P3-0 数据回写后，用户确认 B。
- [x] 实现 TextoryCollab.create、适配示例、类型文档和浏览器验收。

## P0 验收依据

2026-12-25，P0 共 17 项通过。Node 20.19.0、pnpm 9.13.0。全仓 40 个测试文件共 346 条通过，28 个构建任务成功，external 和 Tiptap 版本一致性检查通过。React Doctor 增量扫描报告 74/100，未报告问题。Chrome 使用本地 demo 和模拟上传响应。

编号对应 [spec §7 的 P0 清单](./spec.md#p0-基础包加固)。测试文件均位于相应包的 src 目录。

| 项 | 验证内容 | 依据 |
| --- | --- | --- |
| 1 | 扩展生效、同名保护与运行时告警 | editor-main/collaboration.test.tsx、Chrome 的 data-demo 属性 |
| 2 | 协同模式关闭普通历史、跳过正文回填、保留媒体节点、Word 插入 | collaboration.test.tsx、extension-import-word/import.test.ts |
| 3 | 普通模式保留原行为 | 同一组用例的非协同分支 |
| 4 | 本地 URL 自动链接，远端更新不重复处理 | extension-link/link.test.ts |
| 5 | 保存、回显和权限切换不误触发保存 | editor-main/save.test.tsx、collaboration.test.tsx |
| 6 | 三类媒体的六个上传入口 | editor-main/uploadEntries.test.tsx，替换菜单展示和网络层，调用实际组件配置的回调 |
| 7 | 单人预览、保存、失败、迟到回调和资源释放 | editor-main/uploadPreview.test.tsx、uploadNodes.test.ts，另在 Chrome 用本地模拟上传接口验证图片插入 |
| 8 | 图片和视频加载失败不写正文 | uploadPreview.test.tsx |
| 9 | 标题默认可编辑，支持单独锁定 | collaboration.test.tsx、Chrome |
| 10 | 禁用状态变化与输入前显示值 | collaboration.test.tsx |
| 11 | 用户输入与外部回显分开 | collaboration.test.tsx |
| 12 | 工具栏与附件控件随权限切换 | collaboration.test.tsx、Chrome 工具栏实测 |
| 13 | 初始只读后恢复媒体选择与行内图片拖动能力 | collaboration.test.tsx，检查节点选择和 schema 的 draggable 属性。真实双端拖拽留到 P1 |
| 14 | 单人 demo 回归 | Chrome 实测正文、标题、权限和图片上传，未出现 console error |
| 15 | demo 示例与 API 文档 | EditorDemo.tsx、api/editor.md、api/types.md、api/extensions.md |
| 16 | 核心逻辑与全量测试 | Vitest |
| 17 | React 诊断 | React Doctor 增量扫描 |

P0 使用最小的同名扩展触发守卫。首次同步、按人撤销、Yjs 光标和多端数据收敛在 P1 验证。参考服务和真实断线恢复在 P2 验证。

## P1 验收依据

2026-12-25，P0 已提交为 `76666dd`。对应 [spec §7](./spec.md#p1-协同包) 顺序，P1 共 56 项。测试文件位于 `packages/editor-collab/src`。双端用例使用实际 Textory 编辑器、两个独立的 Y.Doc 和 Awareness，通过 `dev/editor-demo/src/utils/localPeers.ts` 交换更新。同步事件按两种 provider 的载荷模拟。在线服务、鉴权、断网重连与持久化需要 P2 单独验收。

| 项 | 结果与证据 |
| --- | --- |
| 1–4 | 通过。peers.test.tsx 检查先同步与后同步、正文 DOM、标题、工具栏、附件、访客徽标和三类媒体选择。 |
| 5–7 | 通过。离线期间双向输入，重连收敛。运行时授权和撤权保留同一编辑器，标题可独立锁定。 |
| 8–9 | 通过。错配文档触发开发告警。分别派发布尔和对象形式的 synced 事件。 |
| 10–14 | 通过。空白导入、双方同时声明、较小 ID 退出或撤权或失败、无种子成员和只读成员均有断言。 |
| 15–16 | 通过。直接调用运行时初始化器，检查图片、视频、附件、分隔线、表格、标题块、未知节点和格式段落的原始 JSON 不变。仅有标题时保留标题。 |
| 17–19 | 通过。非法 JSON、转换或 ID 生成异常不产生更新，重复通知只报一次。换种子重试、仅标题和重试前到达远端内容均已验证。 |
| 20–22 | 通过。带 ID 的空段落被清理，已有 ID 保留、缺失 ID 补齐，标题、正文及标记只触发一次 update。 |
| 23–25 | 通过。清空标题重新挂载没有复活，普通输入补标记。连续三次 undo 不动种子。 |
| 26–27 | 通过。断线双方在空标题输入，合并后两字都在。title.test.ts 的 T0 得到 XA。 |
| 28–29 | 通过。T0–T17 均检查本端结果与远端收敛，T8 得到 AZXD。 |
| 30–32 | 通过。输入与回显分离，组合输入 n → ni → 你 仅产生一个字。全选删除 AB 后仍留下 X。组合期间真实 IME 被远端打断的限制仍在。 |
| 33–34 | 通过。覆盖 12 次远端插入、代理对、同名重建、重复字符歧义和过期输入。失败时保留草稿。onTitleChange 与 getData 读取合并标题。 |
| 35–37 | 通过。分别验证双向正文、按人撤销和模拟断线后的两端 JSON 一致性。 |
| 38–40 | 通过。检查光标标签安全渲染、自动颜色、双方位置广播和撤权清理。保留无关字段和其它字段选区。 |
| 41 | 通过。上传中另一端收到占位，无 blob 地址。远端删除后迟到回调不复活节点。入口开关不同的两端保存相同视频和附件。 |
| 42–44 | 通过。只读端仍显示成员，隐藏选区及光标，授权后立即显示已有远端光标。 |
| 45–48 | 通过。doc、field、provider 独立变化触发重新绑定，清理监听，不销毁外部文档。Hook 的有 key 和无 key 路径分别验证。 |
| 49 | 通过。React 与 Chrome 检查状态条、头像、只读角标、隐藏开关和 36px 高度。 |
| 50 | 语义一致。Node 20 直接导入 `@textory/editor-collab/derive` 读取标题、JSON 和文字。两段正文纯文本相同。Yjs 省略部分默认属性，按 schema 归一化后 JSON 一致，原始对象不保证逐键一致。 |
| 51–52 | 通过。构建迁移 update 在指定字段还原正文、ID、标题与标记。拒绝非法或解析为空的正文。 |
| 53 | 通过。使用 TypeScript 编译已构建的类型声明，EditorRef 可用，错误 ref、content、title、extensions 均被拒绝。 |
| 54–55 | 通过。语言包和 SCSS 调色板已同步，external 检查与 Tiptap 版本检查均通过。 |
| 56 | 通过。新增 43 条测试，全仓 42 个测试文件、389 条通过。React Doctor 新包全量 100/100，仓库增量 74/100，两次复检均无诊断。 |

构建通过 29 个任务。最终单包 ESM 入口 24.58 KB，派生入口 760 B，CSS 2.16 KB，不含外置依赖和 source map。Demo 的 TypeScript 编译通过。Chrome 实测标题与正文互传、快捷键撤销、切换权限、只读接收更新、光标标签与单人首页，无控制台错误。截图见 [双方编辑](./p1-chrome.png) 和 [右侧只读](./p1-readonly.png)。

## P2 验收依据

2026-12-25，P1 已提交为 `9c17d23`。按 [spec §7](./spec.md#p2-联调与文档) 顺序，P2 七项通过。参考服务与 Playwright 使用 Node 24.18.0，编辑器使用 Node 20.19.0。截图见[真实双窗口联调](./p2-live.png)。

| 项 | 结果与证据 |
| --- | --- |
| 1 | 通过。Chrome 打开两个窗口，修改标题和正文，在 HTTP 接口读回。关闭浏览器，正常停止并重启服务，在新浏览器中打开原房间，确认标题和正文恢复。Playwright 同时验证两个独立上下文的断线输入、合并与派生 JSON 经相同 schema 归一化后的一致性。 |
| 2 | 通过。`dev/collab-server/server.test.mjs` 两个测试覆盖并发提交、重启、非法初始更新和已加载房间。并发请求一个 201、一个 409。Playwright 从浏览器创建副本，重投相同更新收到 409，带非法种子打开已迁移房间仍显示原内容。 |
| 3 | 通过。同页示例 `/collab` 沿用 P1 的两份独立文档与内存传输，联网模式有单独入口。 |
| 4 | 通过。`test/collaboration.spec.ts` 共五项通过。包含 XA 与 AZXD、非法初值重试、权限双向切换、正文和标题、工具栏、附件、远端选区、访客聚焦后的广播与双端在线成员。测试同时捕获两个上下文的 console error 和 pageerror。 |
| 5 | 通过。记录 500 段、5 万汉字、两轮各 20 次输入，见[性能基线](../../performance-issues.md#协同双端输入基线2026-12-25)。 |
| 6 | 通过。更新 guide/collaboration、intro、api/editor、api/types、api/extensions，浏览器实测指南可打开。同步了功能盘点和测试追踪。 |
| 7 | 通过。全仓 29 个构建任务、389 条 Vitest 测试、external 检查、demo 生产构建通过，联调页面无控制台错误。React Doctor 增量 74/100，无新增诊断。demo 全量复查 48/100，保留 19 个协同页以外的已有问题。Vite 仍报告大块和已有的动态导入警告。 |

复现联调时先构建工作区，使用 Node 22+ 执行 `corepack pnpm --filter collab-server test`、`PLAYWRIGHT_PORT=5183 PLAYWRIGHT_CHANNEL=chrome corepack pnpm run test:collab`。后者需要本机 Chrome，使用已安装的 Playwright Chromium 时可省略 PLAYWRIGHT_CHANNEL。测试服务的快照保存在已忽略的 `dev/collab-server/.data/e2e`。本机服务仅作单进程联调，生产鉴权、集群持久化与离线页面重载不在本次验收内。

## P3 验收依据

2026-12-25，P2 已提交为 `13a0f78`。用户确认[规格 §4.8](./spec.md) 的 B 方案。截图见[独立脚本双端同步](./p3-standalone.png)。

| 项 | 结果与证据 |
| --- | --- |
| P3-0 1 | 通过。[Chrome 实验](./experiments/standalone.mjs) 使用真实的 esbuild 浏览器脚本和本地服务，A、B、C 每组均通过双向输入、JSON、远端光标和选区断言。 |
| P3-0 2 | 通过。[构建实验](./experiments/standalone-build.mjs) 检查 46 个 Tiptap、ProseMirror 和 Yjs 包的归属。运行时核验 React 引用、Doc 和 Editor 构造器、Node 与 Plugin 实例以及同步插件和 awareness 的文档身份。 |
| P3-0 3 | 通过。共享列表、顺序、加载自检与体积见 §4.8。重新按锁文件安装后复测，方案 B 比 A 多 1,281 字节 gzip，保留传输层独立性。 |
| P3-1 1 | 通过。发布声明导出 TextoryCollabAPI、CollabOptions、CollabInstance。运行 `corepack pnpm test:collab-types` 严格编译正反例。Playwright 检查实例没有 setHTML、setJSON、clear。 |
| P3-1 2 | 通过。`test/standalone-collab.spec.ts` 检验缺 React、ReactDOM、TextoryCollab.Y、重复入口、旧入口冲突、错误 doc 与 provider。原全局保留。单测另测不完整的 awareness。 |
| P3-1 3 | 通过。更新 standalone-umd、API、协同指南与文档导航。Chrome 打开 API 章节和本地双栏页面，控制台无错误。 |
| P3-1 4 | 通过。用 P2 提交的 standalone 源码和相同依赖重建，两个旧 JS 的 SHA-256 与 P3 一致。新 JS 2,363,065 B，gzip 757,532 B。开发示例的 provider 独立构建，metafile 无内联 yjs。同页的普通编辑器共用 Editor 构造器。 |
| P3-1 5 | 通过。正式 JS 脚本覆盖正文、标题、光标、选区、只读切换和独立卸载。三个单测覆盖挂载前选项、首次同步、回调、身份保护、销毁与无效 provider。 |
| P3-1 6 | 通过。全量 29 个构建任务、43 文件 392 条 Vitest、7 条 Playwright、2 条参考服务测试、external 和 Tiptap 版本检查、demo 生产构建均通过。React Doctor 增量 74/100，无新增诊断，standalone 全量 100/100。demo 构建保留已有的大块和动态导入警告。 |

工作区先执行 `corepack pnpm build`，再按 P2 的联网复现命令运行 `test:collab`，会自动生成本地示例需要的 provider 脚本。手动验证可先运行 `corepack pnpm --filter standalone-demo build:provider`，启动 editor-demo 和参考服务后打开 `/standalone-demo/collab.html?room=example`。此页面供本地开发，部署时需自行提供 provider、认证与服务端授权。
