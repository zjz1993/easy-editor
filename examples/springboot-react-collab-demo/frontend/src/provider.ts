import type {CollabProvider} from '@textory/editor-collab';
import {collabDocTitle} from '@textory/editor-collab/derive';
import {Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates} from 'y-protocols/awareness';
import * as Y from 'yjs';

type Listener = (payload: unknown) => void;
type Frame =
  | {type: 'update'; id: string; data: string}
  | {type: 'ack'; id: string}
  | {type: 'presence'; client: number; data: string}
  | {type: 'left'; id: number}
  | {type: 'ready' | 'presence-request'};

function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function decode(value: string) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

// The Java server persists opaque updates. Only Yjs needs to understand their contents.
export class SpringProvider implements CollabProvider {
  readonly doc = new Y.Doc();
  readonly awareness = new Awareness(this.doc);
  synced = false;
  private listeners = {synced: new Set<Listener>(), status: new Set<Listener>()};
  private pending = new Map<string, string>();
  private socket?: WebSocket;
  private retry?: number;
  private version?: string;
  private lastTitle?: string;
  private stopped = false;

  constructor(private id: string, private notify: (key: string) => void) {
    this.doc.on('update', (bytes: Uint8Array, origin: unknown) => {
      if (origin === this) return;
      const id = crypto.randomUUID();
      const frame = JSON.stringify({type: 'update', id, data: encode(bytes)});
      if (frame.length > 2 * 1024 * 1024) {
        this.stop('shared.tooLarge');
        return;
      }
      this.pending.set(id, frame);
      if (this.synced) this.socket?.send(frame);
      else if (!this.stopped) this.notify('shared.pending');
    });
    this.awareness.on('update', (_: unknown, origin: unknown) => {
      if (origin === 'local') this.presence();
    });
    window.addEventListener('offline', this.disconnect);
    window.addEventListener('online', this.resume);
    window.addEventListener('beforeunload', this.warnIfPending);
    this.connect();
  }

  private disconnect = () => this.socket?.close();

  private resume = () => {
    if (this.stopped || this.socket?.readyState !== WebSocket.CLOSED) return;
    window.clearTimeout(this.retry);
    this.connect();
  };

  private warnIfPending = (event: BeforeUnloadEvent) => {
    if (this.pending.size) event.preventDefault();
  };

  on(event: 'synced' | 'status', callback: Listener) {
    this.listeners[event].add(callback);
  }

  off(event: 'synced' | 'status', callback: Listener) {
    this.listeners[event].delete(callback);
  }

  private connect() {
    const url = new URL('/ws/documents/' + this.id, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    this.lastTitle = undefined;
    socket.onmessage = event => this.receive(JSON.parse(event.data));
    socket.onclose = async event => {
      this.synced = false;
      this.listeners.synced.forEach(fn => fn(false));
      this.listeners.status.forEach(fn => fn({status: 'disconnected'}));
      const others = [...this.awareness.getStates().keys()].filter(id => id !== this.doc.clientID);
      removeAwarenessStates(this.awareness, others, this);
      if (this.stopped) return;
      if (event.code === 1008) return this.stop('shared.expired');
      if (this.pending.size) this.notify('shared.pending');
      if (!navigator.onLine) return;
      // Browsers hide the HTTP status of a failed WebSocket handshake.
      const response = await fetch('/api/documents/' + this.id).catch(() => undefined);
      if (this.stopped || this.socket !== socket) return;
      if (response?.status === 401) return this.stop('shared.expired');
      if (response?.status === 404) return this.stop('shared.missing');
      this.retry = window.setTimeout(() => this.connect(), 1200);
    };
  }

  private receive(frame: Frame) {
    switch (frame.type) {
      case 'ready':
        this.synced = true;
        for (const value of this.pending.values()) this.socket?.send(value);
        this.listeners.synced.forEach(fn => fn(true));
        // Advance the awareness clock after peers have removed this client.
        this.awareness.setLocalState(this.awareness.getLocalState());
        break;
      case 'update':
        Y.applyUpdate(this.doc, decode(frame.data), this);
        this.version = frame.id;
        break;
      case 'ack':
        this.pending.delete(frame.id);
        this.version = frame.id;
        break;
      case 'presence-request':
        return this.presence();
      case 'presence':
        return applyAwarenessUpdate(this.awareness, decode(frame.data), this);
      case 'left':
        return removeAwarenessStates(this.awareness, [frame.id], this);
    }
    if (!this.synced || this.pending.size) return;
    this.notify('');
    const title = collabDocTitle(this.doc).slice(0, 256);
    if (this.version && title !== this.lastTitle) {
      this.socket?.send(JSON.stringify({type: 'preview', id: this.version, title}));
      this.lastTitle = title;
    }
  }

  private presence() {
    if (!this.synced) return;
    const client = this.doc.clientID;
    const data = encodeAwarenessUpdate(this.awareness, [client]);
    this.socket?.send(JSON.stringify({type: 'presence', client, data: encode(data)}));
  }

  private stop(key: string) {
    this.stopped = true;
    this.notify(key);
    this.socket?.close();
  }

  destroy() {
    this.stopped = true;
    window.removeEventListener('offline', this.disconnect);
    window.removeEventListener('online', this.resume);
    window.removeEventListener('beforeunload', this.warnIfPending);
    window.clearTimeout(this.retry);
    if (this.socket) {
      this.socket.onmessage = this.socket.onclose = null;
      this.socket.close();
    }
    this.doc.destroy();
  }
}
