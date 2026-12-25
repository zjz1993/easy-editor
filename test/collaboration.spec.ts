import {expect, test, type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {BASE_URL, findNodes, getEditorJSON, MOD} from './utils';

const title = (page: Page) => page.locator('.textory-document-title textarea');
const body = (page: Page) => page.locator('.ProseMirror');
// The rendered DOM also contains remote caret labels, sometimes inside a word.
const textOf = (page: Page) => page.evaluate(() => (window as any).__EASY_EDITOR__.getText() as string);
const status = (page: Page) => page.locator('.textory-presence [data-status]');
const roomUrl = (room: string) => BASE_URL + '/collab/live/' + room;
const api = (room: string) => BASE_URL + '/collab-api/docs/' + room;

const pair = test.extend<{pair: {a: Page; b: Page; room: string}}>({
  pair: async ({browser, page}, use) => {
    const errors: string[] = [];
    const other = await browser.newContext();
    const b = await other.newPage();
    for (const client of [page, b]) {
      client.on('pageerror', (error) => errors.push(error.message));
      client.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
    }
    try {
      await use({a: page, b, room: randomUUID()});
      expect(errors).toEqual([]);
    } finally {
      await other.close();
    }
  },
});

async function open(page: Page, room: string, suffix = '') {
  await page.goto(roomUrl(room) + suffix);
  await expect(status(page)).toHaveAttribute('data-status', 'synced', {timeout: 15000});
}

async function join(a: Page, b: Page, room: string) {
  await open(a, room);
  await expect(body(a)).toContainText('从这里开始');
  await open(b, room, '?name=Bob');
  await expect(body(b)).toContainText('从这里开始');
  for (const page of [a, b]) await expect(page.locator('.textory-presence li')).toHaveCount(2);
}

pair(
  'two sockets exchange edits, survive disconnection and derive JSON',
  async ({pair: {a, b, room}, request}) => {
    await join(a, b, room);
    await title(a).fill('shared');
    await expect(title(b)).toHaveValue('shared');
    await body(a).click();
    await a.keyboard.insertText('online');
    await expect(body(b)).toContainText('online');
    await a.getByRole('button', {name: '模拟断线'}).click();
    await expect(status(a)).toHaveAttribute('data-status', 'disconnected');
    await expect(body(a)).toHaveAttribute('contenteditable', 'true');
    await body(a).click();
    await a.keyboard.insertText('left');
    await body(b).click();
    await b.keyboard.insertText('right');
    await expect(body(b)).not.toContainText('left');
    await title(a).fill('offline title');
    await a.getByRole('button', {name: '重新连接'}).click();
    await expect(status(a)).toHaveAttribute('data-status', 'synced');
    await expect(title(b)).toHaveValue('offline title');
    await expect.poll(() => textOf(a)).toContain('right');
    await expect.poll(() => textOf(b)).toContain('left');
    expect(await getEditorJSON(a)).toEqual(await getEditorJSON(b));
    const data = await (await request.get(api(room))).json();
    expect(data.title).toBe('offline title');
    expect(data.initialized).toBe(true);
    const normalized = await b.evaluate(
      (json) => (window as any).__EASY_EDITOR__.schema.nodeFromJSON(json).toJSON(),
      data.json,
    );
    expect(normalized).toEqual(await getEditorJSON(a));
  },
);

pair(
  'permission changes refresh media, toolbar, title and awareness without body input',
  async ({pair: {a, b, room}}) => {
    await join(a, b, room);
    await b.evaluate(() => {
      const editor = (window as any).__EASY_EDITOR__;
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.commands.setFile({src: '/test.pdf', name: 'test.pdf'});
      editor.view.focus();
      let start = 0;
      editor.state.doc.descendants((node: {isText: boolean}, pos: number) => {
        if (node.isText) start = pos;
      });
      editor.commands.setTextSelection({from: start, to: start + 3});
    });
    const permission = a.getByRole('checkbox', {name: '允许编辑'});
    const caret = a.locator('.textory-collab-caret');
    await expect(caret).toContainText('Bob');
    await expect(a.locator('.textory-collab-selection')).not.toHaveCount(0);
    const original = await body(a).elementHandle();
    await permission.uncheck();
    await expect(body(a)).toHaveAttribute('contenteditable', 'false');
    await expect(a.locator('.textory-toolbar')).toHaveCount(0);
    await expect(title(a)).toBeDisabled();
    await expect(a.locator('.textory-file-card__download')).toHaveCount(1);
    await expect(caret).toHaveCount(0);
    await expect(a.locator('.textory-collab-selection')).toHaveCount(0);
    await permission.check();
    await expect(caret).toContainText('Bob');
    await expect(a.locator('.textory-collab-selection')).not.toHaveCount(0);
    await expect(body(a)).toHaveAttribute('contenteditable', 'true');
    await expect(title(a)).toBeEnabled();
    await expect(a.locator('.textory-toolbar')).toBeVisible();
    await expect(a.locator('.textory-file-card__remove')).toHaveCount(1);
    expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
    await body(a).click();
    await expect(b.locator('.textory-collab-caret')).toHaveCount(1);
    await permission.uncheck();
    await expect(b.locator('.textory-collab-caret')).toHaveCount(0);
    await a.evaluate(() => {
      const editor = (window as any).__EASY_EDITOR__;
      editor.view.dom.tabIndex = 0;
      editor.view.dom.focus();
      let start = 0;
      editor.state.doc.descendants((node: {isText: boolean}, pos: number) => {
        if (node.isText) start = pos;
      });
      editor.commands.setTextSelection({from: start, to: start + 2});
    });
    await expect(body(a)).toBeFocused();
    for (const client of [a, b]) {
      await expect(client.locator('.textory-presence li')).toHaveCount(2);
      await expect(client.locator('.textory-presence small')).toHaveCount(1);
    }
    const locations = await b.evaluate(() => {
      const editor = (window as any).__EASY_EDITOR__;
      const {awareness} = editor.extensionManager.extensions.find(
        (e: {name: string}) => e.name === 'collaboration',
      ).options.provider;
      return [...awareness.getStates().values()]
        .filter((state) => !state.editable)
        .map((state) => !!(state.cursor || state.lastSelection?.default));
    });
    expect(locations).toEqual([false]);
    await expect(b.locator('.textory-collab-caret')).toHaveCount(0);
  },
);

pair('real remote title insertion arrives just before local deletion', async ({pair: {a, b, room}}) => {
  await join(a, b, room);
  for (const [before, remote, typed, merged] of [
    ['AB', 'XAB', 'A', 'XA'],
    ['ABCD', 'ABXCD', 'AZD', 'AZXD'],
  ]) {
    await title(a).fill(before);
    await expect(title(b)).toHaveValue(before);
    // Within the Y.Text observer, the incoming update is integrated but React has not yet committed it.
    await a.evaluate(
      ({before, remote, typed}) => {
        const editor = (window as any).__EASY_EDITOR__;
        const doc = editor.extensionManager.extensions.find(
          (ext: {name: string}) => ext.name === 'collaboration',
        ).options.document;
        const text = doc.getText('textory:title');
        const input = document.querySelector<HTMLTextAreaElement>('.textory-document-title textarea')!;
        const change = () => {
          if (text.toString() !== remote) return;
          text.unobserve(change);
          if (input.value !== before) throw Error('Expected stale textarea');
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, typed);
          input.dispatchEvent(new InputEvent('input', {bubbles: true}));
        };
        text.observe(change);
      },
      {before, remote, typed},
    );
    await title(b).fill(remote);
    await expect(title(a)).toHaveValue(merged);
    await expect(title(b)).toHaveValue(merged);
  }
});

