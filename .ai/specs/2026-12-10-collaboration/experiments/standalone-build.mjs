// P3-0 only. Build in memory against the workspace dist files. No release entry is changed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const standalone = resolve(root, 'packages/standalone');
const collab = resolve(root, 'packages/editor-collab');
const demo = resolve(root, 'dev/editor-demo');
const require = createRequire(resolve(standalone, 'package.json'));
const {build} = require('esbuild');

// Every non-React import of editor-collab crosses this boundary. Keep the exports narrow.
const shared = {
  '@textory/editor': ['default'],
  '@textory/editor-common': ['IntlComponent', 'initIntl'],
  '@tiptap/core': ['Editor', 'Extension', 'createNodeFromContent'],
  '@tiptap/extension-collaboration': ['Collaboration'],
  '@tiptap/pm/state': ['Plugin'],
  '@tiptap/pm/model': ['Node'],
  '@tiptap/y-tiptap': ['yCursorPlugin', 'yCursorPluginKey', 'ySyncPluginKey',
    'yDocToProsemirrorJSON', 'prosemirrorToYXmlFragment'],
  yjs: ['Doc', 'XmlElement', 'applyUpdate', 'encodeStateAsUpdate', 'encodeStateVector',
    'mergeUpdates', 'createRelativePositionFromTypeIndex', 'createAbsolutePositionFromRelativePosition'],
};

function bridgeSource() {
  return Object.entries(shared).map(([key, names], i) =>
    `import * as m${i} from '${key}';\nexport const part${i} = {${
      names.map(name => `${name}: m${i}.${name}`).join(',')
    }};`
  ).join('\n');
}

function globals(bridge) {
  const sources = new Map();
  function expose(id, value, names) {
    const defaultValue = id === '@textory/editor' ? value + '.default' : value;
    sources.set(id, names.map(name =>
      name === 'default' ? `export default ${defaultValue};` : `export const ${name} = ${value}.${name};`
    ).join('\n'));
  }
  expose('react', 'window.React', ['default', ...Object.keys(require('react'))]);
  expose('react-dom', 'window.ReactDOM', ['default', ...Object.keys(require('react-dom'))]);
  expose('react-dom/client', 'window.ReactDOM', ['createRoot', 'hydrateRoot']);
  sources.set('react/jsx-runtime', `
    export const Fragment = window.React.Fragment;
    export const jsx = (type, props, key) =>
      window.React.createElement(type, key === undefined ? props : {...props, key});
    export const jsxs = jsx;`);
  if (bridge === 'editor') {
    // Provider adapters only need a Yjs export. No access to Tiptap or React internals.
    expose('yjs', 'window.P3Editor.Y', shared.yjs);
  } else if (bridge === 'base') {
    Object.entries(shared).forEach(([key, names], i) => expose(key, 'window.P3Base.part' + i, names));
  }
  return {
    name: 'p3-globals',
    setup(api) {
      api.onResolve({filter: /^(react|@textory|@tiptap|yjs)/}, ({path}) =>
        sources.has(path) ? {path, namespace: 'global'} : undefined);
      api.onLoad({filter: /.*/, namespace: 'global'}, ({path}) => ({contents: sources.get(path)}));
    },
  };
}

async function bundle(globalName, contents, bridge) {
  const {outputFiles, metafile} = await build({
    stdin: {contents, resolveDir: collab},
    nodePaths: [resolve(demo, 'node_modules')],
    bundle: true, write: false, metafile: true, format: 'iife', globalName,
    minify: true, target: 'es2018', platform: 'browser', jsx: 'automatic', legalComments: 'none',
    loader: {'.png': 'dataurl', '.jpg': 'dataurl', '.jpeg': 'dataurl', '.svg': 'dataurl'},
    plugins: [globals(bridge)],
  });
  const inputs = Object.keys(Object.values(metafile.outputs)[0].inputs);
  return {js: outputFiles[0].contents, inputs};
}

