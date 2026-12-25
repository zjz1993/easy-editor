import {expect, test, type Page} from '@playwright/test';
import {findNodes} from './utils';
import {randomUUID} from 'node:crypto';
import type {CollabInstance, TextoryAPI, TextoryCollabAPI} from '../packages/standalone/dist/index';

declare const Textory: TextoryAPI;
declare const TextoryCollab: TextoryCollabAPI;
declare const peers: Array<{
  instance: CollabInstance;
  doc: InstanceType<TextoryCollabAPI['Y']['Doc']>;
  provider: {synced: boolean; awareness: {doc: unknown}};
}>;

const script = '/packages/standalone/dist/textory.collab.min.js';
const demo = '/standalone-demo/dist/';

test('script prerequisites and duplicate entry are guarded before module evaluation', async ({page}) => {
  const warnings: string[] = [];
  const errors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'warning') warnings.push(message.text());
    if (message.type() === 'error') errors.push(message.location().url + ' ' + message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/standalone-demo/index.html');
  await page.addScriptTag({url: demo + 'provider.js'});
  await page.addScriptTag({url: script});
  await page.addScriptTag({url: demo + 'react.js'});
  await page.addScriptTag({url: script});
  expect(await page.evaluate(() => typeof window.TextoryCollab)).toBe('undefined');
  await page.addScriptTag({url: demo + 'react-dom.js'});
  await page.addScriptTag({url: script});
  const first = await page.evaluateHandle(() => TextoryCollab);
  await page.addScriptTag({url: script});
  expect(await page.evaluate(api => api === TextoryCollab, first)).toBe(true);
  await page.evaluate(() => {
    const doc = new TextoryCollab.Y.Doc();
    const other = new TextoryCollab.Y.Doc();
    const create = TextoryCollab.create as (el: HTMLElement, opts: unknown) => unknown;
    for (const opts of [{}, {doc}, {doc, provider: {on() {}, off() {}, awareness: {doc: other}}}]) {
      if (create(document.body, opts) !== undefined) throw Error('Invalid options accepted');
    }
    doc.destroy();
    other.destroy();
  });
  expect(warnings).toEqual(['TextoryCollab.Y', 'React 18', 'ReactDOM.createRoot', 'already loaded',
    'TextoryCollab.Y.Doc', 'Missing provider', 'must match doc'].map(value => expect.stringContaining(value)));
  expect(errors).toEqual([]);
  await page.reload();
  await page.addScriptTag({url: demo + 'react.js'});
  await page.addScriptTag({url: demo + 'react-dom.js'});
  await page.addScriptTag({url: '/packages/standalone/dist/textory.externals.min.js'});
  const legacy = await page.evaluateHandle(() => Textory);
  await page.addScriptTag({url: script});
  expect(await page.evaluate(api => Textory === api && !window.TextoryCollab, legacy)).toBe(true);
  expect(warnings.at(-1)).toContain('already loaded');
  expect(errors).toEqual([]);
});

test('published entry supports local and collaborative editors with independent lifetimes', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.location().url + ' ' + message.text());
  });
  await page.goto('/standalone-demo/collab.html?room=' + randomUUID());
  const left = page.locator('#left .ProseMirror');
  const right = page.locator('#right .ProseMirror');
  await expect(page.locator('[data-status=synced]')).toHaveCount(2);
  await expect(page.locator('#right .textory-presence li')).toHaveCount(2);
  expect(await page.evaluate(() => peers.every(({instance, doc, provider}) =>
    doc instanceof TextoryCollab.Y.Doc && provider.awareness.doc === doc &&
    ['clear', 'setHTML', 'setJSON'].every(key => !(key in instance))))).toBe(true);
  await page.locator('#left .textory-document-title textarea').fill('Shared title');
  await expect(page.locator('#right .textory-document-title textarea')).toHaveValue('Shared title');
  await left.click();
  await page.keyboard.insertText('Alpha');
  await expect(right).toContainText('Alpha');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.locator('#right .textory-collab-caret__label')).toHaveText('Alice');
  await expect(page.locator('#right .textory-collab-selection')).toHaveText('a');
  await page.evaluate(() => peers[1].instance.setOptions({editable: false}));
  await expect(right).toHaveAttribute('contenteditable', 'false');
  await expect(page.locator('#right .textory-collab-selection')).toHaveCount(0);
  await page.evaluate(() => peers[1].instance.setOptions({editable: true, presence: false}));
  await expect(right).toHaveAttribute('contenteditable', 'true');
  await expect(page.locator('#right .textory-presence')).toHaveCount(0);
  await right.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText('Beta');
  await expect.poll(() => page.evaluate(() => peers[0].instance.getHTML())).toContain('Beta');
  const [a, b] = await page.evaluate(() => peers.map(({instance}) => instance.getJSON()));
  expect(a).toEqual(b);
  const plain = await page.evaluateHandle(() => {
    const host = document.body.appendChild(document.createElement('div'));
    const editor = Textory.create(host);
    editor.setHTML('<p>local</p>');
    return editor;
  });
  await expect.poll(() => plain.evaluate(editor => editor.getHTML())).toContain('local');
  expect(await plain.evaluate(editor => editor.editor?.constructor === peers[0].instance.editor?.constructor)).toBe(true);
  await plain.evaluate(editor => editor.destroy());
  expect(await page.evaluate(() => {
    const {instance, doc, provider} = peers[0];
    instance.destroy();
    return instance.editor === null && !doc.isDestroyed && provider.synced;
  })).toBe(true);
  await expect(left).toHaveCount(0);
  await expect(right).toHaveCount(1);
  expect(errors).toEqual([]);
});

