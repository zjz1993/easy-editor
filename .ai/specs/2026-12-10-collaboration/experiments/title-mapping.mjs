// 实验：标题绑定在「输入框显示的版本」落后于 Y.Text 时，按相对位置映射下标是否正确。
// spec 第三轮复核 F37 / Q33 的证据。只读使用仓库里安装的 yjs@13.6.32，不修改仓库内任何文件。
// 运行（需要 Node 20+，任意工作目录均可）：
//   node .ai/specs/2026-12-10-collaboration/experiments/title-mapping.mjs
import {fileURLToPath} from 'node:url';
// 仓库根目录按脚本位置推导：脚本在 <仓库>/.ai/specs/2026-12-10-collaboration/experiments/ 下
const REPO = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '');
const Y = await import(
  `${REPO}/node_modules/.pnpm/yjs@13.6.32/node_modules/yjs/dist/yjs.mjs`
);

const TITLE = 'textory:title';
const fs = await import('node:fs/promises');
void Y; // yjs 命名空间在下方各处使用；此处仅保证导入顺序
const pkg = JSON.parse(
  await fs.readFile(`${REPO}/node_modules/.pnpm/yjs@13.6.32/node_modules/yjs/package.json`, 'utf8'),
);

function diff(prev, next) {
  let p = 0;
  const m = Math.min(prev.length, next.length);
  while (p < m && prev[p] === next[p]) p++;
  let s = 0;
  const ms = m - p;
  while (s < ms && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;
  return {from: p, to: prev.length - s, inserted: next.slice(p, next.length - s)};
}

/** 拟写进 spec 的方案：把编辑关联到输入框实际显示的版本（相对位置快照） */
class TitleBinding {
  constructor(doc) {
    this.doc = doc;
    this.ytext = doc.getText(TITLE);
    this.map = new Map(); // 输入框显示过的值 → 边界快照
    this.order = [];
    this.fallbacks = 0;
    doc.on('update', () => this.snapshot()); // Y 变化后记录当前值的快照（对应推给 <Editor title> 的值）
    this.snapshot();
  }
  _remember(b) {
    if (this.map.has(b.value)) this.order = this.order.filter((v) => v !== b.value);
    this.map.set(b.value, b);
    this.order.push(b.value);
    while (this.order.length > 8) this.map.delete(this.order.shift());
  }
  snapshot() {
    const value = this.ytext.toString();
    const n = value.length;
    const R = new Array(n + 1);
    const L = new Array(n + 1);
    for (let i = 0; i <= n; i++) {
      R[i] = Y.createRelativePositionFromTypeIndex(this.ytext, i, 0); // 右粘：贴住显示文本的第 i 个字
      L[i] = Y.createRelativePositionFromTypeIndex(this.ytext, i, -1); // 左粘：贴住显示文本的第 i-1 个字
    }
    this._remember({value, R, L});
    return value;
  }
  _resolve(pos) {
    const a = Y.createAbsolutePositionFromRelativePosition(pos, this.doc);
    return a ? a.index : null;
  }
  input(prev, next) {
    if (prev === next) return;
    let b = this.map.get(prev);
    if (!b) {
      if (this.ytext.toString() === prev) {
        this.snapshot(); // 显示的就是当前内容，补一份快照即可
        b = this.map.get(prev);
      } else {
        this.fallbacks++;
      }
    }
    const {from, to, inserted} = diff(prev, next);
    const k = inserted.length;
    if (!b) {
      // 兜底：没有这个版本的快照，退回朴素下标（并告警，由调用方处理）
      Y.transact(this.doc, () => {
        if (to > from) this.ytext.delete(from, to - from);
        if (k > 0) this.ytext.insert(from, inserted);
      }, 'title-input');
      return;
    }
    let start = this._resolve(b.R[from]); // 起点：右粘
    if (start == null) start = this._resolve(b.L[from]);
    let end = this._resolve(b.L[to]); // 终点：左粘
    if (end == null) end = this._resolve(b.R[to]);
    if (start == null || end == null) {
      this.fallbacks++;
      start = from;
      end = to;
    }
    if (end < start) end = start;
    const curLen = this.ytext.length;
    start = Math.max(0, Math.min(start, curLen));
    end = Math.max(start, Math.min(end, curLen));
    Y.transact(this.doc, () => {
      if (end > start) this.ytext.delete(start, end - start);
      if (k > 0) this.ytext.insert(start, inserted);
    }, 'title-input');

    // 为 next 构造快照（输入框此刻显示的就是 next）
    const nb = {value: next, R: [], L: []};
    for (let i = 0; i < from; i++) {
      nb.R.push(b.R[i]);
      nb.L.push(b.L[i]);
    }
    nb.L.push(b.L[from]);
    nb.R.push(k > 0 ? Y.createRelativePositionFromTypeIndex(this.ytext, start, 0) : b.R[to]);
    for (let j = 1; j < k; j++) {
      nb.R.push(Y.createRelativePositionFromTypeIndex(this.ytext, start + j, 0));
      nb.L.push(Y.createRelativePositionFromTypeIndex(this.ytext, start + j, -1));
    }
    if (k > 0) {
      nb.R.push(b.R[to]);
      nb.L.push(Y.createRelativePositionFromTypeIndex(this.ytext, start + k, -1));
    }
    for (let i = to + 1; i <= prev.length; i++) {
      nb.R.push(b.R[i]);
      nb.L.push(b.L[i]);
    }
    if (nb.R.length !== next.length + 1 || nb.L.length !== next.length + 1) {
      throw new Error(`snapshot length mismatch for ${JSON.stringify(next)}`);
    }
    this._remember(nb);
  }
}

/** 现行草案：直接把显示版本的下标用到当前 Y.Text 上 */
class NaiveBinding {
  constructor(doc) {
    this.doc = doc;
    this.ytext = doc.getText(TITLE);
  }
  input(prev, next) {
    const {from, to, inserted} = diff(prev, next);
    Y.transact(this.doc, () => {
      if (to > from) this.ytext.delete(from, to - from);
      if (inserted.length) this.ytext.insert(from, inserted);
    }, 'title-input');
  }
}

/**
 * 两个独立 Y.Doc（本地 + 远端）。
 * remoteEdit() 把远端的修改用 update 送到本地，但输入框不刷新（显示落后于 Y.Text）。
 */
function createHarness(Binding) {
  const local = new Y.Doc();
  const remote = new Y.Doc();
  const remoteUndo = new Y.UndoManager(remote.getText(TITLE), {
    trackedOrigins: new Set(['remote-peer']),
    captureTimeout: 0, // 实验里几次写入间隔远小于默认的 500ms，关掉合并才能逐个撤销
  });
  const binding = new Binding(local);
  let updatesExchanged = 0;
  return {
    binding,
    local,
    remote,
    get updatesExchanged() {
      return updatesExchanged;
    },
    text: () => local.getText(TITLE).toString(),
    remoteText: () => remote.getText(TITLE).toString(),
    /** 远端编辑并送达本地；UI 未刷新 */
    remoteEdit: (fn) => {
      // 远端动手之前已经看过本地的全部内容
      Y.applyUpdate(remote, Y.encodeStateAsUpdate(local), 'remote');
      Y.transact(remote, () => fn(remote.getText(TITLE), remoteUndo), 'remote-peer');
      Y.applyUpdate(local, Y.encodeStateAsUpdate(remote), 'remote');
      updatesExchanged++;
    },
    /** 本地输入框的用户输入 */
    input: (prev, next) => binding.input(prev, next),
    type: (s) => {
      let prev = binding.ytext.toString();
      for (const ch of s) {
        binding.input(prev, prev + ch);
        prev += ch;
      }
      return prev;
    },
    /** 把本地的修改送回远端，检查收敛 */
    converge: () => {
      Y.applyUpdate(remote, Y.encodeStateAsUpdate(local), 'remote');
      return remote.getText(TITLE).toString() === local.getText(TITLE).toString();
    },
  };
}

const cases = [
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
    'AZD',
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
      h.remoteEdit((t) => t.insert(0, 'X')); // 另一个事务 → 独立 item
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
    ['CDE', 'CDBE'],
  ],
  [
    'T17 无重渲染的输入链上远端删掉了本地刚插入的字',
    (h) => {
      h.type('AB');
      h.input('AB', 'ABQ');
      h.remoteEdit((t) => t.delete(2, 1)); // 远端删掉 Q
      h.input('ABQ', 'ABQP'); // 本地在 Q 后面输入 P
    },
    ['ABP', 'AB'],
  ],
];

