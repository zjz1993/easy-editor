# Spec: 多人协同编辑（Collaboration）

- 日期：2026-12-10
- 状态：implementing（2026-12-25 用户确认，P0 与 P1 已提交，P2 联调验收通过，P3 尚未开始）
- 本轮规划见 §0.5 和 §4.10。§0–§1.1 的早期版本、实验与讨论保留作历史记录，当前方案和验收以 §4、§7 为准。
- 相关讨论：2026-12-10 `grill-with-docs` 盘问会话，逐题结论见 §0；用户两轮复核意见及修订见 §0.3、§0.4
- 2026-12-15 更新了标题输入定位、初始化与重试、权限刷新和只读光标的技术方案及验收条件。§0.3、§0.4 保留历次复核记录，当前实现以 §4 和 §7 为准。

## 0. 盘问结论（grill-with-docs）

> 下表保留历次讨论时的状态。2026-12-25 已确认修订版，当前采用 §0.5、§4 和 §7，P3-1 仍需单独确认。

| # | 问题 | 结论 | 状态 |
| --- | --- | --- | --- |
| Q1 | 目标使用者 | **开源能力，自研产品先验证**：做成开放给所有接入方的可选能力，同时选一个自研场景当首个落地方。后端由接入方自备，Textory 只负责编辑器端；通用性优先，API 要一次设计稳 | ✅ |
| Q2 | 第一版核心场景 | **小团队实时共编 + 只读访客**：2–10 人同时在线编辑同一篇文档，实时看到彼此光标和选区；断线重连后自动合并；只读访客实时看到最新内容 | ✅ |
| Q3 | 交付形态 | **独立附加包 `@textory/editor-collab`**：`<Editor>` 先增加通用 `extensions` 插槽并做内部协同守卫；附加包在插槽之上再包一层，替接入方装好协同扩展并内置在线成员 UI。非协同接入方不安装该包、零依赖变化。（未采纳「仅插槽」与「内置 `collaboration` prop」） | ✅ |
| Q4 | 同步引擎 | **Yjs（CRDT），走 Tiptap 官方扩展**：`@tiptap/extension-collaboration@3.28.0` + `@tiptap/extension-collaboration-caret@3.28.0`（均 MIT，已对照 npm registry）。不自研 OT，不预先做引擎抽象层。**第三轮修订**：光标这一半改为直接装配 `@tiptap/y-tiptap` 的 `yCursorPlugin`（Tiptap 官方包，`CollaborationCaret` 内部用的就是它），因为 `CollaborationCaret` 不暴露只读端所需的过滤选项（Q36）；不再依赖 `extension-collaboration-caret` | ✅ / 🔁（光标部分待确认） |
| Q5 | 真相源与持久化 | **Y.Doc 为真相源，HTML / JSON 是派生视图**：数据库存 Yjs 状态；HTML / JSON 按需派生，供搜索、列表页、导出使用 | ✅ |
| Q5b | 派生视图在哪里生成 | **JSON / 纯文本在服务端派生，HTML 走客户端**：附加包导出 `collabDocToJSON` / `collabDocToText` 纯函数（不依赖 schema，Node 可直接运行）；需要完整 schema 的 HTML 继续由在线客户端经 `onChange` / `getData()` 提供。本次不把 Textory 改造成可在 Node 无头运行 | ✅ |
| Q6 | 后端边界 | **不出后端包，provider 无关 + 参考服务器**：附加包接收与 Tiptap 协同 provider 结构兼容的对象。仓库只带一个本地联调用的参考 server（标注非生产），供 demo 与 e2e 使用 | ✅ |
| Q7 | API 形态 | **Hook 为底座 + `<CollabEditor>` 组件**：`useCollaboration(options)` 返回创建期扩展数组，喂给 `<Editor extensions>`，不转发 props / ref；`<CollabEditor>` 在其之上一步到位并内置在线成员 UI | ✅ |
| Q7b | `<Editor>` 通用 `extensions` 插槽语义 | **追加、仅创建期生效、同名不覆盖**：追加在内部扩展之后；只在 mount 时生效，运行时变更 `console.warn`（与 `features` 规则一致）；与内置扩展同名时开发环境报错，不做隐式覆盖 | ✅ |
| Q8a | `content` 在协同下的语义 | **改名 `seedContent`，仅在文档未初始化且为空时导入一次**：同步完成前不可编辑；同步后若文档尚未初始化、为空（判定见 Q27、Q34）并轮到本端，导入一次。初始化**成功之前** `seedContent` 的变更会被采用（用于失败后重试），成功之后忽略并告警。`CollabEditorProps` 类型上移除 `content`，传 `content` 直接编译报错 | ✅（细则见 Q34 🔁） |
| Q8b | `onChange` 在协同下的语义 | **保持触发（本地 + 远端更新都触发），定位为派生快照**：契约不变，防抖 300ms；不再承担持久化。顺带把「未传 `onChange` 也每键序列化」改为惰性（非协同用户同样受益，无 API 变化） | ✅ |
| Q8c | 整篇替换入口（Word 导入等） | **协同下改为在光标处插入**：`importWORD` 增加 `mode: 'replace' \| 'insert'`，默认 `replace`（非协同行为不变）；`<Editor>` 检测到协同扩展时走 `insert`，可一步撤销 | ✅ |
| Q9 | 撤销 / 重做 | **按人撤销（`Y.UndoManager`）**：只回滚自己的修改，每个客户端各自维护撤销栈；非协同下继续使用 StarterKit 的 `UndoRedo` | ✅ |
| Q10a | 上传中的媒体节点（`blob:` 预览） | **占位节点进文档，`blob:` 预览只留本地**：节点插入时 `src` 为空、`uploadKey` 进文档；`blob:` 预览只存在上传者本地的 plugin state；上传完成后把最终 URL 一次性写入。其他人看到「上传中」占位；上传失败 → `isError` 进文档。上传者中途关页面 → 节点停在占位态，任何人可删除，v1 不做自动清理 | ✅ |
| Q10b | NodeView 副作用事务（视频加载失败写 `isError`） | **本地渲染失败改为本地状态，所有模式统一**：浏览器加载失败改为 NodeView 的本地 React 状态，文档不变；只有上传管线的结果才写 `isError`。有意的行为变更，见 §6 | ✅ |
| Q11 | 文档标题是否协同 | **标题实时协同（`Y.Text`）**：标题是同一个 Y.Doc 的**固定根类型** `textory:title`（`doc.getText('textory:title')`），字符级合并（存储形态见 Q23）。`<CollabEditor>` 里 `title` 改名为 `seedTitle`；`titleProps.onTitleChange` 照常触发，带合并后的标题 | ✅ |
| Q12 | 在场感与只读访客 | **编辑器上方自带的协作状态条**：头像堆叠 + 连接状态。不依赖工具栏，只读访客也能看到；`presence={false}` 可关闭。不给 `<Editor>` 增加新的 UI 插槽。只读访客出现在成员列表里，既不广播自己的光标，也不显示别人的光标（实现方式见 Q26、Q36） | ✅ |
| Q13 | 断线期间的表现 | **保持可编辑 + 明确提示，不做离线缓存**：改动暂存在标签页内存，重连后自动合并；状态条显示「连接已断开，重连后同步」。刷新或关闭页面会丢失断线期间的修改。v1 不做 IndexedDB 离线缓存 | ✅ |
| Q13b | 权限控制 | **非目标**：「谁能编辑」完全由后端判定和强制，客户端 `editable` 只是 UI | ✅ |
| Q14 | 评论 / 批注 / 版本历史的兼容预留 | **v1 非目标，但守住两个前提**：(1) `UniqueID` 对全部节点开启保持不动；(2) 命名避开 Tiptap 官方的 `collaborationAnchor` / `collaborationComment` 等，正文沿用默认字段名 `default` | ✅ |
| Q15 | 依赖、external、包体积 | 由仓库规则直接推导（AGENTS.md「有状态库必须 external」），见 §4.9 | ➖ |
| Q16 | Standalone / UMD 是否支持 | **另出一个 standalone-collab 产物**：现有两个编辑器产物体积不变，协同作为独立 `<script>` 产物提供 | ✅ |
| Q16a | standalone-collab 的组合方式 | **B，普通和协同共用新入口**。provider 单独加载，复用 `TextoryCollab.Y`（Q29、§4.8） | ✅ |
| Q16b | standalone-collab 的 API | **新全局 `TextoryCollab.create()`，去掉整篇替换方法**：返回与基础版同形的实例，但不提供 `setHTML` / `setJSON` / `clear` | ✅ |
| Q17 | 测试与验收方式 | **单测 + Playwright 双端 e2e**。单测的协同模型按 Q28 修订为「两个独立 Y.Doc + 受控交换」 | ✅ |
| Q18 | 实施分期 | **四期递进，每期可独立发版**：P0 基础包加固 → P1 协同包（ESM）→ P2 联调与文档 → P3 standalone-collab（内部先验证后实现）。详见 §4.10 | ✅ |
| Q19 | 协同模式下 `features` 是否收缩 schema | **不收缩，只藏入口**：关闭 `fileUpload` / `videoUpload` 时只隐藏工具栏按钮和粘贴上传入口，节点类型仍注册进 schema。非协同实例行为不变 | ✅ |
| Q20 | 播种竞态 | **awareness 判空，接受极小概率重复**：仅当没有其它「可编辑且声明待播种」的客户端、或自己是其中 clientID 最小的才初始化。文档已有内容时只补标记、不播种（Q34）。服务端解析内容的播种依赖 Textory 无头运行，不在本期；需要严格一次的迁移走 `buildSeedUpdate` + 后端原子接收（Q32） | ✅（细则见 Q34 🔁） |
| Q21 | 首个落地的自研场景 | **文档 / 知识库类，React ESM 接入**。分期维持 P0 → P1 → P2 → P3 不变 | ✅ |
| Q22 | 性能验收 | **只记基线，不设硬门槛**：P2 记录大文档双端输入的基线并登记到 `.ai/performance-issues.md` | ✅ |
| Q23 | 标题的存储形态（复核问题 1） | **固定根类型 `doc.getText('textory:title')`**，不放进 Y.Map。两端各自在空文档里创建 `Y.Text` 写入同一个键，交换更新后只剩一方；根类型则字符级合并（已用仓库锁定的 yjs 13.6.32 复现，见 F30） | ✅ |
| Q24 | provider 契约（复核问题 2） | **`doc` 必填；同步状态读 `synced` 属性并订阅 `'synced'` 事件，挂载时立即读取当前值**。Hocuspocus 与 y-websocket 在这两点上一致，差异只在文档属性名（已由显式 `doc` 规避）。「provider 先同步、编辑器后挂载」列入验收 | ✅ |
| Q25 | 切换文档（复核问题 3） | **会话身份（`doc` + `field` + `provider`）是创建期约定**：扩展只在创建期绑定一次，身份变化必须重新挂载。`<CollabEditor>` 的具体处理方式见 Q31 | ✅ |
| Q26 | 统一的权限与同步状态（复核问题 4） | **正文、标题、工具栏、awareness、光标发布共用一个派生状态 `canEdit = 有编辑权限 && 已完成首次同步`**。「已完成首次同步」是粘性标记：有权限的人首次同步后断线，`canEdit` 仍为 true，正文和标题都可以继续输入。光标扩展始终挂载，只读时拦截发布。`canEdit` 变化时由附加包派发空事务刷新界面（Q35） | ✅ / 🔁（刷新方式待确认） |
| Q27 | 初始化标记（复核问题 5） | **`initialized` 标记与种子内容、种子标题作为同一个 update 一次性应用；只有 `canEdit` 客户端可初始化；文档首次出现内容（正文结构、媒体或标题，判定见 D15）时也补写标记**。用户清空标题或正文后，下次打开不会复活。（写入方式第三轮修订，见 Q34） | ✅ / 🔁 |
| Q28 | 测试模型（复核问题 6） | **按人撤销、标题并发、重连合并、切换文档一律用「两个独立 Y.Doc + 受控交换」的测试夹具**；共享同一个 Y.Doc 只保留作渲染冒烟（见 F31） | ✅ |
| Q29 | standalone 的交付形式（复核问题 7） | **先做技术验证再定**：用真实的 externals / collab / provider 浏览器产物跑通一次同步与光标广播，据此确定共享模块清单与加载方式，修订 §4.8 后再交用户确认 | ✅ |
| Q30 | 标题「用户输入」的识别方式 | **新增 `titleProps.onTitleInput`（可选回调）**：只在用户输入时触发，`title` prop 变化不触发。协同包只根据它写 `Y.Text`，从源头区分，不做「这是不是回显」的值比较。现有 `onTitleChange` 行为不变。**第三轮修订**：回调带上输入框此前的显示值，签名 `(title: string, displayedBefore: string) => void`（Q33）。（未采纳「不加 API 用值比较识别回显」：`DocTitle` 的回显发生在 React effect 里，与 store 更新的先后取决于调度时序，远端修改容易被误判成本地输入而遭覆盖；也未采纳「协同包自绘标题输入框」：会与主包的 `titleProps` 行为漂移） | ✅ / 🔁（签名变更待确认） |
| Q31 | 切换文档时 `<CollabEditor>` 的行为 | **`<CollabEditor>` 自动重挂载，hook 给出 `editorKey`**：`doc` / `field` / `provider` 任一变化时，组件自动给内部的 `<Editor>` 换 key 重新挂载并在开发环境告警；hook 在身份变化时返回新的 `extensions` 与 `editorKey`，示例写 `<Editor key={collab.editorKey}>`。漏传 key 时旧实例仍绑定旧文档，风险见 §3.10 | ✅ |
| Q32 | 严格只执行一次的播种（后端原子接收初始 update） | **附加包提供 `buildSeedUpdate` 纯函数**：在客户端用编辑器的 schema 离线构建带初始化标记的初始 update，交迁移脚本送给后端按文档原子接收。迁移场景下只提供构建函数，不介入后端的失败与重试；Y.Doc 的内部布局（标题根类型名、标记键）因此被封装在包里。**第三轮修订**：运行时初始化也复用它（Q34） | ✅ / 🔁 |
| Q33 | 标题编辑的定位基准（复核问题 1） | **每次编辑关联到输入框实际显示的版本**：`onTitleInput(value, displayedBefore)` 带上输入框此前的显示值；协同包为每个「推给输入框的值」记录一份边界快照（Yjs 相对位置，左粘、右粘各一），收到输入时先把「显示版本里的下标」经快照解析成当前 `Y.Text` 的下标，再写入。已用仓库锁定的 yjs 13.6.32 以两个独立 Y.Doc 验证：朴素下标在 18 个交错用例里错 10 个（含用户复现的 `XB`），映射方案 18 个全对（F37） | 🔁 |
| Q34 | 初始化的顺序与失败重试（复核问题 2） | **先判空、再播种；播种 = 在临时 Y.Doc 里构建完整 update，成功后一次性应用**。顺序固定：已初始化 → 什么都不做；文档已有内容 → 只补标记、永不播种；文档空白、有种子、轮到本端 → 播种。「空白」指标题为空且正文为空或仅含默认空段落（D15）（`UniqueID` 在首次同步时会往共享文档写一个空段落，F33）。解析、转换、生成 `id` 全部发生在临时文档上：种子不合法时目标文档不被触碰，换正确的种子可重试；成功时标记与内容在同一次 `applyUpdate` 里到达（F38） | 🔁 |
| Q35 | `canEdit` 变化后谁来刷新（复核问题 3） | **「一次空事务」统一刷新 + 所有按 `isEditable` 渲染的地方改为订阅**。`canEdit` 变化时由附加包的扩展派发一个空事务：ProseMirror 借此重算 `view.editable` 与正文 DOM，Tiptap 借此发出 `transaction` 事件。`<Editor>` 新增 `useIsEditable(editor)`（基于 `useEditorState`），工具栏层与 4 个按 `isEditable` 渲染的 NodeView（附件 / 图片 / 视频 / 代码块）都改用它。标题权限取 `canEdit && (调用方的 canEditTitle ?? true)`。非协同的 `editable` 切换同样改为「`setEditable` 后派发空事务」，顺带修掉现有的界面滞后（F34） | 🔁 |
| Q36 | 只读访客是否显示他人光标（复核问题 4） | **保留 §3.8：只读时不显示任何人的光标与选区**，在线成员列表照常。实现：光标插件直接装配 `@tiptap/y-tiptap` 的 `yCursorPlugin`，`awarenessStateFilter` 返回 `me !== them && canEdit`；`canEdit` 变化时用 `tr.setMeta(yCursorPluginKey, { awarenessUpdated: true })` 让装饰重算；发布侧照旧拦截。已验证两个方向都成立（F35）。（未采纳「只读访客也能看到别人的光标」：与 Q12 已确认的交互相反） | 🔁 |
| Q37 | 协同下媒体节点不可选中（核实 Q35 时发现） | **协同模式下节点的 `selectable` / `draggable` 不在创建时冻结**。图片 / 附件 / 视频节点的 `selectable()`（图片还有 `draggable()`）读的是创建那一刻的 `editor.isEditable`，而 schema 只在创建时求值一次；协同下编辑器创建于首次同步之前（只读），这些节点整个会话都不可选中、图片不能拖。三个节点扩展新增选项 `lockWhenReadonly`（默认 `true`，保持现状），协同判定为真时传 `false`。只读的协同实例里，ProseMirror 本来就不处理点击、按键、拖拽事件，表现不变（F36） | 🔁 |

