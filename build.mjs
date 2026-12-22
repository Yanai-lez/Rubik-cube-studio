// Bundles src/ into dist/: one index.html with everything inlined, plus three.min.js beside it (two web fonts load from Google).
import { build } from 'esbuild';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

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
fs.copyFileSync('node_modules/three/build/three.min.js', 'dist/three.min.js');
fs.copyFileSync('pwa/manifest.webmanifest', 'dist/manifest.webmanifest');
fs.copyFileSync('assets/cube-studio-logo.svg', 'dist/logo.svg');
fs.cpSync('pwa/icons', 'dist/icons', { recursive: true });
// The cache name follows the content, so every new build replaces the old cache on users' devices.
const version = createHash('sha256').update(html);
for (const f of ['dist/manifest.webmanifest', 'dist/logo.svg', 'dist/three.min.js', ...fs.readdirSync('dist/icons').sort().map((n) => 'dist/icons/' + n)]) version.update(fs.readFileSync(f));
fs.writeFileSync('dist/sw.js', fs.readFileSync('pwa/sw.js', 'utf8').replace('__VERSION__', version.digest('hex').slice(0, 12)));
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB (app ${(app.length / 1024).toFixed(0)} KB, worker ${(worker.length / 1024).toFixed(0)} KB)`);