let failed = 0;
const out = [];
out.push(`--- 标题下标映射（yjs ${pkg.version}）---`);
for (const [name, scenario, expected] of cases) {
  const exp = Array.isArray(expected) ? expected : [expected];
  const mappedH = createHarness(TitleBinding);
  scenario(mappedH);
  const naiveH = createHarness(NaiveBinding);
  scenario(naiveH);
  const mapped = mappedH.text();
  const naive = naiveH.text();
  const ok = exp.includes(mapped);
  const naiveOk = exp.includes(naive);
  if (!ok) failed++;
  out.push(
    `${ok ? 'PASS' : 'FAIL'} | 映射=${JSON.stringify(mapped)} | 朴素=${JSON.stringify(naive)}${naiveOk ? '' : ' ✗'} | 期望=${exp.join(' 或 ')}${mappedH.binding.fallbacks ? ` | 走兜底 ${mappedH.binding.fallbacks} 次` : ''} | 收敛=${mappedH.converge() ? '是' : '否'} | ${name}`,
  );
}
out.push(`映射方案失败数：${failed} / ${cases.length}`);

{
  const doc = new Y.Doc();
  const t = doc.getText(TITLE);
  t.insert(0, 'AB');
  const r = (p) => Y.createAbsolutePositionFromRelativePosition(p, doc).index;
  const R1 = Y.createRelativePositionFromTypeIndex(t, 1, 0);
  const L1 = Y.createRelativePositionFromTypeIndex(t, 1, -1);
  out.push('--- assoc 语义 ---');
  out.push(`文本 "AB" 的边界 1：创建时 assoc=0 → ${r(R1)}，assoc=-1 → ${r(L1)}`);
  t.insert(1, 'X');
  out.push(`在该边界处插入 X（AXB）之后：assoc=0 → ${r(R1)}，assoc=-1 → ${r(L1)}`);
  const doc2 = new Y.Doc();
  const t2 = doc2.getText(TITLE);
  t2.insert(0, 'AB');
  const r2 = (p) => Y.createAbsolutePositionFromRelativePosition(p, doc2).index;
  const R0 = Y.createRelativePositionFromTypeIndex(t2, 0, 0);
  const L0 = Y.createRelativePositionFromTypeIndex(t2, 0, -1);
  const R2 = Y.createRelativePositionFromTypeIndex(t2, 2, 0);
  const L2 = Y.createRelativePositionFromTypeIndex(t2, 2, -1);
  t2.insert(0, 'X');
  t2.insert(3, 'Z');
  out.push(`开头边界 0：assoc=0 → ${r2(R0)}，assoc=-1 → ${r2(L0)}（文本 XABZ）`);
  out.push(`末尾边界 2：assoc=0 → ${r2(R2)}，assoc=-1 → ${r2(L2)}（文本 XABZ）`);
  const RB = Y.createRelativePositionFromTypeIndex(t2, 2, 0); // 贴住 B（此时在下标 2）
  t2.delete(1, 1); // 删掉 A
  out.push(`删掉 A 之后（XBZ）：贴住 B 的位置 → ${r2(RB)}（跟随到 B 的新下标）`);
  const doc3 = new Y.Doc();
  const t3 = doc3.getText(TITLE);
  t3.insert(0, 'AB');
  const r3 = (p) => Y.createAbsolutePositionFromRelativePosition(p, doc3).index;
  const RA = Y.createRelativePositionFromTypeIndex(t3, 0, 0); // 贴住 A
  t3.delete(0, 1);
  out.push(`引用的字（A）被删除后：解析结果 = ${r3(RA)}（不是 null；文本 "B"，A 原来的位置是 0）`);
}

console.log(out.join('\n'));