### 0.1 实现级决定

以下几条是实现方式，不是需求分支，**确认 spec 时请重点过一遍**，有异议直接改：

| # | 决定 | 依据 |
| --- | --- | --- |
| D1 | `<Editor>` 通过**扩展名**判断是否处于协同：接入方扩展列表里存在 `name === 'collaboration'` 的扩展即视为协同。`<Editor>` 不引入任何协同依赖 | Tiptap 自身也用同名检测来告警（F4）；这是 `@textory/editor` 零依赖的唯一解耦方式 |
| D2 | 同步门控、播种、awareness 用户信息全部封装在附加包自带的扩展（`textoryCollab`）里，**不依赖调用方记得传某个 prop** | 防呆：任何一步依赖调用方配合都会漏 |
| D3 | Y.Doc 布局：正文 `doc.getXmlFragment(field)`（`field` 默认 `'default'`）；标题 `doc.getText('textory:title')`（固定根类型，Q23）；初始化标记 `doc.getMap('textory')` 的 `initialized` 键 | Q11、Q14、Q23、Q27 |
| D4 | 用户未提供 `color` 时，按 `awareness.clientID` 从内置调色板取色（调色板是 `colors.scss` 新增变量） | Q12 |
| D6 | 用 `buildSeedUpdate` 在临时 Y.Doc 完成解析、校验、生成 ID 和编码。复查目标后，在一次 `textory-collab-seed` 事务中清理默认空段落并应用 update。种子不计入正文的撤销栈。 | Q8a、Q9、Q27、Q34 |
| D7 | 上传入口的 `onStart` 逻辑抽成共享 helper，图片 / 视频 / 附件、工具栏 / 插入菜单全部走它 | F19：现有逻辑重复多份，Q10a 必须一次改全 |
| D8 | 参考 server 用 `@hocuspocus/server`（4.10.0，MIT）+ 文件持久化；demo 另提供一个**不依赖服务器**的同页双编辑器演示 | Q6、Q17；同页演示让文档站在静态托管下也能展示协同 |
| D9 | 直接装配 `yCursorPlugin`。按 `me !== them && canEdit` 过滤显示。只读期间同时拦截光标插件的整份和单字段写入，撤权时清除当前会话的光标与选区记录。成员列表独立订阅真实 awareness。 | Q36、§0.5 对 F35 的修订 |
| D10 | `canEdit` 变化时同步更新编辑权限和 awareness。扩展在同一次无文档修改的事务里触发视图刷新与光标装饰重算。撤权时先关掉发布通道并清空本端 `cursor`。 | Q26、Q35、Q36 |
| D11 | 测试夹具 `createPeers()`：每个 peer 独立的 `Y.Doc` + `Awareness` + 无头 `Editor`，由一个可控的 `Link` 决定何时交换 update，远端 update 以 `'remote'` 为 origin 应用 | Q28 |
| D12 | `<Editor>` 里凡是在**渲染期**读 `editor.isEditable` 的地方一律改用 `useIsEditable(editor)`（`useEditorState` 选择器）；`editable` 的任何变化都以「一个空事务」对外宣告（协同：附加包派发；非协同：`useTiptapWithSync` 在 `setEditable` 后派发）。事件处理函数里的读取不用改 | F34；Q35 |
| D13 | 协同判定为真时，图片 / 附件 / 视频节点按 `lockWhenReadonly: false` 配置（`selectable` / `draggable` 固定为 true）；非协同一律保持现状 | F36；Q37 |
| D14 | 标题输入绑定到实际显示版本的 Yjs 相对位置快照。正在显示和连续输入中的版本保留到下一次显示提交。只删除该版本里用户实际选中的字符，保留区间内并发插入的字符。定位失败时停止本次写入并重新同步显示。 | F37；Q33 |
| D15 | `isBlank` 仅在标题长度为 0，且正文为空或全部是默认空段落时成立。除自动生成的节点 ID 外，段落属性必须为默认值，且段落内没有内容。其它节点和无法识别的结构都按已有内容保护。 | F33、F38；Q34 |
| D16 | `buildSeedUpdate` 为种子里所有缺 `id` 的节点（不含 `doc` 本身）生成 `id`；属性名与生成函数默认取 `id` / `crypto.randomUUID()`，运行时初始化从 `UniqueID` 扩展的 options 读取 | F33；Q34 |

（原 D5「协同模式下 schema 不收缩」已由用户确认，见 Q19。）

### 0.2 盘问中顺带发现、建议同步修正的既有问题

- `useTiptapWithSync.ts:132-142` 调用 `editor.setOptions({ extensions })` 并注释为「更新」，实际在 3.28.0 是空操作（F12）；`.ai/performance-issues.md` P1-3 里「`setOptions` 全量重建 schema」的描述与实际行为不符。两处注释 / 文档应更正。
- `ImageView` / `VideoView` / `FileView` 的进度选择器在「有任何上传进行中」时，会让其它未上传的媒体节点返回 `0%`（`map[uploadKey] ?? 0`）。Q10a 改造时一并改为「无对应 uploadKey 则返回 undefined」。
- `ScalableTextArea` 的 `React.memo` 比较器只比较 `value`，`disabled` 等其它属性变化时组件不重渲染（F28）。本 spec 的同步门控依赖 `disabled` 在运行时切换，所以这一条纳入 P0 修复范围。
- **`editable` 切换后界面滞后**（非协同就有）：`root.tsx` 在渲染期读 `editor.isEditable`，而同步它的 effect 在提交之后才跑，之后没有任何东西触发重渲染。实测把 `editable` 由 false 改为 true，正文可编辑了但工具栏不出现；改回 false，工具栏反而留着。`FileView` / `ImageView` / `VideoView` / `CodeBlockNodeView` 在渲染期读 `editor.isEditable`，同样滞后：变只读后附件卡片的删除按钮还在（F34）。Q35 的订阅化一并修掉。
- **`selectable` / `draggable` 在创建时冻结**（非协同就有）：以 `editable={false}` 创建的 `<Editor>` 之后改成可编辑，图片 / 附件 / 视频仍不可选中（F36）。非协同路径保持现状，只在协同判定下解冻（Q37、D13）。

### 0.3 复核修订记录（2026-12-10，用户复核第一版 spec 后提出 6 个问题）

| # | 复核意见 | 核实结果 | 修订 |
| --- | --- | --- | --- |
| R1 | 两端各自创建 `Y.Text` 写同一个 Y.Map 键，一方的标题输入会消失；`DocTitle` 收到 `title` prop 变化也会调 `onChange`，绑定要区分本地输入与远端回显 | 成立。用 yjs 13.6.32 复现：Y.Map 方案两端都只剩「乙」；根类型方案两端都是「乙甲」（F30）。`DocTitle.tsx:32-34` 确有 prop 回显（F28） | 存储改为固定根类型（Q23、D3）；绑定只从「用户输入」通道写入（Q30） |
| R2 | 参考 provider 可能已经同步而编辑器一直只读：Hocuspocus 用 `synced`，UniqueID 也监听 `synced`；y-websocket 用 `doc` 提供文档；草案的 `document` 可选且 hook 没有显式 doc 参数 | 成立。Hocuspocus 只发 `'synced'`（载荷 `{ state: true }`）；y-websocket 同时发 `'synced'` 与 `'sync'`；文档属性分别为 `document` 与 `doc`（F26、F29） | `doc` 必填；统一读 `synced` + 订阅 `'synced'`；挂载时读取当前值（Q24、§4.1） |
| R3 | 切换文档后输入可能继续写入上一篇 | 成立。扩展只在创建期生效（F12），hook 又用 `useState` 固定了扩展数组 | 会话身份写成创建期约定（Q25）；`<CollabEditor>` 的处理见 Q31 |
| R4 | 只读和首次同步的限制没有覆盖标题；hook 也没有可用于决定是否挂载光标的 `editable` | 成立。`DocTitle` 只读 `titleProps.disabled`（未进类型，等于走不到），`canEditTitle` 是死字段；`yCursorPlugin` 发布光标不看可编辑性（F27、F28） | 统一派生状态 `canEdit`（Q26）；光标改为拦截发布（D9）；`editable` 进入 hook 选项；让 `canEditTitle` 生效 |
| R5 | 用户主动清空标题后，旧标题可能在下次打开时复活 | 成立。`Y.Text` 长度为 0 与「从未有标题」无法区分（F30） | `initialized` 标记与种子同事务写入（Q27、D6）；严格一次播种提供 `buildSeedUpdate`（Q32） |
| R6 | 共享同一个 Y.Doc 的双编辑器测试不能证明按人撤销 | 成立。共享文档时两端的撤销栈都记下了 A 的修改，B 撤销会抹掉 A 的内容；独立文档受控交换则正确（F31） | 测试夹具改为独立 Y.Doc（Q28、D11） |
| R7 | standalone 的脚本加载顺序按当前描述无法工作：仓库锁定的 yjs 没有 UMD 产物，y-protocols / lib0 的导出也无法全部映射到 `window.Y` | 成立。`yjs@13.6.32` 只发布 `yjs.cjs` / `yjs.mjs`，无 `unpkg` / `jsdelivr` / `browser` 字段；y-protocols、lib0 都是 ESM / CJS 多文件（F25） | Q16a 降为待验证；P3 改为先验证后实现（Q29、§4.8） |

### 0.4 第三轮复核修订记录（2026-12-10，用户复核第二版 spec 后提出 4 个问题 + 1 处口径不一致）

用户明确保留的三项不变：标题用固定根类型、测试用两个独立 Y.Doc、standalone 先做技术验证。本轮的核实全部用仓库锁定的版本做过：纯 Yjs 部分用脚本，涉及编辑器的部分在 vitest（happy-dom）里用真实的 `<Editor>` 或 `StarterKit + UniqueID + Collaboration` 的无头编辑器跑过。实验脚本保存在同目录的 `experiments/` 下（`title-mapping.mjs`、`seed-atomicity.mjs`、`editor-experiments.test.tsx.txt`），可按各文件头的说明复跑。

| # | 复核意见 | 核实结果 | 修订 |
| --- | --- | --- | --- |
| R8 | 并发改标题仍可能删错字：输入框显示 AB，远端在开头插入 X，本地删掉屏幕上的 B，得到 XB | 成立。yjs 13.6.32 + 两个独立 Y.Doc 复现 `XB`。连同边界插入、末尾插入、连续输入、输入法组合、区间替换、全选删除、远端撤销等共 18 个交错用例，朴素下标错 10 个，相对位置映射全对，两端收敛（F37） | 每次编辑关联到输入框实际显示的版本（Q33、D14、§4.5） |
| R9 | 初始化可能覆盖已有正文；失败后无法重试；Y 事务中后续代码抛错时已写的标记仍为 true | 成立。实测：事务内先写标记再抛错，标记为 true 且 update 已广播。往已有内容的文档应用种子 update，结果是「种子 + 旧内容」两份并存；直接对非空 fragment 调 `prosemirrorToYXmlFragment`，旧段落被覆盖丢失（F38） | 先判空再播种；`buildSeedUpdate` + 一次 `applyUpdate`；失败可重试（Q34、D6、D15、D16） |
| R10 | `canEdit` 变化后正文和工具栏未必同步切换；标题权限应取 `canEdit && (titleProps.canEditTitle ?? true)` | 成立，而且范围比意见里更大。除 `view.editable` 只在视图更新时重算之外，Textory 在渲染期读 `editor.isEditable`（`root.tsx` 6 处、4 个 NodeView），`setEditable` 只发 `update` 而 `useEditorState` 只听 `transaction`。实测现有非协同路径：`editable` 由 false 改 true 后工具栏不出现，改回 false 后工具栏反而留着；变只读后附件卡片的删除按钮还在。另外发现两处第二版 spec 没有覆盖的问题：首次同步时正文先于 `synced` 到达，NodeView 按只读渲染；`selectable` / `draggable` 在创建时冻结，协同下媒体节点整个会话不可选中（F34、F36） | 空事务统一刷新 + `useIsEditable` 订阅（Q35、D12）；协同下不冻结 `selectable` / `draggable`（Q37、D13）；标题权限按意见里的公式 |
| R11 | 只读访客仍会看到别人的光标 | 成立。`CollaborationCaret@3.28.0` 调 `yCursorPlugin` 时不传 `awarenessStateFilter`，只读实例照样渲染远端光标（F35） | 直接装配 `yCursorPlugin` 并加过滤（Q36、D9） |
| R12 | Q20 与 P1 初始化验收口径不一致 | 成立。§3.1 与 P1 清单都写成了「有其它可编辑客户端就不初始化」 | 统一成 Q20 的口径，并拆成「本端 ID 最小」「非最小」两个用例（§7） |
| R13 | （核实 R8–R11 时追加发现）第二版 spec 的 F21 结论是错的 | `@tiptap/y-tiptap@3.0.9` 源码里写的是 `new PluginKey('y-sync')`，但 ProseMirror 的 `PluginKey` 构造时会在键名后追加 `$`（`prosemirror-state@1.4.4` 的 `createKey`）。实测键为 `'y-sync$'` / `'y-undo$'` / `'yjs-cursor$'`，与上游一致；`tr.getMeta('y-sync$')` 命中，`tr.getMeta('y-sync')` 不命中。第二版写的「`y-sync$` 守卫在本版本不命中」不成立 | 更正 F21、G5 与相关验收；`UniqueID` 正是靠这个标记跳过远端事务，见 R14 |
| R14 | （追加发现）`UniqueID` 不会给 Y 层写入的种子补 ID；首次同步时会往共享文档写一个空段落 | 实测：`createIds` 只在 provider 首次 `synced` 时跑一次；Y 层写入的内容带 `y-sync$` 标记，`UniqueID` 直接跳过，种子节点的 `id` 一直是 null。文档为空时，`createIds` 会把本地那个空段落（带 id）写进共享文档。第二版 spec 的「`UniqueID` 随后为种子节点补 ID」不成立 | 种子自带 `id`（D16）；空白判定与播种时清理空段落（D15） |
| R15 | （追加发现）靠装饰刷新不了 Tiptap 的 React NodeView | 实测：给顶层块加节点装饰只改了外层 class，`FileView` 不重渲染；覆盖整篇的节点装饰会被 ProseMirror 静默丢弃（节点装饰必须对齐单个节点）。`@tiptap/react@3.28.0` 的 `ReactNodeView.update` 在节点对象没变时直接返回，不重渲染 | NodeView 自己订阅（D12），不靠装饰触发 |

### 0.5 开发前复核（2026-12-25）

沿用 Q1–Q3、Q18、Q21。首个接入方是 React 知识库，先交付 2–10 人同文档编辑与只读旁观。首个可演示结果是两份独立文档互传修改，编辑者可以撤销自己的输入，访客能看到更新且不会发布选区。接入方提供生产环境的连接、鉴权与持久化。

| 决策或证据 | 对开发计划的影响 |
| --- | --- |
| **Q10a 本轮用户确认**。图片、视频、附件在单人和协同模式下统一处理上传，上传中导出的 JSON / HTML 都不带本地预览地址。 | P0 保留本地预览与进度，补单人模式回归。现有 `uploadNodes.test.ts` 手工传入地址且模拟了视图，还要从真实上传入口验证保存结果。 |
| [12 月 17 日升级记录](../2026-12-17-tiptap-upgrade/spec.md)及当前锁文件 | Tiptap 主线与协同扩展用 3.35.2，y-tiptap 用 3.3.2，Yjs 用 13.6.32，y-protocols 用 1.0.7。沿用现有版本，不降级。 |
| **F35 的发布拦截在新版失效**。复跑 C_caret 时，只读端聚焦后 `aReadonlyPublishedCursor` 非空。过滤远端装饰仍有效，刷新后数量为 0，恢复编辑后为 1。 | 3.3.2 在根字段上用 `setLocalState` 同时写 `cursor` 和 `lastSelection[field]`。D9 和 §4.5 改为同时处理整份写入和单字段写入。P1 先验证真实广播，再开发状态条。 |
| **F34 部分变化，F36 仍可复现**。新版 `useEditorState` 同时监听 `update` 与 `transaction`。G 探针收到默认 `setEditable(false)` 后立即切到只读。B2/B3 中未订阅的工具栏、附件按钮仍滞后，F 中从只读创建的图片仍无法拖动。 | 保留 Q35、Q37。权限刷新用 `setEditable(value, false)` 避免触发保存，再用一次无正文修改的事务通知订阅者并重算光标。 |
| **F17 已变化**。`useOnChangePipeline` 中 `onChangeRef.current?.(readContent(...), ...)` 在回调缺省时已跳过序列化，`getData()` 可按当前 doc 取快照。 | P0 保护现有保存行为，复用 `save.test.tsx`。移除无回调定时器不作为本期交付要求。 |
| **Q33 本轮用户确认**。标题替换只删除本端看见的字符，保留对方新插入的字符。 | T8 的验收结果改为 `AZXD`。这项规则同时适用于选区替换和全选删除。 |
| **F37、F38 复跑**。标题脚本按旧预期通过 18/18。临时文档构建失败未污染目标，重试产生一次更新，种子不进撤销栈。 | 保留临时文档方案。旧脚本只缓存最近 8 个文本值，按连续区间删除，缺失时退回绝对下标。P1 按 §4.5 绑定实际显示版本并逐字符定位，旧结果不能替代验收。 |

