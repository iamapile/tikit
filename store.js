// store.js: what this phone knows. Every change is saved here first, then shared when there's signal.
import { dayOf, accrue, insights, settleInterest } from './core.js';

const CFG = window.TIKIT || {};
export const PREVIEW = !!CFG.preview;
export const SHARED = !!(CFG.url && CFG.key);
export const S = { db: null, live: true, bad: null, bell: null, came: null }; // bell: whether notifications really reach this phone, once that's known. came: messages and requests that have just arrived
export const NEWS = 2; // goes up when there's something new to show people

const subs = new Set();
export const onChange = f => subs.add(f);
const emit = why => subs.forEach(f => f(why));

export const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');

// ---------- saving on the phone ----------
const ram = new Map(), wait = ms => new Promise(r => setTimeout(r, ms));
let box = null;
const openBox = () => new Promise(done => { // true once it's open, false if this browser won't save anything
  try {
    const r = indexedDB.open('tikit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { box = r.result; done(true); };
    r.onerror = () => done(false);
  } catch { done(false); }
});
const opened = openBox(); // a phone that's slow to open it is never taken for a new phone, however long it takes
const use = (mode, run) => new Promise((done, fail) => {
  const t = box.transaction('kv', mode), q = run(t.objectStore('kv'));
  // Something counts as saved once it's really written, because the page may be about to reload.
  if (mode === 'readwrite') t.oncomplete = () => done(q.result); else q.onsuccess = () => done(q.result);
  t.onerror = t.onabort = () => fail(t.error);
});
async function kv(mode, run) {
  if (!await opened) return;
  try { return await use(mode, run); } catch { } // iPhones can drop the connection while an app is asleep, so open it again
  try { if (await Promise.race([openBox(), wait(4000)])) return await use(mode, run); } catch { }
}
export const load = async k => (await kv('readonly', s => s.get(k))) ?? ram.get(k);
export const keep = (k, v) => { ram.set(k, v); return kv('readwrite', s => s.put(v, k)); };
const drop = k => { ram.delete(k); return kv('readwrite', s => s.delete(k)); };
const read = async (k, none) => { try { return JSON.parse(await load(k) || 'null') ?? none; } catch { return none; } };

// Who's logged in here, kept a second time in case the browser loses everything else.
const SPARE = 'tikit-me';
const spare = () => { try { return JSON.parse(localStorage.getItem(SPARE)); } catch { return null; } };
function keepSpare({ id, key, name, handle, joined }) {
  try { joined ? localStorage.setItem(SPARE, JSON.stringify({ id, key, name, handle })) : localStorage.removeItem(SPARE); } catch { }
}

let saving = 0;
export function saveNow() {
  clearTimeout(saving);
  if (!S.db) return;
  keepSpare(S.db.me);
  return keep('db', JSON.stringify(S.db));
}
export function save() {
  clearTimeout(saving);
  saving = setTimeout(saveNow, 60);
}
addEventListener('pagehide', saveNow);

const talk = () => ({ messages: {}, reads: {}, muted: [], pals: [], simples: [], requests: [], blocked: [], drafts: {} }); // chat, simple settles, requests, and who you've blocked
const blank = () => ({
  v: 1, me: { id: uuid(), key: secret(), person: uuid(), name: '', bank: '', joined: false },
  people: {}, tabs: {}, entries: {}, cats: [], banks: {}, asks: [], asked: [], knocks: [], lets: [], out: [], photos: [], cursor: 0, flags: { news: NEWS }, ...talk()
});
function become(db) { // what's on this phone from now on
  if (!db.messages) Object.assign(db, talk(), { cursor: 0 }); // saved before there was chat, so ask for everything again in case some was sent already
  db.requests ||= [];
  db.blocked ||= [];
  const { me, people } = S.db = db;
  if (!people[me.person]) people[me.person] = { id: me.person, name: me.name || 'You', uid: me.id, by: me.id };
  return saveNow();
}
export async function boot(saved) {
  const db = saved || await read('db'), me = !db && spare();
  away = await read('away', []);
  if (me?.key) return void await arrive(me); // the rest got lost, but the shared copy has it all
  become(db || blank());
  return !db;
}

// ---------- accounts on this phone ----------
// Nobody has a password to get back in with, so logging out puts an account away instead of wiping it, and one tap opens it.
export let away = []; // { id, name, handle }, or { id, off } for one that was taken off this phone for good
const keepAway = list => { away = list; return keep('away', JSON.stringify(list)); };
const still = async () => { for (let i = 0; busy && i < 80; i++) await wait(100); }; // lets a sync that's under way finish first
async function putAway() {
  const { id, name, handle, joined } = S.db.me;
  if (!joined) return;
  await keep('was-' + id, JSON.stringify(S.db));
  await keepAway([{ id, name, handle }, ...away.filter(a => a.id !== id)]);
}
export async function logOut() {
  await still();
  await hush();
  await putAway();
  await become(blank());
}
export async function backIn(id) {
  const db = await read('was-' + id);
  if (!db) return false;
  await still();
  await putAway();
  db.flags.fresh = true;
  await become(db);
  await keepAway(away.filter(a => a.id !== id));
  await drop('was-' + id);
  return true;
}
export async function takeOff(id) {
  await keepAway(away.map(a => a.id === id ? { id, off: true } : a));
  await drop('was-' + id);
}
// The same person, somewhere new: with their own link, a code, or a friend who says it's them.
export async function carryOn(id, key, name, handle) {
  await still();
  if (S.db.me.joined && S.db.me.id === id) return; // that's who's here already
  await unknock();
  await putAway();
  await arrive({ id, key, name, handle });
}
async function arrive({ id, key, name, handle }) {
  const db = blank(), was = await read('was-' + id);
  if (was) { // they've been here before, so pick up what only this phone knew
    for (const k of ['cats', 'banks', 'hues', 'out', 'photos']) if (was[k]) db[k] = was[k];
    db.me.person = was.me.person;
  }
  Object.assign(db.me, { id, key, name: name || '', handle, joined: true, via: true });
  db.flags.fresh = true;
  await become(db);
  await keepAway(away.filter(a => a.id !== id));
  await drop('was-' + id);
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
  for (const list of [entries, S.db.messages]) for (const x of Object.values(list)) if (x.tab === t.id) delete list[x.id];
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
      if (op.request) S.db.requests = S.db.requests.filter(q => q.id !== op.request); // that's the answer to it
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
    case 'msg': S.db.messages[op.id] = { id: op.id, tab: op.tab, by: me.id, name: me.name, body: op.body, about: op.about || null, gone: false, at: op.at }; break;
    case 'unmsg': { const m = S.db.messages[op.id]; if (m) Object.assign(m, { gone: true, body: '', about: null }); break; }
    case 'read': S.db.reads[op.tab] = Math.max(S.db.reads[op.tab] || 0, op.at); break;
    case 'mute': S.db.muted = [...(S.db.muted || []).filter(t => t !== op.tab), ...op.on ? [op.tab] : []]; break;
    case 'request': S.db.requests = [...S.db.requests.filter(q => q.id !== op.id), { id: op.id, tab: op.tab, by: me.id, to: op.to, title: op.title, cat: op.cat, day: op.day, cents: op.cents, way: op.way, how: null, at: op.at }]; break;
    case 'request-no': S.db.requests = S.db.requests.filter(q => q.id !== op.id); break;
    case 'block': { // your tab with them comes off this phone. The shared copy keeps it, for if you change your mind
      S.db.blocked = [...op.on ? [{ uid: op.uid, name: op.name, handle: op.handle, at: now }] : [], ...S.db.blocked.filter(b => b.uid !== op.uid)];
      if (!op.on) break;
      for (const t of Object.values(tabs)) if (t.kind === 'pair' && t.members.some(m => people[m]?.uid === op.uid)) forget(t);
      S.db.requests = S.db.requests.filter(q => q.by !== op.uid && q.to !== op.uid);
      S.db.asks = (S.db.asks || []).filter(a => a.uid !== op.uid);
      break;
    }
    case 'homed': me.homed = true; break;
    case 'toured': me.toured = true; me.board ??= op.board; break;
    case 'board': me.board = op.on; S.db.ranked = ''; break;
    case 'leave': if (tabs[op.id]) forget(tabs[op.id]); break;
    case 'ask': S.db.asked = [...new Set([...S.db.asked || [], op.person])]; break;
    case 'yes': S.db.asks = S.db.asks.filter(a => a.person !== op.person); break;
    case 'was-me': case 'not-me': S.db.lets = []; break;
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
const curly = t => t?.replace(/'/g, '\u2019');
const QUIET = ['read', 'mute', 'stats', 'block']; // changes nobody else would notice
async function rpc(name, args, more) {
  const headers = { apikey: CFG.key, 'Content-Type': 'application/json' };
  if (!CFG.key.startsWith('sb_')) headers.Authorization = 'Bearer ' + CFG.key;
  let r;
  try { r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, { method: 'POST', headers, body: JSON.stringify(args), ...more }); }
  catch { throw Object.assign(new Error('That needs signal'), { offline: true }); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const e = await r.json().catch(() => ({}));
  throw Object.assign(new Error(curly(e.message) || 'Could not reach the shared database'), { said: e.code === 'P0001' }); // P0001: the database is telling the person something
}
let busy = false, again = false, quiet = false, caught = false; // caught: whether this phone has caught up since it was opened
export async function sync() {
  const db = S.db;
  if (!SHARED || !db.me.joined) return;
  if (busy) { again = true; return; }
  busy = true;
  let ok = false;
  try {
    const sent = db.out.slice(0, 80), since = db.cursor, loud = sent.some(o => !QUIET.includes(o.t));
    let r = await rpc('tikit_sync', { p_key: db.me.key, p_since: since, p_ops: [...sent, ...eyes()] });
    if (!r.who) { // this login has been switched off, or the account's been deleted. Tabs that only this phone still has are kept
      if (db.me.via || !Object.values(db.tabs).some(t => !t.gone && !t.example)) become(blank()); else { db.me.joined = false; save(); }
      keepAway([...away.filter(a => a.id !== db.me.id), { id: db.me.id, off: true }]); // so an icon made from its link stops trying it
      emit('out');
      return;
    }
    db.out.splice(0, sent.length);
    let all = !since;
    const bad = r.bad.filter(b => sent[b.n]);
    if (bad.length) {
      // The shared copy said no to something, so start again from what it has. Words that couldn't be sent go back in the box.
      S.bad = curly(bad[0].why);
      for (const { n } of bad) if (sent[n].t === 'msg') db.drafts[sent[n].tab] = [db.drafts[sent[n].tab], sent[n].body].filter(Boolean).join('\n');
      r = await rpc('tikit_sync', { p_key: db.me.key, p_since: 0 });
      all = true;
    }
    if (all) { // the example group only lives here, so it stays
      const own = db.people[db.me.person], ex = Object.values(db.tabs).filter(t => t.example), of = list => Object.fromEntries(list.map(x => [x.id, x]));
      db.people = of([...own ? [own] : [], ...ex.flatMap(t => t.members).map(m => db.people[m]).filter(Boolean)]);
      db.entries = of(Object.values(db.entries).filter(e => ex.some(t => t.id === e.tab)));
      db.tabs = of(ex);
      db.messages = {};
    }
    if (caught && !all) S.came = [...(r.messages || []).filter(m => m.by !== db.me.id && !m.gone && !db.messages[m.id]), ...(r.requests || []).filter(q => q.to === db.me.id && !db.requests.some(x => x.id === q.id))].filter(x => db.tabs[x.tab]); // a tab that's new to this phone brings old ones with it
    caught = true;
    for (const k of ['people', 'tabs', 'entries', 'messages']) (r[k] || []).forEach(x => { db[k][x.id] = x; });
    const lost = Object.values(db.tabs).filter(t => r.mine && !t.example && !r.mine.includes(t.id)); // you left, or your place moved to a new phone
    lost.forEach(forget);
    db.cursor = r.cursor;
    db.me.name = r.name;
    db.me.bank = r.bank;
    db.me.handle = r.handle;
    db.me.card = r.card;
    const about = () => JSON.stringify(['homed', 'toured', 'board', 'hidden', 'admin', 'keeper'].map(k => db.me[k] ?? null)), was0 = about();
    for (const k of ['homed', 'toured', 'board', 'hidden', 'admin', 'keeper']) db.me[k] = r[k];
    const settled = about() !== was0;
    const SAID = ['asks', 'asked', 'knocks', 'lets', 'muted', 'pals', 'simples', 'requests', 'blocked'], said = () => JSON.stringify([db.reads, ...SAID.map(k => db[k])]), before = said();
    for (const k of SAID) db[k] = r[k] || [];
    for (const t in r.reads) db.reads[t] = Math.max(db.reads[t] || 0, r.reads[t]);
    const askedFor = said() !== before;
    db.out.forEach(local);
    const was = S.live;
    S.live = ok = true;
    save();
    if (askedFor || settled || lost.length || r.people.length || r.tabs.length || r.entries.length || r.messages?.length || loud || S.bad || !was) emit('sync');
    if (loud) poke();
    await sendPhotos();
  } catch {
    if (S.live) { S.live = false; emit('offline'); }
  } finally { busy = false; }
  if (ok) rank();
  if (ok && (again || db.out.length)) { again = false; sync(); }
}
// How you're doing, for the public leaderboard. It's counts and days, never amounts, and only from tabs that other people are on.
function rank() {
  const { me, tabs, people, entries } = S.db;
  if (!me.board) return;
  const shared = new Set(Object.values(tabs).filter(t => !t.gone && !t.example && t.members.some(m => people[m]?.uid && !isMe(m))).map(t => t.id));
  const p = insights(settleInterest(Object.values(entries).filter(e => shared.has(e.tab))), keyOf, [me.id]).least.find(x => x.key === me.id);
  const now = JSON.stringify({ tiks: p?.tiks || 0, gave: p?.gave || 0, wait: p?.paid ? Math.round(p.wait / p.paid) : null, disputes: p?.disputes || 0 });
  if (now === S.db.ranked) return;
  S.db.ranked = now;
  S.db.out.push({ t: 'stats', ...JSON.parse(now) });
  save();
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
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' ? (sync(), putDown(looking)) : glanceAway());
  addEventListener('online', sync);
}

// ---------- the chat on screen ----------
// While one is open, messages arrive within a couple of seconds, and the shared copy knows not to buzz this phone about them.
let looking = [], told = 0, fast = 0;
const readTo = here => looking.map(tab => ({ t: 'read', tab, at: S.db.reads[tab] || 0, here }));
export function look(tabs = []) {
  if (!SHARED || String(tabs) === String(looking)) return;
  clearInterval(fast);
  if (S.db.me.joined) S.db.out.push(...readTo(false)); // done with the last one
  looking = tabs; // before anything's sent, so it can't say you're still there
  told = 0;
  if (tabs.length) fast = setInterval(() => document.visibilityState === 'visible' && sync(), 2500);
  putDown(tabs);
  save();
  sync();
}
// What's been read doesn't need to stay on the lock screen as well.
async function putDown(tabs) {
  if (!tabs.length || !canNotify()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    for (const n of await reg.getNotifications()) if (tabs.some(t => String(n.navigate || n.data).endsWith('#chat-' + t))) n.close();
  } catch { }
}
function eyes() { // goes along with a sync, now and then
  if (!looking.length || document.visibilityState !== 'visible' || Date.now() - told < 6000) return [];
  told = Date.now();
  return readTo(true);
}
function glanceAway() { // TIKIT's been closed or the phone's been locked, so the next message should buzz
  if (!looking.length || !S.db.me.joined) return;
  told = 0;
  rpc('tikit_sync', { p_key: S.db.me.key, p_since: S.db.cursor, p_ops: readTo(false) }, { keepalive: true }).catch(() => { });
}
export function seen(tab, at) { // read up to here
  if (at <= (S.db.reads[tab] || 0)) return false;
  S.db.reads[tab] = at;
  told = 0;
  save();
  return true;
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
// ---------- getting back in ----------
export const getCode = () => rpc('tikit_code', { p_key: S.db.me.key }); // to type in somewhere else
export async function logIn(code) {
  const key = secret(), r = await rpc('tikit_signin', { p_key: key, p_code: code });
  if (r.ok) await carryOn(r.id, key, r.name, r.handle);
  return r.ok;
}
// "I'm @alex", or "that's me" on a link that's been used. It gets a number to show, and waits for someone who can vouch
// for them to tap the same one.
export function knock(who) { // { handle }, or { code, person } from a link
  S.db.flags.knock = { ...who, key: secret(), at: Date.now() };
  return saveNow();
}
export async function unknock() { // changed their mind, or got in another way, so nobody needs to answer
  const k = S.db.flags.knock;
  if (!k) return;
  delete S.db.flags.knock;
  save();
  await Promise.race([rpc('tikit_unknock', { p_key: k.key }).catch(() => { }), wait(2500)]);
}
export async function atDoor() {
  const k = S.db.flags.knock, { code, person, handle, key } = k;
  const r = await rpc('tikit_knock', { p_key: key, p_handle: handle || '', ...(code ? { p_code: code, p_person: person } : {}) });
  if (r.host) k.host = r.host; // who was asked, in case they can only open the one tab
  if (r.in || r.no || r.open || !r.ok) { delete S.db.flags.knock; await saveNow(); } // that's an answer
  if (r.in) await carryOn(r.id, key, r.name, r.handle);
  return { host: k.host, ...r };
}
// A change that can't wait for its turn. Gives back what went wrong, if anything did.
async function rightNow(op) {
  const r = await rpc('tikit_sync', { p_key: S.db.me.key, p_since: S.db.cursor, p_ops: [op] });
  return [r, curly(r.bad[0]?.why)];
}
// Asking for a simple settle, or answering one. It can't wait for signal, because the amounts have to be right when it happens.
export async function settle3(op) {
  const [, why] = await rightNow(op);
  await still();
  await sync();
  poke();
  return why;
}
// The answer to someone logging in: yes, with the number that's on their screen, or no.
export async function answer(id, yes, num) {
  const [, why] = await rightNow({ t: yes ? 'let-in' : 'keep-out', id, ...(num ? { num } : {}) });
  S.db.knocks = S.db.knocks.filter(k => k.id !== id);
  save();
  emit('act');
  sync();
  return why;
}

// ---------- everyone ----------
export const board = () => rpc('tikit_board', { p_key: S.db.me.key });
export const everyone = () => rpc('tikit_people', { p_key: S.db.me.key }); // for admins
export async function admin(op) {
  const [, why] = await rightNow(op);
  if (why) throw new Error(why);
}
// ---------- adding people ----------
export const find = handle => rpc('tikit_find', { p_key: S.db.me.key, p_handle: handle });
export async function setHandle(handle) {
  const [r, why] = await rightNow({ t: 'handle', handle });
  if (why) throw new Error(why);
  S.db.me.handle = r.handle;
  save();
}
export async function newCard() {
  const [r] = await rightNow({ t: 'card' });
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
const bell = async () => (await navigator.serviceWorker.ready).pushManager;
async function hush() { // nothing more gets sent here, even if there's no signal to say so
  if (!canNotify()) return;
  const have = await Promise.race([bell().then(b => b.getSubscription()), wait(1500)]).catch(() => null);
  if (!have) return;
  await Promise.race([rpc('tikit_phone', { p_key: S.db.me.key, p_sub: have.toJSON(), p_on: false }).catch(() => { }), wait(4000)]);
  await have.unsubscribe().catch(() => { });
}
export async function ring() { // a phone that said yes to notifications gets them for whoever's logged in now
  if (!canNotify() || Notification.permission === 'denied') return;
  const { flags } = S.db;
  let on = false;
  try {
    on = !!await (await bell()).getSubscription();
    if (flags.bell !== false && Notification.permission === 'granted' && !(on && flags.bell)) on = !!await notify(true);
  } catch { } // an iPhone can insist on a tap first, so the first screen offers one
  if (on) { flags.bell = true; save(); }
  if (S.bell !== on) { S.bell = on; emit('bell'); }
}
export async function notify(on) {
  if (on && await Notification.requestPermission() !== 'granted') return false; // first, because iPhones only ask straight after a tap
  if (!on) { await hush(); return false; }
  const push = await bell(), have = await push.getSubscription();
  const { key } = await (await fetch(CFG.url.replace(/\/+$/, '') + '/functions/v1/push?key', { headers: { apikey: CFG.key } })).json();
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = have || await push.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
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
