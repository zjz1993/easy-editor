# Spec: npm 发布前的三项 P0 修复

- 日期：2026-12-17
- 状态：done
- 相关讨论：Textory 发布检查及后续 P0 修复

## 1. 背景与目标

现有 beta 升版演练覆盖 22 个包，已发布的 `@textory/extension-bold` 和 `@textory/styles` 仍会保留 0.0.1。外部 React 项目安装时，`docx@9.17.0` 引入的 `nanoid@6.0.2` 不支持 Node 20。根 README 标注 ISC，主包 README 标注 MIT，仓库缺少许可证正文。

目标是让全部公开包进入下一次 beta 的发布计划，让 Node 20.19 用户在严格引擎检查下能安装主包，并为每个 tarball 附上与声明一致的许可证。

## 2. 非目标

本次只处理发布元数据、依赖范围、锁文件和许可证。保留现有 Changesets 独立版本策略、Tiptap 依赖策略及编辑器行为。实际发布、切换 npm 标签、重写历史版本、README 示例重写、测试覆盖率和体积优化均在范围外。

## 3. 交互 / 视觉描述

宿主继续导入 `@textory/editor` 及 `@textory/editor/theme/normal.css`。安装时支持 Node 20.19，用户可从 npm 元数据和包内 LICENSE 读到一致的授权信息。编辑器界面无改动。

## 4. 技术方案

1. 新增一条覆盖全部 28 个公开包的 patch changeset，记录许可证随包分发、Bold 和主题更新及 Word 依赖修复。保留原有 minor 记录。在临时副本中执行 Changesets 升版演练，预期主包为 `0.1.0-beta.1`，Bold 和 styles 均为 `0.0.2-beta.0`。工作区仅保留待消费的 changeset。
2. 将 `packages/editor-main` 和 `packages/extension-export` 的 `docx` peer 范围从 `^9.6.1` 收窄为 `>=9.6.1 <9.7.2`，同步导出包的 dev 声明和 pnpm 锁文件。npm 元数据显示 9.7.1 使用 `nanoid@^5.1.3`，9.7.2 起使用 `^6.0.1`。通过发布清单约束下游解析，避免只修复仓库内的安装。
3. 新版本统一 MIT，署名沿用根清单作者 `zhaojunzhe`，年份 2026。根项目和 28 个公开包同步 SPDX 字段、对应 README 和许可证正文。先验证 pnpm 9.13.0 是否会随包带入根 LICENSE，缺失时在对应包内补齐。保留第三方版权声明。

现有公开包中 19 个声明 MIT，2 个声明 ISC（@textory/editor-toolbar、@textory/standalone），7 个缺少声明（@textory/editor-common、@textory/editor-common-ui、@textory/context、@textory/editor、@textory/styles、@textory/extension-export、@textory/extension-import-word）。

## 5. 边界情况

- npm 已有同名同版本的包无法覆盖。新包和已发布包都需要核对实际版本、依赖范围与 tarball，避免本地工作区链接掩盖问题。
- `@textory/styles` 有独立入口，主包另有内置主题。两处均应可用。standalone 同样核对授权文件。
- 宿主显式依赖 `docx >=9.7.2` 时可能出现 peer 冲突，需在变更说明中写明兼容范围。检查 Node 20 严格安装时禁用仓库 overrides 对第三方依赖的影响。
- 许可证变更仅适用于有权授权的本项目代码及后续版本。若需保留既有协议，按包匹配正文并明确缺失项的归属。

## 6. 兼容性影响

开发环境使用 Node 20.19.0、pnpm 9.13.0。无需新增依赖、polyfill、组件 API、Context、样式或 demo props。已有项目中使用较新 docx 的用户需对齐版本。保留现有导入路径和 React 18/19 支持范围。

## 7. 验收标准

- [x] 在临时副本演练升版，28 个公开包均进入计划，主包、Bold 和 styles 版本符合预期，内部引用指向本轮可用版本。
- [x] 28 个 tarball 的许可证正文与各自 SPDX 字段一致，根目录、主包 README 与实际授权相符。
- [x] 冻结锁文件安装、全量构建、外置依赖校验和现有单测通过。
- [x] 独立 React 18 项目仅直接引入 React、React DOM 和主包，内部包解析到本轮 tarball。Node 20.19 严格引擎检查安装成功，核对 docx 和 nanoid 实际版本，组件、类型及主题可构建。
- [x] demo 启动并验证编辑及 Word 导出。检查 git 差异，保留已有未跟踪文件和原有预发布状态。

## 8. 开放问题

2026-12-17 用户确认按本规格实施，统一采用 MIT，署名 `Copyright (c) 2026 zhaojunzhe`。无待决问题。

## 验证记录

2026-12-17 使用 Node 20.19.0 和 pnpm 9.13.0。临时副本中全部 28 个包升版，主包为 0.1.0-beta.1，Bold 与 styles 均为 0.0.2-beta.0。检查 28 个 tarball，全部包含与根文件一致的 MIT 正文，70 条内部运行时及 peer 引用匹配本轮版本。pnpm 打包自动带入根 LICENSE。

干净副本冻结锁文件安装通过，安装时禁用生命周期脚本。全量构建 28/28、单测 128/128、外置检查通过。独立 React 18 项目用 npm overrides 仅将内部包指向本地 tarball，严格引擎安装通过，解析出 docx 9.7.1 和 nanoid 5.1.16。TypeScript 严格检查及组件与主题构建通过。

Chrome 中在 demo 输入文字并导出 Word，解压后在 word/document.xml 中核对了输入内容。工作区版本及预发布状态保持原值，未发布到 npm。
