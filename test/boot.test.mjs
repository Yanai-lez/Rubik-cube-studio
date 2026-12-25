import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const template = fs.readFileSync(new URL('../src/index.template.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const build = fs.readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../pwa/sw.js', import.meta.url), 'utf8');

test('a stale page updates promptly, once, and never under the user\'s fingers', () => {
  // Regression: after PR #55 removed the 15s button, Yanai's phone still
  // showed it — the CDN served the old index.html and the update toast only
  // promised the *next* visit.
  assert.ok(template.includes('name="cube-studio-build" content="__BUILD_VERSION__"'), 'page carries its build version');
  assert.ok(build.includes("replaceAll('__BUILD_VERSION__', buildVersion)"), 'build stamps the version into the page');
  assert.ok(build.includes("replaceAll('__VERSION__', buildVersion)"), 'same version stamps the service worker');
  assert.ok(sw.includes('__cube_fresh'), 'navigation/precache fetches bypass the CDN edge cache');
  assert.ok(sw.includes("req.mode === 'navigate'"), 'navigations are network-first');
  assert.ok(sw.includes('cube-studio-version'), 'worker reports its version to open pages');
  assert.ok(template.includes('version === pageBuild'), 'a current page never reloads');
  assert.ok(template.includes('!interacted'), 'no reload after the user touches anything');
  assert.ok(template.includes('cubestudio.updateReloadedFor'), 'at most one update reload per build per session');
  assert.equal(template.match(/location\.reload\(\)/g).length, 1, 'exactly one guarded reload path');
  assert.ok(template.includes('Update ready'), 'interacted pages still get the next-visit announcement');
  for (const lang of ['he', 'ar', 'es', 'fr', 'de']) assert.ok(template.includes(lang + ':'), 'update announcement in ' + lang);
});

test('language, theme and puzzle restore before first paint', () => {
  const boot = template.indexOf("root.classList.add('booting')");
  assert.ok(template.includes('<html lang="en" dir="ltr" class="booting">'), 'shell hidden from the very first byte');
  const crit = template.indexOf('id="boot-critical"');
  assert.ok(crit > -1 && crit < template.indexOf('rel="manifest"'), 'critical boot CSS is first in head');
  assert.ok(template.includes('html.booting #app{display:none!important}'), 'skeleton can never paint');
  assert.ok(template.includes('id="boot"'), 'logo loading screen instead of English shell');
  assert.ok(boot > -1 && boot < template.indexOf('/*__CSS__*/'), 'boot script runs in head, before main CSS');
  assert.ok(template.includes("localStorage.getItem('cubestudio.lang')"));
  assert.ok(template.includes("localStorage.getItem('cubestudio.settings')"));
  assert.ok(app.indexOf('initLanguage();') < app.indexOf('initChrome();'), 'language applied before chrome renders');
  assert.ok(app.includes("classList.remove('booting')"), 'shell revealed once ready');
});

test('bundles ship minified so first load parses faster', () => {
  assert.ok(build.includes('minify: true'));
});