复核使用 Node 20.19.0 和 [experiments](./experiments/) 的三个存档实验。编辑器实验仅在临时副本中将协同扩展和 y-tiptap 的导入路径改为上述安装版本的 `dist/index.js`。该实验输出观测值，没有逐项断言，Vitest 显示通过也可能存在行为偏差。P1 用有断言的双端用例复核。

## 1. 背景与目标

[.ai/feature-gap-analysis.md](../../feature-gap-analysis.md) 把「实时协同编辑」列为「类 Notion / 语雀文档编辑器」路线的 P0 缺口：当前没有协同编辑、Yjs Provider、多人光标、在线状态或离线重连能力。

**目标**：

1. 2–10 人可以同时在线编辑同一篇 Textory 文档，实时看到彼此的光标与选区，修改自动合并，不丢数据。
2. 只读访客实时看到最新内容，且不能改动正文和标题。
3. 对不使用协同的接入方零影响：不装附加包就没有任何新依赖（§6 列出的行为变更除外）。

**首个落地方**：文档 / 知识库类产品，经 npm / ESM 在 React 应用中接入（Q21）。

**非目标人群 / 场景**见 §2。

### 1.1 仓库现状（2026-12-10 代码勘察结论，均已对照源码、npm registry 或实验；第三轮更正与新增见 F33–F38）

| # | 事实 | 位置 | 对协同的影响 |
| --- | --- | --- | --- |
| F1 | Tiptap 全量被 `pnpm.overrides` 锁在 3.28.0；`@tiptap/extension-collaboration@3.28.0`、`@tiptap/y-tiptap@3.0.9`、`yjs@13.6.32` 已作为 drag-handle 的 peer 依赖装在 `node_modules`，但编辑器未使用 | `package.json`、`node_modules/.pnpm` | 协同栈版本随 Tiptap 一起锁定 |
| F2 | 扩展在 `useEditorExtensions` 内部组装，`<Editor>` 没有 `extensions` 入口 | `packages/editor-main/src/hooks/useEditorExtensions.ts` | 接入方无法在 editor 创建前加入 `Collaboration`；也是 [open-source-readiness.md](../../docs/open-source-readiness.md) 的 P0 缺口 |
| F3 | `content` prop 引用变化（deep equal 不等）时整篇 `setContent` | `packages/editor-main/src/hooks/useTiptapWithSync.ts:111-117` | 协同下会冲掉他人的并发修改 |
| F4 | StarterKit 默认带 `UndoRedo`（prosemirror-history）；`Collaboration` 自带基于 `Y.UndoManager` 的 undo/redo，检测到 `undoRedo` 扩展会告警 | `@tiptap/extension-collaboration/src/collaboration.ts:111-117` | 协同模式下必须关闭 StarterKit 的 `undoRedo` |
| F5 | 上传开始即把 `src: URL.createObjectURL(file)`（`blob:`）与 `uploadKey` 写进节点属性；上传进度走 plugin state | `packages/editor-toolbar/src/components/ImageButton/index.tsx:113-122`、`packages/extension-upload/src/plugin/ProgressPlugin.ts` | `blob:` 地址会被广播给所有人且对他人无效 |
| F6 | 文档标题不在 ProseMirror doc 内：存于 `editor.storage.docMeta.title` + React state | `packages/editor-main/src/extension/DocMeta/index.ts`、`components/Title/DocTitle.tsx` | 标题不会随协同同步 |
| F7 | 整篇替换入口：`content` 回灌、Word 导入、standalone 的 `setHTML` / `setJSON` / `clear` | `packages/extension-import-word/src/index.ts:102`、`packages/standalone/src/create.tsx:107-122` | 协同下都是「所有人一起被替换」 |
| F8 | `autolinks` 的 `appendTransaction` 只检查 `docChanged` 与 `preventAutolink`，未排除远端来源事务 | `packages/extension-link/src/helpers/autolinks.ts:50-67` | 远端插入的 URL 会在每个客户端各触发一次 autolink |
| F9 | `UniqueID.configure({ types: 'all' })` 已开启 | `packages/editor-main/src/hooks/useEditorExtensions.ts:88-90` | 评论 / 批注 / 锚点所需的稳定节点 ID 已具备。但它只处理本地事务，经 Y 层导入的历史内容不会被补 ID，要由导入方生成（F33、D16） |
| F10 | 查找替换、上传进度、大纲高亮、占位符、链接工具条、列宽拖拽状态均为 plugin state / meta，不进文档 | 各相关扩展 | 天然按用户隔离，不需要改动 |
| F11 | 图片 / 视频 / 附件 / 代码块是 React NodeView；任务项与表格是原生 NodeView | 各扩展 `addNodeView` | 远端更新会触发 NodeView 重渲染，性能需实测 |
| F12 | Tiptap 3.28.0 的 `editor.setOptions({ extensions })` **不会重建扩展与 schema**；扩展只在构造期生效；同名扩展只告警，不自动覆盖 | `@tiptap/core/dist/index.js:5794-5806`、`:1863-1866` | 扩展只能在 editor 创建那一刻给定；会话身份也是创建期约定（Q25） |
| F13 | 挂上 `Collaboration` 后 **`content` 选项实际被丢弃**：y-sync 插件在视图创建时用 Y.XmlFragment 内容整体替换编辑器文档；Y.Doc 为空则编辑器为空 | `@tiptap/y-tiptap/dist/y-tiptap.js:228-244`、`:594-629` | 既有内容必须显式灌入 Y.Doc |
| F14 | `@tiptap/y-tiptap@3.0.9` 导出转换工具：`prosemirrorToYDoc(doc, field)`（新建一个只含该正文的 Y.Doc）、`prosemirrorToYXmlFragment`、`prosemirrorJSONToYDoc`、`yDocToProsemirrorJSON`（派生），另有 `yCursorPlugin` / `yCursorPluginKey` / `setMeta`。注释明确：JSON 转换只用于首次导入，协同开始后不应再用它重建 Y.Doc | `y-tiptap.js:2342-2408`、导出表 `:2939` | 官方设计意图是 Y.Doc 为真相源；`prosemirrorToYDoc` 正好充当播种用的临时文档（D6） |
| F15 | 协同下任何 `setContent` 都是普通编辑：整篇替换广播给所有协作者 | `y-tiptap.js:245-280` | 整篇替换入口在协同下需要显式语义 |
| F16 | `@tiptap/extension-collaboration-caret@3.28.0`（MIT）选项：`provider`、`user`、`render`、`selectionRender`；不暴露 `awarenessStateFilter`。它内部只是把 `provider.awareness` 原样交给 `yCursorPlugin`，外加维护 `storage.users` 与 `updateUser` 命令（第三轮补充，见 F35） | npm registry 包内 `dist/index.js:73-101` | 光标样式可用 Textory 自己的类名接管；协同包改为直接装配 `yCursorPlugin`（Q36） |
| F17 | `onChange` 管线无论是否传入 `onChange` 都会在每次 update 后防抖 300ms 执行 `getHTML()` + `toJSON()` | `packages/editor-main/src/hooks/useOnChangePipeline.ts:60-70` | 多人同时输入时所有客户端都持续做 O(全文) 序列化 |
| F18 | NodeView 副作用事务：`VideoView` 的 `<video onError>` 直接 `updateAttributes({ isError: true })`；`onLoadedMetadata` 在 `width` 为空时回写宽度；未配置 `onPosterUpload` 时封面以 base64 写入 `poster` | `packages/extension-video/src/VideoView.tsx:195`、`:370-384`、`:423-448` | 本端加载失败会永久改写共享文档；大体积 base64 会广播 |
| F19 | 上传 `onStart` 逻辑在工具栏组件里重复了多份，每份都把 `blob:` 写进节点属性 | `ImageButton/index.tsx:99-124`、`InsertGroupButton/index.tsx:100-169` | Q10a 的改造要覆盖所有入口 |
| F20 | standalone 现有产物没有「跨 bundle 共享模块」的机制：all-in-one 版把 React 也藏在闭包里；externals 版只把 React / ReactDOM 重定向到全局，Tiptap、prosemirror-*、`@textory/*` 全部内联且不对外暴露 | `packages/standalone/scripts/build-umd.mjs` | 独立的协同 `<script>` 产物若自己再内联一份依赖，会出现双实例 |
| F21 | **（第三轮更正）** `@tiptap/y-tiptap@3.0.9` 源码里写的是 `new PluginKey('y-sync')`，但 ProseMirror 的 `PluginKey` 构造时会给键名追加 `$`，实际键为 `'y-sync$'`、`'y-undo$'`、`'yjs-cursor$'`，与上游 y-prosemirror 相同。远端来源事务带 `tr.getMeta('y-sync$')`（`isChangeOrigin: true`），并带 `addToHistory: false` | `y-tiptap.js:28-42`、`prosemirror-state/dist/index.js:974-979`、实测 | 生态通行的 `getMeta('y-sync$')` 守卫在本版本**可用**；`getMeta('y-sync')` 不命中。第二版 spec 在这里写反了（R13） |
| F22 | ProseMirror `view.editable` 的语义是「任何插件 / prop 的 `editable` 返回 false 即只读」，**但只在视图更新时重算**（构造时与 `updateStateInner` 里）；Tiptap 的 `options.editable` 通过内部的 `Editable` 插件接入，`editor.isEditable = options.editable && view.editable`；Textory 在渲染期读 `editor.isEditable` | `prosemirror-view/dist/index.js:5941`、`:5465`、`:5550`；`@tiptap/core/dist/index.js:5082-5094`、`:5819-5821`；`root.tsx:170-220` | 协同包里放一个 `editable` 插件是必要的，但**不充分**：单独改它的返回值既不会重算 `view.editable`，也不会让按 `isEditable` 渲染的组件重渲染（F34、Q35） |
| F23 | 测试设施：Vitest（happy-dom）里可直接 `new Editor({ extensions, content })` 起无头编辑器；Playwright 的 `webServer` 目前只起 demo（5173）；demo 把 `/api` 代理到 `localhost:3001` | `vitest.config.ts`、`playwright.config.ts`、`dev/editor-demo/vite.config.ts` | 双编辑器单测可行；e2e 需追加参考 server，端口避开 3001 |
| F24 | `@hocuspocus/server` / `@hocuspocus/provider` 最新 4.10.0，MIT，peer 依赖 `yjs ^13.6.8` + `y-protocols ^1.0.6` | npm registry | 可作为参考 server 实现 |
| F25 | `yjs@13.6.32` 只发布 `dist/yjs.cjs` / `dist/yjs.mjs`，**没有浏览器 UMD 产物**（无 `unpkg` / `jsdelivr` / `browser` 字段）；`y-protocols`（`awareness` / `sync` / `auth`）与 `lib0` 都是 ESM / CJS 多文件模块 | `node_modules/.pnpm/yjs@13.6.32/.../package.json`、`dist/` | 不存在「引入 yjs UMD 得到 `window.Y`」这条路径；standalone 协同产物的依赖共享方式必须实测确定（Q29） |
| F26 | provider 接口差异：HocuspocusProvider 4.10 的文档属性是 `document`，`synced` 为 getter，**只发 `'synced'`**（载荷 `{ state: true }`，且只在变 true 时发）；y-websocket 3.1 的文档属性是 `doc`，`synced` 为 getter，同时发 `'synced'` 与 `'sync'`（载荷布尔，双向都发）。两者都发 `'status'`（`{ status: 'connected' \| 'disconnected' \| 'connecting' }`） | npm registry 包内 `dist/index.d.ts`、`hocuspocus-provider.esm.js:845-851`、`src/y-websocket.js:350`、`:466-479` | 只订阅 `sync` 会对 Hocuspocus 失效；文档属性名不能写死（Q24） |
| F27 | 本地光标由 y-tiptap 的 `yCursorPlugin` 发布：视图获得焦点时把相对位置写入 awareness 的 `cursor` 字段，失焦时清除；**不看视图是否可编辑**。签名是 `yCursorPlugin(awareness, { awarenessStateFilter, cursorBuilder, selectionBuilder, getSelection }, cursorStateField)`；装饰只在三种情况下重算：初始化、远端来源事务、带 `awarenessUpdated` meta 的事务。它在 awareness 上只用到 `getStates` / `getLocalState` / `setLocalStateField` / `on` / `off` | `y-tiptap.js:2588-2665`、`:2677-2825` | 只读实例只要获得焦点就会广播光标，而扩展只在创建期生效，不能靠「只读时不挂载」来解决（D9）；装饰不会因为 `canEdit` 变化自动重算，要显式触发（D10） |
| F28 | `DocTitle` 在 `title` prop 变化时也会调用 `onChange`（`useEffect(..., [title])`），与用户输入走同一个回调；它只读 `disabled`，而 `disabled` 不在 `ITitleProps` 类型里；类型里的 `canEditTitle` 没有被任何代码使用。`ScalableTextArea` 的 memo 比较器只比较 `value`；它内部持有 `text` 状态，`value` 变化后在 passive effect 里才同步到 textarea，所以输入框的显示值可能落后于已经提交的 prop；它的 `onChange` 闭包里拿得到本次输入之前的显示值 | `components/Title/DocTitle.tsx:32-34`、`TitleTextarea/ScalableTextArea.tsx:30-61`、`packages/editor-context/src/types/titleProps.ts` | 协同绑定无法从 `onTitleChange` 区分本地输入与远端回显（Q30）；标题不受 `editable` 与同步门控约束（Q26）；`disabled` 运行时切换不生效；标题编辑必须按输入框实际显示的版本定位（Q33） |
| F29 | Tiptap `UniqueID@3.28.0` 从 `collaboration` 扩展的 options 里取 provider，并订阅 `provider.on("synced", createIds)`；监听在 `onCreate`（mount 之后异步）才注册，触发一次后立即取消订阅 | `@tiptap/extension-unique-id/dist/index.js:84-125` | `Collaboration.configure` 必须拿到原始 provider；该 provider 必须发 `'synced'`；之后到达的内容不会被补 ID（F33） |
| F30 | 实验（yjs 13.6.32）：两端各建 `Y.Text` 写入同一个 Y.Map 键再交换更新，两端都只剩一方；改用固定根类型 `doc.getText('textory:title')`，两端都是「乙甲」。用户清空标题后 `Y.Text` 长度为 0，与「从未有标题」无法区分；同一事务写入的标记则保留 | 2026-12-10 复核实验 | 标题必须是根类型（Q23）；必须有初始化标记（Q27） |
| F31 | 实验（yjs 13.6.32）：两个编辑器共享一个 Y.Doc 时，两端的 `UndoManager` 都会收录来源为 y-sync 插件键的本地事务，B 撤销会抹掉 A 写的内容；两个独立 Y.Doc 受控交换时，各自只收录自己的修改，断线期间的修改重连后也都在 | 2026-12-10 复核实验 | 共享文档的测试不能证明按人撤销（Q28） |
| F32 | `createNodeFromContent` 是 `@tiptap/core@3.28.0` 的公开导出；`Awareness` 持有 `doc` 与 `clientID`，发 `'update'` 与 `'change'` 事件 | `@tiptap/core/dist/index.js` 导出表；`y-protocols/awareness.js:45-49`、`:132-134` | 可在 Y 层用 `editor.schema` 直接构造种子文档；可用 `awareness.doc === doc` 校验 provider 与 doc 是否匹配 |
| F33 | 实验（无头编辑器：`StarterKit` + `UniqueID@3.28.0` + `extension-collaboration@3.28.0` + `y-tiptap@3.0.9`）：(1) 经 Y 层写入的内容（种子、远端更新）节点 `id` 一直是 null，`UniqueID` 不会追加补 ID 的事务——它用 `tr.getMeta("y-sync$")` 识别协同事务并直接返回。(2) 文档为空时，provider 首次 `synced` 触发的 `createIds` 会给本地那个空段落生成 `id` 并写进共享文档（fragment 长度 0 → 1）。(3) `createIds` 的监听在 `onCreate` 才注册，provider 若在编辑器挂载前就已同步，它永远不会触发。(4) 源码：`createNodeFromContent` 默认（`errorOnInvalidContent` 为 false）遇到非法 JSON 只 `console.warn` 并返回空文档 | `@tiptap/extension-unique-id/dist/index.js:84-125`、`:159-166`；`@tiptap/core/dist/index.js:675-710`；2026-12-10 第三轮实验 | 种子必须自带 `id`（D16）；「文档是否为空」不能只看 fragment 长度（D15）；解析出空文档要按失败处理 |
| F34 | 可编辑性的生效路径：(1) `view.editable` 只在 `updateStateInner` 里重算，单独改插件返回值不生效；派发空事务或 `view.updateState(view.state)` 都能重算，并更新正文 DOM 的 `contenteditable`。(2) `setEditable()` 只发 `update` 事件，而 `@tiptap/react@3.28.0` 的 `useEditorState` 只监听 `transaction`；空事务会发 `transaction` 但不发 `update`。(3) Textory 在渲染期读 `editor.isEditable` 的位置：`root.tsx` 6 处，`FileView`（3 处）、`ImageView`（1 处）、`VideoView`（1 处）、`CodeBlockNodeView`（1 处解构）。(4) 实测真实 `<Editor>`：把 `editable` 由 false 改为 true，正文已可编辑但工具栏不出现；改回 false，工具栏仍在；变只读后附件卡片的删除按钮还在、下载链接不出现。(5) 实测：用 `useEditorState` 选择 `editor.isEditable` 的 React NodeView，在派发空事务后会重渲染，只调 `setEditable` 则不会。(6) 实测：靠装饰触发不了——顶层块的节点装饰只改了外层 class，`FileView` 不重渲染；覆盖整篇的节点装饰被静默丢弃（节点装饰必须对齐单个节点，`DecorationNode.valid`）；`@tiptap/react` 的 `ReactNodeView.update` 在节点对象没变时直接返回 | `prosemirror-view/dist/index.js:5465`、`:5550`、`:5910`、`:4009-4012`；`@tiptap/core/dist/index.js:6068-6122`；`@tiptap/react/dist/index.js:164-237`、`:1015-1063`；2026-12-10 第三轮实验 | 协同包必须在 `canEdit` 变化时派发空事务；`<Editor>` 里渲染期的读取要改成订阅（Q35、D12） |
| F35 | 光标：`CollaborationCaret@3.28.0` 只是把 `provider.awareness` 原样交给 `yCursorPlugin(provider.awareness, { cursorBuilder, selectionBuilder })`，不传 `awarenessStateFilter`。`createDecorations` 对 `awareness.getStates()` 的每一项先过 `awarenessStateFilter` 再读 `cursor`。实验：`awarenessStateFilter: (me, them) => me !== them && canEdit` 配合 `setMeta` 重算，可编辑时渲染远端光标、只读时为 0；显式转发的门控对象与真实 `Awareness` 兼容，只读端聚焦后不发布光标，两端成员列表不受影响 | caret 包 `dist/index.js:73-101`（npm registry）；`y-tiptap.js:2588-2665`、`:2677-2825`；2026-12-10 第三轮实验 | 只读端要靠 `awarenessStateFilter` 才能不显示他人光标（Q36、D9） |
| F36 | 节点的 `selectable` / `draggable` 是 schema 的一部分，Tiptap 在构建 schema 时用 `callOrReturn` 只求值一次。图片 / 附件 / 视频节点的写法是 `selectable() { return this.editor.isEditable }`（图片还有 `draggable()`），创建时只读的实例整个生命周期都是 `selectable: false`。实验：以 `editable={false}` 创建 `<Editor>` 再改成 `editable={true}`，`isEditable` 为 true，但 `file` / `image` 的 `selectable`、`image` 的 `draggable` 仍为 false | `@tiptap/core/dist/index.js:1717-1721`；`ImageNode.ts:22-36`、`FileNode.ts:23-25`、`VideoNode.ts:30-32`；2026-12-10 第三轮实验 | 协同下编辑器创建于首次同步之前，这些节点会一直不可选中（Q37、D13） |
| F37 | 标题下标过期：实验（yjs 13.6.32，两个独立 Y.Doc 受控交换，输入框的显示值落后于 `Y.Text`）共 18 个交错用例，朴素下标错 10 个（远端在开头插入后删字得 `XB`、边界插入后删字得 `AB`、全选删除后剩 `B` 等），相对位置映射 18 个全对，两端收敛。`assoc` 语义：`createRelativePositionFromTypeIndex(ytext, i, 0)` 贴住显示文本的第 i 个字（边界处有插入时位置右移），`-1` 贴住第 i-1 个字（位置不动）；引用的字被删除后解析结果不是 null，而是它原来的位置 | `yjs.mjs:2384-2408`、`:2510-2561`；2026-12-10 第三轮实验 | 标题绑定要按输入框实际显示的版本做映射（Q33、D14） |
| F38 | 初始化的原子性：(1) Y 事务内先写标记、随后抛错，标记仍为 true 且 update 已广播。(2) 在临时 Y.Doc 上构建、成功后再 `applyUpdate`，失败时目标文档不被触碰，换正确种子重试一次到位。(3) 往已有内容的文档应用种子 update，结果是「种子 + 旧内容」并存；直接对非空 fragment 调 `prosemirrorToYXmlFragment`，旧段落被覆盖丢失。(4) 目标文档里只有 `UniqueID` 写入的空段落时，在同一事务里先删空段落再应用种子 update，结果只含种子内容，只产生一次 update；种子不进撤销栈，之后输入与撤销正常 | 2026-12-10 第三轮实验（纯 Yjs 脚本 + 无头编辑器） | 先判空再播种，播种走 `buildSeedUpdate`（Q34、D6、D15） |

