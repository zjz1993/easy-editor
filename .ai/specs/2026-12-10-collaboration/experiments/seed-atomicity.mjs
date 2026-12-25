// 实验：初始化写入的原子性。spec 第三轮复核 F38 / Q34 的证据之一。
// 只读使用仓库里安装的 yjs@13.6.32，不修改仓库内任何文件。
// 运行（需要 Node 20+，任意工作目录均可）：
//   node .ai/specs/2026-12-10-collaboration/experiments/seed-atomicity.mjs
import {fileURLToPath} from 'node:url';
// 仓库根目录按脚本位置推导：脚本在 <仓库>/.ai/specs/2026-12-10-collaboration/experiments/ 下
const REPO = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '');
const Y = await import(
  `${REPO}/node_modules/.pnpm/yjs@13.6.32/node_modules/yjs/dist/yjs.mjs`
);
const out = [];

// S1：现行草案——先写标记，转换过程中抛错
{
  const doc = new Y.Doc();
  let updateEvents = 0;
  doc.on('update', () => {
    updateEvents += 1;
  });
  const meta = doc.getMap('textory');
  const title = doc.getText('textory:title');
  let threw = false;
  try {
    Y.transact(doc, () => {
      meta.set('initialized', true); // 标记
      title.insert(0, '种子标题');
      throw new Error('正文转换失败'); // prosemirrorToYXmlFragment 在这里出错
    }, 'textory-collab-seed');
  } catch {
    threw = true;
  }
  out.push(
    `S1 事务中途抛错：标记=${meta.get('initialized')}，标题=${JSON.stringify(title.toString())}，已广播 update 次数=${updateEvents}，异常向上抛出=${threw}`,
  );
}

// S2：临时文档——解析与转换全部在临时 Y.Doc 上完成，成功后才把完整 update 应用到目标文档
{
  const target = new Y.Doc();
  const build = (fail) => {
    const temp = new Y.Doc();
    temp.getText('textory:title'); // 占位，保证根类型存在
    Y.transact(temp, () => {
      temp.getText('textory:title').insert(0, '种子标题');
      temp.getMap('textory').set('initialized', true);
      if (fail) throw new Error('非法种子');
    }, 'textory-collab-seed');
    return Y.encodeStateAsUpdate(temp);
  };
  // 第一次：非法种子
  let failed = false;
  try {
    Y.applyUpdate(target, build(true), 'textory-collab-seed');
  } catch {
    failed = true;
  }
  const afterFailure = {
    marker: target.getMap('textory').get('initialized'),
    title: target.getText('textory:title').toString(),
  };
  // 第二次：换正确种子重试
  let updateEvents = 0;
  target.on('update', () => {
    updateEvents += 1;
  });
  Y.applyUpdate(target, build(false), 'textory-collab-seed');
  out.push(
    `S2 临时文档：非法种子失败=${failed}，失败后目标文档=${JSON.stringify(afterFailure)}；换正确种子重试：update 次数=${updateEvents}，标记=${target.getMap('textory').get('initialized')}，标题=${JSON.stringify(target.getText('textory:title').toString())}`,
  );
}

// S3：按 y-tiptap 的方式建 UndoManager（只收录 y-sync 来源），种子不进撤销栈
{
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('default');
  const originKey = {key: 'y-sync$'};
  const um = new Y.UndoManager(fragment, {
    trackedOrigins: new Set([originKey]),
    captureTransaction: (tr) => tr.meta.get('addToHistory') !== false,
  });
  Y.transact(doc, () => {
    const p = new Y.XmlElement('paragraph');
    p.insert(0, [new Y.XmlText('种子')]);
    fragment.insert(0, [p]);
    doc.getMap('textory').set('initialized', true);
  }, 'textory-collab-seed');
  const afterSeed = um.undoStack.length;
  Y.transact(doc, () => fragment.get(0).insert(0, [new Y.XmlText('本地输入')]), originKey);
  out.push(`S3 撤销栈：种子写入后=${afterSeed}，本地输入后=${um.undoStack.length}`);
}

console.log(out.join('\n'));
