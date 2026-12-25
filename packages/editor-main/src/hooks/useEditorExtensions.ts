import {useEffect, useMemo, useState} from 'react';
import {flattenExtensions, type AnyExtension} from '@tiptap/core';
import type {TTextoryEditorProps} from '@textory/context';
import {BLOCK_TYPES, wrapBlockExtensions} from '@textory/editor-utils';
import StarterKit from '@tiptap/starter-kit';
import {Bold} from '@textory/extension-bold';
import {CodeBlock} from '@textory/extension-code-block';
import {Indent} from '@textory/extension-indent';
import {CustomLink} from '@textory/extension-link';
import {TaskItem, TaskList} from '@textory/extension-task-item';
import {Color} from '@tiptap/extension-color';
import {Highlight} from '@textory/extension-highlight';
import {AttachmentExtension} from '@textory/extension-image';
import {FileExtension} from '@textory/extension-file';
import {VideoExtension} from '@textory/extension-video';
import {UploadExtension} from '@textory/extension-upload';
import {Table, TableCell, TableHeader, TableRow} from '@textory/extension-table';
import {FontSize} from '@textory/extension-fontsize';
import {CharacterCount} from '@textory/extension-character-count';
import {SearchReplace} from '@textory/extension-search-replace';
import {Markdown as TiptapMarkdown} from '@tiptap/markdown';
import {MarkdownListHandler, MarkdownPaste} from '@textory/extension-markdown';
import {OutlineExtension} from '@textory/extension-outline';
import {TextAlign} from '@tiptap/extension-text-align';
import {TextStyle} from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import UniqueID from '@tiptap/extension-unique-id';
import BulletList from '../BulletList/bullet-list.ts';
import {ListItem} from '../BulletList/list-item.ts';
import {Placeholder} from '../extension/Placeholder';
import {DocMetaExtension} from '../extension/DocMeta';
import {SlashCommand} from '@textory/extension-slash-command'

export interface EditorExtensionsInfo {
  /** memo 化的完整扩展数组（两段合一，可直接传 useTiptapWithSync） */
  extensions: AnyExtension[];
  isOutlineEnabled: boolean;
  isImportWordEnabled: boolean;
  isTextBubbleEnabled: boolean;
  isFileUploadEnabled: boolean;
  isVideoUploadEnabled: boolean;
  isCharacterCountEnabled: boolean;
  isSearchReplaceEnabled: boolean;
  isMarkdownEnabled: boolean;
}

/**
 * 组装编辑器的完整扩展集合 + 解析 features 开关。
 *
 * Schema 和插件只能在创建时组装。保留外部扩展实例，避免重渲染时替换会话。
 *
 * 注意：AttachmentExtension 沿用原始 `props.imageProps`（未合并默认值），
 * 与拆分前行为保持一致。
 */