技术约束（防 AI 过度设计）：

- `@textory/editor` **不引入任何协同运行时依赖**（yjs、`@tiptap/extension-collaboration` 等只进附加包）。
- 不自研同步引擎、不做引擎抽象层、不出后端包、不做服务端 HTML 派生。
- 不修改全局 Context 结构，不引入新的全局状态库；附加包的状态用包内 store + `useSyncExternalStore`。
- 所有面向用户的文案走 intl；所有颜色引用 `colors.scss` 变量。
- 遵守 `.ai/tiptap-performance-guide.md`：不在 `onUpdate` / `onTransaction` 里同步 setState。

## 2. 非目标

- **离线启动与持久化**：未完成首次同步不能编辑。首次同步后允许在当前页面断线编辑并在重连时合并，刷新或关闭页面会丢失尚未同步的修改。v1 不做 IndexedDB 离线缓存。
- **权限控制**：谁能编辑由后端判定与强制，Textory 不提供权限模型。
- **评论、批注、审阅、版本历史**：v1 不做，只保证不堵路（Q14）。
- **全局时间线撤销**。
- **后端**：不出 server 包，不内置默认 provider，不对接任何托管服务。
- **服务端解析内容**：服务端把 JSON / HTML 转成 Y.Doc、渲染 HTML，都依赖 Textory 在 Node 无头运行，不在本期（Q5b、Q20）。「后端原子接收客户端生成的初始 update」（Q32）不需要服务端解析内容，属于本期。
- **验证 Hocuspocus 与 y-websocket 之外的 provider**：其它 provider（如 TiptapCloudProvider）只要满足 §4.1 的契约即可使用，但 v1 不做验证。
- **覆盖 / 替换 `<Editor>` 内置扩展**：归「第三方扩展接入」spec。
- **all-in-one standalone（`textory.standalone.min.js`）支持协同**。
- **块级锁、段落锁、表格结构并发锁**。
- **自动清理中断的上传占位节点**。
- **聊天、@提及、通知**。
- **第一个落地的自研业务本身**。

## 3. 交互 / 视觉描述

> P1 实测截图见[双方可编辑与远端光标](./p1-chrome.png)和[右侧只读](./p1-readonly.png)。示例采用两个独立 Y.Doc 和内存传输。

### 3.1 打开一篇协同文档

1. 页面出现编辑器，顶部状态条显示「连接中…」；正文不可编辑，工具栏不显示，**标题输入框禁用**。
2. 首次同步完成后按下列顺序判定。挂载时已同步的实例立即判定。只读访客展示远端内容，获得编辑权限后再参与初始化。
   - 文档已初始化 → 展示现有内容，状态条显示「已同步」。按正文与标题各自的权限启用对应控件。
   - 文档缺少标记但已有正文结构、媒体或标题 → 可编辑端只补标记，保留已有内容。
   - 文档未初始化且为空（见 D15）、传了 `seedContent` / `seedTitle`，并且 awareness 里没有其它「可编辑且待播种」的客户端（或自己是其中 clientID 最小的）→ 导入一次，之后与第一条相同。种子不合法时不导入，文档保持原样，并给出告警。
   - 有 clientID 更小的待播种编辑者 → 等待其初始化。对方离开、失去权限或种子失败时，剩余候选人重新比较 clientID。
   - 判定之后，若可编辑性发生了变化（例如从未同步变为已同步），界面不依赖任何后续输入就立即到位：正文 DOM、工具栏、标题输入框、媒体与代码块上的控件同时切换。
3. 一直连不上 → 停留在「连接中…」，不可编辑。

### 3.2 多人同时编辑

- 每个人在别人屏幕上显示为一根带名字标签的光标；选中文字时选区带该用户的颜色底色。
- 用户自己不显示自己的光标。
- Ctrl+Z 只撤销自己刚做的修改，不影响别人。

### 3.3 协作状态条

- 位置：编辑器容器最上方，工具栏之上，通栏，高度约 36px。
- 左侧：在线成员头像堆叠（自己排第一，最多显示 5 个，超出显示「+N」）；悬停头像显示名字。
- 右侧：连接状态文字与颜色：连接中…（灰）/ 已同步（绿）/ 重连中…（黄）/ 连接已断开，重连后同步（红）。
- 只读成员的头像带「只读」角标。
- `presence={false}` 时整条不渲染。

### 3.4 标题

- 标题可编辑条件为 `canEdit && (titleProps.canEditTitle ?? true)`。接入方可以在允许编辑正文的同时单独锁定标题。
- 有编辑权限的人改标题，其他人实时可见；两人同时改标题时按字符合并，不会互相整段覆盖。
- 远端的修改恰好在本端输入的过程中到达时，本端这次输入按**输入框当时显示的内容**定位：屏幕上删掉的是哪个字，共享标题里就删掉哪个字，不会因为前面被别人插了字而删错位。
- 例：本端仍显示 `ABCD`，远端在 `B` 和 `C` 之间插入 `X`。本端把看到的 `BC` 替换为 `Z`，两端最终都显示 `AZXD`。

### 3.5 上传图片 / 视频 / 附件

- **上传者**：插入节点后立刻看到本地预览和进度环（与现在一致）。
- **其他人**：看到「上传中…」占位（无百分比、无预览）；上传完成后自动变成媒体；上传失败则变成错误占位。
- 上传者中途关闭页面：占位节点保留，任何人都可以删除它。

### 3.6 断线与恢复

- 连接断开：状态条变红显示「连接已断开，重连后同步」；已完成过首次同步的人**可以继续输入正文和标题**。
- 恢复后：状态条回到「已同步」，断线期间的修改与远端自动合并。

### 3.7 Word 导入

- 协同文档中导入 Word：内容插入到当前光标处，不替换已有内容；Ctrl+Z 可一步撤销。

### 3.8 只读访客（无编辑权限）

- 无工具栏；标题输入框禁用；能看到状态条和在线成员。
- 看不到任何人的光标与选区：既不显示别人的，也不把自己的广播出去。自己出现在成员列表（带只读角标），在正文里选中文字不会向别人广播光标。

### 3.9 运行时切换编辑权限

- 已完成首次同步的用户获得编辑权限后，工具栏、媒体控件和远端光标立即显示。正文可以输入，标题按 §3.4 单独判定。正文已有焦点时发布本地光标，否则等正文获得焦点再发布。切换权限复用当前编辑器实例。
- 从可编辑切到只读：工具栏消失，正文与标题变为只读，附件卡片上的删除按钮换成下载链接、图片浮层与代码块的编辑入口消失，已发布的光标被清除，也不再显示别人的光标。
- 两个方向都不依赖用户再做任何输入或点击。

### 3.10 切换文档

- 会话身份是 `doc` + `field` + `provider`（按引用比较），属于创建期约定：扩展只在 editor 创建时绑定一次。
- `<CollabEditor>`：身份任一项变化时自动重新挂载内部编辑器，页面随后显示并编辑的是新文档；开发环境给出告警，提示通常应通过 `key` 重新挂载整个组件。
- hook 用法：调用方必须把返回的 `editorKey` 传给 `<Editor key>`。漏传时身份变化后仍会写进旧文档——hook 会告警，但无法替调用方重挂载。
- provider 应在渲染之外创建（或 `useMemo`）：在 JSX 里内联 `new Provider(...)` 会让身份每次渲染都变化，导致编辑器反复重挂载。

## 4. 技术方案

### 4.1 核心类型（P1 落地时的 API 草稿）

```ts
// packages/editor-collab/src/types.ts
import type { AnyExtension, JSONContent } from '@tiptap/core';
import type { EditorRef, TTextoryEditorProps } from '@textory/editor';
import type { Awareness } from 'y-protocols/awareness.js';
import type { Doc as YDoc } from 'yjs';

/**
 * 协同 provider 的最小契约。
 * HocuspocusProvider 与 y-websocket 的实例都满足，可直接传入；
 * 其它 provider 需提供同样的属性与事件。
 */
export interface CollabProvider {
  /** 必须与传入的 doc 相连 */
  awareness: Awareness;
  /** 是否已与服务器同步完成；挂载时会立即读取一次当前值 */
  synced: boolean;
  /** 'synced' 的载荷接受 boolean 或 { state: boolean }；'status' 的载荷为 { status } */
  on(event: 'synced' | 'status', callback: (payload: unknown) => void): void;
  off(event: 'synced' | 'status', callback: (payload: unknown) => void): void;
}

export interface CollabUser {
  name: string;
  /** 头像地址；未提供时显示名字首字 */
  avatarUrl?: string;
  /** 光标与选区颜色；未提供时按 clientID 从内置调色板取 */
  color?: string;
}

export interface UseCollaborationOptions {
  /** 协同文档。必填 */
  doc: YDoc;
  /** 协同 provider。必填，必须与 doc 相连 */
  provider: CollabProvider;
  user?: CollabUser;
  /** 正文所在的 root 类型名，默认 'default' */
  field?: string;
  /** 编辑权限，运行时可变，默认 true。是否真正可编辑还取决于是否完成首次同步 */
  editable?: boolean;
  /** 仅在文档未初始化且为空时导入一次；导入成功之前的变更会被采用（失败后重试） */
  seedContent?: string | JSONContent;
  /** 仅在文档未初始化且为空时写入一次；同上 */
  seedTitle?: string;
  /** 种子无法解析或转换时调用（同时 console.warn）。此时文档未被改动，可换种子重试 */
  onSeedError?: (error: Error) => void;
}

export type CollabConnectionStatus =
  | 'connecting'
  | 'synced'
  | 'reconnecting'
  | 'disconnected';

export interface CollabPeer {
  clientId: number;
  user: CollabUser;
  isCurrentUser: boolean;
  /** 对端当前是否可编辑（权限 + 已同步） */
  canEdit: boolean;
}

export interface UseCollaborationResult {
  /** 创建期扩展数组；同一会话身份内引用稳定 */
  extensions: AnyExtension[];
  /** 传给 <Editor key>，见 Q25 / Q31 */
  editorKey: string;
  /** 正文、标题当前是否可编辑 */
  canEdit: boolean;
  /** 是否已完成过首次同步（粘性） */
  hasSynced: boolean;
  status: CollabConnectionStatus;
  /** 当前在线成员（含自己） */
  peers: CollabPeer[];
  /** 协同后的标题 */
  title: string;
  /**
   * 接到 <Editor titleProps.onTitleInput> 上：用户输入标题时写入 Y.Text。
   * displayedBefore 是输入框在这次输入之前显示的值（textarea 回调自带），用来把
   * 这次编辑关联到用户实际看到的版本。两个参数都由 onTitleInput 提供。
   */
  applyTitleInput: (value: string, displayedBefore: string) => void;
}

export type CollabEditorProps = Omit<
  TTextoryEditorProps,
  'content' | 'title' | 'extensions'
> & {
  doc: YDoc;
  provider: CollabProvider;
  user?: CollabUser;
  field?: string;
  seedContent?: string | JSONContent;
  seedTitle?: string;
  /** 种子无法解析或转换时调用；文档保持未初始化，可换种子重试 */
  onSeedError?: (error: Error) => void;
  /** 是否渲染协作状态条，默认 true */
  presence?: boolean;
};

export const CollabEditor: ForwardRefExoticComponent<
  CollabEditorProps & RefAttributes<EditorRef>
>;

// 派生 helper（纯函数，Node 可运行）
export function collabDocToJSON(doc: YDoc, field?: string): JSONContent;
export function collabDocToText(doc: YDoc, field?: string): string;
export function collabDocTitle(doc: YDoc): string;

/**
 * 构建「已初始化」文档的完整 update（Q32、Q34）：在内存里新建一个 Y.Doc，
 * 解析种子、转成 Y.XmlFragment、为缺 id 的节点生成 id、写 initialized 标记与标题，
 * 全部成功后才返回；任何一步抛错都不会触碰调用方的文档。
 * 运行时初始化与迁移脚本共用它。服务端不需要 Textory schema。
 */
export function buildSeedUpdate(
  seed: { content?: string | JSONContent; title?: string },
  schema: Schema,
  options?: {
    /** 正文所在的 root 类型名，默认 'default' */
    field?: string;
    /** 节点 id 的属性名，默认 'id' */
    idAttribute?: string;
    /** 生成 id 的函数，默认 crypto.randomUUID()；运行时初始化传 UniqueID 的 generateID */
    generateId?: () => string;
  },
): Uint8Array;
```

