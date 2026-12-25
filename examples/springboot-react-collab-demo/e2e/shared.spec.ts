import {randomUUID} from 'node:crypto';
import {expect, test, type Page} from '@playwright/test';

const body = (page: Page) => page.locator('.ProseMirror');
const title = (page: Page) => page.locator('.textory-document-title textarea');
const synced = (page: Page) => expect(page.locator('[data-status="synced"]')).toBeVisible();
// A remote caret label can split a word in the DOM without changing the document.
const contents = (page: Page) => body(page).evaluate(el => {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.textory-collab-caret').forEach(node => node.remove());
  return copy.textContent;
});

async function register(page: Page, name: string) {
  await page.goto('/');
  await page.getByText('还没有账号？注册').click();
  await page.getByLabel('用户名').fill(name);
  await page.getByLabel('密码').fill('demo-password');
  await page.getByRole('button', {name: '注册', exact: true}).click();
  await expect(page.getByRole('heading', {name: '共享文档'})).toBeVisible();
}

test('two accounts edit one document, reconnect and reopen it', async ({browser, page: a}) => {
  const b = await browser.newPage();
  const suffix = randomUUID().slice(0, 8);
  const errors: string[] = [];
  for (const page of [a, b]) {
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
      if (msg.type() === 'error' && !msg.text().includes('ERR_INTERNET_DISCONNECTED'))
        errors.push(msg.text());
    });
  }
  await register(a, 'Ada-' + suffix);
  await a.getByText('新建文档').click();
  await synced(a);
  await register(b, 'Lin-' + suffix);
  await b.goto(a.url());
  await synced(b);
  await expect(a.locator('.textory-presence li')).toHaveCount(2);
  await expect(b.locator('.textory-presence li')).toHaveCount(2);
  await title(a).fill('Notes ' + suffix);
  await expect(title(b)).toHaveValue('Notes ' + suffix);
  await body(a).click();
  await a.keyboard.insertText('Hello');
  await expect(body(b)).toContainText('Hello');
  await expect(b.locator('.textory-collab-caret')).toHaveCount(1);
  await body(b).click();
  await b.keyboard.press('End');
  await b.keyboard.insertText(' world');
  await expect(body(a)).toContainText('world');
  await b.context().setOffline(true);
  await expect(b.locator('[data-status="disconnected"]')).toBeVisible();
  await b.keyboard.insertText('offline');
  await body(a).click();
  await a.keyboard.insertText('online');
  await b.context().setOffline(false);
  await synced(b);
  await expect.poll(() => contents(a)).toContain('offline');
  await expect.poll(() => contents(b)).toContain('online');
  await a.reload();
  await synced(a);
  await expect.poll(() => contents(a)).toContain('offline');
  await expect(title(a)).toHaveValue('Notes ' + suffix);
  await a.getByText('返回列表').click();
  await expect(a.getByText('Notes ' + suffix)).toBeVisible();
  await a.getByText('新建文档').click();
  await synced(a);
  await expect(title(a)).toHaveValue('');
  await expect(body(a)).not.toContainText('offline');
  await b.getByText('退出登录').click();
  await expect(b.getByLabel('用户名')).toBeVisible();
  await b.close();
  expect(errors).toEqual([]);
});
