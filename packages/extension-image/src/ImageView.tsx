import {useIsEditable} from '@textory/context';
import {NodeViewWrapper, useEditorState} from '@tiptap/react';
import type {NodeViewProps} from '@tiptap/core';
import cx from 'classnames';
import {isViewEditable, PREVIEW_CLS} from '@textory/editor-utils';
import {Iconfont, IntlComponent, Popover} from '@textory/editor-common';
import {type FC, useEffect, useRef, useState} from 'react';
import useHandleChangeImageSize from './hooks/useHandleChangeImageSize.ts';
import ImageNodeToolbar from './ImageNodeToolbar.tsx';
import {uploadPluginKey} from '@textory/extension-upload';
import ImageErrorView from './ImageErrorView.tsx';
import {isNil} from "lodash-es";

const getProgressCircleProps = (value: number) => {
  const onePercentDeg = 360 / 100;
  const rightRotateDeg = value <= 50 ? onePercentDeg * value : 180;
  const leftRotateDeg = value > 50 ? onePercentDeg * (value - 50) : 0;
  const beginDeg = -45;
  const rightAnimationCls = value > 50 ? '' : 'has-animation';
  return {
    leftRotateDeg: beginDeg + leftRotateDeg,
    rightRotateDeg: beginDeg + rightRotateDeg,
    rightAnimationCls: rightAnimationCls,
  };
};

function useImageDrop({editor, getPos, node}: NodeViewProps, isEditable: boolean) {
  useEffect(() => {
    if (!isEditable) return;
    const editorDom = editor.view.dom;

    const handleDragOver = (event: DragEvent) => {
      event.preventDefault();
    };

    const handleDrop = (event: DragEvent) => {
      const pos = editor.view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      });

      const currentPos = getPos?.();
      if (!pos || typeof currentPos !== 'number') return;

      event.preventDefault();

      const insertPos = pos.pos > currentPos ? pos.pos - 1 : pos.pos;

      const tr = editor.view.state.tr
        .delete(currentPos, currentPos + 1)
        .insert(insertPos, node);

      editor.view.dispatch(tr);
    };

    editorDom.addEventListener('dragover', handleDragOver);
    editorDom.addEventListener('drop', handleDrop);

    return () => {
      editorDom.removeEventListener('dragover', handleDragOver);
      editorDom.removeEventListener('drop', handleDrop);
    };
  }, [editor, getPos, node, isEditable]);
}

function useImageSource(editor: NodeViewProps['editor'], uploadKey: string, id: string, remoteSrc: string | null) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const {progress, preview} = useEditorState({
    editor,
    selector: ({editor}) => {
      const local = uploadPluginKey.getState(editor.state);
      return {
        progress: local?.progressMap[uploadKey || id],
        preview: local?.previewMap[uploadKey],
      };
    },
  });
  const src = remoteSrc || preview || undefined;
  const waiting = !src && !!uploadKey && progress === undefined;
  const loadFailed = !!src && src === failedSrc;

  return {src, progress, waiting, loadFailed, onError: () => setFailedSrc(src ?? undefined)};
}

function useImageSize({editor, node, updateAttributes}: NodeViewProps, progress?: number) {
  const [imageRatio, setImageRatio] = useState<number>();
  const {width, height} = node.attrs;
  const containerRef = useRef(null);
  const { handleMouseDown, size, changeSize } = useHandleChangeImageSize({
    containerRef,
    initWidth: width,
    initHeight: height,
    ratio: imageRatio,
    onResizeEnd: data => {
      updateAttributes(data);
    },
  });
  const handleLoad = ({currentTarget}: React.SyntheticEvent<HTMLImageElement>) => {
    const {naturalWidth, naturalHeight} = currentTarget;
    if (!naturalHeight || !naturalWidth) return;
    const ratio = naturalWidth / naturalHeight;
    setImageRatio(ratio);
    // Size a local upload after decoding, without delaying placeholder insertion.
    if (progress !== undefined && !width && editor.isEditable && editor.view.dom.clientWidth) {
      const w = Math.min(naturalWidth, editor.view.dom.clientWidth);
      changeSize(w, w / ratio);
      updateAttributes({width: w, height: w / ratio});
    }
  };
  const onWidthChange = (value: number) => {
    if (!imageRatio || !editor.isEditable) return;
    const newHeight = value / imageRatio;
    changeSize(value, newHeight);
    updateAttributes({width: value, height: newHeight});
  };
  return {containerRef, handleMouseDown, handleLoad, onWidthChange, size};
}