设计说明：

- `doc` 必填（Q24）。附加包不假设 provider 上文档属性叫什么。
- `editable` 是 hook 的输入之一（Q26）：它参与计算 `canEdit`，也决定是否向 awareness 发布光标拦截所需的状态。
- `CollabEditorProps` 由 `TTextoryEditorProps` **类型派生**，ref 类型就是 `EditorRef`。
- 同步门控、播种、awareness 写入由包内扩展负责（D2），**不作为 hook 返回的 prop 让调用方传**。
- hook 用法将 `collab.title` 与同次渲染返回的 `collab.applyTitleInput` 一起交给标题输入框。直接传 `onTitleInput: collab.applyTitleInput`，保留必填的 `displayedBefore` 和对应版本的回调。
- 种子失败只通过 `onSeedError` 与 `console.warn` 上报，`<CollabEditor>` 不额外弹提示：这是初始化阶段的一次性问题，由接入方决定如何呈现。

### 4.2 `<Editor>` 的改动（`@textory/editor`，P0）

| 改动 | 内容 |
| --- | --- |
| 新 prop `extensions?: AnyExtension[]` | 追加在内部扩展之后；首渲染用 `useState` 快照，运行时变更 `console.warn`；与内置扩展同名时开发环境告警 |
| 协同判定 | `useEditorExtensions` 从原始 props 读取 `extensions`，`isCollaborative = list.some(e => e.name === 'collaboration')` |
| 守卫 G1：关闭 `undoRedo` | 协同时 `StarterKit.configure({ undoRedo: false, ... })` |
| 守卫 G2：停用 `content` 回灌 | `useTiptapWithSync` 增加 `syncContent` 开关，协同时为 `false` |
| 守卫 G3：schema 不收缩 | 协同时 `FileExtension` / `VideoExtension` 始终注册；入口仍按 `features` 门控（Q19） |
| 守卫 G4：Word 导入走 insert | 协同时 `importWORD` 传 `mode: 'insert'` |
| 守卫 G5：autolinks | 远端来源事务直接返回：`tr.getMeta('y-sync$')?.isChangeOrigin`（为保险起见同时兼容 `'y-sync'`，见 F21）；不引入 yjs 依赖 |
| `importWORD` 新增 `mode` | `ImportWORDOptions.mode?: 'replace' \| 'insert'`，默认 `replace` |
| `titleProps.canEditTitle` 生效 | `DocTitle` 按 `!canEditTitle` 禁用输入框。未传时默认 `true`，与现状一致（现状是标题始终可输入）。`ITitleProps` 里该字段改为可选 |
| `ScalableTextArea` memo 比较器 | 把 `disabled` 等会影响渲染的 props 纳入比较；并把本次输入之前输入框显示的值作为第二个参数传给 `onChange` |
| 标题「用户输入」通道（Q30、Q33） | `ITitleProps` 新增可选 `onTitleInput?: (title: string, displayedBefore: string) => void`：`DocTitle` 只在 textarea 的用户输入时调用它，`displayedBefore` 是输入框此前的显示值；`title` prop 变化触发的 prop 同步 effect 不调用。`onTitleChange` 行为不变（两种来源都触发，仍只有一个参数） |
| 可编辑性的订阅（Q35、D12） | 新增 `useIsEditable(editor)`（`useEditorState` 选择 `editor.isEditable`）。`root.tsx` 里 6 处渲染期的 `editor.isEditable` 改用它；`FileView`（3 处）、`ImageView`（`Popover` 的 `disabled`）、`VideoView`（1 处）、`CodeBlockNodeView`（渲染期解构的 `isEditable`）同样改用它。事件处理函数里的读取不动 |
| `editable` 更新（D12） | 非协同实例比较 `editor.options.editable` 和目标权限，变化时调用 `setEditable(value, false)`，随后派发不计入历史的空事务通知订阅者。使用 `textoryCollab` 的实例由 §4.5 统一刷新，避免基础包与协同扩展重复派发。 |
| 协同下 `selectable` / `draggable` 不冻结（Q37、D13） | `ImageNode` / `FileNode` / `VideoNode` 新增选项 `lockWhenReadonly`（默认 `true`）：为 `true` 时保持现在的写法，为 `false` 时 `selectable`（图片还有 `draggable`）固定返回 `true`。`useEditorExtensions` 在协同判定为真时给这三个扩展传 `lockWhenReadonly: false` |

### 4.3 媒体上传改造（P0）

**原则：文档里只放「对所有人都有意义的状态」，本地预览只留在本地。**

节点属性：

| 属性 | 含义 | 谁能写 |
| --- | --- | --- |
| `uploadKey` | 上传跟踪键 | 上传开始时写入，之后不变 |
| `src` | 最终地址；上传中为 `null` | 上传成功时由上传者一次性写入 |
| `isError` | 上传失败 | 仅上传管线（上传者）写入 |

NodeView 的展示状态**由属性推导**：

```
isError           → 错误占位
!src && uploadKey → 上传中占位（上传者看到预览 + 进度环；其他人看到「上传中…」）
其它              → 正常展示
```

本地预览：`UploadProgressPlugin` 的 state 增加 `previewMap: Record<uploadKey, objectURL>`，与 `progressMap` 同生命周期。NodeView 用 `previewMap[uploadKey] ?? src` 作为显示地址。单人和协同共用这条路径。成功、失败、占位节点被删除或编辑器销毁时，释放本端创建的对象 URL 并清理进度。迟到的回调不能复活已删除的节点或写入新会话。

上传入口统一：新增共享 helper（放在 `@textory/extension-upload`），`ImageButton`、`VideoButton`、`FileButton`、`InsertGroupButton` 全部改为调用它（D7）。

`VideoView`：`<video onError>` 改为组件内 `useState` 的 `loadFailed`，不再 `updateAttributes`；宽度回写只在 `editor.isEditable` 时执行。

### 4.4 保存与快照回归（P0）

保留 `useOnChangePipeline` 的快照缓存和可选回调。未传 `onChange` 时，输入与失焦无需序列化，显式调用 `getData()` 仍读取最新正文。传入回调时保留 300ms 防抖和失焦、读取、卸载时的 flush。权限或成员状态变化不触发正文保存。

### 4.5 `@textory/editor-collab`（P1）

**2026-12-25 实现记录**。下方保留原设计分工。实际包由 `react.tsx` 提供组件和 Hook，`session.ts` 管理会话、扩展和权限，`presence.ts` 负责成员与光标，`seed.ts` 负责临时文档及选举，`title.ts` 处理标题，`derive.ts` 提供无 DOM 的 Node 入口。

- 仅在挂载 `textoryCollab` 时跳过 UniqueID 默认的首次同步补写，保留日常编辑时补 ID 的插件。种子在临时文档内生成 ID。只读挂载与非法种子都不会写入默认空段落。
- 同轮先声明候选，下一微任务再比较可见成员。初始化仍无法代替服务端原子写入。
- 标题按 Unicode 码点遍历，以 UTF-16 偏移建立 Yjs 锚点。远端撤销会创建新 item，原锚点可能塌缩。新输入和种子通过 Y.Text 格式属性 `textoryChar` 保留字符身份，仅在原锚点塌缩时恢复定位。旧外部纯文本不含该属性，无法识别的重建字符会保留。标题读取仍使用 `toString()`。
- 协同标题使用受控回显，避免将尚未合并的本地草稿触发保存。定位失败时 Hook 提供 `pendingTitle`，组件渲染可复制的草稿。
- 编辑区浮动菜单使用独立 DOM 容器与 React portal，避免撤权时插件和 React 同时移除节点。只读状态同时禁止直接调用 Yjs 的 undo/redo 命令。

```
packages/editor-collab/
├── src/
│   ├── index.ts            # useCollaboration / CollabEditor / collabDocToJSON / collabDocToText / 类型
│   ├── CollabEditor.tsx
│   ├── useCollaboration.ts
│   ├── TextoryCollabExtension.ts  # 同步状态、canEdit、门控、播种、awareness
│   ├── store.ts            # 包内 store
│   ├── caret.tsx           # cursorBuilder / selectionBuilder + 门控 awareness（显式转发）
│   ├── PresenceBar.tsx
│   ├── seed.ts             # 初始化（标记 + 种子）
│   ├── titleBinding.ts     # Y.Text ↔ <Editor title>
│   ├── derive.ts
│   └── styles/collaboration.scss
├── package.json
└── tsup.config.ts
```

**store 与派生状态**（Q26、D10）：

```
输入：permission（props.editable）、hasSynced（粘性）、连接状态
派生：canEdit = permission && hasSynced
```

`canEdit` 的消费者只有以下几个，全部读 store：

| 消费者 | 作用方式 |
| --- | --- |
| 正文 | `TextoryCollabExtension` 的 ProseMirror 插件 `props.editable: () => canEdit`（F22）。插件只提供「值」，刷新见下一小节 |
| 工具栏与各浮层 | `<Editor>` 内部经 `useIsEditable` 订阅（P0，D12）；协同包不直接操作工具栏 |
| 附件 / 图片 / 视频 / 代码块 NodeView | 同上，各 NodeView 自己订阅（P0） |
| 标题 | `<CollabEditor>` 传 `titleProps.canEditTitle = canEdit && (调用方传入的 canEditTitle ?? true)`，不覆盖调用方单独锁定标题的设置；hook 用法由调用方自己传 |
| awareness | `editable` 反映 `canEdit`。`seed: true` 仅表示本端有资格参与本轮播种。成员列表始终读取真实 awareness。 |
| 光标（显示） | `yCursorPlugin` 的 `awarenessStateFilter: (me, them) => me !== them && canEdit`（D9） |
| 光标（发布） | 只读时拦截插件通过两种 API 发布位置。撤权时清空本会话的 `cursor` 和 `lastSelection[field]`（D9） |

「已完成首次同步」是粘性标记：断线不会让 `hasSynced` 变回 false，所以有权限的人断线后仍可输入（Q13、Q26）。

**权限与光标刷新**（Q35、Q36、D10）。`TextoryCollabExtension` 在视图就绪时应用当前状态，之后只在有效权限变化时刷新。若首次同步早于视图挂载，挂载时立即对齐。正文插件和光标过滤器都读取当前 store，避免闭包捕获初始权限。

1. 先更新 store 和本端 awareness 的 `editable`。撤权时先关闭光标发布，再在同一次本地状态更新中清除本会话的 `cursor` 和 `lastSelection[field]`、撤回播种资格、更新权限。保留成员身份、其它字段的选区与业务自定义数据。
2. 对齐 Tiptap 的 `options.editable`。判断依据是原始选项，避免同步插件把 `editor.isEditable` 暂时压为 false 时误跳过更新。用同一个无文档修改的事务通知视图、React 订阅者和光标插件。
3. `useIsEditable` 只订阅最终的 `editor.isEditable`，工具栏、浮层和四种 NodeView 随之更新。标题从 store 派生权限并叠加调用方的标题限制。获得权限后立即显示已有的远端选区，本端光标由正文焦点决定。

```ts
if (editor.isDestroyed) return;
if (editor.options.editable !== canEdit) {
  editor.setEditable(canEdit, false);
}
const tr = editor.state.tr
  .setMeta(yCursorPluginKey, { awarenessUpdated: true })
  .setMeta('addToHistory', false);
editor.view.dispatch(tr);
```

这次事务使 ProseMirror 重算 `view.editable` 和正文 DOM，并让 `yCursorPlugin` 重建装饰（F34、F35）。权限切换本身不得产生正文 update、触发内容保存或进入撤销栈。普通 awareness 事件仍由插件处理。销毁和换文档时取消旧订阅，忽略旧会话排队中的刷新。

**同步状态检测**（Q24）：

- 挂载时立即读 `provider.synced`，为 true 则直接置 `hasSynced`——覆盖「provider 先同步、编辑器后挂载」。
- 订阅 `provider.on('synced')`，载荷兼容布尔与 `{ state }`；订阅 `provider.on('status')` 得到连接状态。
- 挂载时校验 `provider.awareness?.doc === doc`，不一致则开发环境告警（F32）。
- `Collaboration.configure({ document: doc, field, provider })` 必须拿到原始 provider：`UniqueID` 会通过它订阅 `'synced'`（F29）。

**扩展组装**：

```ts
const extensions = [
  Collaboration.configure({ document: doc, field, provider }),
  TextoryCollabExtension.configure({ doc, provider, field, user, seed, onSeedError }),
];
```

光标插件由 `TextoryCollabExtension.addProseMirrorPlugins()` 提供，**始终挂载**，所以运行时切换权限后不需要重挂载：

```ts
yCursorPlugin(gatedAwareness, {
  awarenessStateFilter: (me, them) => me !== them && store.getState().canEdit,
  cursorBuilder: (user) => buildCaret(user),         // caret.tsx
  selectionBuilder: (user) => buildSelection(user),  // caret.tsx
})
```

**光标发布约束（y-tiptap 3.3.2）**。只给光标插件提供 `gatedAwareness`。成员信息、权限和初始化状态由会话直接更新真实 awareness。适配层委托读取与订阅，写入遵循下表，每次调用都检查当前会话身份和最新权限。

| 插件调用 | 有权限且完成首次同步 | 只读、未同步或会话已失效 |
| --- | --- | --- |
| `setLocalStateField` 写入光标 | 转发 | 丢弃插件写入 |
| `setLocalState` 写入整份状态（含 `cursor`、`lastSelection[field]`） | 转发 | 丢弃插件写入，避免失焦或销毁时重新发布位置 |

撤权清理由会话负责，不依赖插件再触发失焦。只读期间不向真实 awareness 重复写空值。换文档时先停用旧会话的发布通道，旧实例的清理不能移除新会话的在线状态。§0.5 中的 C_caret 只证实了旧方案失效，新方案待 P1 双端验证。

不再使用 `CollaborationCaret`（Q36）：它做的另外两件事——把 `user` 写进 awareness、维护在线成员——本来就在 `TextoryCollabExtension` 和 store 里。`user` 在运行时变化时由扩展重新写 awareness 的 `user` 字段。

**`TextoryCollabExtension` 的职责**：

1. 提供门控插件（`props.editable`）与光标插件（`yCursorPlugin`）。
2. 同步状态检测与 store 更新。
3. 初始化判定（见下）。补写标记是其中一个分支，不再是独立步骤。
4. awareness：`user`（含颜色）、`editable`、`seed`。
5. 订阅 store：`canEdit` 变化时执行「权限与光标刷新」。
6. 会话身份守卫（Q25、Q31）：用 `useState` 记录首渲染的 `(doc, field, provider)`。之后任一项引用变化时——hook 侧返回按新身份重新配置的 `extensions` 和递增的 `editorKey`，并 `console.warn`；`<CollabEditor>` 侧直接给内部 `<Editor>` 传新的 `key` 完成重挂载，同时把 store 复位并从新 provider 重新读取同步状态。新会话清空上一份标题快照、失败记录和初始化状态，按 Q34 读取新会话的种子。
7. `onDestroy`：清理自身监听与位置记录。仅当离开者仍拥有该会话的本地在线状态时才移除该状态。调用方持有的 provider 与 Y.Doc 由调用方销毁。

**初始化**（Q8a、Q20、Q27、Q34、D6、D15、D16）。所有触发点都调用同一个 `resolveInit()`，顺序固定。

首次同步、获得编辑权限、种子值变化，以及未初始化期间的文档或候选成员变化都会触发判定。合并同一轮通知，避免写入标记或更新 awareness 时递归进入。只在候选状态改变时发布 `seed`，成功、失败、撤权或离开时撤回。

每次判定按以下顺序执行，命中终止条件就结束本轮。

1. 检查会话身份、`canEdit` 和 `initialized`。只读端只展示内容。已有标记时忽略后续种子，包括用户主动清空正文或标题的情况。
2. 检查目标 Y.Doc 的标题和正文。标题非空，或正文含默认空段落以外的任意内容时，只补写 `initialized = true`。即使纯文本为空，图片、附件、视频、分割线、空表格、空标题块、带格式的空段落以及未知节点都属于已有内容。只有 D15 定义的默认空段落可以在播种时清理。
3. 空白文档收到正文或标题种子后，具备权限且本轮种子尚未失败的客户端声明 `seed: true`。从可见的 `editable && seed` 成员中选最小 clientID，包含本端。其它客户端等待标记或候选集合变化。仅有本端符合条件时直接执行。
4. 在临时 Y.Doc 上调用 `buildSeedUpdate`。只传标题时只写标题和标记。提供正文时，先对 JSON 执行配置的 `transformContent`，再用 `createNodeFromContent(content, schema, { slice: false, errorOnInvalidContent: true })` 生成完整文档，校验顶层类型和 `pmDoc.check()`。按 D15 判定正文是否解析为空，非空输入意外解析为空视为失败。生成所需 ID 后经 `prosemirrorToYDoc(pmDoc, field)` 构建临时文档，写入标记和可选标题，再编码为一个 update。
5. 解析、变换、生成 ID 或编码失败时，先记录本会话失败的种子值并撤回候选资格，再调用一次 `onSeedError` 并告警。目标文档保持原样。相同种子的重复通知和 awareness 心跳不重试。更换种子后从第 1 步重新判断，期间其他人已写入内容时优先保留该内容。
6. 应用前复查会话、权限、标记、目标是否为空、种子版本和候选顺序。条件变化时丢弃待应用的 update 并重新判定。全部通过后，在同一个同步事务内清理默认空段落并应用已构建的 update。

