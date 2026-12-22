// Every language must have the same strings, with the same placeholders.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (c) => JSON.parse(fs.readFileSync(new URL(`../src/lang/${c}.json`, import.meta.url)));
const slots = (s) => (s.match(/\{(\d|n|m)\}/g) || []).sort().join();
const base = read('he');

for (const code of ['he', 'ar', 'es', 'fr', 'de']) {
  test(`translation ${code} is complete`, () => {
    const d = read(code);
    assert.deepEqual(Object.keys(d).sort(), Object.keys(base).sort());
    for (const [key, value] of Object.entries(d)) {
      assert.ok(value.trim(), `empty: ${key}`);
      assert.equal(slots(value), slots(key), `placeholders: ${key}`);
    }
  });
}