const ImageView: FC<NodeViewProps> = props => {
  const popoverRef = useRef<any>();
  const { updateAttributes, node, selected, editor, view, getPos } = props;
  const isEditable = useIsEditable(editor);
  const {attrs} = node;
  const {width, src: remoteSrc, textAlign, id, uploadKey, hasBorder, isError} = attrs;
  const {src, progress, waiting, loadFailed, onError} = useImageSource(editor, uploadKey, id, remoteSrc);
  const {containerRef, handleLoad, size, handleMouseDown, onWidthChange} = useImageSize(props, progress);
  const selectable = isEditable && !isError && !loadFailed;
  const handleClickImage = () => {
    if (!selectable) {
      return;
    }
    // 如果需要手动触发选中状态，可以使用 editor 的命令
    const pos = getPos();
    editor.chain().setNodeSelection(pos).run(); // 手动选中节点
  };
  const handleRemove = () => {
    const imagePos = getPos();
    const tr = view.state.tr;
    tr.delete(imagePos, imagePos + 1);
    view.dispatch(tr);
    view.focus();
  };
  useImageDrop(props, isEditable);
  const getProgressCircleHTML = (value: number) => {
    const { leftRotateDeg, rightRotateDeg, rightAnimationCls } =
      getProgressCircleProps(value);
    return (
      <div className="circle">
        <div className="circle-left">
          <div
            className="inner"
            style={{ transform: `rotate(${leftRotateDeg}deg)` }}
          ></div>
        </div>
        <div className="circle-right">
          <div
            className={cx('inner', rightAnimationCls)}
            style={{ transform: `rotate(${rightRotateDeg}deg)` }}
          ></div>
        </div>
        <div className="circle-text">{Number.parseInt(String(value), 10)}%</div>
      </div>
    );
  };

  const normalImg = (
    <>
      <div className={PREVIEW_CLS.FULL_SCREEN}>
        <Iconfont type="icon-enterfs" />
      </div>
      {!isNil(progress) ? (
        <>
          <div className="textory-image__placeholder">
            {getProgressCircleHTML(progress)}
          </div>
          {src && <img src={src} onLoad={handleLoad} alt="" />}
        </>
      ) : (
        <Popover
          disabled={!isEditable}
          ref={popoverRef}
          content={
            <ImageNodeToolbar
              onAlignChange={align => {
                updateAttributes({ textAlign: align });
                // popoverRef.current.update();
              }}
              align={textAlign}
              hasBorder={hasBorder}
              defaultWidth={width}
              onRemove={handleRemove}
              onBorder={() => {
                updateAttributes({ hasBorder: !hasBorder });
              }}
              onWidthChange={onWidthChange}
            />
          }
          triggerAction="hover"
        >
          <img
            onError={onError}
            onLoad={handleLoad}
            src={src}
            alt=""
            width={size.width}
            height={size.height}
            draggable={false} // 禁止原生拖动
          />
        </Popover>
      )}
      {selected && isViewEditable(view) && (
        <>
          <div
            className="top-left textory-image__resize-handle"
            onMouseDown={e => handleMouseDown(e, 'top-left')}
          />
          <div
            className="top-right textory-image__resize-handle"
            onMouseDown={e => handleMouseDown(e, 'top-right')}
          />
          <div
            className="bottom-left textory-image__resize-handle"
            onMouseDown={e => handleMouseDown(e, 'bottom-left')}
          />
          <div
            className="bottom-right textory-image__resize-handle"
            onMouseDown={e => handleMouseDown(e, 'bottom-right')}
          />
        </>
      )}
    </>
  );

  return (
    <NodeViewWrapper
      draggable={isEditable}
      ref={containerRef}
      className={cx(
        `textory-image-${textAlign}`,
        'textory-image-container',
        'textory-block-container',
      )}
      as="div"
      onClick={handleClickImage}
    >
      <span
        className={cx(
          'textory-image',
          selectable && 'selectable',
          !progress && 'textory-image-normal',
          hasBorder && 'textory-image-border',
        )}
        data-id={id}
      >
        {isError || loadFailed ? (
          <ImageErrorView loadFailed={loadFailed} onRemove={isEditable ? handleRemove : undefined} />
        ) : waiting ? (
          <span>{IntlComponent.get('collab.media.uploading')}</span>
        ) : normalImg}
      </span>
    </NodeViewWrapper>
  );
};
export default ImageView;
