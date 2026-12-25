import {act, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {createPeer} from '../../../dev/editor-demo/src/utils/localPeers';
import {TextoryCollab, type CollabInstance} from './collab';

const host = document.createElement('div');
let peer: ReturnType<typeof createPeer>;
let instance: CollabInstance;

afterEach(() => {
  if (instance?.editor) act(() => instance.destroy());
  peer.doc.destroy();
  vi.restoreAllMocks();
});

it('applies options before mount, gates writes until sync and preserves session identity', async () => {
  peer = createPeer(false);
  const onCreate = vi.fn();
  const onChange = vi.fn();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  act(() => {
    instance = TextoryCollab.create(host, {...peer, onCreate, onChange, autoFocus: false})!;
    instance.setOptions({seedContent: '<p>before</p>', presence: false});
    instance.blur();
  });
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  expect(host.querySelector('.textory-presence')).toBeNull();
  const editor = instance.editor!;
  expect(editor.isEditable).toBe(false);
  act(() => peer.provider.sync(true));
  await waitFor(() => expect(instance.getHTML()).toContain('before'));
  act(() => instance.setOptions({field: 'other'} as never));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Recreate'));
  act(() => instance.setOptions({editable: false}));
  expect(instance.editor).toBe(editor);
  expect(editor.isEditable).toBe(false);
  expect(onCreate).toHaveBeenCalledTimes(1);
  act(() => instance.destroy());
  expect(onChange).toHaveBeenCalledWith(expect.stringContaining('before'));
  expect(instance.editor).toBeNull();
  expect(peer.provider.listeners.synced.size).toBe(0);
  expect(peer.doc.isDestroyed).toBe(false);
  expect(instance.getHTML()).toBe('');
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('destroyed'));
});

it('rejects partial provider objects before mounting', () => {
  peer = createPeer();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const invalid = {on() {}, off() {}, awareness: {doc: peer.doc}};
  expect(TextoryCollab.create(host, {doc: peer.doc, provider: invalid as never})).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('provider.awareness'));
  expect(host.childElementCount).toBe(0);
});

it('discards queued commands when destroyed before React commits', () => {
  peer = createPeer();
  const onCreate = vi.fn();
  act(() => {
    instance = TextoryCollab.create(host, {...peer, onCreate})!;
    instance.focus();
    instance.destroy();
  });
  expect(onCreate).not.toHaveBeenCalled();
  expect(host.childElementCount).toBe(0);
  expect(peer.doc.isDestroyed).toBe(false);
});
