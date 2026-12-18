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
    async start() {
      if (stream) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const e = new Error('no camera API'); e.name = window.isSecureContext === false ? 'InsecureContext' : 'NotSupported'; throw e;
      }
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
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
    guide(scale = 0.62) {
      const w = video.videoWidth, h = video.videoHeight, side = Math.round(Math.min(w, h) * scale);
      return { x: Math.round((w - side) / 2), y: Math.round((h - side) / 2), side, w, h };
    },
    /**
     * Colours of an N×N grid inside the guide square, row by row as the camera sees it.
     * Each cell is the median of its middle, so edges, glare spots and the black gaps count for little.
     * Returns { rgbs, rough } where rough is how uneven each cell is (high: not a flat sticker).
     */
    sample(N) {
      if (!api.ready) return null;
      const gd = api.guide(), px = CELL * N;
      if (canvas.width !== px) { canvas.width = canvas.height = px; }
      g.drawImage(video, gd.x, gd.y, gd.side, gd.side, 0, 0, px, px);
      const data = g.getImageData(0, 0, px, px).data;
      const rgbs = [], rough = [], lo = Math.round(CELL * 0.27), hi = Math.round(CELL * 0.73);
      const ch = [[], [], []];
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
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
