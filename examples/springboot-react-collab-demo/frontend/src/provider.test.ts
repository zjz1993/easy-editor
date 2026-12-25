import {afterEach, expect, it, vi} from 'vitest';
import * as Y from 'yjs';
import {SpringProvider} from './provider';
import {errorKey} from './api';

class Socket {
  static current: Socket;
  sent: string[] = [];
  onmessage?: (event: {data: string}) => void;
  onclose?: (event: {code: number}) => void;
  constructor() { Socket.current = this; }
  send(value: string) { this.sent.push(value); }
  receive(frame: object) { this.onmessage?.({data: JSON.stringify(frame)}); }
  close() { this.onclose?.({code: 1006}); }
  updates() { return this.sent.map(value => JSON.parse(value)).filter(frame => frame.type === 'update'); }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('replays remote changes without echo and retries only unacknowledged updates', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('location', new URL('http://localhost/'));
  vi.stubGlobal('window', Object.assign(new EventTarget(), {clearTimeout, setTimeout}));
  vi.stubGlobal('navigator', {onLine: true});
  vi.stubGlobal('fetch', async () => ({status: 200}));
  const provider = new SpringProvider('test', vi.fn());
  const peer = new Y.Doc();
  try {
    const first = Socket.current;
    peer.getText('title').insert(0, 'original');
    first.receive({type: 'update', id: 'initial', data: btoa(String.fromCharCode(...Y.encodeStateAsUpdate(peer)))});
    expect(provider.synced).toBe(false);
    expect(provider.doc.getText('title').toString()).toBe('original');
    first.receive({type: 'ready'});
    expect(first.updates()).toHaveLength(0);
    provider.doc.getText('title').insert(0, 'acknowledged');
    first.receive({type: 'ack', id: first.updates()[0].id});
    provider.doc.getText('title').insert(0, 'unconfirmed');
    first.close();
    provider.doc.getText('title').insert(0, 'offline');
    await vi.advanceTimersByTimeAsync(1500);
    const second = Socket.current;
    expect(second.updates()).toHaveLength(0);
    second.receive({type: 'ready'});
    expect(second.updates()).toHaveLength(2);
    expect(second.updates()[0]).toEqual(first.updates()[1]);
    expect(provider.synced).toBe(true);
  } finally {
    provider.destroy();
    peer.destroy();
  }
});

it('distinguishes credentials, expired sessions and duplicate users', () => {
  expect(errorKey(new Error('401'), true)).toBe('shared.denied');
  expect(errorKey(new Error('401'))).toBe('shared.expired');
  expect(errorKey(new Error('409'))).toBe('shared.duplicate');
});
