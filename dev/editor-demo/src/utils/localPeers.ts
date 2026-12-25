import type {CollabProvider} from '@textory/editor-collab';
import {Awareness, encodeAwarenessUpdate, applyAwarenessUpdate} from 'y-protocols/awareness';
import * as Y from 'yjs';

// Deterministic in-memory transport shared by the demo and integration tests.
export class Provider implements CollabProvider {
  listeners = {synced: new Set<(p: unknown) => void>(), status: new Set<(p: unknown) => void>()};
  awareness: Awareness;
  constructor(doc: Y.Doc, public synced = true) {
    this.awareness = new Awareness(doc);
  }
  on(name: keyof Provider['listeners'], fn: (p: unknown) => void) {
    this.listeners[name].add(fn);
  }
  off(name: keyof Provider['listeners'], fn: (p: unknown) => void) {
    this.listeners[name].delete(fn);
  }
  sync(synced: boolean, wrapped = false) {
    this.synced = synced;
    this.listeners.synced.forEach((fn) => fn(wrapped ? {state: synced} : synced));
  }
  status(status: string) {
    this.listeners.status.forEach((fn) => fn({status}));
  }
}

export function createPeer(synced = true) {
  const doc = new Y.Doc();
  const provider = new Provider(doc, synced);
  return {doc, provider, awareness: provider.awareness};
}

type Peer = ReturnType<typeof createPeer>;
export function link(a: Peer, b: Peer) {
  const queue: (() => void)[] = [];
  let online = true;
  for (const [source, target] of [
    [a, b],
    [b, a],
  ]) {
    source.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      const send = () => Y.applyUpdate(target.doc, update, 'remote');
      if (online) send();
      else queue.push(send);
    });
    source.awareness.on('update', (_: unknown, origin: unknown) => {
      if (origin !== 'remote' && online)
        applyAwarenessUpdate(
          target.awareness,
          encodeAwarenessUpdate(source.awareness, [source.doc.clientID]),
          'remote',
        );
    });
  }
  return {
    disconnect() {
      online = false;
      for (const x of [a, b]) {
        x.provider.sync(false);
        x.provider.status('disconnected');
      }
    },
    connect() {
      online = true;
      while (queue.length) queue.shift()!();
      for (const x of [a, b]) {
        x.provider.status('connecting');
        x.provider.sync(true);
      }
    },
  };
}
