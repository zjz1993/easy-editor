import {expect, test} from '@playwright/test';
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
