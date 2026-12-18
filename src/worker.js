// worker.js — keeps table building and searching off the page's main thread.
import { solveCube, warm } from './solver-api.js';

self.onmessage = (e) => {
  const { id, cmd, f, opts } = e.data;
  if (cmd === 'warm') { warm(opts && opts.size); self.postMessage({ id, result: { ok: true } }); return; }
  if (cmd === 'solve') self.postMessage({ id, result: solveCube(f, opts) });
};
