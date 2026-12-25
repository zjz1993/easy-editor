import {createRef, StrictMode} from 'react';
import {act, cleanup, fireEvent, render, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import type {Editor as Tiptap} from '@tiptap/core';
import Editor, {type EditorRef} from '@textory/editor';
import {Provider, link, createPeer} from '../../../dev/editor-demo/src/utils/localPeers';
import * as Y from 'yjs';
import {CollabEditor, useCollaboration} from './react';
import {buildSeedUpdate} from './seed';
import {collabDocTitle, collabDocToText, collabDocToJSON} from './derive';
import type {CollabEditorProps} from './types';
import {mediaUpload} from '../../editor-toolbar/src/utils/mediaUpload';
import {Initializer, isBlank} from './seed';

const docs: Y.Doc[] = [];
afterEach(() => {
  cleanup();
  docs.splice(0).forEach((doc) => doc.destroy());
  vi.restoreAllMocks();
});

function peer(synced = true) {
  const {doc, provider} = createPeer(synced);
  docs.push(doc);
  return {
    doc,
    provider,
    awareness: provider.awareness,
    props: {doc, provider, autoFocus: false},
    body: doc.getXmlFragment('default'),
    title: doc.getText('textory:title'),
    initialized: () => doc.getMap('textory').get('initialized'),
  };
}

type Peer = ReturnType<typeof peer>;
function mount(p: Peer, initial: Partial<CollabEditorProps> = {}) {
  const ref = createRef<EditorRef>();
  const ready = vi.fn<(e: Tiptap) => void>();
  const props = {...p.props, ...initial, onEditorReady: ready, ref};
  const ui = render(<CollabEditor {...props} />);
  return {
    ...ui,
    ref,
    ready,
    editor: () => ready.mock.calls.at(-1)![0],
    update: (overrides: Partial<CollabEditorProps>) =>
      ui.rerender(<CollabEditor {...props} {...overrides} />),
    title: () => ui.container.querySelector('.textory-document-title textarea') as HTMLTextAreaElement,
    toolbar: () => ui.container.querySelector('.textory-toolbar'),
    caret: () => ui.container.querySelector('.textory-collab-caret'),
  };
}

it('syncs edits and titles, isolates undo, keeps offline edits and reconnects', async () => {
  const a = peer(),
    b = peer(),
    network = link(a, b);
  const onTitleChange = vi.fn(),
    onTitleInput = vi.fn();
  const A = mount(a, {seedContent: '<p>start</p>', titleProps: {onTitleChange, onTitleInput}}),
    B = mount(b);
  await waitFor(() => expect(B.editor().getText()).toBe('start'));
  expect(A.toolbar()).toBeTruthy();
  for (let n = 0; n < 3; n++)
    act(() => {
      A.editor().commands.undo();
    });
  expect(A.editor().getText()).toBe('start');
  act(() => {
    A.editor().commands.insertContent('a1');
  });
  expect(B.editor().getText()).toContain('a1');
  act(() => {
    B.editor().commands.insertContent('b1');
  });
  expect(A.editor().getText()).toContain('b1');
  act(() => {
    A.editor().commands.undo();
  });
  expect(B.editor().getText()).not.toContain('a1');
  expect(A.editor().getText()).toContain('b1');
  act(() => network.disconnect());
  expect(A.editor().isEditable).toBe(true);
  expect(A.title().disabled).toBe(false);
  expect(A.container.querySelector('[data-status=disconnected]')).toBeTruthy();
  act(() => {
    A.editor().commands.insertContent('left');
    B.editor().commands.insertContent('right');
  });
  fireEvent.change(A.title(), {target: {value: '甲'}});
  fireEvent.change(B.title(), {target: {value: '乙'}});
  expect(a.title.toString()).toBe('甲');
  act(() => network.connect());
  expect(A.editor().getJSON()).toEqual(B.editor().getJSON());
  for (const word of ['left', 'right']) expect(A.editor().getText()).toContain(word);
  expect(['甲乙', '乙甲']).toContain(A.title().value);
  expect(A.title().value).toBe(B.title().value);
  expect(onTitleInput).toHaveBeenCalledTimes(1);
  expect(onTitleChange).toHaveBeenLastCalledWith(B.title().value);
  expect(A.ref.current!.getData().title).toBe(B.title().value);
  fireEvent.change(A.title(), {target: {value: 'new'}});
  expect(B.title().value).toBe('new');
});

it.each([true, false])(
  'applies permissions on first sync, including media controls, wrapped=%s',
  async (wrapped) => {
    const a = peer(false),
      b = peer();
    link(a, b);
    const A = mount(a),
      B = mount(b);
    const editor = A.editor();
    act(() => {
      B.editor().commands.setFile({name: 'file', src: '/file'});
      B.editor().commands.setImage({src: '/image'});
      B.editor().commands.setVideo({src: '/video'});
    });
    await waitFor(() => expect(A.container.querySelector('.textory-file-card__download')).toBeTruthy());
    expect(editor.view.dom.contentEditable).toBe('false');
    expect(A.toolbar()).toBeNull();
    expect(A.title().disabled).toBe(true);
    act(() => a.provider.sync(true, wrapped));
    expect(editor.view.dom.contentEditable).toBe('true');
    expect(A.toolbar()).toBeTruthy();
    expect(A.title().disabled).toBe(false);
    expect(A.container.querySelector('.textory-file-card__remove')).toBeTruthy();
    const selected = new Set<string>();
    editor.state.doc.descendants((node, pos) => {
      if (!['file', 'video', 'image'].includes(node.type.name)) return;
      act(() => {
        editor.commands.setNodeSelection(pos);
      });
      expect(editor.state.selection.from).toBe(pos);
      expect(editor.state.selection.to).toBe(pos + node.nodeSize);
      selected.add(node.type.name);
    });
    expect(selected.size).toBe(3);
    A.update({titleProps: {canEditTitle: false}});
    expect(A.title().disabled).toBe(true);
    expect(editor.isEditable).toBe(true);
    A.update({editable: false});
    expect(A.editor()).toBe(editor);
    expect(A.container.querySelector('.textory-file-card__download')).toBeTruthy();
    expect(A.toolbar()).toBeNull();
    expect(A.container.querySelector('.textory-presence small')).toBeTruthy();
    A.update({presence: false});
    expect(A.container.querySelector('.textory-presence')).toBeNull();
    expect(A.editor()).toBe(editor);
  },
);

it('gates cursor publication and decoration on both ends of a real awareness link', async () => {
  const a = peer(),
    b = peer();
  link(a, b);
  const A = mount(a, {editable: false, user: {name: '<a>'}}),
    B = mount(b, {seedContent: '<p>body</p>', user: {name: 'Bob'}});
  await waitFor(() => expect(A.editor().getText()).toBe('body'));
  const local = () => a.awareness.getLocalState()!;
  const remote = () => b.awareness.getStates().get(a.doc.clientID)!;
  const color = local().user.color;
  expect(color).toMatch(/^#[\da-f]{6}$/i);
  expect(A.container.querySelectorAll('.textory-presence li')).toHaveLength(2);
  const observed: unknown[] = [];
  const record = () => {
    observed.push(remote()?.cursor, remote()?.lastSelection?.default);
  };
  b.awareness.on('change', record);
  const focus = (e: Tiptap) => {
    e.view.focus();
    e.view.dom.dispatchEvent(new FocusEvent('focusin'));
    e.commands.setTextSelection({from: 1, to: 3});
  };
  act(() => {
    focus(A.editor());
  });
  expect(local().cursor).toBeFalsy();
  expect(local().lastSelection?.default).toBeUndefined();
  act(() => {
    A.editor().view.dom.blur();
    focus(B.editor());
  });
  await waitFor(() => expect(a.awareness.getStates().get(b.doc.clientID)?.cursor).toBeTruthy());
  expect(observed.filter(Boolean)).toEqual([]);
  expect(A.caret()).toBeNull();
  expect(B.caret()).toBeNull();
  b.awareness.off('change', record);
  A.update({editable: true});
  expect(A.caret()?.textContent).toContain('Bob');
  expect(local().cursor).toBeFalsy();
  act(() => {
    focus(A.editor());
  });
  await waitFor(() => expect(B.caret()?.textContent).toContain('<a>'));
  expect(B.caret()?.querySelector('a')).toBeNull();
  expect(remote().lastSelection.default).toBeTruthy();
  act(() =>
    a.awareness.setLocalState({...local(), custom: 1, lastSelection: {...local().lastSelection, other: 42}}),
  );
  A.update({editable: false});
  expect(remote()).toMatchObject({custom: 1, editable: false, lastSelection: {other: 42}, user: {color}});
  expect(remote().cursor).toBeFalsy();
  expect(remote().lastSelection.default).toBeUndefined();
  act(() => {
    A.editor().view.dom.blur();
  });
  await waitFor(() => expect(B.caret()).toBeNull());
  expect(remote().lastSelection.default).toBeUndefined();
  expect(A.caret()).toBeNull();
});

it('keeps shared media when feature switches differ and ignores late upload callbacks', async () => {
  const a = peer(),
    b = peer();
  link(a, b);
  const A = mount(a),
    B = mount(b, {features: {fileUpload: false, videoUpload: false}});
  const upload = mediaUpload(A.editor(), 'image'),
    file = new File(['a'], 'a.png');
  act(() => upload.onStart(file));
  expect(B.editor().getHTML()).not.toContain('blob:');
  expect(JSON.stringify(B.editor().getJSON())).toContain('uploadKey');
  act(() => {
    B.editor().commands.clearContent();
  });
  act(() => upload.onSuccess({data: '/late'}, file));
  expect(A.editor().getHTML()).not.toContain('/late');
  act(() => {
    A.editor().commands.setVideo({src: '/video'});
    A.editor().commands.setFile({src: '/file', name: 'f'});
  });
  expect(B.editor().getJSON()).toEqual(A.editor().getJSON());
  expect(B.editor().getHTML()).toContain('/video');
  expect(B.editor().getHTML()).toContain('/file');
});

it('ships body, title, generated and existing ids and marker in a single update', async () => {
  const a = peer();
  const blank = new Y.XmlElement('paragraph');
  blank.setAttribute('id', 'empty');
  a.body.insert(0, [blank]);
  const updates: Uint8Array[] = [];
  a.doc.on('update', (u) => updates.push(u));
  const seedContent = {
    type: 'doc',
    content: [
      {type: 'paragraph', attrs: {id: 'fixed'}, content: [{type: 'text', text: 'one'}]},
      {type: 'paragraph', content: [{type: 'text', text: 'two'}]},
    ],
  };
  const A = mount(a, {seedContent, seedTitle: 'title'});
  await waitFor(() => expect(a.initialized()).toBe(true));
  expect(updates).toHaveLength(1);
  expect(a.body.length).toBe(2);
  const json = collabDocToJSON(a.doc);
  expect(json.content![0].attrs!.id).toBe('fixed');
  expect(json.content![1].attrs!.id).toBeTruthy();
  expect(collabDocToText(a.doc)).toBe(A.editor().getText());
  expect(A.editor().schema.nodeFromJSON(json).toJSON()).toEqual(A.editor().getJSON());
  const b = peer();
  const update = buildSeedUpdate({content: seedContent, title: 'title'}, A.editor().schema, {field: 'body'});
  Y.applyUpdate(b.doc, update);
  expect(b.initialized()).toBe(true);
  expect(collabDocTitle(b.doc)).toBe('title');
  expect(collabDocToText(b.doc, 'body')).toBe(A.editor().getText());
  expect(collabDocToJSON(b.doc, 'body').content![1].attrs!.id).toBeTruthy();
  expect(() => buildSeedUpdate({content: '<p></p>'}, A.editor().schema)).toThrow();
  expect(() => buildSeedUpdate({content: {type: 'invalid'}}, A.editor().schema)).toThrow();
  expect(() =>
    buildSeedUpdate({content: seedContent}, A.editor().schema, {
      generateId() {
        throw Error('id');
      },
    }),
  ).toThrow();
});

it.each(['invalid', 'transform', 'id'])(
  'does not mutate target on %s failure, reports once, then retries',
  async (mode) => {
    const a = peer(false),
      updates = vi.fn(),
      onSeedError = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    a.doc.on('update', updates);
    const seedContent =
      mode === 'invalid'
        ? {type: 'missing'}
        : {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: 'x'}]}]};
    const A = mount(a, {
      seedContent,
      seedTitle: 'title',
      onSeedError,
      transformContent:
        mode === 'transform'
          ? () => {
              throw Error('transform');
            }
          : undefined,
    });
    const unique = A.editor().extensionManager.extensions.find((e) => e.name === 'uniqueID')!;
    const options = unique.options;
    if (mode === 'id')
      Object.defineProperty(unique, 'options', {
        configurable: true,
        value: {
          ...options,
          generateID() {
            throw Error('id');
          },
        },
      });
    act(() => a.provider.sync(true));
    await waitFor(() => expect(onSeedError).toHaveBeenCalledOnce());
    await act(async () => {
      a.awareness.setLocalStateField('ping', 1);
      a.provider.sync(true);
    });
    expect(onSeedError).toHaveBeenCalledOnce();
    expect(a.awareness.getLocalState()?.seed).toBe(false);
    expect(updates).not.toHaveBeenCalled();
    expect(a.initialized()).toBeUndefined();
    if (mode === 'id') Reflect.deleteProperty(unique, 'options');
    A.update({seedContent: '<p>fixed</p>'});
    await waitFor(() => expect(collabDocToText(a.doc)).toBe('fixed'));
    expect(updates).toHaveBeenCalledOnce();
  },
);

