// people.js: meeting someone in person. Draws your TIKIT code, reads theirs, and feels two phones bump.
import qrcode from './vendor/qrcode.js';

// A normal QR code any camera can read, drawn as soft dots on a ticket with the TIKIT T in the middle.
export function drawCode(text) {
  const q = qrcode(0, 'Q'); // spare detail in the code makes up for the dots under the T
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), gap = Math.floor(n * .13) * 2 + 1, a = (n - gap) / 2, b = a + gap;
  const eye = (x, y) => x < 7 && y < 7 || x >= n - 7 && y < 7 || x < 7 && y >= n - 7;
  const dark = (x, y) => x >= 0 && y >= 0 && x < n && y < n && q.isDark(y, x) && !eye(x, y) && !(x >= a && x < b && y >= a && y < b);
  let dots = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!dark(x, y)) continue;
    // Neighbouring dots run together; a corner is only rounded where nothing touches it.
    const u = dark(x, y - 1), r = dark(x + 1, y), d = dark(x, y + 1), l = dark(x - 1, y), c = free => free ? .5 : 0;
    const tl = c(!u && !l), tr = c(!u && !r), br = c(!d && !r), bl = c(!d && !l);
    dots += `M${x + tl} ${y}H${x + 1 - tr}a${tr} ${tr} 0 0 1 ${tr} ${tr}V${y + 1 - br}a${br} ${br} 0 0 1-${br} ${br}H${x + bl}a${bl} ${bl} 0 0 1-${bl}-${bl}V${y + tl}a${tl} ${tl} 0 0 1 ${tl}-${tl}z`;
  }
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => `<rect x="${x + .5}" y="${y + .5}" width="6" height="6" rx="1.9" fill="none" stroke="#000"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="1"/>`).join('');
  const c = n / 2, u = gap / 9;
  return `<svg class="code" viewBox="-1 -1 ${n + 2} ${n + 2}" role="img" aria-label="Your TIKIT code"><path d="${dots}"/>${eyes}
    <g transform="translate(${c} ${c}) scale(${u})"><path d="M0-1.5v5" stroke="#000" stroke-width="1.5"/><g transform="rotate(8 0 -2)" stroke-width="1.5"><path d="M-3.6-2H0" stroke="#e5323e"/><path d="M0-2h3.6" stroke="#16b257"/></g></g></svg>`;
}

let reader;
const getReader = () => reader ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = new URL('vendor/jsqr.js', document.baseURI).href;
  s.onload = () => ok(window.jsQR);
  s.onerror = () => { reader = null; no(new Error('reader')); };
  document.head.append(s);
});
async function look(source, w, h, max) {
  const read = await getReader(), k = Math.min(1, max / Math.max(w, h)), c = look.c ||= document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0, c.width, c.height);
  return read(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })?.data || '';
}
export async function readPhoto(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  for (const max of [900, 1600, 500]) { const t = await look(img, img.width, img.height, max); if (t) return t; }
  return '';
}
// Shows the back camera in "video" and calls back with whatever code it sees. Returns a way to stop.
export async function watch(video, found) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  let on = true, last = '';
  const stop = () => { on = false; stream.getTracks().forEach(t => t.stop()); };
  video.srcObject = stream;
  await video.play().catch(() => { });
  (async () => {
    while (on) {
      if (video.videoWidth && !document.hidden) {
        const t = await look(video, video.videoWidth, video.videoHeight, 720).catch(() => '');
        if (on && t && t !== last) { last = t; if (found(t)) stop(); }
      }
      await new Promise(r => setTimeout(r, 110));
    }
  })();
  return stop;
}

// A bump is a sudden jump between two readings of the motion sensor, far sharper than a shake or a step.
export async function feel(bumped) {
  if (!('DeviceMotionEvent' in window)) throw new Error('motion');
  if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') throw new Error('motion');
  let last = null, quiet = 0;
  const on = e => {
    const v = e.acceleration?.x != null ? e.acceleration : e.accelerationIncludingGravity;
    if (v?.x == null) return;
    const jump = last ? Math.hypot(v.x - last.x, v.y - last.y, v.z - last.z) : 0, now = performance.now();
    last = { x: v.x, y: v.y, z: v.z };
    if (jump > 9 && now > quiet) { quiet = now + 1800; bumped(now); }
  };
  addEventListener('devicemotion', on);
  return () => removeEventListener('devicemotion', on);
}
