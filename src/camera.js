// camera.js — the webcam: start and stop it, and read the colours inside the guide square.
// Frames are read as the camera sends them (not mirrored), so the grid is the face as seen from the front.

const CELL = 24; // pixels per sticker when sampling
const POINT_PX = CELL * 8; // the guide square is drawn this big when sampling points in it

export function createCamera(video) {
  let stream = null;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const ch = [[], [], []];
  /** Median colour of the box [x0,x1)×[y0,y1) of a drawn frame, and how uneven it is. */
  function boxColour(data, width, x0, x1, y0, y1) {
    ch[0].length = ch[1].length = ch[2].length = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const k = (y * width + x) * 4;
      ch[0].push(data[k]); ch[1].push(data[k + 1]); ch[2].push(data[k + 2]);
    }
    const med = ch.map((a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
    const iq = ch.map((a) => a[Math.floor(a.length * 0.85)] - a[Math.floor(a.length * 0.15)]);
    return { rgb: med, rough: Math.max(...iq) };
  }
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
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const cell = boxColour(data, px, c * CELL + lo, c * CELL + hi, r * CELL + lo, r * CELL + hi);
        rgbs.push(cell.rgb); rough.push(cell.rough);
      }
      return { rgbs, rough };
    },
    /**
     * Colours at arbitrary points inside the guide square, for faces that are not a grid
     * (the Pyraminx Duo's triangle). Each point is {x, y} or [x, y], normalised to the
     * guide square: 0..1 across it, origin at its top-left — the same square guide(1, 1)
     * returns, so an overlay drawn from guide() lines up with the sampling. Each colour is
     * the median of a small box around the point, `box` of the guide's side across
     * (default a tenth). Returns { rgbs, rough } in point order, like sample().
     */
    samplePoints(points, box = 0.1) {
      if (!api.ready) return null;
      const gd = api.guide(1, 1);
      if (canvas.width !== POINT_PX || canvas.height !== POINT_PX) { canvas.width = POINT_PX; canvas.height = POINT_PX; }
      g.drawImage(video, gd.x, gd.y, gd.wide, gd.tall, 0, 0, POINT_PX, POINT_PX);
      const data = g.getImageData(0, 0, POINT_PX, POINT_PX).data;
      const rgbs = [], rough = [], half = Math.max(2, Math.round(box * POINT_PX / 2));
      for (const p of points) {
        const px = Array.isArray(p) ? p[0] : p.x, py = Array.isArray(p) ? p[1] : p.y;
        const cx = Math.max(0, Math.min(POINT_PX - 1, Math.round(px * POINT_PX)));
        const cy = Math.max(0, Math.min(POINT_PX - 1, Math.round(py * POINT_PX)));
        const cell = boxColour(data, POINT_PX,
          Math.max(0, cx - half), Math.min(POINT_PX, cx + half),
          Math.max(0, cy - half), Math.min(POINT_PX, cy + half));
        rgbs.push(cell.rgb); rough.push(cell.rough);
      }
      return { rgbs, rough };
    },
  };
  return api;
}
