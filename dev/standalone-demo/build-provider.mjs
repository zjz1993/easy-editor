// Development-only adapter. Run with pnpm --filter standalone-demo build:provider.
import {build} from 'esbuild';
import {copyFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const cwd = fileURLToPath(new URL('.', import.meta.url));
await mkdir(cwd + 'dist', {recursive: true});
for (const pkg of ['react', 'react-dom']) {
  await copyFile(cwd + 'node_modules/' + pkg + '/umd/' + pkg + '.production.min.js', cwd + 'dist/' + pkg + '.js');
}

const result = await build({
  absWorkingDir: cwd,
  stdin: {
    contents: 'export {HocuspocusProvider} from "@hocuspocus/provider";',
    resolveDir: cwd,
  },
  bundle: true,
  format: 'iife',
  globalName: 'adapter',
  target: 'es2018',
  minify: true,
  metafile: true,
  outfile: 'dist/provider.js',
  banner: {js: `(function(w){
    if (!w.TextoryCollab || !w.TextoryCollab.Y) return console.warn('[provider] Missing TextoryCollab.Y');
  `},
  footer: {js: 'w.HocuspocusProvider = adapter.HocuspocusProvider;})(window);'},
  plugins: [{
    name: 'share-yjs',
    setup(api) {
      api.onResolve({filter: /^yjs$/}, () => ({path: 'yjs', namespace: 'shared'}));
      api.onLoad({filter: /.*/, namespace: 'shared'}, () => ({
        contents: 'module.exports = window.TextoryCollab.Y;',
      }));
    },
  }],
});
if (Object.keys(result.metafile.inputs).some(path => path.includes('node_modules/yjs/'))) {
  throw Error('Provider bundled its own Yjs');
}
