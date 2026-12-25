---
title: 多人协同编辑
category: 指南
order: 11
description: 接入 Yjs、同步标题和正文、切换编辑权限
---

# 多人协同编辑

打开[本地双端示例](/collab)，在左边改标题或正文，观察右边的变化。在右边输入几个字后撤销，左边的修改会保留。取消「允许右侧编辑」后，右边仍接收更新，选区对其他成员不可见。

示例使用两个独立的 Y.Doc，在同一页面内交换文档和在线状态。刷新页面会清空示例数据。生产环境由应用提供连接、鉴权、持久化和重连服务。服务端也要校验写权限。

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

同一会话内保持 `doc` 和 `provider` 引用稳定，确保 `provider.awareness.doc === doc`。组件在卸载时移除监听和本地在线状态，应用负责释放 provider 与文档。建议在会话外层按文档 ID 设置 React key。更换 `doc`、`field` 或 `provider` 会重新创建内部编辑器。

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
