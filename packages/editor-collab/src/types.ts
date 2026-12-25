import type {AnyExtension, JSONContent} from '@tiptap/core';
import type {TTextoryEditorProps} from '@textory/editor';
import type {Awareness} from 'y-protocols/awareness';
import type {Doc as YDoc} from 'yjs';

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
  transformContent?: TTextoryEditorProps['transformContent'];
  /** 仅在文档未初始化且为空时写入一次；同上 */
  seedTitle?: string;
  /** 种子无法解析或转换时调用（同时 console.warn）。此时文档未被改动，可换种子重试 */
  onSeedError?: (error: Error) => void;
}

export type CollabConnectionStatus = 'connecting' | 'synced' | 'reconnecting' | 'disconnected';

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
  /** 定位失败时供用户复制的草稿 */
  pendingTitle?: string;
  /** 协同后的标题 */
  title: string;
  /**
   * 接到 <Editor titleProps.onTitleInput> 上：用户输入标题时写入 Y.Text。
   * displayedBefore 是输入框在这次输入之前显示的值（textarea 回调自带），用来把
   * 这次编辑关联到用户实际看到的版本。两个参数都由 onTitleInput 提供。
   */
  applyTitleInput: (value: string, displayedBefore: string) => void;
}

export type CollabEditorProps = Omit<TTextoryEditorProps, 'content' | 'title' | 'extensions'> &
  UseCollaborationOptions & {
    presence?: boolean;
  };
