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
  assert.ok(boot > -1 && boot < template.indexOf('<style>'), 'boot script runs in head, before CSS paint');
  assert.ok(template.includes("localStorage.getItem('cubestudio.lang')"));
  assert.ok(template.includes("localStorage.getItem('cubestudio.settings')"));
  assert.ok(app.indexOf('initLanguage();') < app.indexOf('initChrome();'), 'language applied before chrome renders');
  assert.ok(app.includes("classList.remove('booting')"), 'shell revealed once ready');
});

test('bundles ship minified so first load parses faster', () => {
  assert.ok(build.includes('minify: true'));
});
