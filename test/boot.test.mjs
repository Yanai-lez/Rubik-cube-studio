import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const template = fs.readFileSync(new URL('../src/index.template.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const build = fs.readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');

test('a service-worker update never reloads the page under the user', () => {
  assert.ok(!template.includes('location.reload'), 'no self-refresh on controllerchange');
  assert.ok(template.includes('controllerchange'), 'update is still announced');
  assert.ok(template.includes('Update ready'), 'announced as applying next visit');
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
