// scan.js: reads a receipt on the phone itself. Nothing is sent anywhere, so it's free and works with no signal.
import { readReceipt, rowsOf } from './core.js';

const here = f => new URL(f, document.baseURI).href;
let reader = null;

function script(src) {
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(new Error('reader'));
    document.head.append(s);
  });
}
async function getReader(tell) {
  if (reader) return reader;
  if (!window.Tesseract) await script(here('vendor/tesseract.min.js'));
  tell(.1);
  reader = await new Promise((ok, no) => Tesseract.createWorker('eng', 1, {
    workerPath: here('vendor/reader.js'), corePath: here('vendor/tesseract-core-simd-lstm.wasm.js'), langPath: here('vendor'),
    workerBlobURL: false, gzip: true, cacheMethod: 'none',
    logger: m => m.status === 'recognizing text' && reader?.tell?.(m.progress), errorHandler: () => no(new Error('reader'))
  }).then(ok, () => no(new Error('reader'))));
  await reader.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
  return reader;
}

async function open(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { }
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  return img;
}
function draw(img, max) {
  const w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export async function shrink(file) {
  const c = draw(await open(file), 1100);
  return c.toDataURL('image/jpeg', .62);
}

// Finds the paper: the biggest solid bright patch that doesn't run off the photo. Everything around it is ignored.
// Several brightness levels are tried, so a hand's shadow across the receipt doesn't cut it in half.
function findPaper(img) {
  const c = draw(img, 220), { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data, n = w * h;
  const grey = new Uint8Array(n);
  for (let i = 0; i < n; i++) grey[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  let mark = null, top = 0, best = 0;
  for (let cut = 40; cut < 230; cut += 10) {
    const m = new Int32Array(n);
    let id = 0;
    for (let s = 0; s < n; s++) {
      if (m[s] || grey[s] <= cut) continue;
      const todo = [s];
      let got = 0, edge = 0, ax = w, bx = 0, ay = h, by = 0;
      m[s] = ++id;
      while (todo.length) {
        const p = todo.pop(), x = p % w, y = (p - x) / w;
        got++;
        if (!x || !y || x === w - 1 || y === h - 1) edge++;
        ax = Math.min(ax, x); bx = Math.max(bx, x); ay = Math.min(ay, y); by = Math.max(by, y);
        for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && !m[q] && grey[q] > cut) { m[q] = id; todo.push(q); }
      }
      const solid = got / ((bx - ax + 1) * (by - ay + 1)), score = got * solid * solid;
      if (got > n * .07 && solid > .6 && edge < (w + h) * .35 && score > best * 1.02) { best = score; mark = m; top = id; }
    }
  }
  if (!mark) return null; // the paper fills the photo, or there's no clear edge
  // For each line of the photo, where the paper starts and stops.
  const from = new Int16Array(h).fill(-1), to = new Int16Array(h).fill(-1);
  let y0 = h, y1 = 0, x0 = w, x1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mark[y * w + x] === top) {
    if (from[y] < 0) from[y] = x;
    to[y] = x; y0 = Math.min(y0, y); y1 = Math.max(y1, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x);
  }
  return { k: img.width / w, x0, y0, x1: x1 + 1, y1: y1 + 1, from, to };
}
function cutOut(img) {
  const p = findPaper(img);
  if (!p) return { page: draw(img, 2200), edge: null };
  const w = (p.x1 - p.x0) * p.k, h = (p.y1 - p.y0) * p.k, z = Math.min(1500 / w, 3000 / h, 2);
  const page = document.createElement('canvas');
  page.width = Math.round(w * z); page.height = Math.round(h * z);
  const g = page.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, p.x0 * p.k, p.y0 * p.k, w, h, 0, 0, page.width, page.height);
  const u = p.k * z; // one step of the small map, in page dots
  return { page, edge: y => { const r = Math.min(p.from.length - 1, Math.floor(p.y0 + y / u)); return p.from[r] < 0 ? [0, 0] : [(p.from[r] - p.x0 + 1.5) * u, (p.to[r] - p.x0 - .5) * u]; } };
}