it('protects existing structures and formatted paragraphs, only adding a marker', async () => {
  const a = peer();
  const A = mount(a, {editable: false, seedContent: '<p>seed</p>'});
  for (const kind of [
    'image',
    'file',
    'video',
    'horizontalRule',
    'table',
    'heading',
    'unknown',
    'paragraph',
  ]) {
    const b = peer(),
      node = new Y.XmlElement(kind);
    if (kind === 'paragraph') node.setAttribute('textAlign', 'right');
    b.body.insert(0, [node]);
    expect(isBlank(b.doc, A.editor().schema, 'default')).toBe(false);
    const before = collabDocToJSON(b.doc);
    const init = new Initializer(() => ({...b.props, seedTitle: 'new'}), A.editor);
    init.setSeed();
    await Promise.resolve();
    expect(b.initialized()).toBe(true);
    expect(collabDocToJSON(b.doc)).toEqual(before);
    expect(b.title.length).toBe(0);
  }
  expect(a.initialized()).toBeUndefined();
  act(() => a.title.insert(0, 'existing'));
  expect(a.initialized()).toBeUndefined();
  A.update({editable: true});
  await waitFor(() => expect(a.initialized()).toBe(true));
  expect(a.body.length).toBe(0);
  expect(a.title.toString()).toBe('existing');
});

