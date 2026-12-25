import {Iconfont, IntlComponent} from '@textory/editor-common';

const ImageErrorView = ({onRemove, loadFailed}: {onRemove?: () => void; loadFailed?: boolean}) => {
  return (
    <div className="textory-image-upload-error">
      <div className="inner-wrapper">
        <Iconfont type="image" style={{ marginRight: 5 }} />
        <span>{IntlComponent.get(loadFailed ? 'image.load.failed' : 'image.upload.failed')}</span>
      </div>
      {onRemove && <Iconfont type="close" className="close-icon" onClick={onRemove} />}
    </div>
  );
};
export default ImageErrorView;
