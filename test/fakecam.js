// Injected before the page loads (by test/e2e.mjs, camera section): a fake webcam whose picture the test controls.
// __fakeCam.show(colours, N, { shade, jitter }) holds a face up to it; __fakeCam.hide() takes it away; window.__camBlocked = true refuses access.
(() => {
  const HEX = ['#f5f5f2', '#e2223a', '#10b15a', '#ffd60a', '#ff8412', '#1c5fe6'];
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480;
  const g = cv.getContext('2d');
  let face = null, N = 3, shade = 1, jitter = 0, t = 0;
  function paint() {
    t++;
    // a busy background that keeps changing a little
    g.fillStyle = '#5b5348'; g.fillRect(0, 0, 640, 480);
    for (let i = 0; i < 30; i++) { g.fillStyle = `hsl(${(i * 37 + t) % 360} 20% ${30 + (i * 13) % 30}%)`; g.fillRect((i * 97 + t * 3) % 640, (i * 53) % 480, 60, 40); }
    if (face) {
      const side = Math.round(480 * 0.62) + 14, x0 = (640 - side) / 2 + jitter, y0 = (480 - side) / 2 - jitter / 2, cell = side / N;
      g.fillStyle = '#0c0d10'; g.beginPath(); g.roundRect(x0 - 6, y0 - 6, side + 12, side + 12, 18); g.fill();
      face.forEach((c, i) => {
        const r = Math.floor(i / N), k = i % N;
        g.fillStyle = HEX[c]; g.beginPath(); g.roundRect(x0 + k * cell + cell * 0.07, y0 + r * cell + cell * 0.07, cell * 0.86, cell * 0.86, cell * 0.12); g.fill();
        // a little glare and noise
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x0 + k * cell + cell * 0.15, y0 + r * cell + cell * 0.12, cell * 0.2, cell * 0.08);
      });
      if (shade !== 1) { g.fillStyle = shade < 1 ? `rgba(0,0,0,${1 - shade})` : `rgba(255,255,255,${shade - 1})`; g.fillRect(0, 0, 640, 480); }
    }
  }
  setInterval(paint, 40); paint();
  const stream = cv.captureStream(25);
  window.__fakeCam = { show(f, n, opts = {}) { face = f; N = n || N; shade = opts.shade || 1; jitter = opts.jitter || 0; paint(); }, hide() { face = null; paint(); } };
  const md = navigator.mediaDevices || (navigator.mediaDevices = {});
  md.getUserMedia = async () => { if (window.__camBlocked) { const e = new Error('blocked'); e.name = 'NotAllowedError'; throw e; } return stream; };
})();
