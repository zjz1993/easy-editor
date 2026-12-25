import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as Y from 'yjs';
import {createServer} from './server.mjs';

async function start(t) {
  const directory = await mkdtemp(join(tmpdir(), 'textory-test-'));
  let server;
  t.after(async () => {
    await server?.destroy();
    await rm(directory, {recursive: true, force: true});
  });
  async function restart() {
    await server?.destroy();
    server = createServer({directory, port: 0});
    await server.listen();
    return server;
  }
  return {server: await restart(), restart};
}

function seed(title) {
  const doc = new Y.Doc();
  doc.getText('textory:title').insert(0, title);
  doc.getMap('textory').set('initialized', true);
  const bytes = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return bytes;
}

function post(server, body) {
  return fetch(server.httpURL + '/collab-api/docs/demo/seed', {
    method: 'POST',
    headers: {'Content-Type': 'application/octet-stream'},
    body,
  });
}

test('concurrent initial updates have a single winner, including after restart', async (t) => {
  const {server, restart} = await start(t);
  const results = await Promise.all(['a', 'b'].map((title) => post(server, seed(title))));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const next = await restart();
  const res = await fetch(next.httpURL + '/collab-api/docs/demo');
  assert.equal((await res.json()).title, results[0].status === 201 ? 'a' : 'b');
  assert.equal((await post(next, seed('late'))).status, 409);
});

test('rejects invalid seeds and protects a loaded room before its first flush', async (t) => {
  const {server, restart} = await start(t);
  for (const invalid of [new Uint8Array([1]), new Uint8Array([0, 0])]) {
    assert.equal((await post(server, invalid)).status, 400);
  }
  const room = await server.hocuspocus.openDirectConnection('demo');
  try {
    assert.equal((await post(server, seed('late'))).status, 409);
    await room.transact((doc) => {
      const p = new Y.XmlElement('paragraph');
      p.insert(0, [new Y.XmlText('saved')]);
      doc.getXmlFragment('default').insert(0, [p]);
      doc.getText('textory:title').insert(0, 'title');
    });
  } finally {
    await room.disconnect();
  }
  const next = await restart();
  const res = await fetch(next.httpURL + '/collab-api/docs/demo');
  const data = await res.json();
  assert.equal(data.text, 'saved');
  assert.equal(data.title, 'title');
  assert.equal(data.json.content[0].content[0].text, 'saved');
  const reopened = await next.hocuspocus.openDirectConnection('demo');
  try {
    assert.equal(reopened.document.getText('textory:title').toString(), 'title');
  } finally {
    await reopened.disconnect();
  }
});