// Check emitted code, not just the set of files visited by the resolver.
function verifyGraph(parts) {
  const owners = new Map();
  for (const [part, {inputs}] of Object.entries(parts)) {
    for (const path of inputs) {
      const [pkg, sub] = path.split('node_modules/').pop().split('/');
      if (!path.includes('node_modules/')) continue;
      assert(!['react', 'react-dom'].includes(pkg), path);
      if (!/^(@tiptap|prosemirror-|yjs$)/.test(pkg)) continue;
      const name = pkg === '@tiptap' ? pkg + '/' + sub : pkg;
      const location = part + ':' + path.split('/' + name + '/').shift();
      assert.equal(owners.get(name) ?? location, location, 'Duplicate ' + name);
      owners.set(name, location);
      assert(!/\.cjs$/.test(path), path);
    }
  }
  for (const name of ['@tiptap/core', '@tiptap/y-tiptap', '@tiptap/extension-collaboration',
    'prosemirror-model', 'prosemirror-state', 'prosemirror-view', 'yjs']) {
    assert(owners.get(name)?.startsWith(Object.keys(parts)[0] + ':'), name);
  }
  console.log(Object.keys(parts).join(' + '), owners.size, 'singleton packages');
}

export async function buildExperiment() {
  const ordinary = `import Textory from '../standalone/src/index.ts'; window.Textory = Textory;`;
  const client = `
    export {CollabEditor} from './dist/index.mjs';
    export {createElement} from 'react';
    export {Editor} from '@tiptap/core';
    export {Node} from '@tiptap/pm/model';
    export {Plugin} from '@tiptap/pm/state';
    export {ySyncPluginKey} from '@tiptap/y-tiptap';
    export {Doc} from 'yjs';`;
  const network = `
    export {HocuspocusProvider} from '@hocuspocus/provider';
    export {Doc as ProviderDoc} from 'yjs';`;
  const baseline = await bundle('P3Plain', ordinary);
  const base = await bundle('P3Base', ordinary + bridgeSource());
  const addon = await bundle('P3Client', client, 'base');
  const provider = await bundle('P3Provider', network, 'base');
  const editor = await bundle('P3Editor', ordinary + client + "export * as Y from 'yjs';");
  const adapter = await bundle('P3Adapter', network, 'editor');
  const merged = await bundle('P3Combined', ordinary + client + network);
  verifyGraph({base, addon, provider});
  verifyGraph({editor, adapter});
  verifyGraph({merged});
  const overlaps = adapter.inputs.filter(path => editor.inputs.includes(path));
  assert(overlaps.every(path => path.includes('/lib0/') || path === '<stdin>'), overlaps.join(', '));
  console.log('editor/adapter overlapping lib0 modules', overlaps.filter(path => path.includes('/lib0/')).length);
  console.log('ordinary editor already includes', baseline.inputs.filter(path =>
    /\/(yjs|@tiptap\/(y-tiptap|extension-collaboration))\//.test(path)).map(p => p.split('node_modules/').pop()));
  const sizes = {};
  const measure = (js) => ({bytes: js.length, gzip: gzipSync(js, {level: 9}).length});
  for (const id of ['standalone', 'externals']) {
    sizes[id] = measure(readFileSync(resolve(standalone, 'dist/textory.' + id + '.min.js')));
  }
  for (const [id, {js}] of Object.entries({baseline, base, addon, provider, editor, adapter, merged})) sizes[id] = measure(js);
  console.table(sizes);
  return {
    'react.js': readFileSync(resolve(standalone, 'node_modules/react/umd/react.production.min.js')),
    'react-dom.js': readFileSync(resolve(standalone, 'node_modules/react-dom/umd/react-dom.production.min.js')),
    'editor.css': readFileSync(resolve(standalone, 'dist/textory.min.css')),
    'collab.css': readFileSync(resolve(collab, 'dist/index.css')),
    'editor.js': editor.js, 'adapter.js': adapter.js,
    'base.js': base.js, 'client.js': addon.js, 'provider.js': provider.js, 'merged.js': merged.js,
  };
}