```ts
Y.transact(doc, () => {
  if (fragment.length > 0) fragment.delete(0, fragment.length);
  Y.applyUpdate(doc, update);
}, 'textory-collab-seed');
```

Yjs 事务会合并通知，遇到异常不会自动回滚（F38）。目标事务内只执行上述已校验的写入。无论构建成功或失败，都释放临时文档。
- **`id` 必须在种子里生成**：`UniqueID` 对带 `y-sync$` 标记的事务直接返回，不会给 Y 层写入的内容补 `id`（F33）。属性名与生成函数运行时取自 `UniqueID` 扩展的 options（`attributeName` / `generateID`），没有该扩展时不生成；已有 `id` 的节点保持不变。
- origin 不是 y-sync 插件键，`Y.UndoManager` 不会收录这次写入（D6）。编辑器通过 y-sync 的观察者把 update 当作远端内容渲染；播种发生在 `canEdit` 变为 true 之后，NodeView 按可编辑状态渲染。
- 标记与种子在同一次 `applyUpdate` 里到达，交换 update 时不会只到一半。
- 初始化成功之前，`seedContent` / `seedTitle` 的变更被采用并重新执行 `resolveInit()`；成功之后（标记已存在）忽略并 `console.warn`。
- Awareness 只反映本端已经看到的成员。两端尚未互相发现时仍可能重复播种。严格一次的迁移使用 Q32 的后端原子接收。

**标题绑定**（Q23、Q30、Q33、D14）：标题是固定根类型 `doc.getText('textory:title')`。

- 每次标题变化时，生成一份包含文本与 Yjs 相对位置的快照。对每个 UTF-16 边界 `i`，`R[i]` 用 `assoc = 0` 锚定右侧字符，`L[i]` 用 `assoc = -1` 锚定左侧字符。正文和光标变化无需重建标题快照。
- `ScalableTextArea` 将实际显示的文本和对应版本的输入回调一起提交。回调绑定该版本的快照，`displayedBefore` 用于核对。相同字符串可能来自不同版本，正在显示的快照应一直保留到下一次显示提交。连续输入时同步推进本地快照，避免复用旧基准。
- 只有用户输入触发 `applyTitleInput(value, displayedBefore)`。写入前复核当前会话和标题权限，随后按以下步骤处理。

  1. 在显示版本中确定删除范围 `[from, to)` 和新增文本。按输入前后文本的公共前后缀计算差异。若重复字符导致多种可能的删除范围，且这些范围映射后会产生不同的共享标题，按定位失败处理。
  2. 用 `R[from]` 定位插入点。对被删除的每个显示字符，用 `R[i]` 和 `L[i + 1]` 解析其当前范围，跳过远端已删除的字符。只合并仍相邻的范围，保留区间中远端新插入的字符。处理代理对时保持完整字符边界。
  3. 在写入前完成全部校验。快照缺失、显示值不匹配、位置无法解析或指向其它文档时，停止本次写入，保留本地输入供用户复制，提示用户重新同步后重试。禁止将过期的绝对下标写入当前标题。
  4. 在同一 Y 事务中从右向左删除已确认的范围，再在步骤 2 已解析的起点插入新增文本。删除范围都位于起点或其右侧，替换文本落在区间内远端新插入的字符之前。更新显示版本时，沿用保留字符的锚点，给新增字符创建锚点。远端更新通过 observer 回显，只有真实用户输入进入写入路径。

例如输入框仍显示 `AB`，远端已把标题改为 `XAB`，本地删除 `B` 后应得到 `XA`。若远端在两字之间插入 `X`，本地全选删除屏幕上的 `AB`，应保留 `X`。
- `titleProps.onTitleChange` 的回显路径不触碰 `Y.Text`。
- `<CollabEditor>` 向 `<Editor>` 传 `titleProps.onTitleInput`，并与调用方自己传入的同名回调串行调用（两个都触发）；hook 用法由调用方把 `collab.applyTitleInput` 接到 `titleProps.onTitleInput`。
- 已知限制：远端修改到达时本地正在用输入法组合，textarea 被重写可能打断本次组合。v1 不处理。

**光标样式**：`caret.tsx` 提供 y-tiptap 的两个 DOM 构造函数 `cursorBuilder(user)` / `selectionBuilder(user)`，类名 `textory-collab-caret` / `textory-collab-caret__label` / `textory-collab-selection`。名字标签用 `createTextNode` 写入，不拼 HTML。

**协作状态条**：`PresenceBar` 是 `memo` 组件，只订阅 store 中的 `peers` / `status`。

**派生 helper**：`collabDocToJSON` 复用 `yDocToProsemirrorJSON`；`collabDocToText` 从 JSON 递归取 `text`；`collabDocTitle` 读 `doc.getText('textory:title').toString()`。

**严格只执行一次的播种**（Q32，迁移脚本用）：

- `buildSeedUpdate({ content, title }, schema, { field })` 是导出的纯函数：在内存里新建一个 Y.Doc，用与运行时初始化**完全相同**的代码路径（§4.5「初始化」）写入 `initialized` 标记、带 `id` 的种子正文、种子标题，返回 `Y.encodeStateAsUpdate()`。
- 迁移脚本把 update 交给后端；后端按文档做原子接收（该文档尚无已存状态时才写入，例如数据库唯一约束或对象存储的 create-if-absent）。之后房间加载到的就是这个已初始化的文档。
- 服务端全程不解析内容，所以不需要 Textory schema；内容到 Y.Doc 的转换发生在客户端。
- 这样初始化过的文档带有 `initialized` 标记，运行时不会再触发播种（§5 第 11 条）。
- 迁移场景下的失败与重试由接入方的迁移脚本处理；附加包只保证「构建失败时不产生任何 update」。

### 4.6 测试夹具（Q28、D11）

```
createPeers(n) → Peer[]      每个 peer：独立 Y.Doc + 独立 Awareness + 无头 Editor
Link                         connect() / disconnect() / flush()
                             连接时把一端的 update 以 'remote' 为 origin 应用到另一端
                             断开时入队，flush 时按顺序补投
awareness 交换               用 y-protocols 的 encodeAwarenessUpdate / applyAwarenessUpdate
```

| 验证内容 | 模型 |
| --- | --- |
| 按人撤销、标题并发、重连合并、切换文档、初始化、只读门控、光标拦截 | `createPeers(2)` + `Link` |
| 渲染冒烟（两端文档一致、NodeView 能渲染远端内容） | 可以继续用共享 Y.Doc |
| 标题的交错输入 | `Link` 支持让一端的 `Y.Text` 先变化、另一端的输入框不刷新（即 `displayedBefore` 落后于 `Y.Text`），再投递输入；复用 F37 的 18 个场景，按 §7 校对预期后写成断言 |

### 4.7 参考 server 与 demo（P2）

```
dev/collab-server/          # @hocuspocus/server + 文件持久化
dev/editor-demo/src/pages/CollabPage.tsx      # 同页双编辑器（不依赖服务器）
dev/editor-demo/src/pages/CollabLivePage.tsx  # 连参考 server 的真实多端页面
```

- 本机参考服务监听 `127.0.0.1:12365`，Vite 代理 `/collab-ws` 与 `/collab-api`。Playwright 另用端口 12366 和独立数据目录。联网示例路由为 `/collab/live/:room`，见[双窗口截图](./p2-live.png)。
- 服务读取构建后的 `@textory/editor-collab/derive`。首次启动先构建工作区。仅在 dev 中引入 Hocuspocus 4.10.0。服务端和启动该服务的 Playwright 使用 Node 22+。
- 单机文件存储使用 Yjs 二进制快照。通过临时文件与原子替换保存，初始更新通过硬链接排他创建，已存在或加载中的房间拒绝迁移。示例不含生产权限校验。
- Playwright `webServer` 改为数组，同时启动 demo 与参考 server。
- 参考 server **只负责持久化与派生 JSON**，不做内容解析（Q5b、Q20）。
- 参考 server 另提供一个「按文档原子接收初始 update」的示例接口，用来验证指南里严格一次播种的做法（Q32）；它只是 dev 示例，不是 Textory 承诺的后端接口。

### 4.8 standalone-collab（P3，先验证后实现）

**第一版 spec 的方案不成立**（F25）：仓库锁定的 `yjs@13.6.32` 没有 UMD 产物，不存在「引入 yjs 脚本得到 `window.Y`」的路径；y-protocols 与 lib0 是多文件 ESM / CJS，导出也无法全部映射到单一全局。因此 Q16a 保留为意向，不作为实现依据。

**P3 拆成两步**：

| 步骤 | 内容 | 出口条件 |
| --- | --- | --- |
| **P3-0 技术验证** | 用 esbuild 实际打出三个浏览器产物：externals 基础产物、collab 增量产物、一个 provider 产物；在一个页面里跑通一次文档同步和一次光标广播；页面内只允许存在一份 React、Tiptap / prosemirror、yjs | 得到一份经实测验证的结论：哪些模块必须跨 `<script>` 共享、通过什么机制共享（全局出口 / 由某个产物统一持有并对外暴露 / 合并为单文件）、脚本加载顺序、体积变化 |
| **P3-1 实现** | 按 P3-0 的结论修订本节（共享模块清单、加载方式、启动自检），交用户确认后再实现 | §4.8 定稿并经用户确认 |

P3-0 期间要回答的具体问题：

1. 两个 `<script>` 产物之间共享 Tiptap / prosemirror 单例的可行机制与成本。
2. yjs 单例由谁持有：若 collab 产物内联 yjs，provider 产物如何拿到同一份实例；若不内联，是否有可行的浏览器全局方案。
3. 现有两个产物的体积是否真的不变。

P3-0 的结论若表明「增量包挂在 externals 之上」不可行或成本过高，则回到 Q16 的备选（一体化单文件包等）重新与用户确认，不自行改方案。

#### P3-0 实测与 P3-1 定案（2026-12-25，用户已确认 B）

**采用 B。** 现有 `textory.externals.min.js` 只导出 `Textory.create`。esbuild 的输出依赖图显示普通编辑器已间接包含 `yjs`、`@tiptap/y-tiptap` 和 `@tiptap/extension-collaboration`。无法直接在现有脚本后追加独立编译的协同实现，否则会加载第二份有状态模块。修改旧脚本以导出这些模块又会改变体积。三种实验均保留原有两个文件，协同页面另选入口。

| 方案 | 压缩 JS 字节 | gzip 字节 | 结论 |
| --- | ---: | ---: | --- |
| 原 standalone（含 React） | 2,496,712 | 797,896 | 同锁文件下与 P2 SHA-256 相同 |
| 原 externals | 2,331,964 | 746,706 | 同锁文件下与 P2 SHA-256 相同 |
| 实验对照，普通编辑器外置 React | 2,332,377 | 746,700 | 与 A、B、C 使用同一套 React 映射 |
| A 专用 externals 基础 + 协同增量 + provider | 2,393,045 | 765,406 | 通过。可延迟加载增量。需要版本配套的跨脚本模块表 |
| B 普通与协同共用的编辑器 + provider | 2,397,852 | 766,687 | 通过。仅向 provider 暴露 Yjs。比 A 多 1,281 字节 gzip |
| C 编辑器与 Hocuspocus 合并 | 2,385,542 | 762,525 | 通过。最小，但把具体 provider 打入正式包会超出 §2、§4.9 |

A 的 JS 分别为 2,340,655 / 15,875 / 36,515 字节，gzip 分别为 749,769 / 5,911 / 9,726。相对实验对照，基础包增加 8,278 字节，gzip 多 3,069。B 的编辑器和适配脚本分别为 2,361,354 / 36,498 字节，gzip 分别为 756,957 / 9,730。均为 esbuild ES2018 minify 后按文件独立 gzip -9 求和，含实验断言用导出，不含外置 React 18、ReactDOM、CSS、source map 或工厂封装。

确认方案时本机已安装依赖测得 B 比 A 多 1,404 字节 gzip。上表采用按锁文件重新安装后复跑的数据。正式实现另测得 `textory.collab.min.js` 为 2,363,065 字节，gzip 757,532，比原 externals 增加 10,826 字节 gzip。协同 CSS 为 2,213 字节，gzip 836。示例 provider 为 36,707 字节，gzip 9,841，单独加载。

**共享边界与顺序**

- A 按 React 18 UMD → ReactDOM 18 UMD → 专用基础 → 协同增量 → provider 加载。实验的 `P3Base` 提供 `@textory/editor`、`@textory/editor-common`、`@tiptap/core`、`@tiptap/extension-collaboration`、`@tiptap/pm/state`、`@tiptap/pm/model`、`@tiptap/y-tiptap` 和 `yjs` 的受限导出。增量和 provider 通过 esbuild 虚拟模块读取同一对象。ProseMirror view、transform 等保留在基础包。逐项名称见 [shared](./experiments/standalone-build.mjs)。
- B 按 React 18 UMD → ReactDOM 18 UMD → 新的 `textory.collab.min.js` → 业务 provider 脚本加载。页面另引原编辑器 CSS 和协同 CSS。新入口同时提供 `Textory.create` 和 `TextoryCollab.create`，同页不再引入旧 standalone 或 externals。React、ReactDOM 和 JSX 均使用宿主同一份运行时。编辑器独占 Textory、Tiptap、ProseMirror、y-tiptap 和 Yjs，向外提供 `TextoryCollab.Y`。调用方用它创建 doc，构建 provider 时把 `yjs` 映射到该对象。只传入 doc 无法排除第三方脚本内联的第二份 Yjs。
- B 的 Hocuspocus 4.10.0 适配示例仅放 dev。provider 自带 `y-protocols/awareness`、`y-protocols/sync`，与编辑器有 14 个 lib0 工具模块重叠，体积已计入。只有 Yjs 跨两脚本共享。接入方创建、传入、销毁 provider 和 doc，编辑器卸载时只清理自身资源。C 仅作对照。
- 启动自检在新 IIFE 求值前检查 React 及 ReactDOM.createRoot、重复加载和旧入口冲突。provider 示例检查 `TextoryCollab.Y`。缺项时通过 `console.warn` 指明名称并停止初始化，保留原全局。创建时检查 doc、provider 与 awareness.doc 一致性。正式实现需覆盖缺项、错误顺序、加载冲突、示例、声明文件、单人共存和双端回归。实验脚本未实现公共工厂或这些保护。

**复现**　先用 Node 20.19+ 运行 `corepack pnpm build`，再用 Node 22+ 和本机 Chrome 执行 `node .ai/specs/2026-12-10-collaboration/experiments/standalone.mjs`。[浏览器实验](./experiments/standalone.mjs) 为每种方案使用新页面和独立房间，启动临时 HTTP 和 WebSocket 服务。每页有一个普通编辑器及两个独立的协同编辑器。三组均通过正文双向输入、JSON 一致、远端 Bob 标签和选区、销毁检查。对 46 个 Tiptap / ProseMirror / Yjs 包检查实际输出来源，再确认 React.createElement 与 Doc 引用相等、Editor / Node / Plugin 实例归属、同步插件和 awareness 绑定的 doc。生产 UMD 下无控制台错误或警告。

以下各条不受 P3-0 结论影响，继续有效：

- 新全局 `TextoryCollab.create(element, options)`，`CollabInstance = Omit<TextoryInstance<MutableOptions>, 'setHTML' | 'setJSON' | 'clear'>`（Q16b）。
- `CollabOptions = Omit<TextoryOptions, 'content' | 'title'> & UseCollaborationOptions & { presence?: boolean }`。实例沿用 TextoryInstance 的方法，setOptions 参数按协同选项收窄，排除 doc、field、provider 这三个会话创建参数，切换会话需销毁重建。无效 doc 或 provider 告警并返回 undefined。
- 缺少前置脚本时 `console.warn` 指出缺哪个，不抛错。
- `.ai/standalone-umd.md` 决策表追加 collab 条目；反模式追加「禁止 collab 产物内联第二份 Tiptap / prosemirror / yjs」。

### 4.9 依赖与 external（由仓库规则推导）

**`@textory/editor` 零新增依赖。** `useIsEditable` 由 `packages/editor-context` 的 `@textory/context` 导出。附件、图片和视频扩展复用已有依赖，仅 `@textory/extension-code-block` 需要补充 `@textory/context`（`workspace:^`）。

**`@textory/editor-collab`**：

