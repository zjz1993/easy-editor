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

- [ ] 建立独立 Y.Doc 双端夹具，验证同步、只读光标双通道、权限、重连、按人撤销和会话切换。
- [ ] 实现临时文档初始化、原子提交、候选人退出与失败重试。
- [ ] 按显示版本绑定标题，覆盖 18 个交错场景及新增边界，T8 期望 AZXD。
- [ ] 交付 useCollaboration、CollabEditor、成员状态条与派生函数，验证类型、依赖和体积。

## P2 联调

- [ ] 提供静态双端 demo、带持久化的参考服务、原子迁移示例和真实双端页面。
- [ ] Playwright 覆盖网络与权限切换，记录性能基线，完善接入指南。

## P3 独立脚本

- [ ] 用真实产物验证依赖共享、文档同步和光标，回写 §4.8。
- [ ] 验证方案另行确认后实现 TextoryCollab.create 与类型文档。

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
