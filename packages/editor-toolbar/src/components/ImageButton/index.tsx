import {DropdownList, Iconfont, Upload} from '@textory/editor-common';
import React, {type FC, useContext, useState} from 'react';
import type {TToolbarWrapperProps} from 'src/types/index.ts';
import UploadNetworkImageModal from './UploadNetworkImageModal.tsx';
import ToolbarContext from '../../context/toolbarContext.ts';
import cx from 'classnames';
import {mediaUpload} from '../../utils/mediaUpload';
import ToolbarItemButtonWrapper from '../ToolbarItemButtonWrapper';
import {makeCustomRequest} from '../../utils/makeCustomRequest.ts';

const ImageButton: FC<TToolbarWrapperProps> = props => {
  const { disabled, intlStr, style, editor } = props;
  const { imageProps } = useContext(ToolbarContext);
  const [open, setOpen] = useState(false);
  const { onImageUpload, onImageBeforeUpload, maxFileSize, onImageStartUpload, onImageEndUpload } = imageProps;
  return (
    <>
      <ToolbarItemButtonWrapper
        intlStr={intlStr}
        className={cx(
          'textory-toolbar__item__btn',
          'textory-toolbar__item__dropdown',
        )}
        style={style}
        disabled={disabled}
      >
        <DropdownList
          disabled={disabled}
          options={[
            {
              label: '插入网络图片',
              value: '1',
              onClick: () => {
                setOpen(true);
              },
            },
            {
              label: (
                <Upload
                  editor={editor}
                  accept=".jpg,.jpeg,.png,.gif"
                  acceptErrMsg="支持文件格式：jpg、jpeg、png、gif格式"
                  multiple
                  beforeUpload={onImageBeforeUpload}
                  {...mediaUpload(editor, 'image', onImageStartUpload, onImageEndUpload)}
                  maxFileSize={maxFileSize}
                  customRequest={makeCustomRequest(onImageUpload)}
                >
                  上传本地图片
                </Upload>
              ),
              value: '2',
              onClick: () => {
              },
            },
          ]}
        >
          <Iconfont type="icon-image" />
        </DropdownList>
      </ToolbarItemButtonWrapper>
      <UploadNetworkImageModal
        onSubmit={data => {
          editor.chain().focus().setImage(data).run();
        }}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
};
export default ImageButton;