it('initializes only once, including after clearing and remounting', async () => {
  const a = peer();
  const A = mount(a, {seedTitle: 'only'});
  await waitFor(() => expect(A.title().value).toBe('only'));
  expect(a.body.length).toBe(0);
  fireEvent.change(A.title(), {target: {value: ''}});
  A.unmount();
  const next = mount(a, {seedTitle: 'never'});
  await act(async () => {});
  expect(next.title().value).toBe('');
  expect(a.initialized()).toBe(true);
});

it.each(['both', 'failure', 'leave', 'revoke', 'none'])('elects visible candidates: %s', async (mode) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const [a, b] = [peer(), peer()].sort((a, b) => a.doc.clientID - b.doc.clientID);
  link(a, b);
  const updates = vi.fn();
  b.doc.on('update', updates);
  if (mode === 'leave' || mode === 'revoke') a.awareness.setLocalState({editable: true, seed: true});
  const B = mount(b, {seedTitle: 'larger'});
  if (mode === 'leave' || mode === 'revoke') {
    await act(async () => {});
    expect(b.initialized()).toBeUndefined();
    act(() => a.awareness.setLocalState(mode === 'leave' ? null : {editable: false, seed: false}));
  } else {
    mount(
      a,
      mode === 'none' ? {} : mode === 'failure' ? {seedContent: {type: 'missing'}} : {seedTitle: 'smaller'},
    );
  }
  await waitFor(() => expect(B.title().value).toBe(mode === 'both' ? 'smaller' : 'larger'));
  expect(updates).toHaveBeenCalledOnce();
  expect(b.initialized()).toBe(true);
});

