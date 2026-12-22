// Interface translation. The app keeps producing English; this layer translates what is on screen and
// remembers the English original, so switching language needs no reload and touches no app logic.
// To add a language: add src/lang/<code>.json (same keys as the others) and one line in LANGS.
// Keys are the English text. {0}, {1}… match any text (translated in turn); {n}, {m} match numbers only.
import he from './lang/he.json';
import ar from './lang/ar.json';
import es from './lang/es.json';
import fr from './lang/fr.json';
import de from './lang/de.json';

export const LANGS = [
  { code: 'en', name: 'English', dir: 'ltr', dict: {} },
  { code: 'he', name: 'עברית', dir: 'rtl', dict: he },
  { code: 'ar', name: 'العربية', dir: 'rtl', dict: ar },
  { code: 'es', name: 'Español', dir: 'ltr', dict: es },
  { code: 'fr', name: 'Français', dir: 'ltr', dict: fr },
  { code: 'de', name: 'Deutsch', dir: 'ltr', dict: de },
];
export const STORAGE_KEY = 'cubestudio.lang';

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const hasSlot = /\{(\d|n|m)\}/;

export function createTranslator(dict) {
  const patterns = Object.keys(dict).filter((k) => hasSlot.test(k))
    .map((key) => {
      const order = [];
      const source = key.split(/\{(\d|n|m)\}/).map((part, i) => {
        if (i % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        order.push(part);
        return /\d/.test(part) ? '(.+?)' : '([0-9][0-9.,]*)';
      }).join('');
      return { re: new RegExp('^' + source + '$'), order, out: dict[key], weight: key.replace(/\{.\}/g, '').length };
    })
    .sort((a, b) => b.weight - a.weight);

  const find = (key, depth) => {
    if (Object.hasOwn(dict, key)) return dict[key];
    if (depth > 4) return null;
    for (const p of patterns) {
      const m = p.re.exec(key);
      if (!m) continue;
      const got = {};
      p.order.forEach((slot, i) => { got[slot] = find(m[i + 1], depth + 1) ?? m[i + 1]; });
      return p.out.replace(/\{(\d|n|m)\}/g, (all, slot) => got[slot] ?? all);
    }
    for (const sep of [' · ', ', ']) {
      if (!key.includes(sep)) continue;
      const parts = key.split(sep), done = parts.map((x) => find(x, depth + 1));
      if (done.some((x) => x != null)) return done.map((x, i) => x ?? parts[i]).join(sep);
    }
    return null;
  };
  return (text) => find(norm(text), 0);
}

// Move notation and other Latin runs keep their own left-to-right order inside right-to-left sentences.
const isolate = (s) => s.replace(/[A-Za-z0-9(<][A-Za-z0-9 '’()<>,+×\-]*[A-Za-z0-9'’)>]|[A-Za-z]['’]?/g, '\u2066$&\u2069');

export function initLanguage() {
  const root = document.documentElement;
  const select = document.getElementById('langSelect');
  if (!select) return;
  for (const l of LANGS) select.append(new Option(l.name, l.code));

  const ATTRS = ['title', 'aria-label', 'placeholder'];
  const seen = new WeakMap(); // node -> { slot: { src, out } }
  const title = document.title;
  let current = LANGS[0], translate = () => null;

  const render = (node, slot, now, write) => {
    let slots = seen.get(node);
    if (!slots) seen.set(node, (slots = {}));
    let rec = slots[slot];
    if (!rec || now !== rec.out) rec = slots[slot] = { src: now, out: now }; // the app wrote something new
    let out = rec.src;
    const hit = current.code === 'en' ? null : translate(rec.src);
    if (hit != null) {
      const [, lead, , tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(rec.src);
      out = lead + (current.dir === 'rtl' ? isolate(hit) : hit) + tail;
    }
    rec.out = out;
    if (out !== now) write(out);
  };
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) { render(node, 'text', node.nodeValue, (v) => { node.nodeValue = v; }); return; }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script, style, [data-no-i18n]')) return;
    for (const a of ATTRS) if (node.hasAttribute(a)) render(node, a, node.getAttribute(a), (v) => node.setAttribute(a, v));
    node.childNodes.forEach(visit);
  };
  const apply = (code) => {
    current = LANGS.find((l) => l.code === code) || LANGS[0];
    translate = createTranslator(current.dict);
    root.lang = current.code;
    root.dir = current.dir;
    select.value = current.code;
    document.title = current.code === 'en' ? title : translate(title) ?? title;
    visit(document.body);
  };

  let saved = 'en';
  try { saved = localStorage.getItem(STORAGE_KEY) || 'en'; } catch { /* storage may be unavailable */ }
  apply(saved);
  select.addEventListener('change', () => {
    apply(select.value);
    try { localStorage.setItem(STORAGE_KEY, current.code); } catch { /* storage may be unavailable */ }
  });
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(visit);
      else if (r.target.parentElement?.closest('[data-no-i18n]')) continue;
      else visit(r.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
