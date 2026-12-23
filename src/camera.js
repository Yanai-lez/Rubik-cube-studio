// camera.js — the webcam: start and stop it, and read the colours inside the guide square.
// Frames are read as the camera sends them (not mirrored), so the grid is the face as seen from the front.

const CELL = 24; // pixels per sticker when sampling

export function createCamera(video) {
  let stream = null;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const api = {
    get on() { return !!stream; },
    get ready() { return !!stream && video.readyState >= 2 && video.videoWidth > 0; },
    get size() { return { w: video.videoWidth, h: video.videoHeight }; },
    /** Ask for the camera. Rejects with the browser's error (NotAllowedError, NotFoundError, …). */
    async start(facing = 'environment') {
      if (stream) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const e = new Error('no camera API'); e.name = window.isSecureContext === false ? 'InsecureContext' : 'NotSupported'; throw e;
      }
      let s;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        if (!e || (e.name !== 'OverconstrainedError' && e.name !== 'NotFoundError')) throw e;
        s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      }
      stream = s;
      video.srcObject = s;
      video.muted = true; video.playsInline = true;
      try { await video.play(); } catch (_) { /* plays once it has a frame */ }
    },
    stop() {
      if (!stream) return;
      for (const t of stream.getTracks()) t.stop();
      stream = null; video.srcObject = null;
    },
    /** The guide square, in video pixels. */
    guide(cols = 1, rows = cols) {
      const w = video.videoWidth, h = video.videoHeight, long = Math.max(cols, rows);
      // a tall face (2×4) gets a taller frame, so its stickers are not tiny
      const side = Math.min(w, h) * (cols === rows ? 0.62 : 0.84), cell = side / long;
      const wide = Math.round(cell * cols), tall = Math.round(cell * rows);
      return { x: Math.round((w - wide) / 2), y: Math.round((h - tall) / 2), wide, tall, side: Math.round(side), w, h };
    },
    /**
     * Colours of a cols×rows grid inside the guide square, row by row as the camera sees it.
     * Each cell is the median of its middle, so edges, glare spots and the black gaps count for little.
     * Returns { rgbs, rough } where rough is how uneven each cell is (high: not a flat sticker).
     */
    sample(cols, rows = cols) {
      if (!api.ready) return null;
      const gd = api.guide(cols, rows), px = CELL * cols, py = CELL * rows;
      if (canvas.width !== px || canvas.height !== py) { canvas.width = px; canvas.height = py; }
      g.drawImage(video, gd.x, gd.y, gd.wide, gd.tall, 0, 0, px, py);
      const data = g.getImageData(0, 0, px, py).data;
      const rgbs = [], rough = [], lo = Math.round(CELL * 0.27), hi = Math.round(CELL * 0.73);
      const ch = [[], [], []];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        ch[0].length = ch[1].length = ch[2].length = 0;
        for (let y = r * CELL + lo; y < r * CELL + hi; y++) for (let x = c * CELL + lo; x < c * CELL + hi; x++) {
          const k = (y * px + x) * 4;
          ch[0].push(data[k]); ch[1].push(data[k + 1]); ch[2].push(data[k + 2]);
        }
        const med = ch.map((a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
        const iq = ch.map((a) => a[Math.floor(a.length * 0.85)] - a[Math.floor(a.length * 0.15)]);
        rgbs.push(med); rough.push(Math.max(...iq));
      }
      return { rgbs, rough };
    },
  };
  return api;
}
