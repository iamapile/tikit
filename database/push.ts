// TIKIT notifications.
// In Supabase: Edge Functions, "Deploy a new function", "Via Editor". Name it  push , replace what's
// there with this whole file, deploy, then switch off "Verify JWT" in the function's settings.
//
// It makes its own signing keys the first time it runs, and sets the clock that sends reminders.
// Anyone can knock on it, but all it ever does is send notifications that are already due.

const HOME = Deno.env.get('SUPABASE_URL');
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default; } catch { return ''; }
})() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

const text = s => new TextEncoder().encode(s);
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const to64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function rpc(name, args = {}) {
  const headers = { apikey: SECRET, 'Content-Type': 'application/json' };
  if (!SECRET.startsWith('sb_')) headers.Authorization = 'Bearer ' + SECRET;
  const r = await fetch(HOME + '/rest/v1/rpc/' + name, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(name + ': ' + r.status + ' ' + await r.text());
  const body = await r.text();
  return body ? JSON.parse(body) : null;
}

async function hkdf(salt, secret, info, size) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, size * 8));
}

// Scrambles a message so only that one phone can read it (RFC 8291).
export async function seal(sub, message) {
  const theirs = from64(sub.keys.p256dh), auth = from64(sub.keys.auth);
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const mineRaw = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const theirKey = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, mine.privateKey, 256));
  const base = await hkdf(auth, shared, join(text('WebPush: info\0'), theirs, mineRaw), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, base, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, base, text('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text(message), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mineRaw.length]), mineRaw, body);
}

// Signs the envelope so Apple knows who it's from (RFC 8292).
export async function sign(endpoint, vapid) {
  const key = await crypto.subtle.importKey('jwk', vapid.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = o => to64(text(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: HOME });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(head));
  return 'vapid t=' + head + '.' + to64(sig) + ', k=' + vapid.pub;
}

async function keys() {
  const have = await rpc('tikit_vapid', { p_url: HOME + '/functions/v1/push' });
  if (have) return have;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = to64(await crypto.subtle.exportKey('raw', pair.publicKey));
  return rpc('tikit_vapid', { p_new: { pub, jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) } });
}

export async function send(note, vapid) {
  const site = note.sub.site || '';
  const message = JSON.stringify({
    web_push: 8030, // iPhones on iOS 18.4 and later can show this without waking the app
    notification: { title: note.title, body: note.body, navigate: site + (note.link ? '#' + note.link : ''), silent: false }
  });
  const r = await fetch(note.sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await sign(note.sub.endpoint, vapid), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
    body: await seal(note.sub, message)
  });
  if (r.status === 404 || r.status === 410) await rpc('tikit_drop_phone', { p_endpoint: note.sub.endpoint }); // that phone has switched them off
  else if (!r.ok) console.error('Turned away: ' + r.status + ' ' + (await r.text()).slice(0, 200)); // this shows up in the function's logs
  return r.ok;
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, content-type, authorization', 'Content-Type': 'application/json' };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const vapid = await keys();
    if (new URL(req.url).searchParams.has('key')) return new Response(JSON.stringify({ key: vapid.pub }), { headers: CORS });
    const notes = await rpc('tikit_outbox');
    const sent = await Promise.allSettled(notes.map(n => send(n, vapid)));
    const went = sent.filter(s => s.value).length;
    if (notes.length) console.log(`Sent ${went} of ${notes.length}`);
    return new Response(JSON.stringify({ sent: went }), { headers: CORS });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: 'Could not send' }), { status: 500, headers: CORS });
  }
});