// The example does not ship a storage backend. Exercise the public upload adapter and
// keep the HTTP response pending until the other Y.Doc has rendered the placeholder.
async function mediaBytes(page: Page, kind: string) {
  if (kind === 'file') return Buffer.from('release notes');
  if (kind === 'image') return page.screenshot({clip: {x: 0, y: 0, width: 120, height: 100}});
  // A silent WebM fixture generated in Chromium, without a checked-in binary or a codec tool.
  return Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {mimeType: 'video/webm;codecs=vp8'});
    const chunks: Blob[] = [];
    const recorded = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onstop = () => resolve(new Blob(chunks, {type: 'video/webm'}));
      recorder.onerror = () => reject(new Error('Unable to record WebM fixture'));
    });
    recorder.start();
    // A single frame may produce only a WebM header on slower machines.
    const start = performance.now();
    while (performance.now() - start < 500) {
      context.fillRect(0, 0, performance.now() - start, canvas.height);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    recorder.stop();
    const file = await recorded;
    stream.getTracks().forEach(track => track.stop());
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  }));
}

for (const upload of [
  {kind: 'image', name: 'sample.png', mimeType: 'image/png', menu: '插入图片', action: '上传本地图片'},
  {kind: 'video', name: 'sample.webm', mimeType: 'video/webm', menu: '插入视频', action: '上传本地视频'},
  {kind: 'file', name: 'sample.txt', mimeType: 'text/plain', menu: '', action: '上传文件'},
]) {
  test(`shared ${upload.kind} upload keeps previews local and publishes one final URL`, async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.setViewportSize({width: 1920, height: 900});
    await page.goto('/standalone-demo/collab.html?room=' + randomUUID());
    await expect(page.locator('[data-status=synced]')).toHaveCount(2);
    const {kind, name, mimeType, menu, action} = upload;
    const buffer = await mediaBytes(page, kind);
    expect(buffer.length).toBeGreaterThan(0);
    const url = '/assets-test/' + name;
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**' + url, route => {
      // Chrome fetches video metadata with a byte-range request.
      const range = route.request().headers().range;
      if (!range) return route.fulfill({contentType: mimeType, body: buffer});
      const [start, end] = range.slice('bytes='.length).split('-');
      const from = Number(start);
      const to = Math.min(Number(end || buffer.length - 1), buffer.length - 1);
      return route.fulfill({
        status: 206, contentType: mimeType, body: buffer.subarray(from, to + 1),
        headers: {'Content-Range': `bytes ${from}-${to}/${buffer.length}`, 'Accept-Ranges': 'bytes'},
      });
    });
    await page.route('**/upload-test', async route => {
      await pending;
      await route.fulfill({body: url});
    });
    await page.evaluate(() => {
      const send = async (file: File) => {
        const response = await fetch('/upload-test', {method: 'POST', body: file});
        return response.text();
      };
      peers[0].instance.setOptions({upload: {image: send, video: send, file: send}});
    });
    const left = page.locator('#left .ProseMirror');
    const right = page.locator('#right .ProseMirror');
    const snapshots = () => page.evaluate(() => peers.map(({instance}) => ({
      json: instance.getJSON(), html: instance.getHTML(),
    })));
    await left.click();
    await page.locator('#left .textory-toolbar__insert_btn_text:visible').click();
    if (menu) await page.getByText(menu, {exact: true}).hover();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByText(action, {exact: true}).click(),
    ]);
    try {
      const [request] = await Promise.all([
        page.waitForRequest('**/upload-test', {timeout: 6000}),
        chooser.setFiles({name, mimeType, buffer}),
      ]);
      expect(request.postDataBuffer()).toEqual(buffer);
      await expect(right).toContainText('上传中');
      const before = await snapshots();
      expect(JSON.stringify(before)).not.toContain('blob:');
      const local = findNodes(before[0].json, kind);
      expect(local).toHaveLength(1);
      expect(local[0].attrs).toMatchObject({src: null, uploadKey: expect.any(String)});
      // Decoding the local preview can still update width/height in a later transaction.
      expect(findNodes(before[1].json, kind)).toMatchObject([
        {attrs: {src: null, uploadKey: local[0].attrs.uploadKey}},
      ]);
      if (kind === 'file') await expect(right).toContainText(name);
      else {
        await expect(left.locator('[src^="blob:"]')).toHaveCount(1);
        await expect(right.locator('[src^="blob:"]')).toHaveCount(0);
      }
    } finally {
      release();
    }
    await expect(right).not.toContainText('上传中');
    await expect.poll(async () => (await snapshots()).map(({json}) =>
      findNodes(json, kind).map(node => node.attrs.src))).toEqual([[url], [url]]);
    if (kind !== 'file') {
      const media = right.locator(kind === 'image' ? '.textory-image img' : 'video');
      await expect(media).toHaveAttribute('src', url);
      if (kind === 'image') await expect(media).toHaveJSProperty('naturalWidth', 120);
      else await expect(media).toHaveJSProperty('videoWidth', 300);
    }
    await expect(async () => {
      const [sender, receiver] = await snapshots();
      expect(receiver.json).toEqual(sender.json);
      for (const snapshot of [sender, receiver]) {
        expect(snapshot.html).toContain(url);
        expect(JSON.stringify(snapshot)).not.toContain('blob:');
      }
    }).toPass({timeout: 5000});
    expect(errors).toEqual([]);
  });
}