// Flattens shadows and creases: each dot is compared with the brightness around it, not with the whole photo.
function flatten({ page: c, edge }) {
  const g = c.getContext('2d'), { width: w, height: h } = c, im = g.getImageData(0, 0, w, h), d = im.data;
  const grey = new Uint8ClampedArray(w * h), sums = new Float64Array((w + 1) * (h + 1));
  for (let i = 0; i < w * h; i++) grey[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
    row += grey[y * w + x];
    sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
  }
  const r = Math.max(12, Math.round(w / 40));
  for (let y = 0; y < h; y++) {
    const [a, b] = edge ? edge(y) : [0, w], y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x < a || x > b) { d[i] = d[i + 1] = d[i + 2] = 255; continue; }
      const x0 = Math.max(0, Math.floor(a), x - r), x1 = Math.min(w, Math.ceil(b), x + r + 1);
      const mean = (sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, (grey[y * w + x] / (mean || 1) - .62) * 760));
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

// Straightens the lines of print. A photo taken at an angle leans more at one end than the other,
// so the top and bottom are measured separately and everything between is eased from one to the other.
function straighten(c) {
  const small = draw(c, 640), { width: w, height: h } = small, d = small.getContext('2d').getImageData(0, 0, w, h).data, ink = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] < 130) ink.push(x, y);
  if (ink.length < 600) return c;
  // Print lines up best when each row of dots is either full of ink or empty.
  const lean = (from, to) => {
    let best = -1, at = 0;
    const tryIt = k => {
      const rows = new Float64Array(h * 2 + 2);
      for (let i = 0; i < ink.length; i += 2) if (ink[i + 1] >= from && ink[i + 1] < to) rows[Math.round(ink[i + 1] - (ink[i] - w / 2) * k) + (h >> 1)]++;
      let sc = 0;
      for (let i = 1; i < rows.length; i++) sc += (rows[i] - rows[i - 1]) ** 2;
      if (sc > best) { best = sc; at = k; }
    };
    for (let k = -.16; k <= .161; k += .01) tryIt(k);
    const near = at;
    for (let k = near - .009; k <= near + .0091; k += .0015) tryIt(k);
    return at;
  };
  const ys = ink.filter((_, i) => i % 2).sort((a, b) => a - b), y0 = ys[ys.length * .02 | 0], y1 = ys[ys.length * .98 | 0] + 1, mid = (y0 + y1) / 2;
  const all = lean(y0, y1), a = lean(y0, mid + h * .04), b = lean(mid - h * .04, y1), agree = Math.abs(a - all) < .05 && Math.abs(b - all) < .05;
  const ya = (y0 + mid) / 2, yb = (mid + y1) / 2, slope = agree ? (b - a) / (yb - ya) : 0, base = agree ? a - slope * ya : all;
  const out = document.createElement('canvas'), W = c.width, H = c.height, k = H / h, step = 3;
  out.width = W; out.height = H;
  const g = out.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += step) { // each thin strip slides and stretches until its print sits level
    const off = x + step / 2 - W / 2, stretch = 1 + slope / k * off;
    g.drawImage(c, x, 0, step, H, x, -base * off / stretch, step, H / stretch);
  }
  return out;
}

const total = r => r.items.reduce((n, i) => n + i.cents, 0);
const adds = r => r.total > 0 && total(r) === r.total;

export async function scan(file, tell = () => { }) {
  tell(.04);
  const img = await open(file), read = await getReader(tell);
  const go = async (page, from, to) => {
    read.tell = k => tell(from + (to - from) * k);
    const { data } = await read.recognize(straighten(page), {}, { text: true, blocks: true });
    read.tell = null;
    const lines = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
    const text = lines.length ? rowsOf(lines.flatMap(l => l.words).filter(w => w.confidence > 30 && /[A-Za-z0-9.,$&+-]/.test(w.text)), lines) : data.text;
    return { ...readReceipt(text), text };
  };
  const cut = cutOut(img);
  let best = await go(flatten(cut), .15, .6);
  if (!adds(best)) { // didn't add up: try the whole photo and keep whichever read more
    const next = await go(flatten({ page: draw(img, cut.edge ? 2000 : 2600), edge: null }), .6, 1);
    if (adds(next) || next.items.length > best.items.length) best = { ...next, title: next.title || best.title };
  }
  tell(1);
  return best;
}
