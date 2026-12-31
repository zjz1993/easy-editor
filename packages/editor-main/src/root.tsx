import {MessageContainer} from '@textory/editor-common';
import {get} from 'lodash-es';
import {EditorToolbar} from '@textory/editor-toolbar';
import cx from 'classnames';
import {forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState} from 'react';
import type {JSONContent} from '@tiptap/core';
import {useEditorProps} from './hooks/useEditorProps.ts';
import {EditorProvider, useIsEditable, type TTextoryEditorProps} from '@textory/context';
import {useTiptapWithSync} from './hooks/useTiptapWithSync.ts';
import {useOnChangePipeline, useFlushOnChangeOnBlur} from './hooks/useOnChangePipeline.ts';
import {useSearchReplaceUI} from './hooks/useSearchReplaceUI.ts';
import {useFeaturesWarning} from './hooks/useFeaturesWarning.ts';
import {useEditorExtensions} from './hooks/useEditorExtensions.ts';
import {exportWORD, type ExportOptions} from '@textory/extension-export';
import {adaptLegacyContent} from './utils/adaptLegacyContent.ts';
import {DocTitle} from './components/Title';
import {
  BubbleLayer,
  CharacterCountLayer,
  DragHandleLayer,
  EditorStage,
  FilePreviewLayer,
  SearchLayer,
  TextBubbleLayer,
} from './layers';
import {DEFAULT_PROPS} from "./const/index.ts";
/**
 * Ref handle exposed by the Editor component.
 * Allows parent components to call imperative methods.
 */
export interface EditorRef {
  getData:() => {title: string; content: {html: string; json: JSONContent}}
  /**
   * Export the editor content as a DOCX file.
   * Uses the editor's current content if `data.content` is not provided.
   */
  export: (options?: ExportOptions) => Promise<void>;
  /**
   * Import a .docx file, inserting at the selection in collaborative sessions.
   *
   * Dynamically loads `@textory/extension-import-word` (and mammoth) on first
   * call, so the main bundle stays small when the feature is unused.
   *
   * Requires `features.importWord` to be enabled. Images are uploaded via
   * the configured `imageProps.onImageUpload` handler.
   */
  import: (file: File) => Promise<void>;
}

