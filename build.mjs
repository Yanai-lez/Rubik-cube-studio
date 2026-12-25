// Bundles src/ into dist/: one index.html with everything inlined, plus three.min.js beside it (fonts are copied beside it).
import { build } from 'esbuild';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const bundle = async (entry) => {
  const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none', charset: 'utf8' });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
};
const [app, worker] = await Promise.all([bundle('src/app.js'), bundle('src/worker.js')]);
const css = fs.readFileSync('src/style.css', 'utf8');
// Fonts ship with the app (no network needed for the first paint, and they work offline).
const FONT = 'node_modules/@fontsource-variable';
fs.mkdirSync('dist/fonts', { recursive: true });
const fontFiles = { 'rubik.woff2': `${FONT}/rubik/files/rubik-latin-wght-normal.woff2`, 'martian-wght.woff2': `${FONT}/martian-mono/files/martian-mono-latin-wght-normal.woff2`, 'martian-wdth.woff2': `${FONT}/martian-mono/files/martian-mono-latin-wdth-normal.woff2` };
for (const [name, src] of Object.entries(fontFiles)) fs.copyFileSync(src, `dist/fonts/${name}`);
const fonts = `@font-face{font-family:"Rubik";src:url(./fonts/rubik.woff2) format("woff2");font-weight:400 800;font-display:swap}
@font-face{font-family:"Martian Mono";src:url(./fonts/martian-wght.woff2) format("woff2");font-weight:100 800;font-display:swap}
@font-face{font-family:"Martian Mono";src:url(./fonts/martian-wdth.woff2) format("woff2");font-stretch:75% 112.5%;font-display:swap}`;
const html = fs.readFileSync('src/index.template.html', 'utf8')
  .replace('/*__FONTS__*/', () => fonts)
  .replace('/*__CSS__*/', () => css)
  .replace('__WORKER_SRC__', () => worker)
  .replace('/*__APP__*/', () => app);
fs.mkdirSync('dist', { recursive: true });
// The 2×2×4 used to be its own page; old links now open it inside the app.
const towerHtml = fs.readFileSync('src/tower.template.html', 'utf8');
fs.writeFileSync('dist/tower.html', towerHtml);
fs.copyFileSync('node_modules/three/build/three.min.js', 'dist/three.min.js');
fs.copyFileSync('pwa/manifest.webmanifest', 'dist/manifest.webmanifest');
fs.copyFileSync('assets/cube-studio-logo.svg', 'dist/logo.svg');
fs.cpSync('pwa/icons', 'dist/icons', { recursive: true });
// The cache name follows the content, so every new build replaces the old
// cache on users' devices. The same version is embedded in index.html so an
// open stale page can recognise a newer service worker (see pwa/sw.js).
const swSource = fs.readFileSync('pwa/sw.js', 'utf8');
const version = createHash('sha256').update(html).update(towerHtml).update(swSource);
for (const f of ['dist/manifest.webmanifest', 'dist/logo.svg', 'dist/three.min.js', ...fs.readdirSync('dist/icons').sort().map((n) => 'dist/icons/' + n), ...fs.readdirSync('dist/fonts').sort().map((n) => 'dist/fonts/' + n)]) version.update(fs.readFileSync(f));
const buildVersion = version.digest('hex').slice(0, 12);
const finalHtml = html.replaceAll('__BUILD_VERSION__', buildVersion);
fs.writeFileSync('dist/index.html', finalHtml);
fs.writeFileSync('dist/sw.js', swSource.replaceAll('__VERSION__', buildVersion));
console.log(`dist/index.html ${(finalHtml.length / 1024).toFixed(0)} KB (app ${(app.length / 1024).toFixed(0)} KB, worker ${(worker.length / 1024).toFixed(0)} KB, build ${buildVersion})`);