| 依赖 | 放哪 | 原因 |
| --- | --- | --- |
| `@textory/editor`、`@textory/context` | `dependencies`（`workspace:^`） | 内部包 |
| `@tiptap/core` 3.35.2、`@tiptap/pm` 3.35.2 | `peerDependencies`（`devDependencies` 同版本复制一份） | 有状态库，必须单例 |
| `@tiptap/extension-collaboration` 3.35.2 | `peerDependencies`（+ devDependencies） | peer 精确锁 `@tiptap/core 3.35.2`，与根 `overrides` 一致。不再依赖 `@tiptap/extension-collaboration-caret`：光标直接装配 y-tiptap 的 `yCursorPlugin`（Q36） |
| `@tiptap/y-tiptap` ^3.3.2 | `peerDependencies`（+ devDependencies） | 必须单例 |
| `yjs` ^13、`y-protocols` ^1 | `peerDependencies`（+ devDependencies） | Y 类型有 `instanceof` 判断，多实例会坏 |
| `lib0` | 不声明 | 由 yjs 自带，仅需 external |
| `react` ^18 \|\| ^19 | `peerDependencies` | — |
| `@textory/styles` | `devDependencies` | 构建期取颜色变量 |
| `"sideEffects": false` | — | 扩展包约定 |

**tsup external 追加**（`tsup.config.base.ts`）：`yjs`、`/^yjs\//`、`y-protocols`、`/^y-protocols\//`、`lib0`、`/^lib0\//`。`@tiptap/*` 已被 `/^@tiptap\/.*/` 覆盖。`scripts/check-external.mjs` 的清单同步追加。

**参考 server / demo 的 devDependencies**：`@hocuspocus/server`、`@hocuspocus/provider`、`yjs`、`y-protocols`（只进 `dev/`，不进任何发布包）。

### 4.10 实施分期

| 期 | 内容 | 包 |
| --- | --- | --- |
| **P0 基础包加固** | `extensions` 插槽；守卫 G1–G5；`importWORD.mode`；上传改造；`VideoView` 加载失败本地化；保存快照回归；`canEditTitle` 生效；`ScalableTextArea` memo 修复；标题用户输入通道（Q30、Q33）；可编辑性订阅化 `useIsEditable` + `editable` 以空事务宣告（Q35、D12）；协同下 `selectable` / `draggable` 不冻结（Q37、D13） | `@textory/editor`、`@textory/context` 及相关扩展 |
| **P1 协同包** | `@textory/editor-collab`：store 与 `canEdit`、同步状态检测、门控与「权限与光标刷新」、初始化（判空 + `buildSeedUpdate`）、标题绑定（显示版本快照 + 相对位置映射）、光标（`yCursorPlugin` + 过滤 + 门控发布）、状态条、会话身份处理（Q31）、派生 helper、测试夹具与单测 | `@textory/editor-collab` |
| **P2 联调与文档** | 参考 server、demo 页面、Playwright e2e、全部文档同步 | `dev/*` |
| **P3 standalone-collab** | P3-0 技术验证 → 修订 §4.8 并确认 → P3-1 实现 | `@textory/standalone` |

#### 交付顺序与判断依据

| 阶段 | 先验证什么 | 什么结果可以进入下一阶段 |
| --- | --- | --- |
| P0 基础包 | 先固定单人模式的保存、上传和受控回填行为，再增加扩展插槽与守卫，最后接入权限、标题与媒体改动。用最小测试扩展触发协同守卫。 | 普通编辑器无需安装协同包。上传中保存和最终回填均通过，权限切换无需点击，扩展插槽与 props 示例、API 文档随包交付。 |
| P1 双端验证 | 在两个独立 Y.Doc 之间可暂停、恢复交换正文和 awareness。先复现 §0.5 的只读发布问题，验证正文同步、按人撤销、撤权、重连与切换文档。 | 两端正文一致，撤销不影响对方，访客仍在线且没有发布位置，切换后旧会话无写入。以上通过后再接入初始化、标题与成员 UI。 |
| P1 React 接入 | 用真实 `<Editor>` 验证旧文档初始化、标题交错输入、媒体和编辑权限，再交付 hook、组件与派生函数。 | §7 P1 全部通过。文档/知识库接入方可以用自己的 provider 试接 ESM 包，并按指南持久化 Yjs 更新。 |
| P2 联调 | 同页双端演示覆盖静态站点。参考服务配合两个独立浏览器上下文覆盖网络、持久化、只读与恢复。 | 可从示例复现断线合并和服务重启后恢复，记录性能基线，完成 React 首版接入验收。 |
| P3 独立脚本 | 先用真实浏览器产物验证模块共享和加载顺序。 | P3-0 结论回写 §4.8 并确认后才做 P3-1。脚本接入不阻塞 React 首版。 |

每期独立核对 §7，涉及公开接口的 demo、类型和文档随该期更新。代码交付时运行受影响包构建、全量构建、单测、react-doctor、demo 实测和 external 校验。详见 [任务与验收依据](./tasks.md)。

2026-12-25 的 P0 对照基线为 `packages/editor-main/src/` 下的 `save.test.tsx`、`uploadNodes.test.ts`、`hooks/useTiptapWithSync.test.tsx`，共 3 个文件、29 条现有用例通过。新增的协同验收项仍待实现。

### 4.11 状态管理

- 附加包内自建 store（`hasSynced` / `status` / `canEdit` / `peers` / `title`），hook 与组件通过 `useSyncExternalStore` 订阅；provider 与 Y 的回调里只写 store，不直接 setState。
- 不改 `@textory/context` 的 `EditorContextValue` 结构。

### 4.12 样式

新增变量（`packages/editor-style/src/colors/colors.scss`）：

```scss
// 协同：状态条
$collab-presence-bg: ...;
$collab-presence-border: ...;
// 协同：连接状态文字
$collab-status-idle: ...;
$collab-status-ok: ...;
$collab-status-warn: ...;
$collab-status-error: ...;
// 协同：用户调色板（按 clientID 取模）
$collab-user-1 ~ $collab-user-8: ...;
```

具体色值在 P1 出截图时确定，一律写成变量。

### 4.13 文案（intl，`packages/editor-common/src/locales/zh_cn.ts`）

```ts
'collab.status.connecting': '连接中…',
'collab.status.synced': '已同步',
'collab.status.reconnecting': '重连中…',
'collab.status.disconnected': '连接已断开，重连后同步',
'collab.title.retry': '标题已更新，请复制本次输入，重新同步后再试。',
'collab.user.anonymous': '访客',
'collab.user.readonly': '只读',
'collab.media.uploading': '上传中…',
```

## 5. 边界情况

| # | 场景 | 行为 |
| --- | --- | --- |
| 1 | 用户在首次同步前输入 | 正文只读、工具栏不显示、标题输入框禁用（Q26、Q35） |
| 2 | **features 不一致**：A 开着 `videoUpload` 插了视频，B 关着 | y-prosemirror 对 schema 里不认识的节点会删掉对应的 Y 类型。**协同模式下 schema 不随 features 收缩**（Q19）堵住这个问题；文档写明「所有协作者必须使用相同版本的 Textory」 |
| 3 | **初始化竞态**：两个人同时首次打开一篇未初始化的文档，都满足条件并各自初始化 | 没有分布式锁，种子可能重复。缓解：仅当没有其它「可编辑且待播种」的客户端、或自己在其中 clientID 最小时才初始化（Q20、Q34）。文档写明「老文档迁移建议由一个人操作」 |
| 4 | 用户主动清空标题或正文后重新打开 | 不复活：`initialized` 标记已持久化，与是否为空无关（Q27） |
| 5 | 文档不是经播种创建（直接新建后开始写） | 首次出现内容（按 D15 判断）时由 `canEdit` 客户端补写 `initialized` 标记；只有 `UniqueID` 写入的空段落不算内容（F33） |
| 6 | 只读客户端打开未初始化的文档 | 不初始化、不写标记（即使传了 seedContent）；等可编辑客户端来做 |
| 7 | `provider` 已同步，编辑器随后才挂载 | 挂载时读取 `provider.synced`，立即可编辑并执行初始化判定（Q24） |
| 8 | `provider.awareness.doc` 与传入的 `doc` 不是同一个 | 开发环境告警 |
| 9 | 会话身份在挂载后变化（切换文档 / 更换 provider / 改 `field`） | 扩展不会重新绑定。`<CollabEditor>` 自动重挂载；hook 返回新的 `extensions` 与 `editorKey` 并告警，调用方须把 `editorKey` 传给 `<Editor key>`（Q25、Q31） |
| 10 | `seedContent` / `seedTitle` 在 mount 后变化 | 初始化成功之前：采用新值并重新判定（失败后重试走这里）。成功之后：忽略并 `console.warn`（Q34） |
| 11 | 文档已初始化但传了 `seedContent` | 不导入 |
| 11b | 文档由 `buildSeedUpdate` 产物原子接收而来 | 自带 `initialized` 标记，运行时不会再播种 |
| 11c | 迁移脚本的原子接收与运行时初始化同时发生 | 是否只留一份种子取决于后端原子接收的实现：必须把房间内已有的状态也算作「已存在」。指南建议迁移在无人打开该文档时执行 |
| 11d | `buildSeedUpdate` 产物的原子接收失败（后端已有状态） | 由接入方的迁移脚本处理；附加包不介入。文档仍可经运行时初始化（若未初始化且满足条件） |
| 11e | **旧文档没有标记但已有内容，同时传了种子** | 只补标记，不导入；原有内容一字不变（Q34、F38） |
| 11f | **种子不合法**（结构非法的 JSON、解析后为空、转换抛错） | 视为失败：目标文档不被触碰、不写标记；`console.warn` 并调用 `onSeedError`；换成正确种子后重试成功（Q34） |
| 11g | 首次同步时 `UniqueID` 往空白文档里写入了空段落 | 不影响判空；播种时在同一事务里清掉，导入结果不含多余空段落（F33、D15） |
| 11h | 两个客户端同时在同一个空白文档上完成首次同步，且都没有种子 | 可能各自留下一个空段落。v1 接受，列入观察项（F33） |
| 11i | 种子里部分节点已经有 `id` | 保留已有 `id`，只为缺失的生成（D16） |
| 12 | 两端并发修改标题 | 字符级合并（根类型 `Y.Text`，Q23）；输入框显示值落后于 `Y.Text` 时的交错输入按显示版本定位，不会删错字（Q33、F37） |
| 13 | 远端修改标题到达时本地正处于 `title` prop 的回显 effect | 回显路径不写 `Y.Text`（Q30），远端修改不会被覆盖 |
| 14 | 标题输入法组合输入 | 每次输入都与输入框此前的显示值做差异，再经相对位置映射到当前 `Y.Text`；预编辑串写入后再被替换，不重复、不丢字。远端修改恰好在组合期间到达时，textarea 被重写可能打断本次组合（已知限制） |
| 15 | 标题输入框的 `disabled` 在运行时切换 | `ScalableTextArea` 的 memo 比较器已修复，切换生效（F28） |
| 16 | 只读实例在正文里选中文字（获得焦点） | 不广播光标，也不显示别人的光标（D9、Q36） |
| 17 | 有权限者首次同步后断线，继续输入正文和标题 | 仍然可输入；重连后合并（Q13、Q26） |
| 18 | 首次同步后 `editable` 从 false 改为 true | 工具栏、正文、媒体控件和远端光标立即恢复。标题遵循单独的权限开关。本端光标仅在正文有焦点时发布（§3.9）。 |
| 18b | 运行时把 `editable` 从 true 改为 false | 工具栏消失，正文与标题只读，附件卡片上的删除按钮换成下载链接、图片浮层与代码块的编辑入口消失，已发布的光标被清除，不再显示别人的光标；同样不依赖后续输入（Q35、Q36） |
| 18c | 调用方单独设置了 `titleProps.canEditTitle: false` | 正文可编辑、标题输入框禁用；协同包不会覆盖调用方的设置（Q35） |
| 18d | 标题快照缺失、版本不符或位置解析失败 | 本次输入暂留本地，提示重新同步后重试。共享标题不接收无法定位的编辑（Q33）。 |
| 19 | 上传者中途关闭页面 | 占位节点保留，任何人可删除 |
| 20 | 一个人网络抖动导致视频加载失败 | 只在他自己的屏幕上显示错误占位，文档不变（Q10b） |
| 21 | 视频 `width` 为空时多个客户端同时回写 | 各写一次，最后写入生效；只读端不回写 |
| 22 | 未配置 `onPosterUpload`，封面以 base64 写入 `poster` | 大字符串会广播给所有端。v1 不改，文档建议协同场景配置 `onPosterUpload` |
| 23 | 表格结构的并发操作 | 以 CRDT 最终收敛为准，不加锁 |
| 24 | 查找替换「全部替换」命中了他人的文字 | 是一个普通的本地事务，对所有人生效，仅替换者可撤销 |
| 25 | `maxCount` | 仍然只是展示与提示，不做硬限制 |
| 26 | 同一用户开两个标签页 | 两个 clientID，视为两个协作者，各有独立撤销栈 |
| 27 | `Y.UndoManager` 没有深度上限 | 长会话撤销栈会增长。v1 用默认配置；列入观察项 |
| 28 | 协同下的 `editor.commands.setContent`（接入方自己调用） | 整篇替换并广播。文档明确警示，不拦截 |
| 29 | 性能 | P2 记录大文档双端输入的基线并登记到 `.ai/performance-issues.md`，不设硬门槛（Q22） |

## 6. 兼容性影响

### `<Editor>` props

- **新增** `extensions?: AnyExtension[]`（可选，非 breaking）。
- `ITitleProps` **新增** `onTitleInput?: (title: string, displayedBefore: string) => void`（可选，非 breaking；Q30、Q33）。
- `ITitleProps.canEditTitle` 改为可选，并且**开始生效**。
- `@textory/context` **新增** `useIsEditable(editor)`（Q35）。
- `ImageNode` / `FileNode` / `VideoNode` **新增**选项 `lockWhenReadonly`（默认 `true`，不传时行为不变；Q37）。

### 有意的行为变更

| 变更 | 之前 | 之后 | 影响范围 |
| --- | --- | --- | --- |
| Q10a 上传中的节点属性 | `src` 是 `blob:` 预览地址 | `src` 为 `null`，预览只在本地 | 所有用户。上传期间的 JSON / HTML 不再含 `blob:` 地址 |
| Q10b 媒体加载失败 | 写 `isError: true` 进文档 | 只显示本地错误占位 | 所有用户 |
| `canEditTitle` 生效 | 死字段，传了没有任何效果 | 传 `false` 时标题输入框禁用 | 只有已经在传 `canEditTitle: false` 的接入方会看到变化（变成他们原本预期的行为）；未传的接入方不变 |
| `ScalableTextArea` memo 修复 | `disabled` 等属性运行时变化不重渲染 | 正常生效 | 所有用户，属于缺陷修复 |
| `ScalableTextArea.onChange` 多一个参数 | `(value)` | `(value, displayedBefore)` | 所有用户；多出的参数不影响只读第一个参数的接入方 |
| `editable` 切换后界面即时一致 | 工具栏与 NodeView 控件滞后一拍（实测：改 true 后工具栏不出现，改 false 后工具栏反而留着；变只读后附件的删除按钮还在） | 切换后立即一致 | 所有用户，属于缺陷修复（Q35、F34） |

### `importWORD`

- `ImportWORDOptions` 新增可选 `mode`，默认值保持现有行为。

### 新包

- `@textory/editor-collab`：新包，初始版本 `0.0.1-beta.0`。
- `@textory/extension-code-block` 新增 `@textory/context`（`workspace:^`）以使用 `useIsEditable`。附件、图片和视频扩展已声明该依赖。
- 协同实例中，图片 / 附件 / 视频节点的 `selectable`（图片还有 `draggable`）不再随创建时的 `isEditable` 冻结；非协同实例行为不变（Q37）。

### standalone

- 采用 §4.8 的 B。两个旧编辑器 JS 文件保持不变。新脚本同时支持普通编辑器与协同编辑器。

### 需要同步的文档（demo）

- `src/sections/EditorDemo.tsx` 补充 `extensions`、`canEditTitle` 和 `onTitleInput` 的接入示例。`CollabPage.tsx` 展示双端同步、只读切换与标题绑定。
- `src/docs/api/editor.md`：`extensions` prop；`titleProps.canEditTitle`；标题用户输入通道（含 `displayedBefore` 参数）；「协同」章节指引。
- `src/docs/api/types.md`：`extensions` 类型；协同相关类型。
- `src/docs/api/extensions.md`：`importWORD` 的 `mode`；`@textory/editor-collab`；图片 / 附件 / 视频节点的 `lockWhenReadonly`。
- `src/docs/api/standalone.md`：`TextoryCollab`（P3-1）。
- `src/docs/guide/collaboration.md`（新增）+ `src/docs/guide/intro.md` 导航；写明会话身份是创建期约定、示例按文档身份设置 `key`、provider 不要在 JSX 里内联创建（Q25、Q31）；用一节说明严格一次播种的做法（`buildSeedUpdate` + 后端按文档原子接收，Q32）。

### 需要同步的 `.ai` 文档

- `.ai/standalone-umd.md`：P3-0 结论回写。
- `.ai/feature-gap-analysis.md`：实时协同条目改为「已有，见 spec」。
- `.ai/performance-issues.md`：更正 P1-3 对 `setOptions` 的描述；记录现有快照行为与协同性能基线。
- `.ai/test-backlog.md`：登记新增用例与测试夹具。

### 依赖与版本环境