it('switches document, field and provider and removes stale subscriptions', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const a = peer(),
    b = peer();
  const A = mount(a);
  act(() => {
    A.editor().commands.insertContent('A');
  });
  await waitFor(() => expect(a.initialized()).toBe(true));
  A.update(b.props);
  act(() => {
    A.editor().commands.insertContent('B');
  });
  expect(collabDocToText(a.doc)).toBe('A');
  expect(collabDocToText(b.doc)).toBe('B');
  expect(a.provider.listeners.synced.size).toBe(0);
  expect(a.awareness.getLocalState()).toBeNull();
  A.update({...b.props, field: 'other'});
  act(() => {
    A.editor().commands.insertContent('C');
  });
  expect(collabDocToText(b.doc)).toBe('B');
  expect(collabDocToText(b.doc, 'other')).toBe('C');
  const provider = new Provider(b.doc, false);
  A.update({doc: b.doc, field: 'other', provider});
  expect(A.editor().isEditable).toBe(false);
  expect(A.ready).toHaveBeenCalledTimes(4);
  expect(warn).toHaveBeenCalled();
  expect(b.doc.isDestroyed).toBe(false);
});

it('binds the hook by key and warns about mismatched awareness', () => {
  const a = peer(),
    b = peer();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const ready = vi.fn<(e: Tiptap) => void>();
  function Host({p}: {p: Peer}) {
    const state = useCollaboration(p.props);
    return (
      <Editor
        key={state.editorKey}
        extensions={state.extensions}
        editable={state.canEdit}
        autoFocus={false}
        title={state.title}
        titleProps={{onTitleInput: state.applyTitleInput}}
        onEditorReady={ready}
      />
    );
  }
  const ui = render(<Host p={a} />);
  ui.rerender(<Host p={b} />);
  act(() => {
    ready.mock.calls.at(-1)![0].commands.insertContent('new');
  });
  expect(collabDocToText(b.doc)).toBe('new');
  expect(collabDocToText(a.doc)).toBe('');
  expect(warn).toHaveBeenCalled();
  ui.unmount();
  mount(a, {provider: b.provider});
  expect(warn.mock.calls.flat().join(' ')).toContain('awareness.doc');
});

