// Bundles src/ into dist/: one index.html with everything inlined, plus three.min.js beside it (two web fonts load from Google).
import { build } from 'esbuild';
import fs from 'node:fs';

const bundle = async (entry) => {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none', charset: 'utf8' });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
};
const [app, worker] = await Promise.all([bundle('src/app.js'), bundle('src/worker.js')]);
const css = fs.readFileSync('src/style.css', 'utf8');
const html = fs.readFileSync('src/index.template.html', 'utf8')
  .replace('/*__CSS__*/', () => css)
  .replace('__WORKER_SRC__', () => worker)
  .replace('/*__APP__*/', () => app);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
fs.copyFileSync('node_modules/three/build/three.min.js', 'dist/three.min.js');\nfs.copyFileSync('pwa/manifest.webmanifest', 'dist/manifest.webmanifest');\nfs.copyFileSync('pwa/sw.js', 'dist/sw.js');
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB (app ${(app.length / 1024).toFixed(0)} KB, worker ${(worker.length / 1024).toFixed(0)} KB)`);
