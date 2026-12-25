import {Iconfont, IntlComponent, Upload} from '@textory/editor-common';
import {type FC, useContext} from 'react';
import type {TToolbarWrapperProps} from 'src/types/index.ts';
import ToolbarContext from '../../context/toolbarContext.ts';
import {mediaUpload} from '../../utils/mediaUpload';
import ToolbarItemButtonWrapper from '../ToolbarItemButtonWrapper';
import {makeCustomRequest} from '../../utils/makeCustomRequest.ts';

/**
 * Toolbar entry for file-attachment upload.
 *
 * Parallel to `ImageButton`, but simplified:
 * - Single button (no dropdown) — there's no "network file" equivalent
 *   of `UploadNetworkImageModal`.
 * - `uploaderKey="fileUploader"` binds to the ref that the paste/drop
 *   plugin dispatches non-image files to.
 *
 * The actual file-node insertion lives in `setFile`, supplied by
 * `@textory/extension-file`. If `features.fileUpload=false`, the
 * extension isn't registered and this button isn't rendered either
 * (root.tsx passes `fileProps=undefined` to the toolbar, and we early
 * return below).
 */
const FileButton: FC<TToolbarWrapperProps> = props => {
  const { disabled, intlStr, style, editor } = props;
  const { fileProps } = useContext(ToolbarContext);

  if (!fileProps) return null;
  const {
    onFileUpload,
    onFileBeforeUpload,
    maxFileSize,
    accept,
    onFileStartUpload,
    onFileEndUpload,
  } = fileProps;

  return (
    <ToolbarItemButtonWrapper
      intlStr={intlStr}
      className="textory-toolbar__item__btn"
      style={style}
      disabled={disabled}
    >
      <Upload
        editor={editor}
        uploaderKey="fileUploader"
        accept={accept ?? '*'}
        acceptErrMsg={IntlComponent.get('file.upload.unsupported.format')}
        multiple
        beforeUpload={onFileBeforeUpload}
        {...mediaUpload(editor, 'file', onFileStartUpload, onFileEndUpload)}
        maxFileSize={maxFileSize}
        customRequest={makeCustomRequest(onFileUpload)}
      >
        <Iconfont type="file" />
      </Upload>
    </ToolbarItemButtonWrapper>
  );
};
export default FileButton;