pair(
  'failed initialization retries once and a migrated document rejects a second seed',
  async ({pair: {a, b, room}, request}) => {
    await open(a, room, '?seed=invalid');
    await expect(a.getByRole('alert')).toContainText('初始内容无效');
    expect((await (await request.get(api(room))).json()).initialized).toBe(false);
    await a.getByRole('button', {name: '使用示例内容重试'}).click();
    await expect(body(a)).toContainText('从这里开始');
    await title(a).fill('migrated');
    const prepared = a.waitForRequest((req) => req.url().endsWith('/seed'));
    await a.getByRole('button', {name: '创建文档副本'}).click();
    const initial = await prepared;
    await expect(a.getByRole('link', {name: '打开副本'})).toBeVisible();
    const repeat = await request.post(initial.url(), {
      data: initial.postDataBuffer()!,
      headers: {'Content-Type': 'application/octet-stream'},
    });
    expect(repeat.status()).toBe(409);
    const id = initial.url().split('/').at(-2)!;
    await open(b, id, '?seed=invalid');
    await expect(title(b)).toHaveValue('migrated');
    await expect(b.getByRole('alert')).toHaveCount(0);
    expect(await getEditorJSON(b)).toEqual(await getEditorJSON(a));
  },
);

pair('concurrent typing converges and undo/redo only affects the author', async ({pair: {a, b, room}}) => {
  await join(a, b, room);
  const original = await textOf(a);
  for (const page of [a, b]) {
    await body(page).click();
    await page.keyboard.press('End');
  }
  await Promise.all([a.keyboard.insertText('Alpha'), b.keyboard.insertText('Beta')]);
  await expect.poll(() => textOf(a)).toMatch(/(AlphaBeta|BetaAlpha)$/);
  const merged = await textOf(a);
  await expect.poll(() => textOf(b)).toBe(merged);
  await a.keyboard.press(`${MOD}+z`);
  for (const page of [a, b]) await expect.poll(() => textOf(page)).toBe(original + 'Beta');
  await a.keyboard.press(`${MOD}+Shift+z`);
  for (const page of [a, b]) await expect.poll(() => textOf(page)).toBe(merged);
  await b.keyboard.press(`${MOD}+z`);
  for (const page of [a, b]) await expect.poll(() => textOf(page)).toBe(original + 'Alpha');
});

