import {expect, it, vi} from 'vitest';
import * as Y from 'yjs';
import {bindTitle} from './title';

function harness() {
  const a = new Y.Doc(),
    b = new Y.Doc();
  const local = a.getText('title'),
    remote = b.getText('title');
  const undo = new Y.UndoManager(remote, {captureTimeout: 0});
  const pending = vi.fn();
  let apply = bindTitle(local, () => true, pending);
  function input(before: string, after: string) {
    apply(after, before);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'remote');
  }
  return {
    a,
    b,
    local,
    remote,
    pending,
    input,
    display() {
      apply = bindTitle(local, () => true, pending);
    },
    type(value: string) {
      input('', value);
    },
    remoteEdit(run: (text: Y.Text, undo: Y.UndoManager) => void) {
      run(remote, undo);
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b), 'remote');
    },
  };
}
const cases: [string, (h: ReturnType<typeof harness>) => void, string | string[]][] = [
  [
    'T0 用户复现：显示 AB，远端开头插 X，本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('AB', 'A');
    },
    'XA',
  ],
  [
    'T1 远端插在 A、B 之间，本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(1, 'X'));
      h.input('AB', 'A');
    },
    'AX',
  ],
  [
    'T2 远端插在末尾，本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(2, 'X'));
      h.input('AB', 'A');
    },
    'AX',
  ],
  [
    'T3 远端开头插 X、末尾插 Y，本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => {
        t.insert(0, 'X');
        t.insert(3, 'Y');
      });
      h.input('AB', 'A');
    },
    'XAY',
  ],
  [
    'T4 远端删 A，本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.delete(0, 1));
      h.input('AB', '');
    },
    '',
  ],
  [
    'T5 远端已删 B，本地也删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.delete(1, 1));
      h.input('AB', 'A');
    },
    'A',
  ],
  [
    'T6 远端开头插 X，本地连续输入 ABQ → ABQP → 删 Q（中间不重渲染）',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('AB', 'ABQ');
      h.input('ABQ', 'ABQP');
      h.input('ABQP', 'ABP');
    },
    'XABP',
  ],
  [
    'T7 远端输入「乙」，本地输入法组合 n → ni → 你',
    (h) => {
      h.remoteEdit((t) => t.insert(0, '乙'));
      h.input('', 'n');
      h.input('n', 'ni');
      h.input('ni', '你');
    },
    ['乙你', '你乙'],
  ],
  [
    'T8 显示 ABCD，远端在 B、C 之间插 X，本地把 BC 替换成 Z',
    (h) => {
      h.type('ABCD');
      h.remoteEdit((t) => t.insert(2, 'X'));
      h.input('ABCD', 'AZD');
    },
    'AZXD',
  ],
  [
    'T9 显示 AB，远端开头插 X，本地全选删除',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('AB', '');
    },
    'X',
  ],
  [
    'T10 显示 ABC，远端开头插 X、末尾插 Y，本地删 B',
    (h) => {
      h.type('ABC');
      h.remoteEdit((t) => {
        t.insert(0, 'X');
        t.insert(4, 'Y');
      });
      h.input('ABC', 'AC');
    },
    'XACY',
  ],
  [
    'T11 远端删 B 后又撤销（B 以新 item 复活），本地删 B',
    (h) => {
      h.type('AB');
      h.remoteEdit((t, um) => t.delete(1, 1));
      h.remoteEdit((_t, um) => um.undo());
      h.input('AB', 'A');
    },
    'A',
  ],
  [
    'T12 显示 XAB（X 是远端写的），远端撤销了 X，本地删 B',
    (h) => {
      h.remoteEdit((t) => t.insert(0, 'AB')); // 一个 item
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.display();
      h.remoteEdit((_t, um) => um.undo()); // 只撤销 X
      h.input('XAB', 'XA');
    },
    'A',
  ],
  [
    'T13 连续输入之间远端到达：AB→ABQ，远端开头插 X，再 ABQ→ABQP',
    (h) => {
      h.type('AB');
      h.input('AB', 'ABQ');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('ABQ', 'ABQP');
    },
    'XABQP',
  ],
  [
    'T14 本地在开头插 Q，同时远端在开头插 X（并发同一位置，顺序不限）',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('AB', 'QAB');
    },
    ['XQAB', 'QXAB'],
  ],
  [
    'T15 标题是一次性写入的单个 item "AB"：远端开头插 X，本地删 B',
    (h) => {
      h.input('', 'AB');
      h.remoteEdit((t) => t.insert(0, 'X'));
      h.input('AB', 'A');
    },
    'XA',
  ],
  [
    'T16 远端把整段标题替换掉（删 AB、写 CD），本地在末尾追加 E',
    (h) => {
      h.type('AB');
      h.remoteEdit((t) => {
        t.delete(0, 2);
        t.insert(0, 'CD');
      });
      h.input('AB', 'ABE');
    },
    'CDE',
  ],
  [
    'T17 无重渲染的输入链上远端删掉了本地刚插入的字',
    (h) => {
      h.type('AB');
      h.input('AB', 'ABQ');
      h.remoteEdit((t) => t.delete(2, 1)); // 远端删掉 Q
      h.input('ABQ', 'ABQP'); // 本地在 Q 后面输入 P
    },
    'ABP',
  ],
];
it.each(cases)('%s', (_, run, expected) => {
  const h = harness();
  run(h);
  expect([expected].flat()).toContain(h.local.toString());
  expect(h.remote.toString()).toBe(h.local.toString());
  h.a.destroy();
  h.b.destroy();
});

it('retains an insertion inside a stale select-all', () => {
  const h = harness();
  h.type('AB');
  h.remoteEdit((t) => t.insert(1, 'X'));
  h.input('AB', '');
  expect(h.remote.toString()).toBe('X');
});

it('protects unseen characters after many updates and handles surrogate pairs', () => {
  const h = harness();
  h.type('A😀B');
  for (let i = 0; i < 12; i++) h.remoteEdit((t) => t.insert(1, 'X'));
  h.input('A😀B', '');
  expect(h.remote.toString()).toBe('X'.repeat(12));
});

it('preserves remote replacements with identical text', () => {
  const h = harness();
  h.type('AB');
  h.remoteEdit((t) => {
    t.delete(0, 2);
    t.insert(0, 'AB');
  });
  h.input('AB', 'A');
  expect(h.remote.toString()).toBe('AB');
});

it('keeps ambiguous or stale drafts for copying without writing', () => {
  const h = harness();
  h.type('AA');
  h.remoteEdit((t) => t.insert(1, 'X'));
  h.input('AA', 'A');
  expect(h.pending).toHaveBeenLastCalledWith('A');
  h.input('stale', 'draft');
  expect(h.pending).toHaveBeenLastCalledWith('draft');
  expect(h.remote.toString()).toBe('AXA');
});
