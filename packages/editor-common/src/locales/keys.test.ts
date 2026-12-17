/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import ts from 'typescript';
import {describe, expect, it} from 'vitest';
import {IntlComponent, Language_ZhCN} from '../index';
import {initIntl} from './initIntl';

// 直接从各包源码收集静态引用，忽略注释、类型声明和测试中的示例。
function collectKeys() {
  const root = resolve(import.meta.dirname, '../../..');
  const files = ts.sys.readDirectory(root, ['.ts', '.tsx'],
    ['**/*.test.*', '**/*.d.ts'], ['*/src/**/*']);
  const keys = new Set<string>();
  const fields = new Set(['intlStr', 'tooltip', 'titleKey', 'messageKey', 'keys']);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    if (!/IntlComponent|\bintl\b|intlStr|tooltip|titleKey|messageKey|keys:/.test(source)) continue;
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'get'
        && ['IntlComponent', 'intl'].includes(node.expression.expression.getText(tree))) {
        const key = node.arguments[0];
        if (key && ts.isStringLiteralLike(key)) keys.add(key.text);
      }
      if ((ts.isPropertyAssignment(node) || ts.isJsxAttribute(node))
        && fields.has(node.name.getText(tree)) && node.initializer
        && ts.isStringLiteralLike(node.initializer)) {
        keys.add(node.initializer.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  return keys;
}

describe('默认语言包', () => {
  it('各包静态引用和动态拼接的内置键都有翻译', () => {
    const keys = collectKeys();
    expect(keys.has('toolbar.undo')).toBe(true);
    expect(keys.has('common.copy.fail')).toBe(true);
    for (const key of ['align.left', 'align.center', 'align.right', 'ol', 'ul', 'check',
      'video.upload.failed', 'video.playback.failed']) keys.add(key);
    const missing = [...keys].filter(key => !Object.prototype.hasOwnProperty.call(Language_ZhCN, key));
    expect(missing.sort()).toEqual([]);
  });

  it('每一项都可通过 intl 读取，插值能生成非空文案', () => {
    initIntl();
    const params: Record<string, string | number> = {
      level: 2, command: 'Ctrl', option: 'Alt', count: 3, max: 10, maxSize: 5, message: 'abc',
    };
    for (const [key, value] of Object.entries(Language_ZhCN)) {
      expect(value.trim(), key).not.toBe('');
      const expected = value.replace(/\{(\w+)\}/g, (_, name) => {
        expect(params, key).toHaveProperty(name);
        return String(params[name]);
      });
      expect(IntlComponent.get(key, params), key).toBe(expected);
    }
  });
});