export function useEditorExtensions(
  props: TTextoryEditorProps,
  mergedProps: TTextoryEditorProps,
): EditorExtensionsInfo {
  const [extra] = useState(() => props.extensions?.slice() ?? []);
  useEffect(() => {
    const current = props.extensions ?? [];
    if (current.length !== extra.length || current.some((item, i) => extra[i] !== item)) {
      console.warn('[Textory] extensions are mount-only. Change the editor key to reload them.');
    }
  }, [props.extensions, extra]);
  const isCollaborative = extra.some(item => item.name === 'collaboration');
  const isOutlineEnabled = mergedProps.features?.outline ?? true;
  const isImportWordEnabled = mergedProps.features?.importWord ?? false;
  const isTextBubbleEnabled = mergedProps.features?.textBubbleToolbar ?? true;
  const isFileUploadEnabled = mergedProps.features?.fileUpload ?? true;
  const isVideoUploadEnabled = mergedProps.features?.videoUpload ?? true;
  const isCharacterCountEnabled = mergedProps.features?.characterCount ?? true;
  const isSearchReplaceEnabled = mergedProps.features?.searchReplace ?? true;
  const isMarkdownEnabled = mergedProps.features?.markdown ?? true;

  // DocMeta 初始 title：从顶层 title prop 拿。
  // 即便 DocTitle 不渲染（showTitle=false），export 仍能从 storage 读到这个回退值。
  const initialDocTitle = typeof mergedProps.title === 'string' ? mergedProps.title : '';
  const {CL, OL, UL, P, H, CLI, LI, QUOTE, HR, TL, IMG} = BLOCK_TYPES;
  const listGroup = `${UL}|${OL}|${CL}`;

  const extensions = useMemo<AnyExtension[]>(() => {
    const blockExtensions: AnyExtension[] = [
      StarterKit.configure({
        ...(isCollaborative && {undoRedo: false}),
        bold: false,
        codeBlock: false,
        underline: false,
        link: false,
        horizontalRule: false,
      }),
      Bold,
      // Textory seeds supply IDs atomically. The default synced listener would also
      // write a local empty paragraph on read-only clients or after a failed seed.
      (extra.some(ext => ext.name === 'textoryCollab')
        ? UniqueID.extend({onCreate() {}})
        : UniqueID).configure({
        types: 'all',
      }),
      HorizontalRule.extend({
        name: BLOCK_TYPES.HR,
      }).configure({
        HTMLAttributes: {
          class: 'textory-divider',
        },
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      TextStyle,
      Color,
      Highlight,
      FontSize,
      Underline,
      CustomLink,
      CodeBlock,
      Indent.configure({
        types: [P, H, CL, CLI, OL, UL, LI, QUOTE, HR],
        itemTypeName: BLOCK_TYPES.CLI,
        minLevel: 0,
        maxLevel: 10,
      }),
      TextAlign.configure({
        types: [BLOCK_TYPES.H, BLOCK_TYPES.P, BLOCK_TYPES.IMG],
      }),
      ListItem.extend({name: BLOCK_TYPES.LI}),
      BulletList.extend({name: BLOCK_TYPES.UL}).configure({
        keepMarks: true,
        keepAttributes: true,
        content: `(listItem|${listGroup}|checklistItem)+`,
        itemTypeName: BLOCK_TYPES.LI,
      }),
      TaskList,
      TaskItem,
      AttachmentExtension.configure({...props.imageProps, lockWhenReadonly: !isCollaborative}),
      // 协同端只关闭入口，保留媒体节点，避免丢弃其他人写入的内容。
      ...(isCollaborative || isFileUploadEnabled
        ? [FileExtension.configure({...mergedProps.fileProps, lockWhenReadonly: !isCollaborative})]
        : []),
      ...(isCollaborative || isVideoUploadEnabled
        ? [VideoExtension.configure({...mergedProps.videoProps, lockWhenReadonly: !isCollaborative})]
        : []),
      SlashCommand
    ];

    const builtins = [
      ...wrapBlockExtensions(
        blockExtensions,
        [P, H, CL, OL, UL, QUOTE, HR, TL, IMG, BLOCK_TYPES.FILE, BLOCK_TYPES.VIDEO],
        '',
      ),
      // UploadExtension must be registered once globally — image and file
      // extensions both rely on its progress plugin + paste/drop dispatcher
      // but neither registers their own (would cause plugin-key conflicts).
      UploadExtension,
      ...(isOutlineEnabled ? [OutlineExtension] : []),
      DocMetaExtension.configure({title: initialDocTitle}),
      Placeholder.configure({
        placeholder: mergedProps.placeholder,
      }),
      // Markdown 支持（features.markdown 门控）：@tiptap/markdown 提供
      // parse/serialize 管线与 getMarkdown()；MarkdownListHandler 把列表
      // token 解析为本编辑器节点名；MarkdownPaste 接管纯文本粘贴转换。
      // MarkdownPaste priority=200 高于 CodeBlock（默认 100）——CodeBlock 会对
      // 任意多行且 detectLanguage 命中的纯文本建代码块，必须让 Markdown 转换
      // 优先；VSCode 源码复制（vscode-editor-data）在 MarkdownPaste 内部让位。
      ...(isMarkdownEnabled
        ? [
            TiptapMarkdown.configure({markedOptions: {gfm: true, breaks: false}}),
            MarkdownListHandler,
            MarkdownPaste,
          ]
        : []),
      ...(isCharacterCountEnabled
        ? [CharacterCount.configure({onUpdate: mergedProps.onCharacterCount})]
        : []),
      // 搜索替换（features.searchReplace 门控）：关闭时不挂扩展与快捷键，
      // 浏览器原生 Ctrl+F 不被拦截。
      ...(isSearchReplaceEnabled ? [SearchReplace] : []),
    ];
    if (!extra.length) return builtins;
    // StarterKit 等组合扩展也包含需要保护的子节点和标记。
    const names = new Set(flattenExtensions(builtins).map(ext => ext.name));
    const accepted = extra.filter(ext => {
      const group = flattenExtensions([ext]);
      const duplicate = group.find(item => names.has(item.name));
      if (duplicate) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn('[Textory] Duplicate extension ignored:', duplicate.name);
        }
        return false;
      }
      group.forEach(item => names.add(item.name));
      return true;
    });
    return [...builtins, ...accepted];
  }, [
    extra,
    isCollaborative,
    props.imageProps,
    isFileUploadEnabled,
    isVideoUploadEnabled,
    isOutlineEnabled,
    isMarkdownEnabled,
    isCharacterCountEnabled,
    isSearchReplaceEnabled,
    initialDocTitle,
    mergedProps.fileProps,
    mergedProps.videoProps,
    mergedProps.placeholder,
    mergedProps.onCharacterCount,
  ]);

  return {
    extensions,
    isOutlineEnabled,
    isImportWordEnabled,
    isTextBubbleEnabled,
    isFileUploadEnabled,
    isVideoUploadEnabled,
    isCharacterCountEnabled,
    isSearchReplaceEnabled,
    isMarkdownEnabled,
  };
}