- 新增依赖：仅 `@textory/editor-collab` 的 peer 依赖与 `dev/` 下的参考 server 依赖。
- 不需要 polyfill。
- 浏览器目标不变（es2018）。编辑器仍支持 Node ≥ 20.19。P2 参考服务使用 @hocuspocus/server 4.10.0，其 engines 要求 Node ≥ 22。启动参考服务及运行协同 E2E 时使用 Node 22+，本地验证用 24.18.0。
- 沿用 Tiptap 3.35.2。协同扩展对 core 和 pm 都要求精确匹配。工作区验证 y-tiptap 3.3.2、Yjs 13.6.32、y-protocols 1.0.7，确认各自只有一个运行时实例。

## 7. 验收标准

### P0 基础包加固

2026-12-25 已通过 17 项。详见 [逐项验收依据](./tasks.md#p0-验收依据)。

- [x] `<Editor extensions={[...]}>`：接入方扩展生效；运行时变更 `extensions` 触发 `console.warn`；与内置扩展同名时开发环境告警且内置扩展未被替换
- [x] 协同守卫单测：扩展列表含 `collaboration` 时，editor 上不存在 `undoRedo` 扩展、`content` prop 变化不再触发 `setContent`、Word 导入走 insert、schema 含 file / video 节点类型（即便 `features.fileUpload: false`）
- [x] 不含 `collaboration` 时，以上四项行为与现状完全一致
- [x] autolinks：带 `y-sync$` 远端标记的事务不触发自动链接；本地输入 URL 仍触发
- [x] 保存回归覆盖未传 `onChange` 时输入不触发全文序列化、加载旧文档后直接 `getData()` 有正文、传入回调时 300ms 防抖和 flush 不丢最后一次输入。仅切换权限不触发保存。
- [x] 上传：上传期间节点 `src` 为 `null`、带 `uploadKey`；`getJSON()` / `getHTML()` 中不出现 `blob:`；上传者本地可见预览与进度；成功后 `src` 为最终 URL；失败为 `isError`；图片 / 视频 / 附件 × 工具栏 / 插入菜单全部入口均覆盖
- [x] 单人模式从真实上传入口插入图片、视频和附件。上传中本地可预览或查看文件名与进度，`getData()` 和 `onChange` 的 HTML、JSON 都不带 `blob:`。完成后保存最终地址，失败时显示错误。覆盖同名文件逆序完成、删除后迟到回调、重试、卸载与本地 URL 释放。
- [x] 视频 / 图片加载失败只显示本地错误占位，`isError` 不写入文档
- [x] `titleProps.canEditTitle` 传 `false` 时标题输入框禁用；未传时标题仍可输入
- [x] `ScalableTextArea`：运行时切换 `disabled` 能反映到 textarea；`onChange` 的第二个参数是本次输入之前的显示值
- [x] `titleProps.onTitleInput` 只在用户输入时触发，带 `displayedBefore`；`title` prop 变化不触发；`onTitleChange` 两种情况都触发（与现状一致）
- [x] 非协同 `editable` 运行时切换：由 false 改 true 后不输入、不点击，工具栏立即出现、附件卡片的删除按钮出现；改回 false 后工具栏立即消失、附件卡片换成下载链接（修复前两者都滞后一拍）
- [x] 协同判定为真（扩展列表含 `collaboration`）时以只读状态创建的实例，之后变成可编辑，`setNodeSelection` 能选中图片 / 附件 / 视频，图片 `draggable` 为 true；非协同实例与现状一致
- [x] 现有测试全部通过；非协同 demo 无回归
- [x] `EditorDemo.tsx`、`api/editor.md`、`api/types.md`、`api/extensions.md` 同步 P0 新增接口。兼容性说明写明单人模式上传中保存的变化。
- [x] 本次新增 / 修改的核心逻辑有对应 `*.test.ts` 且 `pnpm test` 全部通过
- [x] 已执行 `react-doctor` 检查并修复发现的问题

### P1 协同包

2026-12-25 的[逐项验收记录](./tasks.md#p1-验收依据)列出测试范围。派生 JSON 的一致性按相同 schema 还原节点后验证。

**同步状态与门控**

- [x] provider 在编辑器挂载前已同步：挂载后立即可编辑，工具栏与标题输入框可用，并执行一次初始化判定
- [x] 首次同步前：正文 DOM 的 `contenteditable` 为 `false`、工具栏不在 DOM 中、标题输入框禁用、附件卡片显示下载链接而不是删除按钮
- [x] provider 在挂载后才同步、正文随同步到达：**不输入、不点击正文**，直接断言正文 DOM 的 `contenteditable`、工具栏在 DOM 中、标题输入框可用、附件卡片的删除按钮出现、图片可以被选中
- [x] 无编辑权限的实例：正文只读、无工具栏、标题输入框禁用；出现在成员列表并带只读标记
- [x] 有权限者首次同步后断开连接：正文与标题仍可输入；重连后修改都在
- [x] 运行时把 `editable` 从 false 改为 true：不输入、不点击，直接断言工具栏出现、正文与标题可输入、图片 / 附件 / 视频可选中、远端光标可见，正文获得焦点后才发布本端光标；从 true 改为 false：同样不输入、不点击，直接断言工具栏消失、正文与标题只读、附件卡片的删除按钮换成下载链接、已发布的光标被清除；全程不重挂载编辑器
- [x] 调用方传 `titleProps.canEditTitle: false`：正文可编辑而标题输入框禁用
- [x] `provider.awareness.doc` 与传入的 `doc` 不一致时开发环境告警
- [x] 同步事件分别用 Hocuspocus（`'synced'`，`{ state: true }`）与 y-websocket（`'synced'` + `'sync'`，布尔）的真实载荷形状各验证一遍

**初始化**

- [x] 文档未初始化且为空、传了 `seedContent` / `seedTitle`、没有其它「可编辑且待播种」的客户端 → 同步后导入一次
- [x] 两个可见候选人均可编辑且待播种，本端 clientID 最小时只导入一次。
- [x] 本端 clientID 较大时等待对方的 update，收到标记后跳过播种。若较小 ID 的候选人先离开、撤权或构建失败，剩余候选人重新判定。
- [x] 没有种子的可编辑客户端不参与判空：本端有种子、另一个 clientID 更小但没有种子的编辑者在线时，本端照常导入
- [x] 只读客户端 → 不初始化、不写标记
- [x] **旧文档没有标记但已有内容，同时传了种子**：只补标记，原有内容一字不变，种子不导入
- [x] 分别用仅含图片、附件、视频、分割线、空表格、带格式空段落或仅有标题的旧文档验证。应用前后正文与标题相同，只新增标记。
- [x] **种子不合法**（结构非法的 JSON）：不导入、不写标记、文档不被改动、`onSeedError` 被调用；换成正确种子后导入成功
- [x] `transformContent` 或 ID 生成函数抛错时，目标端没有播种 update。相同种子收到多次 awareness 通知只报告一次失败，其他候选人可继续。
- [x] 仅传 `seedTitle` 时正确初始化标题和标记。重试前若远端已写入正文，只补标记。
- [x] 首次同步后文档里只有 `UniqueID` 写入的空段落：判定为空白；导入结果不含多余的空段落
- [x] `initialized` 标记与种子在同一次 update 里到达：只交换一次 update，标记与内容同时出现
- [x] 种子节点的 `id` 不为空；种子里已有的 `id` 保持不变；导入后连续 3 次撤销均不动种子内容
- [x] 用户清空标题或正文后重新打开，旧内容不复活
- [x] 非播种创建的文档，首次写入内容后出现 `initialized` 标记
- [x] 初始化不被撤销：初始化后按 Ctrl+Z 不会撤掉种子

**标题**

- [x] A 改标题 B 实时可见；两端**在空文档上同时**首次输入，两个字都保留
- [x] **显示 `AB` 时远端在开头插入 `X`，本地删掉屏幕上的 `B`**：结果为 `XA`（朴素下标会得到 `XB`）
- [x] 将 F37 的 18 个交错场景转为双端断言，覆盖远端边界插入、连续输入、输入法组合、替换、全选删除、远端删除与撤销。按显示版本定位，T8 的预期按下一条更新。
- [x] **T8 并发替换**。A 仍显示 `ABCD`，B 已改成 `ABXCD`，A 把 `BC` 换成 `Z`。A 应用本次输入后和两端交换完更新后都得到 `AZXD`，旧脚本的 `AZD` 判为失败。
- [x] 远端修改标题不会被本地的 prop 回显覆盖
- [x] 输入法连续输入不重复、不丢字
- [x] 远端把 `AB` 改成 `AXB`，本地按旧显示全选删除 `AB`，两端最终都保留 `X`。
- [x] 输入框显示滞后超过 8 次远端变更、远端删除后重建同名标题时，仍按实际显示版本定位。位置解析失败时共享标题无写入，本地可复制待重试的输入。
- [x] `titleProps.onTitleChange` 带合并后的标题；`getData().title` 为合并后的标题

**协同行为（用 §4.6 的独立 Y.Doc 夹具）**

- [x] A 的输入出现在 B，B 的输入出现在 A，两端 `getJSON()` 一致
- [x] 按人撤销：A、B 各自输入后，A 撤销只回滚 A 的内容，B 的内容不受影响
- [x] 断线期间两端各自修改，重连后两端内容一致且各自的修改都在
- [x] A 的光标与名字标签显示在 B 的编辑器中；未提供 `color` 时自动分配且同会话稳定
- [x] 在 y-tiptap 3.3.2 下让只读 A 聚焦、选字、失焦。逐次检查 A 的本地状态和 B 收到的 awareness 更新，均无 A 的非空 `cursor` 或当前字段的 `lastSelection` 记录。B 看不到 A 的光标。
- [x] A 已发布选区时撤权，B 收到清空更新，保留 A 的成员信息及无关字段。A 保持焦点或随后失焦也不重发位置。重新授权后光标跟随焦点恢复。
- [x] A 上传期间 B 只见占位，无本地地址。B 删除占位后 A 的迟到回调不恢复节点。A、B 的文件或视频入口开关不同时，两端仍能保存同一份含媒体的正文。
- [x] 只读实例不显示任何远端光标与选区：B 在正文里移动光标，A 的编辑器里光标装饰数为 0；B 自己的编辑器里其它成员的光标正常
- [x] 同一会话里把 A 从只读切到可编辑：不输入、不点击，立即显示 B 的光标；切回只读后消失
- [x] 只读实例的在线成员列表完整，包含所有在线成员

**切换文档**（用独立 Y.Doc 夹具）

- [x] `<CollabEditor>` 从 A 切到 B（改 `doc`）后继续输入，内容只进入 B，A 的内容不变
- [x] 只改 `field` 或只换 `provider` 实例，同样重新绑定到新身份
- [x] hook 用法：`<Editor key={collab.editorKey}>` 时切到 B 后输入只进入 B；不传 `key` 时有开发环境告警
- [x] 身份变化后开发环境有告警文案

**其它**

- [x] 状态条显示头像与连接状态；`presence={false}` 不渲染；`peers` 可从 hook 获取
- [x] `collabDocToJSON` / `collabDocToText` 的输出与 `editor.getJSON()` / 正文文本一致，在 Node 环境下可直接运行
- [x] `buildSeedUpdate`：产出的 update 应用到空 Y.Doc 后，`initialized` 标记、标题、正文与「运行时初始化」的结果布局一致（同一套根类型名与标记键）；标记、标题、正文在同一次 update 里；节点带 `id`；用 `collabDocToJSON` / `collabDocTitle` 读回与输入一致
- [x] `buildSeedUpdate` 遇到非法种子（结构非法的 JSON、解析后为空）时抛错，且调用方的文档不被改动
- [x] `CollabEditorProps` 由 `TTextoryEditorProps` 派生；传 `content` / `title` 时 TS 编译报错；ref 类型为 `EditorRef`
- [x] 新增文案全部走 intl；颜色全部引用 `colors.scss` 变量
- [x] `pnpm check:external` 通过
- [x] 新增核心逻辑有对应 `*.test.ts` 且 `pnpm test` 全部通过；已执行 `react-doctor`

### P2 联调与文档

见 [P2 逐项验收记录](./tasks.md#p2-验收依据)。

- [x] 参考 server 启动后，两个浏览器标签打开同一文档可实时互通；重启 server 后内容仍在；JSON 接口返回与编辑器一致的派生 JSON
- [x] 参考 server 的「按文档原子接收初始 update」示例接口：同一文档提交两次只接受一次；接收后打开该文档不会触发运行时初始化
- [x] demo 新增同页双编辑器演示，无需服务器即可看到实时同步
- [x] Playwright 双 browser context 覆盖标题交错删除、初始化失败后重试和权限双向切换。切换后无需额外操作即可断言 `contenteditable`、工具栏、标题禁用状态、媒体控件与远端选区。另测只读端获得焦点后仍不发布光标，两端成员列表完整。
- [x] 记录大文档双端输入的性能基线并登记到 `.ai/performance-issues.md`；不设硬门槛
- [x] 文档已更新：`guide/collaboration.md`、`intro.md` 导航、`api/editor.md`、`api/types.md`、`api/extensions.md`
- [x] build 通过、demo 无 console error

### P3 standalone-collab

**P3-0 技术验证**

- [x] 用真实产物跑通一次文档同步与一次光标广播
- [x] 页面内 React、Tiptap / prosemirror、yjs 各只有一份实例（有可复现的验证方法）
- [x] 结论（必须共享的模块清单、共享机制、加载顺序、体积变化）已回写本 spec §4.8，并经用户确认

**P3-1 实现**（方案 B）

- [x] `TextoryCollab.create()` 的类型随 d.ts 发布；实例上不存在 `setHTML` / `setJSON` / `clear`
- [x] 缺少前置脚本时给出明确的 `console.warn`，不抛错
- [x] `.ai/standalone-umd.md` 与 `api/standalone.md` 已更新
- [x] 新入口同页创建普通与协同实例，旧包不变，provider 独立构建且不含第二份 Yjs
- [x] 正式产物双端同步正文、选区与权限，卸载后不销毁传入的 doc 或 provider
- [x] 全量构建、测试、external、React Doctor 和 demo 验证，记录最终体积

## 8. 开放问题

本轮已确认 Q10a 的统一上传范围及 Q33 的区间替换规则（§0.5）。已确认进入 P0。P1 的技术验证和 P3 的交付形式分别在对应阶段处理。

1. **本 spec 的最终确认（2026-12-25 已确认）**——按 `.ai/spec-workflow.md`，用户确认后才拆 tasks、才写实现代码。本稿以下几项改动或扩大了已确认的范围，确认时请重点过目：
   - Q36：直接装配 `yCursorPlugin`。按 §0.5 修正新版光标发布路径，覆盖 `cursor` 及 `lastSelection[field]`。
   - Q35：P0 的范围扩大——新增 `useIsEditable`，`root.tsx` 与 4 个 NodeView 改为订阅，非协同的 `editable` 切换也改为「`setEditable` 后派发空事务」。这修掉了一个现有的界面滞后，但触及 `@textory/editor` 之外的 4 个扩展包。
   - Q37：图片 / 附件 / 视频节点新增 `lockWhenReadonly`，协同下不再随创建时的 `isEditable` 冻结。
   - Q30 / Q33：`titleProps.onTitleInput` 与 `applyTitleInput` 都要求 `displayedBefore`。定位失败时保留本地输入，提示用户重新同步后重试。
   - Q34：新增 `onSeedError`；`seedContent` 在初始化成功之前允许变更；解析出空文档按失败处理。
   - Q20：只比较可编辑且待播种的客户端。种子失败的客户端退出本轮候选。
2. **仍只对过源码、没在真实协同会话里跑过的方案**，P1 的第一步应当用 §4.6 的夹具验证掉，再往下写：
   - `useIsEditable` 落到真实的 `root.tsx` 与 4 个 NodeView 之后是否已覆盖全部渲染期读取（清单来自 grep，可能遗漏间接读取）。
   - `lockWhenReadonly: false` 在真实会话里的表现：图片的选中与原生拖拽、只读端点击不出编辑控件。
   - 会话身份重挂载（Q31）、标题快照与真实 textarea 的显示时序、区间内并发插字、快照失效后的输入恢复，以及同一事务刷新权限和光标装饰。

   实验范围与新版差异见 §0.5。旧实验中的光标拦截和标题区间替换不能直接作为通过依据。若验证不通过，先改 spec 再改代码。
3. **§0.1 的实现级决定**（D1–D4、D6–D16）未经逐题盘问，确认时请一并过目；有异议直接改。
4. **状态条与光标的视觉**——没有设计稿，按 §3.3 的行为描述先行，P1 出截图后回填。
5. **P3 的交付形式**——P3-0 三种方案已实测，用户已确认 §4.8 的 B（Q29）。
6. **参考 server 的端口**——需避开 demo 已代理的 3001，P2 开工时定。
7. **已知限制（v1 不处理）**：输入法组合期间到达的远端标题修改可能打断本次组合；多个客户端同时在同一个空白文档上完成首次同步，可能各自留下一个空段落；`Y.UndoManager` 没有深度上限。
8. **后续独立需求（不在本 spec）**：Textory 无头运行（打通服务端解析内容与 HTML 派生）；IndexedDB 离线缓存；评论 / 批注；版本历史；「第三方扩展接入」中的覆盖内置扩展能力；Hocuspocus 与 y-websocket 之外 provider 的验证。
