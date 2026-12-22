// Turns the side-by-side tables in this folder into src/lang/<code>.json. Run: node tools/i18n/build.mjs
import fs from 'node:fs';
const dir = new URL('.', import.meta.url), codes = ['he', 'ar', 'es', 'fr', 'de'];
const out = Object.fromEntries(codes.map((c) => [c, {}]));
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).sort()) {
  fs.readFileSync(new URL(file, dir), 'utf8').split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    const cols = line.split('¦');
    if (cols.length !== codes.length + 1) throw new Error(`${file}:${i + 1}: expected ${codes.length + 1} columns`);
    codes.forEach((c, k) => { out[c][cols[0]] = cols[k + 1]; });
  });
}
for (const c of codes) fs.writeFileSync(new URL(`../../src/lang/${c}.json`, dir), JSON.stringify(out[c], null, 1) + '\n');
console.log(`${Object.keys(out.he).length} strings × ${codes.length} languages`);