const Editor = forwardRef<EditorRef, TTextoryEditorProps>((props, ref) => {
  const imgUploader = useRef<any>();
  const fileUploader = useRef<any>();
  const videoUploader = useRef<any>();
  const mergedProps: TTextoryEditorProps = useEditorProps(props, DEFAULT_PROPS);
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const {
    content,
    autoFocus,
    className,
    style,
    title,
    transformContent,
    onEditorReady,
  } = mergedProps;

  // onChange 防抖管线（须在 useTiptapWithSync 之前：onUpdate 需要 handleEditorUpdate）
  const {readContent, titleContentRef, handleEditorUpdate, flushOnChange} =
    useOnChangePipeline(mergedProps.onChange);
  const {
    isSearchOpen,
    isSearchReplaceVisible,
    handleSearchHotkey,
    handleCloseSearch,
    handleToggleReplaceRow,
  } = useSearchReplaceUI();
  useFeaturesWarning(mergedProps.features);

  // 扩展集合 + features 开关（memo 化，见 P1-3）
  const {
    extensions,
    isOutlineEnabled,
    isImportWordEnabled,
    isTextBubbleEnabled,
    isFileUploadEnabled,
    isVideoUploadEnabled,
    isCharacterCountEnabled,
    isSearchReplaceEnabled,
  } = useEditorExtensions(props, mergedProps);

  const isCollaborative = extensions.some(ext => ext.name === 'collaboration');
  // JSON content 先过旧编辑器数据兼容层（节点/mark 改名），再交给用户钩子；
  // 无旧特征时兼容层返回原引用，不影响 isEqual 短路（见 useTiptapWithSync P3-1）
  const contentPipeline = useCallback(
    (c: JSONContent) => {
      const adapted = adaptLegacyContent(c);
      return transformContent ? transformContent(adapted) : adapted;
    },
    [transformContent],
  );
  const editor = useTiptapWithSync({
    syncContent: !isCollaborative,
    editorProps: {
      imgUploader,
      fileUploader,
      videoUploader,
    },
    autofocus: autoFocus ? 'end' : undefined,
    extensions,
    content,
    transformContent: contentPipeline,
    editable: mergedProps.editable,
    onUpdate: handleEditorUpdate,
  });

  const isEditable = useIsEditable(editor);
  const hasSharedTitle = extensions.some(ext => ext.name === 'textoryCollab');
  useEffect(() => {
    if (!hasSharedTitle) return;
    titleContentRef.current = title ?? '';
    if (editor?.storage.docMeta) editor.storage.docMeta.title = title ?? '';
  }, [hasSharedTitle, title, editor, titleContentRef]);

  // onChange 防抖兜底（须在 useTiptapWithSync 之后：依赖 editor 实例）
  useFlushOnChangeOnBlur(editor, flushOnChange);

  // Shared import handler — used by both EditorRef.import and the toolbar button.
  // Dynamic import keeps mammoth (~100KB+) out of the main bundle until first use.
  const handleImportFile = useCallback(async (file: File) => {
    if (!editor) return;
    const {importWORD} = await import('@textory/extension-import-word');
    return importWORD({
      file,
      editor,
      mode: isCollaborative ? 'insert' : 'replace',
      imageUploadHandler: mergedProps.imageProps?.onImageUpload,
    });
  }, [editor, mergedProps.imageProps, isCollaborative]);

  useImperativeHandle(ref, () => ({
    getData: () => {
      // 有 pending 的防抖内容时同步 flush，保证命令式读取不拿到旧值
      flushOnChange(editor);
      return {
        title: titleContentRef.current,
        content: readContent(editor),
      }
    },
    export: (options: ExportOptions = {}) => {
      const content = options.data?.content ?? editor?.getJSON();
      // 优先用调用方传入的 title，其次读 editor.storage.docMeta.title
      // （由 DocTitle 用户输入同步），最后回退到顶层 title prop。
      return exportWORD({
        ...options,
        data: {
          title: options.data?.title
            ?? editor?.storage.docMeta?.title
            ?? mergedProps.title,
          content,
        },
      });
    },
    import: handleImportFile,
  }), [
    editor,
    mergedProps.title,
    handleImportFile,
    flushOnChange,
    readContent,
    titleContentRef,
  ]);

  // 通知外部 editor 已就绪。供 @textory/standalone UMD 桥接层等非 React 集成场景使用。
  // editor 在 useTiptapWithSync 首次创建后不会重新创建，所以会触发一次。
  useEffect(() => {
    if (editor && onEditorReady) {
      onEditorReady(editor);
    }
  }, [editor, onEditorReady]);

  if (process.env.NODE_ENV === 'development') {
    (window as any).__EASY_EDITOR__ = editor;
  }

  return (
    <EditorProvider editor={editor} props={mergedProps}>
      <div
        className={cx('textory', className)}
        style={style}
        onKeyDown={isSearchReplaceEnabled && isEditable ? handleSearchHotkey : undefined}
      >
        {isEditable && (
          <EditorToolbar
            editor={editor}
            imageProps={mergedProps.imageProps}
            fileProps={isFileUploadEnabled ? mergedProps.fileProps : undefined}
            videoProps={isVideoUploadEnabled ? mergedProps.videoProps : undefined}
            exportProps={mergedProps.exportProps}
            onImportFile={isImportWordEnabled ? handleImportFile : undefined}
            disabled={isTitleFocused}
          />
        )}
        {get(mergedProps,'titleProps.showTitle') && (
          <DocTitle
            {...mergedProps.titleProps}
            controlled={hasSharedTitle}
            disabled={mergedProps.titleProps?.canEditTitle === false}
            title={title}
            autoFocus={autoFocus}
            onChange={(val) => {
              const next = val ?? '';
              titleContentRef.current = next;
              // 同步到 editor.storage.docMeta.title，让 export 等场景能读到最新值
              if (editor) {
                editor.storage.docMeta.title = next;
              }
              mergedProps.titleProps?.onTitleChange?.(val);
            }}
            onFocus={() => {
              setIsTitleFocused(true);
              mergedProps.titleProps?.onFocus?.();
            }}
            onBlur={() => {
              setIsTitleFocused(false);
              mergedProps.titleProps?.onBlur?.();
            }}
          />
        )}
        <EditorStage
          editor={editor}
          autoFocus={autoFocus}
          isOutlineEnabled={isOutlineEnabled}
        />
        <MessageContainer />
        {isEditable && <BubbleLayer editor={editor} />}
        {isEditable && <DragHandleLayer editor={editor} />}
        {isTextBubbleEnabled && isEditable && <TextBubbleLayer editor={editor} />}
        {<FilePreviewLayer editor={editor} />}
        {isCharacterCountEnabled && (
          <CharacterCountLayer editor={editor} maxCount={mergedProps.maxCount} />
        )}
        {isSearchReplaceEnabled && isEditable && (
          <SearchLayer
            editor={editor}
            open={isSearchOpen}
            showReplace={isSearchReplaceVisible}
            onClose={handleCloseSearch}
            onToggleReplace={handleToggleReplaceRow}
          />
        )}
      </div>
    </EditorProvider>
  );
});

Editor.displayName = 'Editor';

export default Editor;
