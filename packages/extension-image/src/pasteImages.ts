import type {Editor} from '@tiptap/core';
import {Fragment, type Node, Slice} from '@tiptap/pm/model';
import type {IImageProps, RcFile} from '@textory/context';
import {IntlComponent, message} from '@textory/editor-common';
import {isImageExt} from '@textory/editor-utils';
import {removeUploadProgress, startUpload, updateUploadProgress, uploadPluginKey} from '@textory/extension-upload';

type Options = Partial<IImageProps>;
const marker = '\uFFFC';

function imageSource(file: RcFile, upload: Options['onImageUpload'], progress: (n: number) => void) {
  return new Promise<string>((resolve, reject) => {
    if (!upload) {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reader.onabort = () => reject(reader.error);
      reader.readAsDataURL(file);
      return;
    }
    const result = upload({
      file,
      onProgress: event => progress(event.percent ?? 0),
      onSuccess: body => resolve(typeof body === 'string' ? body : body?.data?.url ?? body?.data),
      onError: reject,
    });
    if (typeof result === 'string' || result) resolve(result);
  });
}

async function finishImage(editor: Editor, options: Options, file: RcFile) {
  const key = file.uid;
  let active = true;
  const progress = (n: number) => {
    if (active && !editor.isDestroyed && uploadPluginKey.getState(editor.state)?.progressMap[key] !== undefined) updateUploadProgress(editor, key, n);
  };
  let src: string | undefined;
  try {
    options.onImageStartUpload?.();
    startUpload(editor, key, file);
    const url = await imageSource(file, options.onImageUpload, progress);
    if (typeof url === 'string' && url) src = url;
  } catch {
    // Keep the editor's standard error node in place on upload/read failure.
  } finally {
    active = false;
  }
  if (editor.isDestroyed) return;
  if (editor.isEditable) {
    editor.chain().setMeta('addToHistory', false)
      .updateImageByUploadKey(key, src ? {src, isError: false} : {isError: true}).run();
  }
  removeUploadProgress(editor, key);
  options.onImageEndUpload?.();
}

function insertImages(editor: Editor, options: Options, files: RcFile[], text: string, wecom: boolean) {
  const {schema, tr} = editor.state;
  const accepted = files.map(file => {
    if (options.onImageBeforeUpload && !options.onImageBeforeUpload(file, files)) return false;
    if (options.maxFileSize && file.size > options.maxFileSize * 1024) {
      message.error(IntlComponent.get('clipboard.file.size.exceed', {maxSize: options.maxFileSize}));
      return false;
    }
    return true;
  });
  if (!text && !accepted.some(Boolean)) return;

  const lines = text.split(/\r\n?|\n/);
  // Some WeCom copies leave only an empty line where each screenshot was.
  const inferLines = wecom && !text.includes(marker) &&
    lines.filter(line => line === '').length === files.length;
  let index = 0;
  const paragraphs = lines.map((line, i) => {
    const nodes: Node[] = [];
    const appendImage = () => {
      const slot = index++;
      if (accepted[slot]) nodes.push(schema.nodes.image.create({uploadKey: files[slot].uid}));
    };
    const parts = (inferLines && !line ? marker : line).split(marker);
    parts.forEach((part, j) => {
      if (j) appendImage();
      if (part) nodes.push(schema.text(part));
    });
    // With no position information, preserve all text and append remaining files.
    if (i === lines.length - 1) {
      while (index < files.length) appendImage();
    }
    return schema.nodes.paragraph.create(null, nodes);
  });
  const slice = new Slice(Fragment.fromArray(paragraphs), 1, 1);
  tr.replaceSelection(slice).setMeta('paste', true).setMeta('uiEvent', 'paste');
  if (!tr.docChanged) return;
  editor.view.dispatch(tr.scrollIntoView());
  files.forEach((file, i) => {
    if (accepted[i]) void finishImage(editor, options, file);
  });
}

export function pasteImages(editor: Editor, options: Options, event: ClipboardEvent) {
  const data = event.clipboardData;
  if (!data || event.defaultPrevented || !editor.isEditable || !data.files.length ||
    data.types.includes('text/rtf') || data.getData('text/html')) return false;

  const {doc, selection} = editor.state;
  if (selection.$from.parent.type.spec.code) return false;
  const images = Array.from(data.files);
  if (!images.every(file => file.type.startsWith('image/') && isImageExt(file.type.slice(6)))) return false;
  const files = images.map(file => Object.assign(new File([file], file.name, {type: file.type}), {
    uid: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
  }));
  event.preventDefault();
  const text = data.getData('text/plain');
  const wecom = files.every(file => file.name.startsWith('企业微信截图_'));
  if (wecom && event.isTrusted && !text && data.types.length === 1 && data.types[0] === 'Files' &&
    navigator.clipboard?.readText) {
    // Chrome exposes only Files in the paste event for WeCom file URLs on macOS.
    void navigator.clipboard.readText().catch(() => '').then(value => {
      if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc ||
        !editor.state.selection.eq(selection)) return;
      insertImages(editor, options, files, value, true);
    });
  } else {
    insertImages(editor, options, files, text, wecom);
  }
  return true;
}
