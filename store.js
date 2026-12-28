// store.js: what this phone knows. Every change is saved here first, then shared when there's signal.
import { dayOf, accrue } from './core.js';

const CFG = window.TIKIT || {};
export const PREVIEW = !!CFG.preview;
export const SHARED = !!(CFG.url && CFG.key);
export const S = { db: null, live: true, bad: null };

const subs = new Set();
export const onChange = f => subs.add(f);
const emit = why => subs.forEach(f => f(why));

export const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');

// ---------- saving on the phone ----------
let box = null;
const ram = new Map();
const opened = new Promise(done => {
  try {
    const r = indexedDB.open('tikit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { box = r.result; done(); };
    r.onerror = r.onblocked = () => done();
    setTimeout(done, 2500);
  } catch { done(); }
});
function kv(mode, run) {
  return opened.then(() => new Promise(done => {
    if (!box) return done(undefined);
    try {
      const q = run(box.transaction('kv', mode).objectStore('kv'));
      q.onsuccess = () => done(q.result);
      q.onerror = () => done(undefined);
    } catch { done(undefined); }
  }));
}
export const load = async k => (await kv('readonly', s => s.get(k))) ?? ram.get(k);
export const keep = (k, v) => { ram.set(k, v); return kv('readwrite', s => s.put(v, k)); };

let saving = 0;
export function save() {
  clearTimeout(saving);
  saving = setTimeout(() => keep('db', JSON.stringify(S.db)), 60);
}
export const saveNow = () => S.db && keep('db', JSON.stringify(S.db));
addEventListener('pagehide', saveNow);

const blank = () => ({
  v: 1, me: { id: uuid(), key: secret(), person: uuid(), name: '', bank: '', joined: false },
  people: {}, tabs: {}, entries: {}, cats: [], banks: {}, asks: [], asked: [], out: [], photos: [], cursor: 0, flags: {}
});
export async function boot(saved) {
  try { S.db = saved || JSON.parse(await load('db') || 'null'); } catch { }
  const fresh = !S.db;
  if (fresh) S.db = blank();
  const { me, people } = S.db;
  if (!people[me.person]) people[me.person] = { id: me.person, name: me.name || 'You', uid: me.id, by: me.id };
  save();
  return fresh;
}

// ---------- who's who ----------
// A friend is known by their account once they've joined, and by their name in the tab until then.
export const keyOf = id => S.db.people[id]?.uid || id;
export const isMe = id => keyOf(id) === S.db.me.id;
export const personFor = k => S.db.people[k] || Object.values(S.db.people).find(p => p.uid === k);
export const nameOf = k => isMe(k) ? 'You' : personFor(k)?.name || 'Someone';
export const myself = tab => tab.members.find(isMe);

// ---------- making a change ----------
const pretend = op => { // the example trip never leaves this phone
  const { tabs, entries } = S.db;
  return (tabs[op.e?.tab] || tabs[op.id] || tabs[entries[op.id]?.tab])?.example;
};
export function act(...ops) {
  for (const op of ops) {
    if (SHARED && !pretend(op)) S.db.out.push(op);
    local(op);
  }
  save();
  emit('act');
  sync();
}
function forget(t) {
  const { tabs, entries } = S.db;
  delete tabs[t.id];
  for (const e of Object.values(entries)) if (e.tab === t.id) delete entries[e.id];
}
function swap(t, was, now) { // one place in a tab becomes another, along with everything on it
  const { tabs, entries } = S.db, put = x => JSON.parse(JSON.stringify(x).replaceAll(was, now));
  tabs[t.id] = put(t);
  for (const e of Object.values(entries)) if (e.tab === t.id) entries[e.id] = put(e);
}
function local(op) {
  const { me, people, tabs, entries } = S.db, now = Date.now();
  const e = entries[op.id];
  switch (op.t) {
    case 'me': me.name = op.name; for (const p of Object.values(people)) if (p.uid === me.id) p.name = op.name; break;
    case 'bank': me.bank = op.bank; break;
    case 'person': people[op.id] = { id: op.id, name: op.name, uid: op.self ? me.id : people[op.id]?.uid || null, by: me.id }; break;
    case 'tab': tabs[op.id] = { id: op.id, kind: op.kind, name: op.name || '', members: op.members, by: me.id, at: now, gone: false, code: tabs[op.id]?.code }; break;
    case 'rename': if (tabs[op.id]) tabs[op.id].name = op.name; break;
    case 'add': if (tabs[op.id] && !tabs[op.id].members.includes(op.person)) tabs[op.id].members.push(op.person); break;
    case 'drop': if (tabs[op.id]) tabs[op.id].gone = true; break;
    case 'entry': {
      const was = entries[op.e.id];
      let terms = was?.interest || null;
      if (terms && JSON.stringify([was.cents, was.payer, was.shares]) !== JSON.stringify([op.e.cents, op.e.payer, op.e.shares])) // new money, so agree again
        terms = { ...terms, by: me.id, at: now, done: {}, ok: { [tabs[op.e.tab].members.find(isMe)]: now } };
      entries[op.e.id] = { ...was, ...op.e, by: op.by || was?.by || me.id, at: was?.at || op.e.at, dispute: null, gone: null, interest: terms, log: was ? [...was.log || [], { at: now, by: me.id, was: { title: was.title, cat: was.cat, day: was.day, cents: was.cents, payer: was.payer, shares: was.shares, scanBy: was.scanBy, dispute: was.dispute } }] : [] };
      break;
    }
    case 'delete': if (e) e.gone = now; break;
    case 'restore': if (e) e.gone = null; break;
    case 'dispute': if (e) e.dispute = { by: me.id, note: op.note || '', at: now }; break;
    case 'clear': if (e?.dispute) { e.log = [...e.log || [], { at: now, by: me.id, was: { dispute: e.dispute } }]; e.dispute = null; } break;
    case 'interest': case 'agree': case 'refuse': case 'stop': {
      if (!e) break;
      const mine = tabs[e.tab].members.find(isMe), t = e.interest;
      const others = Object.keys(e.shares).filter(p => p !== e.payer && e.shares[p]);
      if (op.t === 'interest') e.interest = { rate: op.rate, every: op.every, by: me.id, at: now, ok: { [mine]: now }, done: {} };
      else if (op.t === 'agree') e.interest = { ...t, ok: { ...t.ok, [mine]: now } };
      else if (op.t === 'refuse') { const ok = { ...t.ok, [mine]: 0 }; e.interest = mine === e.payer || others.every(p => ok[p] === 0) ? null : { ...t, ok }; }
      else e.interest = null;
      const say = e.interest || t;
      e.log = [...e.log || [], { at: now, by: me.id, did: op.t, rate: say.rate, every: say.every }];
      break;
    }
    case 'homed': me.homed = true; break;
    case 'leave': if (tabs[op.id]) forget(tabs[op.id]); break;
    case 'ask': S.db.asked = [...new Set([...S.db.asked || [], op.person])]; break;
    case 'yes': S.db.asks = S.db.asks.filter(a => a.person !== op.person); break;
    case 'no': S.db.asks = (S.db.asks || []).filter(a => a.person !== op.person); S.db.asked = (S.db.asked || []).filter(p => p !== op.person); break;
    case 'scan': if (e) e.scanBy = op.who; break;
    case 'link': if (people[op.person]) { people[op.person].name = nameOf(op.uid); people[op.person].uid = op.uid; S.db.asked = (S.db.asked || []).filter(p => p !== op.person); } break;
    case 'unlink': {
      const uid = people[op.person]?.uid;
      if (!uid) break;
      people[op.as] = { id: op.as, name: people[op.person].name, uid: null, by: me.id };
      for (const t of Object.values(tabs)) {
        const was = t.by === me.id && !t.gone && t.members.find(m => people[m]?.uid === uid);
        if (was) swap(t, was, op.as);
      }
      break;
    }
  }
}

// ---------- sharing ----------
async function rpc(name, args) {
  const headers = { apikey: CFG.key, 'Content-Type': 'application/json' };
  if (!CFG.key.startsWith('sb_')) headers.Authorization = 'Bearer ' + CFG.key;
  let r;
  try { r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, { method: 'POST', headers, body: JSON.stringify(args) }); }
  catch { throw Object.assign(new Error('That needs signal'), { offline: true }); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const e = await r.json().catch(() => ({}));
  throw Object.assign(new Error(e.message || 'Could not reach the shared database'), { said: e.code === 'P0001' }); // P0001: the database is telling the person something
}
let busy = false, again = false, quiet = false;
export async function sync() {
  const db = S.db;
  if (!SHARED || !db.me.joined) return;
  if (busy) { again = true; return; }
  busy = true;
  let ok = false;
  try {
    const sent = db.out.slice(0, 80), since = db.cursor;
    let r = await rpc('tikit_sync', { p_key: db.me.key, p_since: since, p_ops: sent });
    if (!r.who) { db.me.joined = false; save(); emit('out'); return; }
    db.out.splice(0, sent.length);
    let all = !since;
    if (r.bad.length) {
      // The shared copy said no to something, so start again from what it has.
      S.bad = r.bad[0].why;
      r = await rpc('tikit_sync', { p_key: db.me.key, p_since: 0 });
      all = true;
    }
    if (all) { const own = db.people[db.me.person]; db.people = own ? { [own.id]: own } : {}; db.tabs = {}; db.entries = {}; }
    for (const k of ['people', 'tabs', 'entries']) r[k].forEach(x => { db[k][x.id] = x; });
    const lost = Object.values(db.tabs).filter(t => r.mine && !t.example && !r.mine.includes(t.id)); // you left, or your place moved to a new phone
    lost.forEach(forget);
    db.cursor = r.cursor;
    db.me.name = r.name;
    db.me.bank = r.bank;
    db.me.handle = r.handle;
    db.me.card = r.card;
    const settled = r.homed && !db.me.homed;
    db.me.homed = r.homed;
    const askedFor = JSON.stringify([db.asks, db.asked]) !== JSON.stringify([r.asks, r.asked]);
    db.asks = r.asks;
    db.asked = r.asked;
    db.out.forEach(local);
    const was = S.live;
    S.live = ok = true;
    save();
    if (askedFor || settled || lost.length || r.people.length || r.tabs.length || r.entries.length || sent.length || S.bad || !was) emit('sync');
    if (sent.length) poke();
    await sendPhotos();
  } catch {
    if (S.live) { S.live = false; emit('offline'); }
  } finally { busy = false; }
  if (ok && (again || db.out.length)) { again = false; sync(); }
}
function poke() { // tell the notification sender there's something new
  if (quiet) return;
  fetch(CFG.url.replace(/\/+$/, '') + '/functions/v1/push', { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: '{}' })
    .then(r => { if (r.status === 404) quiet = true; }).catch(() => { });
}
// Without a shared database this phone adds the interest itself. With one, the database does it for everyone.
function tick() {
  const { entries, tabs } = S.db, now = Date.now();
  const mine = Object.values(entries).filter(e => tabs[e.tab] && !tabs[e.tab].gone);
  const made = accrue(mine, keyOf, now, uuid);
  for (const e of made) entries[e.id] = e;
  if (made.length) { save(); emit('act'); }
}
export function startSync() {
  if (!SHARED) { tick(); setInterval(tick, 60000); return; }
  sync();
  setInterval(() => document.visibilityState === 'visible' && sync(), 12000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
  addEventListener('online', sync);
}

export const peek = code => rpc('tikit_join', { p_key: S.db.me.key, p_id: S.db.me.id, p_code: code });
export async function join(code, name, person) {
  const { me } = S.db;
  const r = await rpc('tikit_join', { p_key: me.key, p_id: me.id, p_code: code, p_name: name, p_person: person });
  if (r.ok) { me.name ||= name; me.joined = true; S.db.cursor = 0; save(); await sync(); }
  return r;
}
export async function start(name, handle) { // a new account
  const { me } = S.db;
  const r = await rpc('tikit_start', { p_key: me.key, p_id: me.id, p_name: name, p_handle: handle || undefined });
  if (r.ok) {
    S.db.out = everything();
    me.joined = true;
    me.handle = handle;
    S.db.cursor = 0;
    act({ t: 'person', id: me.person, name, self: true }, { t: 'me', name });
  }
  return r;
}
// The same person, opening TIKIT somewhere new with their own link.
export function carryOn(id, key, name) {
  Object.assign(S.db.me, { id, key, name, joined: true });
  Object.assign(S.db, { people: {}, tabs: {}, entries: {}, cursor: 0, out: [] });
  save();
}
// ---------- adding people ----------
export const find = handle => rpc('tikit_find', { p_key: S.db.me.key, p_handle: handle });
export async function setHandle(handle) {
  const r = await rpc('tikit_sync', { p_key: S.db.me.key, p_since: S.db.cursor, p_ops: [{ t: 'handle', handle }] });
  if (r.bad.length) throw new Error(r.bad[0].why);
  S.db.me.handle = r.handle;
  save();
}
export async function newCard() {
  const r = await rpc('tikit_sync', { p_key: S.db.me.key, p_since: S.db.cursor, p_ops: [{ t: 'card' }] });
  S.db.me.card = r.card;
  save();
}
export async function meet(code, go, name) { // someone's code, scanned or bumped
  const { me } = S.db, r = await rpc('tikit_meet', { p_key: me.key, p_code: code, p_go: !!go, ...(go ? { p_id: me.id, p_name: name || me.name } : {}) });
  if (go && r.ok && !r.wait) { me.name ||= name; me.joined = true; S.db.cursor = 0; save(); await sync(); }
  return r;
}
export const bump = ago => rpc('tikit_bump', { p_key: S.db.me.key, ...(ago === undefined ? {} : { p_ago: ago }) });

// Everything on this phone, written as changes, so it can be sent to a new database.
function everything() {
  const { me, people, tabs, entries } = S.db;
  return [
    ...Object.values(people).map(p => ({ t: 'person', id: p.id, name: p.name, self: p.uid === me.id || undefined })),
    ...Object.values(tabs).filter(t => !t.gone && !t.example).map(t => ({ t: 'tab', id: t.id, kind: t.kind, name: t.name, members: t.members })),
    ...Object.values(entries).filter(e => !e.gone && tabs[e.tab] && !tabs[e.tab].gone && !tabs[e.tab].example).sort((a, b) => a.at - b.at)
      .map(({ log, by, dispute, gone, interest, of, ...e }) => ({ t: 'entry', e: e.kind === 'interest' ? { ...e, kind: 'owe', title: 'Interest on ' + (e.title || 'a tik') } : e }))
  ];
}

// ---------- moving tabs between versions ----------
export const copyOut = () => JSON.stringify({ tikit: 1, self: S.db.me.person, cats: S.db.cats, ops: everything().filter(o => !(o.t === 'person' && o.self)) });
export function copyIn(text) {
  const d = JSON.parse(text);
  if (d.tikit !== 1 || !Array.isArray(d.ops)) throw new Error('not tabs');
  const ops = JSON.parse(JSON.stringify(d.ops).replaceAll(d.self, S.db.me.person));
  S.db.cats = [...new Set([...S.db.cats, ...d.cats || []])];
  act(...ops.filter(o => o.t === 'entry' ? !S.db.entries[o.e.id] : !S.db.tabs[o.id] && !S.db.people[o.id]));
  return ops.filter(o => o.t === 'entry').length;
}

// ---------- bank numbers ----------
// A friend's own number is fetched only when it's about to be used. One you typed in yourself stays on this phone.
const banks = new Map();
export async function bankOf(k) {
  const typed = S.db.banks?.[k], p = personFor(k);
  if (!SHARED || !p?.uid) return typed ? { bank: typed, mine: true } : null;
  if (!banks.has(k)) banks.set(k, await rpc('tikit_bank', { p_key: S.db.me.key, p_user: p.uid }));
  setTimeout(() => banks.delete(k), 30000);
  return banks.get(k) || (typed ? { bank: typed, mine: true } : null);
}
export function keepBank(k, bank) {
  S.db.banks ||= {};
  if (bank) S.db.banks[k] = bank; else delete S.db.banks[k];
  save();
}

// ---------- photos ----------
export function addPhoto(id, data) {
  keep('photo-' + id, data);
  if (SHARED) { S.db.photos.push(id); save(); sync(); }
}
async function sendPhotos() {
  const { me, photos } = S.db;
  while (photos.length) {
    const data = await load('photo-' + photos[0]);
    if (data) await rpc('tikit_photo', { p_key: me.key, p_entry: photos[0], p_data: data }).catch(e => { if (!navigator.onLine) throw e; });
    photos.shift();
    save();
  }
}
export async function getPhoto(id) {
  const have = await load('photo-' + id);
  if (have || !SHARED) return have;
  const data = await rpc('tikit_photo', { p_key: S.db.me.key, p_entry: id });
  if (data) keep('photo-' + id, data);
  return data;
}

// ---------- notifications ----------
export const canNotify = () => SHARED && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function notify(on) {
  if (on && await Notification.requestPermission() !== 'granted') return false; // first, because iPhones only ask straight after a tap
  const reg = await navigator.serviceWorker.ready, have = await reg.pushManager.getSubscription();
  if (!on) {
    if (have) { await rpc('tikit_phone', { p_key: S.db.me.key, p_sub: have.toJSON(), p_on: false }); await have.unsubscribe(); }
    return false;
  }
  const { key } = await (await fetch(CFG.url.replace(/\/+$/, '') + '/functions/v1/push?key', { headers: { apikey: CFG.key } })).json();
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = have || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  return rpc('tikit_phone', { p_key: S.db.me.key, p_sub: { ...sub.toJSON(), site: location.href.split('#')[0] }, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
}

// ---------- first tabs ----------
export function example() {
  const { me, people, tabs, entries } = S.db, now = Date.now(), H = 3600e3;
  const add = name => { const id = uuid(); people[id] = { id, name, uid: null, by: me.id, example: true }; return id; };
  const pal = Object.values(tabs).find(t => t.kind === 'pair' && !t.gone)?.members.find(m => !isMe(m)) || add('Alex');
  const sam = add('Sam'), jess = add('Jess'), all = [me.person, pal, sam, jess], id = uuid();
  tabs[id] = { id, kind: 'trip', name: 'Coast weekend', members: all, by: me.id, at: now - 50 * H, gone: false, example: true };
  const put = (h, title, cat, cents, payer, shares, more) => {
    const e = { id: uuid(), tab: id, kind: 'split', title, cat, day: dayOf(now - h * H), cents, payer, shares, by: me.id, at: now - h * H, log: [], dispute: null, gone: null, scanBy: null, split: { mode: 'even', who: Object.keys(shares) }, ...more };
    entries[e.id] = e;
  };
  put(49, 'Petrol', 'petrol', 8400, me.person, Object.fromEntries(all.map(p => [p, 2100])));
  put(43, 'Campsite', 'petrol', 12000, sam, Object.fromEntries(all.map(p => [p, 3000])), { by: sam, interest: { rate: 5, every: 'week', by: sam, at: now - 2 * H, ok: { [sam]: now - 2 * H }, done: {} } });
  put(26, 'Pub dinner', 'food', 15600, pal, { [me.person]: 3900, [pal]: 4600, [sam]: 3300, [jess]: 3800 }, {
    by: pal, split: { mode: 'items', rest: true, items: [
      { id: uuid(), name: 'Fish and chips', cents: 2600, who: [me.person] }, { id: uuid(), name: 'Steak', cents: 3300, who: [pal] },
      { id: uuid(), name: 'Garden salad', cents: 2000, who: [sam] }, { id: uuid(), name: 'Schnitzel', cents: 2500, who: [jess] },
      { id: uuid(), name: 'Jug of beer', cents: 2400, who: all }, { id: uuid(), name: 'Wedges', cents: 1600, who: all }] } });
  put(20, 'Ice creams', 'food', 2800, jess, Object.fromEntries(all.map(p => [p, 700])), { by: jess, dispute: { by: me.id, note: 'I didn\u2019t have one', at: now - 19 * H } });
  put(3, 'Breakfast', 'food', 6800, sam, {}, { by: sam, scanBy: me.person, split: { mode: 'items', items: [] } });
  save();
  emit('act');
  return id;
}
export function dropExamples() {
  const { people, tabs, entries } = S.db;
  for (const t of Object.values(tabs)) if (t.example) {
    delete tabs[t.id];
    for (const e of Object.values(entries)) if (e.tab === t.id) delete entries[e.id];
  }
  for (const p of Object.values(people)) if (p.example) delete people[p.id];
  save();
  emit('act');
}

export function seed(list) {
  const { me } = S.db;
  let at = Date.now() - list.reduce((n, f) => n + f.entries.length, 0) * 60000;
  for (const f of list) {
    const p = uuid(), tab = uuid();
    act({ t: 'person', id: p, name: f.name }, { t: 'tab', id: tab, kind: 'pair', name: '', members: [me.person, p] });
    for (const [cents, title, cat] of f.entries) {
      at += 60000;
      const theirs = cents > 0;
      act({ t: 'entry', e: { id: uuid(), tab, kind: 'owe', title, cat, day: dayOf(at), cents: Math.abs(cents), payer: theirs ? me.person : p, shares: { [theirs ? p : me.person]: Math.abs(cents) }, at } });
    }
  }
}