it('survives StrictMode, rejects readonly undo and cleans up on unmount', async () => {
  const a = peer();
  const ready = vi.fn<(e: Tiptap) => void>();
  const host = (editable: boolean) => (
    <StrictMode>
      <CollabEditor {...a.props} editable={editable} onEditorReady={ready} seedContent="<p>seed</p>" />
    </StrictMode>
  );
  const ui = render(host(true));
  await waitFor(() => expect(collabDocToText(a.doc)).toBe('seed'));
  const editor = ready.mock.calls.at(-1)![0];
  act(() => {
    editor.commands.insertContent('edit');
  });
  ui.rerender(host(false));
  act(() => {
    editor.commands.undo();
  });
  expect(collabDocToText(a.doc)).toContain('edit');
  ui.unmount();
  expect(a.provider.listeners.synced.size).toBe(0);
  expect(a.awareness.getLocalState()).toBeNull();
});

it('prefers remote edits that arrive between a failed seed and a retry', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const a = peer();
  const onSeedError = vi.fn();
  const A = mount(a, {seedContent: {type: 'invalid'}, onSeedError});
  await waitFor(() => expect(onSeedError).toHaveBeenCalledOnce());
  const old = new Y.XmlElement('paragraph');
  old.insert(0, [new Y.XmlText('old')]);
  act(() => a.body.insert(0, [old]));
  A.update({seedContent: '<p>new</p>'});
  await waitFor(() => expect(a.initialized()).toBe(true));
  expect(A.editor().getText()).toBe('old');
});

it('warns when a hook owner omits the editor key', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const a = peer(),
    b = peer();
  function MissingKey({p}: {p: Peer}) {
    const state = useCollaboration(p.props);
    return <Editor extensions={state.extensions} autoFocus={false} />;
  }
  const ui = render(<MissingKey p={a} />);
  ui.rerender(<MissingKey p={b} />);
  expect(warn.mock.calls.flat().join(' ')).toContain('editorKey');
});
