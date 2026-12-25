import {expect, test} from '@playwright/test';
import {BASE_URL, getEditorJSON, MOD} from './utils';

test('单人编辑撤销恢复原文，重做恢复新输入', async ({page}) => {
  await page.goto(BASE_URL);
  const editor = page.locator('.ProseMirror');
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await editor.locator('p').first().click();
  // Clearing the example document first would add a second edit to the same history group.
  const before = await getEditorJSON(page);
  await page.keyboard.insertText('undo-check');
  await expect(editor).toContainText('undo-check');
  const edited = await getEditorJSON(page);
  expect(edited).not.toEqual(before);

  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(() => getEditorJSON(page)).toEqual(before);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect.poll(() => getEditorJSON(page)).toEqual(edited);
});