pair('rich blocks survive remote edits and a full page reload', async ({pair: {a, b, room}}) => {
  await join(a, b, room);
  await title(a).fill('Release checklist');
  await expect(title(b)).toHaveValue('Release checklist');
  await body(a).click();
  await a.keyboard.press('End');
  await a.keyboard.press('Enter');
  // Exercise the clipboard parser, not a setContent shortcut.
  await body(a).evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/html', [
      '<table><tbody><tr><td>Owner</td><td>Alice</td></tr></tbody></table>',
      '<ul><li><p>Review</p></li><li><p>Publish</p></li></ul>',
      '<pre><code class="language-javascript">const version = 1</code></pre>',
    ].join(''));
    el.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true, cancelable: true}));
  });
  const edits = [
    ['table td', 'Alice', '-QA'],
    ['ul li', 'Review', '-done'],
    ['pre', 'const version', '+2'],
  ];
  for (const [selector, label, suffix] of edits) {
    const target = body(b).locator(selector).filter({hasText: label});
    await target.click();
    await b.keyboard.press('End');
    await b.keyboard.insertText(suffix);
    await expect(body(a).locator(selector).filter({hasText: label})).toContainText(suffix);
  }
  const expected = await getEditorJSON(b);
  for (const kind of ['table', 'bulletList', 'codeBlock']) {
    expect(findNodes(expected, kind), kind).toHaveLength(1);
  }
  await expect.poll(() => getEditorJSON(a)).toEqual(expected);
  await b.close();
  await a.reload();
  await expect(status(a)).toHaveAttribute('data-status', 'synced', {timeout: 15000});
  await expect(title(a)).toHaveValue('Release checklist');
  await expect.poll(() => getEditorJSON(a)).toEqual(expected);
});

pair('large document typing baseline', async ({pair: {a, b, room}}) => {
  test.setTimeout(120000);
  await join(a, b, room);
  await a.evaluate(() => {
    const editor = (window as any).__EASY_EDITOR__;
    editor.commands.setContent({
      type: 'doc',
      content: Array.from({length: 500}, () => ({
        type: 'paragraph',
        content: [{type: 'text', text: '文'.repeat(100)}],
      })),
    });
  });
  await expect(body(b).locator('p')).toHaveCount(500, {timeout: 30000});
  await a.evaluate(() => {
    const editor = (window as any).__EASY_EDITOR__;
    editor.commands.focus('start');
  });
  await expect(body(a)).toBeFocused();
  const measurements: number[] = [];
  for (let i = 0; i < 22; i++) {
    const ch = String.fromCharCode(65 + i);
    const start = performance.now();
    await a.keyboard.insertText(ch);
    await b.waitForFunction((c) => document.querySelector('.ProseMirror p')?.textContent?.includes(c), ch);
    if (i >= 2) measurements.push(performance.now() - start);
  }
  measurements.sort((x, y) => x - y);
  console.log(
    '50k characters, 500 paragraphs, 20 inputs, ms',
    JSON.stringify({
      p50: measurements[9],
      p95: measurements[18],
      max: measurements[19],
    }),
  );
});
