import {createRoot} from 'react-dom/client';
import type {Editor} from '@tiptap/react';
import {CollabEditor, type UseCollaborationOptions} from '@textory/editor-collab';
import * as Y from 'yjs';
import {applyUploadAdapters} from './adapter';
import type {TextoryInstance, TextoryOptions} from './types';

export {Textory} from './index';

export type CollabOptions = Omit<TextoryOptions, 'content' | 'title'> &
  UseCollaborationOptions & {presence?: boolean};

type MutableOptions = Omit<CollabOptions, 'doc' | 'field' | 'provider'>;
export type CollabInstance = Omit<TextoryInstance<MutableOptions>, 'setHTML' | 'setJSON' | 'clear'>;

export interface TextoryCollabAPI {
  readonly Y: typeof Y;
  /** The caller owns the document and provider. Invalid bindings are rejected before mounting. */
  create(element: HTMLElement, options: CollabOptions): CollabInstance | undefined;
}

declare global {
  interface Window {
    TextoryCollab?: TextoryCollabAPI;
  }
}

function create(element: HTMLElement, initial: CollabOptions): CollabInstance | undefined {
  const {doc, field, provider} = initial ?? {};
  if (!(doc instanceof Y.Doc)) {
    console.warn('[TextoryCollab] Expected doc from TextoryCollab.Y.Doc');
    return;
  }
  if (!provider?.awareness || typeof provider.on !== 'function' || typeof provider.off !== 'function') {
    console.warn('[TextoryCollab] Missing provider or provider.awareness');
    return;
  }
  if (provider.awareness.doc !== doc) {
    console.warn('[TextoryCollab] provider.awareness.doc must match doc');
    return;
  }

  const methods = ['getStates', 'getLocalState', 'setLocalState', 'setLocalStateField', 'on', 'off'] as const;
  if (typeof provider.synced !== 'boolean' || methods.some(key => typeof provider.awareness[key] !== 'function')) {
    console.warn('[TextoryCollab] Invalid provider.synced or provider.awareness');
    return;
  }

  const root = createRoot(element);
  let options = {...initial};
  let editor: Editor | null = null;
  let destroyed = false;
  const pending: Array<'focus' | 'blur'> = [];
  const invoke = (fn?: () => void) => {
    try {
      fn?.();
    } catch (error) {
      options.onError?.(error as Error);
    }
  };
  const active = () => {
    if (destroyed) console.warn('[TextoryCollab] instance destroyed');
    return !destroyed;
  };
  const command = (name: 'focus' | 'blur') => {
    if (!active()) return;
    if (!editor) pending.push(name);
    else invoke(() => editor?.commands[name]());
  };
  const focus = () => invoke(options.onFocus);
  const blur = () => invoke(options.onBlur);
  const ready = (instance: Editor) => {
    if (destroyed || editor === instance) return;
    editor = instance;
    editor.on('focus', focus);
    editor.on('blur', blur);
    pending.splice(0).forEach(command);
    invoke(options.onCreate);
  };
  // Explicit props keep whole-document replacement and custom extensions out of the JS API too.
  function render() {
    root.render(
      <CollabEditor
        doc={doc}
        field={field}
        provider={provider}
        user={options.user}
        editable={options.editable}
        presence={options.presence}
        seedTitle={options.seedTitle}
        seedContent={options.seedContent}
        onSeedError={options.onSeedError}
        transformContent={options.transformContent}
        placeholder={options.placeholder}
        autoFocus={options.autoFocus}
        features={options.features}
        className={options.className}
        style={options.style}
        titleProps={options.titleProps}
        exportProps={options.exportProps}
        {...applyUploadAdapters(options)}
        onEditorReady={ready}
        onChange={options.onChange ? ({html}) => invoke(() => options.onChange?.(html)) : undefined}
      />,
    );
  }
  render();
  return {
    get editor() {
      return editor;
    },
    getHTML: () => (active() && editor ? editor.getHTML() : ''),
    getJSON: () => (active() && editor ? editor.getJSON() : {}),
    focus: () => command('focus'),
    blur: () => command('blur'),
    setOptions(partial) {
      if (!active()) return;
      if (['doc', 'provider', 'field'].some(key => Object.prototype.hasOwnProperty.call(partial, key))) {
        console.warn('[TextoryCollab] Recreate the instance to change doc, provider or field');
        return;
      }
      options = {...options, ...partial};
      render();
    },
    destroy() {
      if (!active()) return;
      destroyed = true;
      pending.length = 0;
      editor?.off('focus', focus);
      editor?.off('blur', blur);
      editor = null;
      root.unmount();
    },
  };
}

export const TextoryCollab: TextoryCollabAPI = {Y, create};
