// After pnpm build, run with Node 22+ and a local Chrome installation.
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer as serve} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect} from '@playwright/test';
import {createServer} from '../../../../dev/collab-server/server.mjs';
import {buildExperiment} from './standalone-build.mjs';

const assets = await buildExperiment();
const directory = await mkdtemp(join(tmpdir(), 'textory-p3-'));
const server = createServer({directory, port: 0});
let browser;

async function verify(mode) {
  const scripts = {
    split: ['base', 'client', 'provider'],
    pair: ['editor', 'adapter'],
    merged: ['merged'],
  }[mode];
  const page = await browser.newPage({viewport: {width: 1440, height: 820}});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack));
  page.on('console', msg => {
    if (['error', 'warning'].includes(msg.type())) errors.push(msg.text().slice(0,800));
  });
  const html = `<!doctype html><meta charset="utf-8">
    <link rel="stylesheet" href="/editor.css"><link rel="stylesheet" href="/collab.css">
    <main style="display:flex;gap:20px"><div id="a" style="width:49%"></div>
      <div id="b" style="width:49%"></div></main><div id="plain" hidden></div>
    ${['react', 'react-dom', ...scripts].map(id => '<script src="/' + id + '.js"></script>').join('')}`;
  const http = serve((req, res) => {
    const key = req.url.slice(1);
    if (!key) {
      res.setHeader('content-type', 'text/html');
      return res.end(html);
    }
    if (!Object.hasOwn(assets, key)) return res.writeHead(204).end();
    res.setHeader('content-type', key.endsWith('.css') ? 'text/css' : 'text/javascript');
    res.end(assets[key]);
  });
  try {
    await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
    await page.goto('http://127.0.0.1:' + http.address().port);
    await page.evaluate(({mode, url}) => {
      const client = window.P3Client ?? window.P3Editor ?? window.P3Combined;
      const network = window.P3Provider ?? window.P3Adapter ?? window.P3Combined;
      window.plain = Textory.create(document.querySelector('#plain'), {content: '<p>local</p>'});
      if (window.P3Editor && client.Y.Doc !== network.ProviderDoc) throw Error('Adapter Yjs mismatch');
      if (client.createElement !== React.createElement || client.Doc !== network.ProviderDoc)
        throw Error('React/Yjs mismatch');
      window.clients = {};
      window.joinRoom = (id, name) => {
        const doc = new client.Doc();
        const provider = new network.HocuspocusProvider({url, name: mode, document: doc});
        const root = ReactDOM.createRoot(document.getElementById(id));
        const peer = window.clients[id] = {root, provider, doc};
        root.render(client.createElement(client.CollabEditor, {
          doc, provider, user: {name}, seedContent: '<p>Shared</p>',
          onEditorReady(editor) { peer.editor = editor; },
        }));
      };
      window.joinRoom('a', 'Alice');
    }, {mode, url: server.webSocketURL + '/collab-ws'});
    const ready = async id => {
      await expect(page.locator('#' + id + ' [data-status]')).toHaveAttribute('data-status', 'synced');
      await page.waitForFunction(id => window.clients[id].editor?.getText() === 'Shared', id);
    };
    await ready('a');
    await page.evaluate(() => window.joinRoom('b', 'Bob'));
    await ready('b');
    await expect(page.locator('#a .textory-presence li')).toHaveCount(2);
    assert(await page.evaluate(() => {
      const c = window.P3Client ?? window.P3Editor ?? window.P3Combined;
      const {a, b} = window.clients;
      return a.doc !== b.doc && a.doc.clientID !== b.doc.clientID &&
        window.plain.editor instanceof c.Editor && window.plain.editor.getText() === 'local' &&
        [a, b].every(({editor, provider, doc}) =>
          editor instanceof c.Editor && editor.state.doc instanceof c.Node &&
          editor.state.plugins.every(p => p instanceof c.Plugin) &&
          c.ySyncPluginKey.getState(editor.state).doc === doc &&
          provider.document === doc && provider.awareness.doc === doc && doc instanceof c.Doc);
    }), 'cross-script constructor and binding identity');
    for (const [id, text] of [['a', 'Alpha'], ['b', 'Beta']]) {
      await page.locator('#' + id + ' .ProseMirror').click();
      await page.keyboard.press('End');
      await page.keyboard.insertText(text);
      await page.waitForFunction(text => {
        const {a, b} = window.clients;
        return a.editor.getText().includes(text) && a.editor.getText() === b.editor.getText();
      }, text);
    }
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(page.locator('#a .textory-collab-caret__label')).toHaveText('Bob');
    await expect(page.locator('#a .textory-collab-selection')).toHaveText('a');
    const [left, right] = await page.evaluate(() => Object.values(window.clients).map(p => p.editor.getJSON()));
    assert.deepEqual(left, right);
    for (const text of ['Alpha', 'Beta']) assert(JSON.stringify(left).includes(text));
    await page.evaluate(() => {
      for (const {root, provider, doc} of Object.values(window.clients)) {
        root.unmount();
        provider.destroy();
        doc.destroy();
      }
      window.plain.destroy();
    });
    await expect(page.locator('.ProseMirror')).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(mode, 'PASS: singleton identity, plain editor, two-way edits, JSON, remote Bob selection, cleanup');
  } catch (error) {
    console.error(errors, await page.locator('body').innerText());
    throw error;
  } finally {
    http.close();
    await page.close();
  }
}

try {
  await server.listen();
  browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome'});
  for (const mode of ['split', 'pair', 'merged']) await verify(mode);
} finally {
  await browser?.close();
  await server.destroy();
  await rm(directory, {recursive: true, force: true});
}
