// app.js: every screen in TIKIT.
// In the code a "trip" is what the screens call a group tab, and a "pair" is a one-on-one tab.
import * as C from './core.js';
import * as Store from './store.js';
import { icon, catIcon, WARN, MARK, scale } from './icons.js';

const { S, act, keyOf, isMe, nameOf, SHARED, PREVIEW } = Store;
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const stage = $('#stage'), over = $('#over');
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const first = n => { const w = n.split(/\s+/)[0]; return n.length > 12 && w.length > 2 ? w : n; }; // long names shorten to the first one
const and = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list.at(-1);

// ---------- looking things up ----------
const tabsOf = kind => Object.values(S.db.tabs).filter(t => !t.gone && t.kind === kind);
const live = tab => C.settleInterest(Object.values(S.db.entries).filter(e => tab ? e.tab === tab : S.db.tabs[e.tab] && !S.db.tabs[e.tab].gone)).filter(e => !e.gone);
const titleOf = e => cap(e.title) || C.catName(e.cat);
const mineIn = t => Store.myself(t);

function friends() {
  const all = live(), map = new Map();
  for (const t of Object.values(S.db.tabs)) {
    if (t.gone) continue;
    for (const m of t.members) {
      if (isMe(m)) continue;
      const k = keyOf(m);
      if (!map.has(k)) map.set(k, { key: k, id: m, tabs: [] });
      if (t.kind === 'pair') map.get(k).tabs.push(t.id);
    }
  }
  return [...map.values()].map(f => {
    const book = C.pairBook(all, keyOf, S.db.me.id, f.key, e => f.tabs.includes(e.tab));
    return { ...f, name: nameOf(f.key), book, last: Math.max(book.rows[0]?.e.at || 0, ...f.tabs.map(t => S.db.tabs[t].at)) };
  }).filter(f => f.tabs.length || f.book.rows.length).sort((a, b) => b.last - a.last);
}
const friend = k => friends().find(f => f.key === keyOf(k));
const tripBook = t => C.tripBook(live(t.id), keyOf, t.members.map(keyOf));
const duties = () => live().filter(e => e.scanBy && isMe(e.scanBy));
const say = t => `${Number(t.rate)}% a ${t.every}`;
const chargesOn = id => live().filter(x => x.kind === 'interest' && x.of === id);
const onTik = (e, p) => p === e.payer || C.owers(e).includes(p);
const asks = tab => live(tab).filter(e => { // tiks where interest is waiting for your yes or no
  const me = mineIn(S.db.tabs[e.tab]);
  return e.interest && !e.dispute && onTik(e, me) && e.interest.ok[me] === undefined;
});
const cats = () => [...C.CATS.map(c => c.id), ...S.db.cats.map(n => 'x:' + n)];

// ---------- small pieces ----------
const tone = c => c > 0 ? 'in' : c < 0 ? 'out' : 'even';
const lead = (c, name) => c > 0 ? `${esc(name)} owes you` : c < 0 ? `You owe ${esc(name)}` : `You and ${esc(name)} are square`;
const tiltOf = (mine, theirs) => mine + theirs ? (theirs - mine) / (theirs + mine) * 7 : 0;
function big(c) {
  const [, sign, whole, cents] = C.money(c, true).match(/^([+\u2212]?)\$([\d,]+)(\.\d\d)?$/);
  return `<i>${sign}$</i>${whole}${cents ? `<small>${cents}</small>` : ''}`;
}
const net = c => `<p class="net ${tone(c)}" data-cents="${c}" style="--n:${C.money(c, true).length}">${big(c)}</p>`;
const tee = (left, right, a, b) => `<div class="tee" data-tilt="${tiltOf(left, right).toFixed(2)}">
  <p class="w l${left ? '' : ' nil'}"><b style="--n:${C.money(left).length}">${C.money(left)}</b><span>${a}</span></p>
  <p class="w r${right ? '' : ' nil'}"><b style="--n:${C.money(right).length}">${C.money(right)}</b><span>${b}</span></p>
  <div class="beam${left ? ' hasl' : ''}${right ? ' hasr' : ''}"><i></i><i></i></div></div>`;

const HUES = [205, 312, 178, 262, 230, 290];
function hue(k) { // everyone keeps their own colour on this phone, and nobody shares one until they run out
  const map = S.db.hues ||= {};
  if (map[k] === undefined) {
    const used = HUES.map((_, i) => Object.values(map).filter(v => v === i).length);
    map[k] = used.indexOf(Math.min(...used));
  }
  return HUES[map[k]];
}
const initials = n => { const w = n.trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : n.slice(0, 2)).toUpperCase(); };
function dot(id) {
  if (isMe(id)) return '<i class="dot you">You</i>';
  return `<i class="dot" style="--h:${hue(keyOf(id))}">${esc(initials(nameOf(id)))}</i>`;
}
const askBar = e => `<button class="duty-bar" data-do="entry" data-id="${e.id}">${icon('rate')}<span><b>${esc(nameOf(e.interest.by))} wants to add interest</b><span>${say(e.interest)} on ${esc(titleOf(e))}</span></span>${icon('next')}</button>`;
const wants = () => (S.db.asks || []).map(a => `<button class="duty-bar" data-do="wants" data-id="${a.person}">${icon('invite')}<span><b>${esc(a.name)} wants to share a tab</b><span>@${esc(a.handle)}${a.group ? `, for ${esc(a.group)}` : ''}</span></span>${icon('next')}</button>`).join('');
// Names in a tab with nobody behind them yet.
const missing = t => t.members.filter(m => !isMe(m) && !S.db.people[m]?.uid);
const invited = id => !!S.db.asked?.includes(id);
function guest(t, id) { // stays on a tab until everyone in it has joined
  if (!SHARED || t.example) return '';
  const out = missing(t), ask = out.filter(m => !invited(m)), who = ask.length ? ask : out, pair = t.kind === 'pair';
  if (!out.length) return '';
  const names = who.length > 3 ? who.length + ' people' : and(who.map(m => first(nameOf(m))));
  const [a, b] = !ask.length ? pair ? [`Waiting for ${names} to accept`, 'Only you can see this until then'] : [names, 'Invited, but no answer yet']
    : pair ? ['Only you can see this', `${names} isn\u2019t on this tab yet`] : [names, who.length > 1 ? 'Haven\u2019t joined yet' : 'Hasn\u2019t joined yet'];
  return `<div class="guest">${dot(who[0])}<p><b>${esc(a)}</b><span>${esc(b)}</span></p>${ask.length ? `<button class="pill" data-do="invite" data-id="${id}">Invite</button>` : ''}</div>`;
}
const status = () => !SHARED ? '' : !S.live ? `<span class="state">${icon('offline')}${S.db.out.length ? S.db.out.length + ' waiting for signal' : 'No signal'}</span>` : '';
const waiting = e => S.db.out.some(o => o.e?.id === e.id || o.id === e.id);
const bar = (title, right = '') => `<header class="bar"><button class="glass" data-do="back" aria-label="Back">${icon('back')}</button><h1>${esc(title)}</h1>${right || '<span class="glass off"></span>'}</header>`;

// ---------- home ----------
function home() {
  const list = friends(), trips = tabsOf('trip').sort((a, b) => b.at - a.at);
  const owed = list.reduce((n, f) => n + Math.max(0, f.book.net), 0), owe = list.reduce((n, f) => n + Math.max(0, -f.book.net), 0), c = owed - owe;
  const row = f => {
    const r = f.book.rows[0], stop = f.book.rows.find(x => x.e.dispute);
    const sub = stop ? `${titleOf(stop.e)}, disputed` : r ? `${r.e.kind === 'interest' ? 'Interest on ' + titleOf(r.e) : r.e.kind === 'pay' ? 'Paid back' : titleOf(r.e)}, ${lower(C.dayText(C.dayOf(r.e.kind === 'interest' ? r.e.at : new Date(r.e.day + 'T12:00').getTime())))}` : 'Nothing on the tab yet';
    return `<button class="row" data-do="go" data-to="friend-${f.key}">${scale(tiltOf(f.book.mine, f.book.they).toFixed(1) * 2)}
      <span class="txt"><b>${esc(f.name)}</b><span>${esc(sub)}</span></span>${stop ? WARN : ''}
      <span class="amt ${tone(f.book.net)}">${f.book.net ? C.money(f.book.net, true) : 'Square'}</span></button>`;
  };
  return {
    cls: 'home', html: `
    <header class="bar">${MARK}${status()}<span class="tools"><button class="glass" data-do="go" data-to="board" aria-label="Leaderboard">${icon('podium')}</button><button class="glass" data-do="me" aria-label="Your settings${S.db.me.bank ? '' : ', bank number not added'}">${icon('person')}${S.db.me.bank ? '' : '<i class="pip"></i>'}</button></span></header>
    <section class="hero"><p class="lead">${!list.length ? 'No tabs yet' : c > 0 ? 'Overall, you\u2019re owed' : c < 0 ? 'Overall, you owe' : 'You\u2019re all square'}</p>${net(c)}</section>
    ${tee(owe, owed, 'You owe', 'You\u2019re owed')}<i class="post"></i>
    ${wants()}${duties().map(e => `<button class="duty-bar" data-do="entry" data-id="${e.id}">${icon('camera')}<span><b>You\u2019re scanning the receipt</b><span>${esc(titleOf(e))}, ${esc(S.db.tabs[e.tab].name || nameOf(S.db.tabs[e.tab].members.find(m => !isMe(m))))}</span></span>${icon('next')}</button>`).join('')}${asks().map(askBar).join('')}${setUp()}${list.length && !S.db.me.bank ? `<button class="duty-bar flag" data-do="bank-edit" data-id="me">${icon('flag')}<span><b>You haven\u2019t added your bank number</b></span>${icon('next')}</button>` : ''}
    <section class="list"><h2>One-on-one tabs</h2>${list.map(row).join('')}
      <button class="row plain" data-do="new-friend">${icon('plus')}<span class="txt"><b>Start a tab with someone</b></span></button></section>
    <section class="list"><h2>Group tabs</h2>${trips.map(ticket).join('')}
      <button class="row plain" data-do="new-trip">${icon('plus')}<span class="txt"><b>Start a group tab</b>${trips.length ? '' : '<span>For trips, dinners, presents, anything shared</span>'}</span></button>
      ${trips.length ? '' : `<button class="row plain quiet" data-do="example">${icon('ticket')}<span class="txt"><b>See an example</b></span></button>`}</section>
    <footer class="dock"><button class="big" data-do="add">${icon('plus')}Add</button></footer>` };
}
const lower = s => s === 'Today' || s === 'Yesterday' ? s.toLowerCase() : s;
function setUp() { // what a new person still has to do
  const { me } = S.db, bar = (pic, to, a, b) => `<button class="duty-bar" data-do="${to}">${icon(pic)}<span><b>${a}</b><span>${b}</span></span>${icon('next')}</button>`;
  if (!SHARED || !me.joined) return '';
  return (!installed() ? BROWSER && !me.homed ? bar('share', 'home-screen', 'Finish setting up', 'Put TIKIT on your Home Screen') : ''
    : Store.canNotify() && Notification.permission === 'default' ? bar('bell', 'bell-on', 'Turn on notifications', 'So you know when a tab changes') : '')
    + (me.handle && !friends().length && !tabsOf('trip').length ? bar('code', 'my-code', `You\u2019re @${esc(me.handle)}`, 'Tell friends, so they can invite you') : '');
}
function ticket(t) {
  const c = tripBook(t).net.get(S.db.me.id) || 0, busy = live(t.id).some(e => e.dispute);
  return `<button class="ticket" data-do="go" data-to="trip-${t.id}"><span class="txt"><b>${esc(t.name)}</b><span>${esc(and([...t.members].sort((a, b) => isMe(b) - isMe(a)).map(nameOf)))}</span></span>
    ${busy ? WARN : ''}<span class="stub ${tone(c)}">${c ? C.money(c, true) : 'Square'}</span></button>`;
}

// ---------- one friend: the T ----------
function friendView(k) {
  const f = friend(k);
  if (!f) return null;
  const { book, name } = f, there = new Set(book.rows.map(r => r.e.id)), extra = {};
  const inside = r => r.e.kind === 'interest' && there.has(r.e.of); // interest shows inside the tik it's on
  book.rows.forEach(r => { if (inside(r) && !r.paused) extra[r.e.of] = (extra[r.e.of] || 0) + r.cents; });
  const rows = book.rows.filter(r => !inside(r)).map(r => ({ ...r, extra: extra[r.e.id] || 0 }));
  const now = rows.filter(r => r.e.at > book.squareAt), past = rows.filter(r => r.e.at <= book.squareAt);
  const top = Math.max(1, ...rows.filter(r => !r.paused && r.e.kind !== 'pay' && r.e.kind !== 'swap').map(r => Math.abs(r.cents + r.extra)));
  const joined = Store.personFor(f.key)?.uid, t0 = S.db.tabs[f.tabs[0]];
  const match = !joined && t0 && !invited(f.id) && known(t0).find(p => sameName(p.name, name));
  const pay = book.rows.length || book.net;
  return {
    cls: 'friend', html: `
    ${bar(name, `<button class="glass" data-do="friend-menu" data-id="${f.key}" aria-label="More">${icon('more')}</button>`)}
    ${asks().filter(e => S.db.tabs[e.tab].kind === 'pair' ? f.tabs.includes(e.tab) : keyOf(e.interest.by) === f.key).map(askBar).join('')}
    ${match ? `<button class="duty-bar" data-do="invite" data-id="${f.key}" data-uid="${match.uid}">${icon('invite')}<span><b>${esc(match.name)} is on TIKIT now</b><span>Invite them to this tab</span></span>${icon('next')}</button>` : !joined && t0 ? guest(t0, f.key) : ''}
    <section class="hero"><p class="lead">${lead(book.net, name)}</p>${net(book.net)}</section>
    ${tee(book.mine, book.they, 'You owe', `${esc(first(name))} owes`)}
    <ol class="stem${book.rows.length ? '' : ' bare'}">${groups(now, name, top)}
      ${past.length ? `<li class="square"><span>${icon('tick')}</span><b>All square</b><small>${C.dayText(C.dayOf(book.squareAt))}</small></li>${groups(past, name, top, true)}` : ''}
      ${book.rows.length ? '' : `<li class="empty"><b>Nothing here yet</b><span>What you owe goes on the left. What ${esc(first(name))} owes goes on the right.</span></li>`}</ol>
    <footer class="dock">${pay ? `<button class="mid" data-do="pay" data-id="${f.key}">Settle up</button>` : ''}<button class="big" data-do="add" data-id="${f.key}">${icon('plus')}Add</button></footer>` };
}
// Direct entries first, then each trip under its own header.
function groups(rows, name, top, past) {
  const by = new Map();
  rows.forEach(r => { const t = S.db.tabs[r.e.tab], k = t.kind === 'trip' ? t.id : ''; by.has(k) ? by.get(k).push(r) : by.set(k, [r]); });
  const many = by.size > 1 || !by.has('');
  return [...by].sort((a, b) => (a[0] ? 1 : 0) - (b[0] ? 1 : 0)).map(([k, list]) => {
    const t = S.db.tabs[k], c = list.reduce((n, r) => n + (r.paused ? 0 : r.cents + r.extra), 0);
    const head = k ? `<li class="tag"><button data-do="go" data-to="trip-${k}">${icon('ticket')}<b>${esc(t.name)}</b><span class="${tone(c)}">${C.money(c, true)}</span></button></li>`
      : many ? '<li class="tag"><span>Just you two</span></li>' : '';
    return head + list.map(r => twig(r, name, top, past)).join('');
  }).join('');
}
function twig(r, name, top, past) {
  const { e, extra } = r, c = r.cents + (extra || 0), day = C.dayText(e.day), open = `data-do="entry" data-id="${e.id}"`, late = waiting(e) ? icon('offline') : '';
  if (e.dispute) {
    const by = e.dispute.by === S.db.me.id && !(e.by === S.db.me.id) ? 'You dispute this' : e.by === S.db.me.id && e.dispute.by === S.db.me.id ? `${esc(name)} disputes this` : `${esc(nameOf(e.dispute.by))} disputes this`;
    return `<li class="stop"><button ${open}>${WARN}<span class="txt"><b>${esc(titleOf(e))}, <s>${C.money(c, true)}</s></b><span>${by}, so it isn\u2019t counted</span>${e.dispute.note ? `<q>${esc(e.dispute.note)}</q>` : ''}</span></button></li>`;
  }
  if (e.scanBy) return `<li class="hold"><button ${open}>${icon('camera')}<span class="txt"><b>${esc(titleOf(e))}${e.cents ? ', ' + C.money(e.cents) : ''}</b><span>${isMe(e.scanBy) ? 'You\u2019re scanning the receipt' : `Waiting for ${esc(nameOf(e.scanBy))} to scan the receipt`}</span></span></button></li>`;
  if (e.kind === 'pay') return `<li class="paid${past ? ' past' : ''}"><button ${open}><b>${isMe(e.payer) ? `You paid ${esc(name)}` : `${esc(name)} paid you`} ${C.money(e.cents)}</b><small>${day}${late}</small></button></li>`;
  if (e.kind === 'swap') return `<li class="paid${past ? ' past' : ''}"><button ${open}><b>Fewest payments, ${C.money(c, true)}</b><small>${day}</small></button></li>`;
  const part = e.kind === 'split' ? `, share of ${C.money(e.cents)}` : '';
  const on = e.interest && C.owers(e).some(p => (isMe(p) || isMe(e.payer) && nameOf(p) === name) && C.runsFrom(e, p));
  const rate = extra ? `${C.money(Math.abs(extra))} is interest${on ? `, ${say(e.interest)}` : ''}` : on ? `${say(e.interest)} interest` : e.interest ? 'Interest not agreed yet' : '';
  return `<li class="twig ${tone(c)}${past ? ' past' : ''}${S.fresh === e.id ? ' fresh' : ''}"><button ${open} style="--w:${Math.max(3, Math.abs(c) / top * 100).toFixed(1)}%;--x:${extra ? (Math.abs(extra / c) * 100).toFixed(1) : 0}%">
    <i></i><b>${C.money(c, true)}</b><span>${esc(e.kind === 'interest' ? 'Interest on ' + titleOf(e) : titleOf(e))}</span><small>${day}${part}${late}</small>${rate ? `<small>${rate}</small>` : ''}</button></li>`;
}

// ---------- one trip ----------
function tripView(id) {
  const t = S.db.tabs[id];
  if (!t || t.gone) return null;
  const b = tripBook(t), me = S.db.me.id, c = b.net.get(me) || 0, every = live(id), all = every.filter(e => e.kind !== 'interest').sort((x, y) => y.at - x.at);
  const left = b.each.filter(p => p.from === me).reduce((n, p) => n + p.cents, 0), right = b.each.filter(p => p.to === me).reduce((n, p) => n + p.cents, 0);
  const mine = b.each.filter(p => p.from === me || p.to === me).map(p => p.to === me ? [p.from, p.cents] : [p.to, -p.cents]), top = Math.max(1, ...mine.map(p => Math.abs(p[1])));
  const all4 = [...b.net].sort((x, y) => y[1] - x[1]);
  const row = e => {
    let mark, sub, amt, two = '';
    if (e.kind === 'pay') { mark = icon('tick'); sub = 'Paid back'; amt = C.money(e.cents); }
    else if (e.kind === 'swap') { mark = icon('swap'); sub = 'Same totals, fewer payments'; amt = ''; }
    else {
      mark = catIcon(e.cat);
      const mine = [e, ...every.filter(x => x.of === e.id)].flatMap(x => C.debtsOf(x, true)).reduce((n, d) => n + (keyOf(d.to) === me ? d.cents : keyOf(d.from) === me ? -d.cents : 0), 0), n = Object.values(e.shares).filter(Boolean).length;
      sub = e.scanBy ? isMe(e.scanBy) ? 'You\u2019re scanning the receipt' : `Waiting for ${nameOf(e.scanBy)} to scan it` : `${nameOf(e.payer)} paid, ${e.split?.mode === 'even' ? `split ${n} ways` : e.split?.mode === 'items' ? 'split by item' : 'uneven split'}`;
      amt = e.cents ? C.money(e.cents) : ''; two = e.scanBy ? '' : mine ? `<small class="${tone(mine)}">${C.money(mine, true)}</small>` : '<small>Not you</small>';
    }
    const who = Object.keys(e.shares || {})[0];
    const name = e.kind === 'pay' ? `${nameOf(e.payer)} paid ${isMe(who) ? 'you' : nameOf(who)}` : e.kind === 'swap' ? 'Switched to fewest payments' : titleOf(e);
    return `<button class="row${e.dispute ? ' halt' : ''}" data-do="entry" data-id="${e.id}"><span class="cat">${e.dispute ? WARN : mark}</span><span class="txt"><b>${esc(name)}</b><span>${e.dispute ? 'Disputed, so it isn\u2019t counted' : esc(sub)}</span></span>
      <span class="amt">${e.dispute ? `<s>${amt}</s>` : amt}${e.dispute ? '' : two}</span></button>`;
  };
  return {
    cls: 'trip', html: `
    ${bar(t.name, `<button class="glass" data-do="trip-menu" data-id="${id}" aria-label="More">${icon('more')}</button>`)}
    ${t.example ? '<p class="note">This group tab is an example. <button class="link" data-do="drop-example">Remove it</button></p>' : ''}
    ${asks(id).map(askBar).join('')}${guest(t, id)}
    <section class="hero"><p class="lead">${c > 0 ? 'You get back' : c < 0 ? 'You owe' : 'You\u2019re square'}</p>${net(c)}</section>
    ${tee(left, right, 'You owe', 'You\u2019re owed')}
    ${mine.length ? `<ol class="stem ppl">${mine.map(([k, n]) => `<li class="twig ${tone(n)}"><button data-do="go" data-to="friend-${k}" style="--w:${Math.max(3, Math.abs(n) / top * 100).toFixed(1)}%"><i></i><b>${C.money(n, true)}</b><span>${esc(nameOf(k))}</span></button></li>`).join('')}</ol>` : '<i class="post"></i>'}
    ${b.each.length ? `<section class="list"><h2>Everyone<button class="link" data-do="go" data-to="board-${id}">${icon('podium')}Leaderboard</button></h2><div class="stand">${all4.map(([k, n]) => `<p>${dot(k)}<b>${esc(nameOf(k))}</b><span>${n > 0 ? `${k === me ? 'Get' : 'Gets'} back <em>${C.money(n)}</em>` : n < 0 ? `${k === me ? 'Owe' : 'Owes'} <em>${C.money(-n)}</em>` : 'Square'}</span></p>`).join('')}</div></section>` : ''}
    <section class="list"><h2>Everything<span>${C.money(b.spent)} spent</span></h2>${all.map(row).join('') || '<p class="none">Nothing yet. Add the first thing someone paid for.</p>'}</section>
    <footer class="dock">${b.few.length ? `<button class="mid" data-do="settle" data-id="${id}">Settle up</button>` : ''}<button class="big" data-do="add" data-trip="${id}">${icon('plus')}Add</button></footer>` };
}

// ---------- the leaderboard ----------
function boardView(id) {
  const t = S.db.tabs[id], all = tabsOf('trip');
  if (id && (!t || t.gone)) return null;
  const r = C.insights(t ? live(id) : live(), keyOf, t ? t.members.map(keyOf) : [S.db.me.id, ...friends().map(f => f.key)]);
  const board = (title, list, value, note, tail = '') => !list.length ? '' : `<section class="board"><h2>${title}</h2><ol>${list.slice(0, 8).map((p, i) => `<li><em>${i + 1}</em>${dot(p.key)}<b>${esc(nameOf(p.key))}</b><span>${value(p)}<small>${note(p)}</small></span></li>`).join('')}</ol>${tail}</section>`;
  const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`, big1 = r.biggest, most = r.cats[0]?.[1] || 1;
  const scope = (to, name) => `<button class="chip" role="radio" aria-checked="${to === (id || '')}" data-do="scope" data-id="${to}"><span>${esc(name)}</span></button>`;
  return {
    cls: 'boards', html: `${bar('Leaderboard')}
    ${all.length ? `<div class="chips" role="radiogroup" aria-label="Which tabs">${scope('', 'All my tabs')}${all.map(g => scope(g.id, g.name)).join('')}</div>` : ''}
    ${r.least.length ? '' : '<div class="empty"><b>Nothing to compare yet</b><span>Add a few tiks and this fills up.</span></div>'}
    ${board('Tiks the least', r.least, p => n(p.tiks, 'tik'), p => C.money(p.owed) + ' run up')}
    ${board('Pays the fastest', r.fastest, p => C.waitText(p.wait / p.paid), p => C.money(p.paid) + ' squared', r.slow.length && r.least.length ? `<p class="hint">${esc(and(r.slow.map(p => nameOf(p.key))))} ${r.slow.length > 1 || isMe(r.slow[0].key) ? 'haven\u2019t' : 'hasn\u2019t'} paid anything back yet.</p>` : '')}
    ${!r.fastest.length && r.slow.length ? '<section class="board"><h2>Pays the fastest</h2><p class="hint">Nobody has paid anything back yet, so it\u2019s wide open.</p></section>' : ''}
    ${board('Most generous', r.generous, p => C.money(p.covered), () => 'covered for others')}
    ${board('Disputes the most', r.disputes, p => n(p.disputes, 'dispute'), () => '')}
    ${big1 ? `<section class="board"><h2>Biggest tik</h2><button class="row" data-do="entry" data-id="${big1.id}"><span class="cat">${catIcon(big1.cat)}</span><span class="txt"><b>${esc(titleOf(big1))}</b><span>${esc(nameOf(big1.payer))} covered it</span></span><span class="amt">${C.money(big1.cents)}</span></button></section>` : ''}
    ${r.cats.length > 1 ? `<section class="board"><h2>Where it goes</h2><div class="goes">${r.cats.map(([c, v]) => `<p>${catIcon(c)}<b>${esc(C.catName(c))}</b><span>${C.money(v)}</span><i style="--w:${(v / most * 100).toFixed(1)}%"></i></p>`).join('')}</div></section>` : ''}
    ${r.least.length ? `<p class="hint foot">${t ? 'Everyone in the group sees the same leaderboard.' : 'This counts the tabs you\u2019re in, so it can look different on a friend\u2019s phone.'}</p>` : ''}` };
}

// ---------- moving between screens ----------
const where = () => location.hash.slice(1) || 'home';
let trail = [], cur = null, swiped = 0;
let deep = history.state?.n || 0; // how many of TIKIT's own screens are behind this one
history.replaceState({ n: deep }, '');
function view(route) {
  const [, kind, id] = route.match(/^([a-z]+)-?(.*)$/) || [];
  return (kind === 'friend' ? friendView(id) : kind === 'trip' ? tripView(id) : kind === 'board' ? boardView(id) : null) || home();
}
function go(to) { if (to !== where()) location.hash = to; else paint(); }
function back() {
  if (deep > 0 && !PREVIEW) return history.back();
  // Opened straight onto this screen, from an invite or a notification. Go up, not out of TIKIT.
  const to = trail.at(-2) || 'home';
  history.replaceState(history.state, '', '#' + to);
  trail = to === 'home' ? ['home'] : ['home', to];
  paint('pop');
}
addEventListener('touchstart', e => { swiped = e.touches[0].clientX < 28 ? Date.now() : 0; }, { passive: true });
addEventListener('hashchange', () => {
  const r = where();
  if (r.startsWith('join-') || r.startsWith('add-') || r.startsWith('me-')) return location.reload();
  if (history.state?.n === undefined) history.replaceState({ n: ++deep }, ''); else deep = history.state.n;
  if (route(r)) return;
  closeAll();
  const pop = trail.at(-2) === r || r === 'home';
  if (pop) { trail.pop(); if (trail.at(-1) !== r) trail = [r]; } else trail.push(r);
  paint(Date.now() - swiped < 900 ? '' : pop ? 'pop' : 'push');
});
// Links from notifications: open the right tab, then the entry on top of it.
function route(r) {
  const m = r.match(/^(entry|tab)-(.+)$/);
  if (!m) return false;
  const e = m[1] === 'entry' && S.db.entries[m[2]], t = S.db.tabs[e ? e.tab : m[2]];
  const to = !t ? 'home' : t.kind === 'trip' ? 'trip-' + t.id : 'friend-' + keyOf(t.members.find(x => !isMe(x)));
  history.replaceState(history.state, '', '#' + to);
  trail = ['home', to];
  paint();
  if (e && !e.gone) entrySheet(e.id);
  return true;
}
function paint(dir) {
  follow();
  const v = view(where()), old = cur, el = document.createElement('div');
  el.className = 'screen ' + v.cls;
  el.innerHTML = v.html;
  stage.append(el);
  cur = el;
  settle(el);
  if (!old) return;
  if (!dir || calm.matches) return old.remove();
  el.classList.add(dir + '-in');
  old.classList.add(dir + '-out');
  old.inert = true;
  setTimeout(() => { old.remove(); el.classList.remove(dir + '-in'); }, 430);
}
// Same screen, new numbers: the scale swings and the total rolls from where they were.
let seeing = null; // the one-on-one tab on screen, so it stays there if the person in it leaves or gets a new phone
function follow() {
  const [, k] = where().match(/^friend-(.+)$/) || [], f = k && friend(k), t = S.db.tabs[seeing];
  if (!k || f) return void (seeing = f?.tabs[0] || null);
  if (!t || t.gone) return;
  history.replaceState(history.state, '', '#friend-' + keyOf(t.members.find(m => !isMe(m))));
  trail[trail.length - 1] = where();
}
function refresh() {
  if (!cur || !S.db) return;
  follow();
  const v = view(where()), y = cur.scrollTop, tilt = $('.tee', cur)?.dataset.tilt, was = $('.net', cur)?.dataset.cents;
  const kept = document.activeElement?.closest?.('.screen') ? document.activeElement.dataset : null;
  cur.className = 'screen ' + v.cls;
  cur.innerHTML = v.html;
  cur.scrollTop = y;
  settle(cur, tilt, was);
  if (kept?.do) $(`[data-do="${kept.do}"]${kept.id ? `[data-id="${kept.id}"]` : ''}`, cur)?.focus({ preventScroll: true });
}
function settle(el, tilt = 0, was) {
  const t = $('.tee', el), n = $('.net', el);
  if (t) {
    t.style.setProperty('--tilt', calm.matches ? t.dataset.tilt : tilt);
    if (!calm.matches) { t.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => t.style.setProperty('--tilt', t.dataset.tilt))); }
  }
  if (n && was !== undefined && was !== n.dataset.cents && !calm.matches) roll(n, Number(was), Number(n.dataset.cents));
}
function roll(el, a, b) {
  const t0 = performance.now(), step = 100;
  (function tick(t) {
    const k = Math.min(1, Math.max(0, (t - t0) / 650)), c = k === 1 ? b : Math.round((a + (b - a) * (1 - (1 - k) ** 4)) / step) * step;
    if (!el.isConnected) return;
    el.innerHTML = big(c);
    el.className = 'net ' + tone(c);
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
}

// ---------- sheets ----------
const open = [];
function sheet({ html, cls = '', label, closed }) {
  const veil = document.createElement('div'), el = document.createElement('section'), from = document.activeElement;
  veil.className = 'veil';
  el.className = 'sheet ' + cls;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label);
  el.tabIndex = -1;
  over.append(veil, el);
  const s = {
    el, set(h) { const y = $('.scroll', el)?.scrollTop; el.innerHTML = '<i class="grip"></i>' + h; if (y) { const b = $('.scroll', el); if (b) b.scrollTop = y; } },
    close() {
      const i = open.indexOf(s);
      if (i < 0) return;
      open.splice(i, 1);
      el.classList.add('bye'); veil.classList.add('bye');
      setTimeout(() => { el.remove(); veil.remove(); }, calm.matches ? 0 : 300);
      if (!open.length) stage.inert = false;
      from?.isConnected && from.focus?.({ preventScroll: true });
      closed?.();
    }
  };
  s.set(html);
  open.push(s);
  stage.inert = true;
  $('#toast').classList.remove('on');
  veil.addEventListener('click', () => s.close());
  drag(s, veil);
  el.focus({ preventScroll: true });
  return s;
}
const closeAll = () => [...open].reverse().forEach(s => s.close());
const shut = () => open.at(-1)?.close();
function drag(s, veil) {
  let y0 = null, y = 0, t0 = 0;
  s.el.addEventListener('pointerdown', e => {
    if (e.target.closest('button, input, textarea, label, .keys, .cats, .chips') || !(e.target.closest('.grip, .top') || !$('.scroll', s.el)?.contains(e.target))) return;
    y0 = e.clientY; t0 = e.timeStamp; y = 0;
    s.el.setPointerCapture(e.pointerId);
  });
  s.el.addEventListener('pointermove', e => {
    if (y0 === null) return;
    y = Math.max(0, e.clientY - y0);
    s.el.style.transition = 'none';
    s.el.style.transform = `translateY(${y}px)`;
    veil.style.opacity = 1 - y / 700;
  });
  const end = e => {
    if (y0 === null) return;
    const fast = y / Math.max(1, e.timeStamp - t0);
    y0 = null;
    s.el.style.transition = '';
    if (y > 130 || (fast > .6 && y > 30)) { s.el.style.setProperty('--from', y + 'px'); s.close(); }
    s.el.style.transform = '';
    veil.style.opacity = '';
  };
  s.el.addEventListener('pointerup', end);
  s.el.addEventListener('pointercancel', end);
}
const top = (title, left = 'Close', right = '') => `<header class="top"><button class="link" data-do="close">${left}</button><h2>${esc(title)}</h2>${right || '<span></span>'}</header>`;

let toastTimer;
function toast(text, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button class="link">Undo</button>' : ''}`;
  el.classList.add('on');
  if (undo) $('button', el).onclick = () => { el.classList.remove('on'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 5200 : 3200);
}

// ---------- adding something ----------
let D = null; // what's being written right now
const cents = () => C.toCents(D.digits);
const party = () => S.db.tabs[D.tab]?.members || [];
function pad(o) {
  D = { id: Store.uuid(), tab: null, friend: null, kind: 'owe', digits: '', title: '', cat: null, day: null, mode: null, payer: null, who: null, typed: {}, items: [], rest: false, scanBy: null, photo: null, step: 'pad', brush: null, fix: null, edit: null, ...o };
  D.sheet = sheet({ cls: 'pad still', label: 'Add', html: padHtml(), closed: () => { D = null; } });
  show();
  fillBanks();
}
const redraw = () => { if (!D) return; D.sheet.el.classList.toggle('still', D.step === 'pad'); D.sheet.set(D.step === 'split' ? splitHtml() : D.step === 'items' ? itemsHtml() : D.step === 'reading' ? readingHtml() : padHtml()); if (D.step === 'pad') show(); fillBanks(); };

function padHtml() {
  const trip = S.db.tabs[D.tab]?.kind === 'trip', name = D.friend ? nameOf(D.friend) : '', short = first(name), pay = D.kind === 'pay';
  const key = k => `<button data-key="${k}" aria-label="${k === '<' ? 'Delete' : k === '.' ? 'Point' : k}">${k === '<' ? icon('erase') : k}</button>`;
  const pick = D.cat || C.guessCat(D.title);
  const ways = trip || D.kind === 'split' ? '<button class="big" data-do="to-split">Next</button>'
    : pay ? `<button class="way${D.hint === 'out' ? ' hint' : ''}" data-do="save-pay" data-way="out">I paid ${esc(short)}</button><button class="way${D.hint === 'in' ? ' hint' : ''}" data-do="save-pay" data-way="in">${esc(short)} paid me</button>`
      : `<button class="way out" data-do="save-owe" data-way="out"><i>\u2212</i>I owe ${esc(short)}</button><button class="way in" data-do="save-owe" data-way="in"><i>+</i>${esc(short)} owes me</button>`;
  return `<header class="top"><button class="link" data-do="close">Cancel</button>
    ${D.edit || pay ? `<h2>${pay ? 'Settle up' : 'Change it'}</h2>` : `<button class="where" data-do="where"><span>${esc(trip ? S.db.tabs[D.tab].name : name)}</span>${icon('down')}</button>`}<span></span></header>
    <output class="amount" id="amount" aria-live="polite"></output>
    ${pay ? `<p class="hint">${D.owed ? `${lead(D.owed, name)} ${C.money(Math.abs(D.owed))}. Change the amount if it\u2019s only part of it.` : 'You two are square right now.'}</p>${D.owed ? bankSlot(D.owed < 0 ? D.friend : 'me') : ''}` : `
    <input class="what" id="what" data-in="title" placeholder="What\u2019s it for?" maxlength="80" autocomplete="off" enterkeyhint="done" value="${esc(D.title)}" aria-label="What\u2019s it for?">
    <div class="cats" role="radiogroup" aria-label="Category">${cats().map(c => `<button role="radio" aria-checked="${c === pick}" data-do="cat" data-id="${esc(c)}">${catIcon(c)}<span>${esc(C.catName(c))}</span></button>`).join('')}<button data-do="new-cat">${icon('plus')}<span>New</span></button></div>
    <div class="opts"><label>${icon('day')}<span id="dayText">${C.dayText(D.day || C.dayOf())}</span><input type="date" id="day" data-in="day" max="${C.dayOf()}" value="${D.day || C.dayOf()}" aria-label="Date"></label>
      <label class="${D.photo ? 'on' : ''}">${icon('camera')}<span>${D.photo ? 'Photo added' : 'Photo'}</span><input type="file" id="photo" data-in="photo" accept="image/*" aria-label="Add a photo or receipt"></label>
      ${trip || D.edit ? '' : `<button data-do="to-split">${icon('split')}<span>Split a bill</span></button>`}</div>`}
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '.', 0, '<'].map(key).join('')}</div>
    <footer class="ways">${ways}</footer>`;
}
function show() { // the big number, and whether the buttons are ready
  const a = $('#amount');
  if (!a) return;
  const [w, c] = D.digits.split('.');
  a.innerHTML = `<i>$</i>${w ? Number(w).toLocaleString('en-US') : '0'}${c === undefined ? '' : `<small>.${c}</small>`}`;
  a.classList.toggle('nil', !D.digits);
  a.style.setProperty('--n', D.digits.length + 1);
  $$('.ways button').forEach(b => { b.disabled = !cents() && b.dataset.do !== 'to-split'; });
}
function key(k) {
  if (!D || D.step !== 'pad') return;
  let s = D.first ? '' : D.digits; // a filled-in amount is replaced by the first key you press
  D.first = false;
  if (k === '<') s = D.digits.slice(0, -1);
  else if (k === '.') s = s.includes('.') ? s : (s || '0') + '.';
  else if (!(/\.\d\d$/.test(s) || (!s.includes('.') && s.length >= 6))) s = s === '0' ? k : s + k;
  D.digits = s;
  show();
}

function target() { // the tab this goes in, started now if it's a friend you've only shared trips with
  if (D.tab) return D.tab;
  const f = friend(D.friend);
  if (f?.tabs[0]) return D.tab = f.tabs[0];
  return D.tab = newTab('pair', '', [Store.personFor(D.friend).id]);
}
function newTab(kind, name, ids, fresh = []) {
  const { me } = S.db, id = Store.uuid();
  act({ t: 'person', id: me.person, name: me.name || 'You', self: true }, ...fresh.map(p => ({ t: 'person', ...p })), { t: 'tab', id, kind, name, members: [me.person, ...ids] });
  return id;
}
function write(e, say) {
  const old = D.edit && S.db.entries[D.edit], fresh = !old, id = fresh ? D.id : D.edit, photo = D.photo;
  S.fresh = id;
  act({ t: 'entry', e: { id, tab: D.tab, title: D.title.trim(), cat: D.cat || C.guessCat(D.title) || 'misc', day: D.day || C.dayOf(), at: old?.at || Date.now(), photo: !!photo || !!old?.photo, scanBy: null, split: null, ...e } });
  if (photo) Store.addPhoto(id, photo);
  closeAll();
  setTimeout(() => { if (S.fresh === id) S.fresh = null; }, 1500);
  toast(say, fresh && (() => act({ t: 'delete', id })));
}

// ---------- splitting a bill ----------
function toSplit() {
  if (!cents() && !D.edit) { $('#amount')?.animate([{ transform: 'none' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(9px)' }, { transform: 'none' }], 220); return; }
  target();
  const t = S.db.tabs[D.tab], cat = D.cat || C.guessCat(D.title);
  D.kind = 'split';
  D.payer ||= mineIn(t);
  D.who ||= new Set(t.members);
  D.mode ||= cat === 'food' ? 'each' : 'even';
  D.step = 'split';
  redraw();
}
// Works out everyone's share, and what's left over.
function plan() {
  const ids = party().filter(i => D.who.has(i)), total = cents();
  if (D.mode === 'even') return { shares: ids.length ? C.evenSplit(total, ids, D.payer) : {}, left: ids.length ? 0 : total, rest: 0, ids };
  let shares = {};
  if (D.mode === 'each') for (const i of party()) { const c = C.toCents(D.typed[i]); if (c) shares[i] = c; }
  if (D.mode === 'items') shares = C.itemShares(D.items);
  const left = total - C.sum(shares), eat = Object.keys(shares).length ? party().filter(i => shares[i]) : party();
  if (D.rest && left && (left > 0 || D.mode === 'items')) {
    const extra = C.evenSplit(Math.abs(left), eat, D.payer), all = { ...shares };
    for (const i of eat) all[i] = (all[i] || 0) + Math.sign(left) * extra[i];
    if (Object.values(all).every(c => c >= 0)) return { shares: all, left: 0, rest: left, ids: eat };
  }
  return { shares, left, rest: 0, ids: eat };
}
const chip = (id, on, act, small = '') => `<button class="chip" role="radio" aria-checked="${on}" data-do="${act}" data-id="${id}">${dot(id)}<span>${esc(nameOf(id))}</span>${small}</button>`;

function splitHtml() {
  const p = plan(), even = D.mode === 'even', items = D.mode === 'items', total = cents();
  const list = even ? `<div class="shares">${party().map(id => `<label class="share"><input type="checkbox" data-in="who" value="${id}" ${D.who.has(id) ? 'checked' : ''}>${dot(id)}<b>${esc(nameOf(id))}</b><span>${D.who.has(id) ? C.money(p.shares[id]) : 'Not in'}</span><i class="box">${icon('tick')}</i></label>`).join('')}</div>`
    : `<div class="seg" role="tablist"><button role="tab" aria-selected="${!items}" data-do="mode" data-id="each">Type it in</button><button role="tab" aria-selected="${items}" data-do="mode" data-id="items">Scan the receipt</button></div>
      ${items ? dutyHtml() : `<div class="shares">${party().map(id => `<label class="share">${dot(id)}<b>${esc(nameOf(id))}</b><em>$</em><input class="cost" id="cost-${id}" data-in="cost" data-id="${id}" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(D.typed[id] || '')}" aria-label="${esc(nameOf(id))}\u2019s cost"></label>`).join('')}</div><div id="left">${leftHtml(p)}</div>`}`;
  return `<header class="top"><button class="link" data-do="to-pad">Back</button><h2>${esc(cap(D.title) || C.catName(D.cat || 'misc'))}</h2><span class="sum">${C.money(total)}</span></header>
    <div class="scroll"><h3>Who paid?</h3><div class="chips" role="radiogroup" aria-label="Who paid?">${party().map(id => chip(id, D.payer === id, 'payer')).join('')}</div>
    <label class="check"><input type="checkbox" id="even" data-in="even" ${even ? 'checked' : ''}><i class="box">${icon('tick')}</i><span><b>Even split</b><span>${even ? p.ids.length ? `${C.money(Math.floor(total / p.ids.length))} each` : 'Tick at least one person' : 'Each person pays for what they had'}</span></span></label>
    ${list}</div>
    ${items ? '' : `<footer><button class="big" data-do="save-split" ${ready(p) ? '' : 'disabled'}>${D.edit ? 'Save the change' : 'Add it'}</button></footer>`}`;
}
const ready = p => cents() > 0 && !p.left && C.sum(p.shares) === cents();
function leftHtml(p) {
  const n = p.ids.length, all = D.mode === 'items' ? 'items' : 'costs';
  if (p.rest) return `<div class="left done"><p><b>${C.money(Math.abs(p.rest))}</b> ${p.rest > 0 ? 'left over' : 'off'}, split evenly: ${C.money(Math.floor(Math.abs(p.rest) / n))}${p.rest < 0 ? ' off' : ''} each</p><button class="link" data-do="rest">Undo</button></div>`;
  if (p.left > 0) return `<div class="left"><p><b>${C.money(p.left)}</b> left over</p>${C.sum(p.shares) || D.mode === 'items' ? '<button class="pill" data-do="rest">Split it evenly?</button>' : ''}</div>`;
  if (p.left < 0) return `<div class="left bad"><p>The ${all} add up to <b>${C.money(-p.left)}</b> more than ${C.money(cents())}</p>${D.mode === 'items' ? '<button class="pill" data-do="rest">Take it off evenly</button>' : ''}<button class="pill" data-do="use-total">Make the total ${C.money(cents() - p.left)}</button></div>`;
  return `<div class="left done"><p>${icon('tick')} It all adds up</p></div>`;
}

// ---------- receipts ----------
function dutyHtml() {
  const id = D.scanBy ||= D.payer, me = isMe(id), old = D.edit && S.db.entries[D.edit]?.scanBy;
  const file = (cls, text) => `<label class="${cls}">${icon('camera')}${text}<input type="file" id="receipt" data-in="receipt" accept="image/*"></label>`;
  return `<div class="duty">${dot(id)}<p><b>${me ? 'You scan it' : `${esc(nameOf(id))} scans it`}</b><span>${id === D.payer ? `${me ? 'You' : esc(nameOf(id))} paid, so ${me ? 'you have' : 'they have'} the receipt` : 'Picked instead'}</span></p><button class="pill" data-do="who-scans">Change</button></div>
    ${me || old ? file('big', 'Scan the receipt') : `<button class="big" data-do="ask-scan">Ask ${esc(nameOf(id))} to scan it</button>${file('soft', 'I\u2019ve got it, scan it now')}`}
    <button class="soft" data-do="type-items">Type the items in</button>`;
}
const readingHtml = () => `<header class="top"><button class="link" data-do="to-split">Back</button><h2>Receipt</h2><span></span></header><div class="reading">${D.photo ? `<img src="${D.photo}" alt="Your receipt">` : ''}<p>Reading the receipt</p><progress id="progress" max="1" value=".04"></progress></div>`;

async function readFile(file) {
  if (!file) return;
  D.step = 'reading'; D.photo = null;
  redraw();
  const id = D.id, still = () => D?.id === id && D.step === 'reading';
  try {
    const { scan, shrink } = await import('./scan.js');
    const photo = await shrink(file);
    if (!still()) return;
    D.photo = photo;
    redraw();
    const r = await scan(file, k => { const p = $('#progress'); if (p) p.value = k; });
    if (!still()) return;
    D.items = r.items.filter(i => !i.extra).map(i => ({ id: Store.uuid(), name: i.name, cents: i.cents, who: [] }));
    D.read = r.total;
    if (!cents()) D.digits = C.fromCents(r.total || C.sum(r.items.map(i => i.cents)));
    if (!D.title && r.title) D.title = r.title;
    D.step = 'items';
    redraw();
    if (!D.items.length) toast('No prices found. Try a flatter, brighter photo, or add the items below');
  } catch (e) {
    if (!still()) return;
    D.step = 'items';
    redraw();
    toast(e.message === 'reader' ? 'The scanner needs signal the first time. Add the items below for now' : 'That photo wouldn\u2019t open. Add the items below instead');
  }
}
function itemsHtml() {
  const p = plan(), sofar = C.itemShares(D.items), all = D.brush === 'all';
  D.brush ||= mineIn(S.db.tabs[D.tab]);
  const mine = i => all ? i.who.length === party().length : i.who.includes(D.brush);
  const row = i => D.fix === i.id ? `<div class="item fixing"><input id="iname" data-in="iname" data-id="${i.id}" value="${esc(i.name)}" placeholder="Item" maxlength="40" aria-label="Item"><em>$</em><input id="icents" class="cost" data-in="icents" data-id="${i.id}" inputmode="decimal" value="${i.cents ? C.fromCents(i.cents) : ''}" placeholder="0" aria-label="Price"><button data-do="item-del" data-id="${i.id}" aria-label="Remove">${icon('bin')}</button><button data-do="fix" data-id="" aria-label="Done">${icon('tick')}</button></div>`
    : `<div class="item${i.who.length ? '' : ' free'}${mine(i) ? ' mine' : ''}"><button class="take" data-do="take" data-id="${i.id}" aria-pressed="${mine(i)}"><b>${esc(i.name || 'Item')}</b><span class="has">${i.who.length === party().length && i.who.length > 2 ? '<em>Everyone</em>' : i.who.map(dot).join('') || '<em>Nobody yet</em>'}</span><span class="price">${C.money(i.cents)}</span></button><button class="fix" data-do="fix" data-id="${i.id}" aria-label="Change ${esc(i.name)}">${icon('pen')}</button></div>`;
  return `<header class="top"><button class="link" data-do="to-split">Back</button><h2>Who had what?</h2><span class="sum">${C.money(cents())}</span></header>
    <p class="hint">Tap a person, then what they had.</p>
    <div class="chips brushes" role="radiogroup" aria-label="Person"><button class="chip" role="radio" aria-checked="${all}" data-do="brush" data-id="all"><i class="dot you">All</i><span>Everyone</span><small>Shared</small></button>${party().map(id => chip(id, D.brush === id, 'brush', `<small>${C.money((p.rest ? p.shares : sofar)[id] || 0)}</small>`)).join('')}</div>
    <div class="scroll">${D.read && D.read !== cents() ? `<div class="left"><p>The receipt says <b>${C.money(D.read)}</b></p><button class="pill" data-do="use-read">Use that total</button></div>` : ''}<div class="items">${D.items.map(row).join('')}<button class="row plain" data-do="item-add">${icon('plus')}<span class="txt"><b>Add an item</b></span></button></div>
    <div id="left">${D.items.length ? leftHtml(p) : ''}</div></div>
    <footer><button class="big" data-do="save-split" ${ready(p) ? '' : 'disabled'}>${D.edit ? 'Save it' : 'Add it'}</button></footer>`;
}

// ---------- one entry ----------
function entrySheet(id) {
  const s = sheet({ cls: 'entry', label: 'Tik', html: entryHtml(id), closed: () => { watch = null; } });
  watch = () => S.db.entries[id] && !S.db.entries[id].gone ? s.set(entryHtml(id)) : s.close();
  loadPhoto(id);
}
let watch = null;
async function loadPhoto(id) {
  if (!S.db.entries[id]?.photo) return;
  const src = await Store.getPhoto(id).catch(() => null), slot = $('#slip');
  if (slot && src) { slot.innerHTML = `<button data-do="look" aria-label="See the photo"><img alt="Photo of the receipt"></button>`; $('img', slot).src = src; }
}
function entryHtml(id) {
  const e = S.db.entries[id], t = S.db.tabs[e.tab], me = S.db.me.id, mine = e.by === me, them = t.members.filter(m => !isMe(m));
  const alone = them.every(m => !S.db.people[m]?.uid), c = C.debtsOf(e, true).reduce((n, d) => n + (keyOf(d.to) === me ? d.cents : keyOf(d.from) === me ? -d.cents : 0), 0);
  const added = chargesOn(id).reduce((n, x) => n + x.cents * (isMe(x.payer) ? 1 : isMe(Object.keys(x.shares)[0]) ? -1 : 0), 0);
  const who = Object.keys(e.shares || {}), pair = t.kind === 'pair', other = nameOf(them[0]);
  const title = e.kind === 'interest' ? 'Interest on ' + titleOf(e) : e.kind === 'pay' ? `${nameOf(e.payer)} paid ${isMe(who[0]) ? 'you' : nameOf(who[0])}` : e.kind === 'swap' ? 'Switched to fewest payments' : titleOf(e);
  const word = e.kind === 'owe' ? lead(c, other) + (added ? `, with ${C.money(Math.abs(added))} interest` : '') : e.kind === 'interest' ? 'Added by the interest you both agreed to' : e.kind === 'split' ? `${esc(nameOf(e.payer))} paid` : e.kind === 'pay' ? 'Comes off what\u2019s owed' : '';
  const items = e.split?.mode === 'items' ? e.split.items || [] : [];
  const canStop = e.kind !== 'swap' && !e.dispute && (!mine || alone);
  const DID = { interest: 'asked for', agree: 'agreed to', refuse: 'said no to', stop: 'stopped' };
  const log = (e.log || []).map((l, i, a) => ({ ...l, text: l.did ? `${DID[l.did]} ${say(l)} interest` : changed(l.was, a.slice(i + 1).find(x => x.was?.cents !== undefined)?.was || e) })).filter(l => l.text).reverse();
  return `${top('', 'Close', mine && (e.kind === 'owe' || e.kind === 'split') ? `<button class="link" data-do="edit" data-id="${id}">Edit</button>` : '')}
    <div class="scroll"><div class="head"><span class="cat">${e.kind === 'pay' ? icon('tick') : e.kind === 'swap' ? icon('swap') : catIcon(e.cat)}</span><h2>${esc(cap(title))}</h2>
      ${e.kind === 'swap' ? '<p>Everyone is up or down exactly what they were. There are just fewer payments to make.</p>' : `<p class="net ${e.kind === 'owe' && !e.dispute ? tone(c) : 'even'}${e.dispute ? ' cut' : ''}" style="--n:7">${big(e.kind === 'owe' ? c + added : e.cents).replace(e.kind === 'owe' ? '' : '+', '')}</p><p>${word}</p>`}</div>
    ${e.dispute ? `<div class="alarm">${WARN}<p><b>Paused</b><span>${mine && e.dispute.by === me ? `${esc(other)} disputes this` : e.dispute.by === me ? 'You dispute this' : `${esc(nameOf(e.dispute.by))} disputes this`}, so it isn\u2019t counted until it\u2019s sorted.</span>${e.dispute.note ? `<q>${esc(e.dispute.note)}</q>` : ''}</p>
      ${e.dispute.by === me ? `<button class="pill" data-do="clear" data-id="${id}">It\u2019s fine, count it</button>` : mine ? `<button class="pill" data-do="edit" data-id="${id}">Fix it</button>` : ''}</div>` : ''}
    ${e.scanBy ? `<div class="duty">${dot(e.scanBy)}<p><b>${isMe(e.scanBy) ? 'You\u2019re scanning the receipt' : `Waiting for ${esc(nameOf(e.scanBy))}`}</b><span>Counts once it\u2019s split</span></p><button class="pill" data-do="who-scans" data-id="${id}">Change</button></div><button class="big" data-do="fill" data-id="${id}">${icon('camera')}${isMe(e.scanBy) ? 'Scan the receipt' : 'Scan it myself'}</button>` : ''}
    ${e.kind === 'split' && who.length ? `<div class="shares">${who.filter(i => e.shares[i]).map(i => `<div class="share">${dot(i)}<b>${esc(nameOf(i))}</b><span>${C.money(e.shares[i])}</span></div>`).join('')}</div>` : ''}
    ${items.length ? `<h3>What everyone had</h3><div class="had">${items.map(i => `<p><b>${esc(i.name)}</b><span>${esc(i.who.length === t.members.length && i.who.length > 2 ? 'Everyone' : and(i.who.map(nameOf)))}</span><em>${C.money(i.cents)}</em></p>`).join('')}</div>` : ''}
    ${rateBox(e, t)}
    <div id="slip"></div>
    <dl><div><dt>Date</dt><dd>${C.dayText(e.kind === 'interest' ? C.dayOf(e.at) : e.day)}</dd></div>${e.kind === 'owe' || e.kind === 'split' ? `<div><dt>Category</dt><dd>${esc(C.catName(e.cat))}</dd></div>` : ''}<div><dt>Added by</dt><dd>${mine ? 'You' : esc(nameOf(e.by))}, ${C.ago(e.at)}</dd></div>${pair ? '' : `<div><dt>Group tab</dt><dd>${esc(t.name)}</dd></div>`}</dl>
    ${log.length ? `<h3>Changes</h3><div class="log">${log.map(l => `<p>${esc(cap(nameOf(l.by)))} ${esc(l.text)}<span>${C.ago(l.at)}</span></p>`).join('')}</div>` : ''}
    <div class="acts">${canStop ? `<button class="soft warnish" data-do="dispute" data-id="${id}">${WARN}${mine ? `${esc(pair ? other : 'Someone')} disputes this` : 'Dispute this'}</button>` : ''}${mine ? `<button class="soft" data-do="delete" data-id="${id}">${icon('bin')}Delete</button>` : ''}</div></div>`;
}
// ---------- interest ----------
function rateBox(e, t) {
  const me = mineIn(t), id = e.id, terms = e.interest;
  if (!['owe', 'split'].includes(e.kind) || e.dispute || e.scanBy || !onTik(e, me)) return '';
  if (!terms) return `<button class="soft" data-do="interest" data-id="${id}">${icon('rate')}Add interest</button>`;
  const lender = me === e.payer, owe = C.owers(e), on = owe.filter(p => C.runsFrom(e, p)), by = nameOf(terms.by), charges = chargesOn(id);
  const each = c => `${C.money(C.interestOn(c, terms.rate))} a ${terms.every}`;
  if (terms.ok[me] === undefined) {
    const mine = lender ? C.sum(Object.fromEntries(owe.map(p => [p, e.shares[p]]))) : e.shares[me];
    return `<div class="rate ask"><p><b>${esc(by)} wants ${say(terms)}</b><span>That\u2019s ${each(mine)} on ${lender ? '' : 'your '}${C.money(mine)}, or on whatever\u2019s still owed if that\u2019s less. It only starts if you agree.</span></p><div class="ways"><button class="way" data-do="refuse" data-id="${id}">No thanks</button><button class="way hint" data-do="agree" data-id="${id}">Agree</button></div></div>`;
  }
  const line = p => {
    const from = C.runsFrom(e, p), sofar = charges.filter(x => x.shares[p]).reduce((n, x) => n + x.cents, 0), who = isMe(p) ? 'You' : esc(nameOf(p));
    if (from) return `<span>${who} agreed. ${sofar ? C.money(sofar) + ' added so far' : `${each(e.shares[p])} on ${C.money(e.shares[p])}`}, next on ${C.dayText(C.dayOf(C.dueAt(from, terms.every, (terms.done?.[p] || 0) + 1)))}.</span>`;
    return `<span>${terms.ok[p] === 0 ? `${who} said no.` : terms.ok[p] ? '' : `Waiting for ${isMe(p) ? 'you' : esc(nameOf(p))} to agree.`}</span>`;
  };
  const absent = [e.payer, ...owe].filter(p => !isMe(p) && !S.db.people[p]?.uid), them = lender ? owe : [e.payer];
  const note = !on.length && absent.length && !t.example ? `<span>${esc(and(absent.map(nameOf)))} ${absent.length > 1 ? 'aren\u2019t' : 'isn\u2019t'} on TIKIT yet, so it can\u2019t start until they join and agree.</span>` : '';
  return `<div class="rate"><p><b>${say(terms)} interest</b>${note || (lender ? owe : on.length ? [me] : them).map(line).join('')}</p>${lender || (!on.length && terms.by === S.db.me.id) ? `<button class="pill" data-do="stop" data-id="${id}">${on.length ? 'Stop it' : 'Take it back'}</button>` : ''}</div>`;
}
let Q = null; // the interest being asked for
function askHtml() {
  const e = S.db.entries[Q.id], t = S.db.tabs[e.tab], me = mineIn(t), owe = C.owers(e), them = me === e.payer ? owe : [e.payer], c = me === e.payer ? C.sum(Object.fromEntries(owe.map(p => [p, e.shares[p]]))) : e.shares[me];
  const rate = Number(Q.rate) || 0, one = C.interestOn(c, rate), names = and(them.map(nameOf));
  return `${top('Add interest', 'Cancel')}<div class="scroll"><div class="chips wrap rates" role="radiogroup" aria-label="Rate">${[1, 2, 5, 10].map(r => `<button class="chip" role="radio" aria-checked="${rate === r && !Q.own}" data-do="rate" data-id="${r}"><span>${r}%</span></button>`).join('')}<label class="chip own"><input id="rate" data-in="rate" inputmode="decimal" autocomplete="off" maxlength="5" placeholder="Other" value="${Q.own ? esc(Q.rate) : ''}" aria-label="Another rate"><span>%</span></label></div>
    <div class="seg" role="tablist"><button role="tab" aria-selected="${Q.every === 'week'}" data-do="every" data-id="week">Every week</button><button role="tab" aria-selected="${Q.every === 'month'}" data-do="every" data-id="month">Every month</button></div>
    <div id="deal">${dealHtml(c, rate, one)}</div>
    <p class="hint">It starts once ${esc(names)} ${them.length > 1 ? 'agree' : 'agrees'}, and it\u2019s only charged on what\u2019s still owed.</p>
    <button class="big" data-do="interest-go" ${one > 0 && rate <= 100 ? '' : 'disabled'}>Ask ${esc(names)} to agree</button></div>`;
}
const dealHtml = (c, rate, one) => `<p class="deal"><b>${C.money(one)}</b> a ${Q.every} on ${C.money(c)}<span>${one ? `That\u2019s ${C.money(one * 4)} after four ${Q.every}s if nothing\u2019s paid back` : 'Pick a rate'}</span></p>`;

// ---------- bank numbers ----------
// Where to pay: a friend's number when you owe them, yours when they owe you.
const bankSlot = k => `<div class="bank" data-bank="${esc(k)}"></div>`;
async function fillBanks() {
  for (const el of $$('[data-bank]')) {
    const k = el.dataset.bank, own = k === 'me', name = own ? '' : first(nameOf(k));
    const got = own ? S.db.me.bank ? { bank: S.db.me.bank } : null : await Store.bankOf(k).catch(() => ({ off: true }));
    if (!el.isConnected) continue;
    const fresh = got?.at && Date.now() - got.at < 14 * 864e5;
    el.innerHTML = got?.off ? `<p><span>${esc(name)}\u2019s bank number needs signal to show</span></p>`
      : got ? `<p><span>${own ? 'Your bank number' : `${esc(name)}\u2019s bank number`}</span><b>${esc(got.bank)}</b>${fresh ? `<em>Updated ${C.ago(got.at)}. Check it with ${esc(name)} before you pay.</em>` : ''}</p>${got.mine ? `<button class="link" data-do="bank-edit" data-id="${esc(k)}" aria-label="Change it">${icon('pen')}</button>` : ''}<button class="pill" data-do="copy" data-text="${esc(got.bank)}">Copy</button>`
        : `${icon('flag')}<p>${own ? 'You haven\u2019t added your bank number' : Store.personFor(k)?.uid ? `${esc(name)} hasn\u2019t added a bank number` : `No bank number for ${esc(name)} yet`}</p><button class="pill" data-do="bank-edit" data-id="${esc(k)}">Add it</button>`;
  }
}

function changed(a, b) {
  const out = [];
  if (a.dispute && !b.dispute && a.cents === undefined) return 'cleared the dispute';
  if (a.scanBy && !b.scanBy) return 'split the receipt';
  if (a.cents !== undefined && a.cents !== b.cents) out.push(`changed ${C.money(a.cents)} to ${C.money(b.cents)}`);
  if (a.title !== undefined && a.title !== b.title) out.push(`renamed \u201c${a.title || 'no name'}\u201d`);
  if (a.payer !== undefined && a.payer !== b.payer) out.push('changed who paid');
  if (a.day !== undefined && a.day !== b.day) out.push('changed the date');
  if (a.cat !== undefined && a.cat !== b.cat) out.push('changed the category');
  if (!out.length && a.shares && JSON.stringify(a.shares) !== JSON.stringify(b.shares)) out.push('changed the split');
  return and(out);
}
function edit(id, fill) {
  const e = S.db.entries[id], t = S.db.tabs[e.tab], s = e.split || {};
  shut();
  pad({
    id: e.id, edit: id, tab: e.tab, friend: t.kind === 'pair' ? keyOf(t.members.find(m => !isMe(m))) : null, kind: e.kind, digits: e.cents ? C.fromCents(e.cents) : '', first: true, title: e.title, cat: e.cat, day: e.day,
    payer: e.payer, who: new Set(s.mode === 'even' ? s.who || Object.keys(e.shares) : t.members), mode: s.mode || null, typed: s.typed || {}, items: (s.items || []).map(i => ({ ...i })), rest: !!s.rest, scanBy: e.scanBy
  });
  if (fill) { D.mode = 'items'; D.step = 'split'; redraw(); }
}

// ---------- settling a trip ----------
let plans = 'few';
function settleHtml(t) {
  const b = tripBook(t), me = S.db.me.id, list = plans === 'few' ? b.few : b.each;
  const line = p => `<div class="pays">${dot(p.from)}<p><b>${p.from === me ? 'You pay' : `${esc(nameOf(p.from))} pays`} ${p.to === me ? 'you' : esc(nameOf(p.to))}</b><span class="${p.to === me ? 'in' : p.from === me ? 'out' : ''}">${C.money(p.cents)}</span></p><button class="pill" data-do="paid" data-id="${t.id}" data-from="${p.from}" data-to="${p.to}" data-c="${p.cents}">Mark paid</button></div>${p.from === me ? bankSlot(p.to) : ''}`;
  return `${top('Settle up')}<div class="scroll"><div class="seg" role="tablist"><button role="tab" aria-selected="${plans === 'few'}" data-do="plans" data-id="few" data-tab="${t.id}">Fewest payments<small>${b.few.length}</small></button><button role="tab" aria-selected="${plans === 'each'}" data-do="plans" data-id="each" data-tab="${t.id}">Pay each person<small>${b.each.length}</small></button></div>
    <p class="hint">${plans === 'few' ? 'Debts are passed along, so fewer people have to pay. Everyone ends up exactly even.' : 'Everyone pays back whoever covered them.'}</p>
    ${list.map(line).join('') || `<div class="left done"><p>${icon('tick')} Everyone\u2019s square</p></div>`}${list.some(p => p.to === me) ? bankSlot('me') : ''}</div>`;
}

// ---------- people, invites, settings ----------
const sameName = (a, b) => a.trim().split(/\s+/)[0].toLowerCase() === b.trim().split(/\s+/)[0].toLowerCase();
// People you already share something with, who aren't in this tab.
const known = t => {
  const on = new Set(Object.values(S.db.tabs).filter(x => !x.gone).flatMap(x => x.members.map(keyOf)));
  return [...new Map(Object.values(S.db.people).filter(p => p.uid && !isMe(p.id) && on.has(p.uid) && !t.members.some(m => keyOf(m) === p.uid)).map(p => [p.uid, p])).values()];
};
let I = null; // who's being invited, and to which tab
async function invite(id, uid) {
  let t = S.db.tabs[id] || S.db.tabs[friend(id)?.tabs[0]];
  if (!t) return toast('Add something to the tab first');
  for (let i = 0; SHARED && !t?.code && i < 6; i++) { await Store.sync(); if (!(t = S.db.tabs[t.id])?.code) await new Promise(r => setTimeout(r, 250)); }
  if (!t) return;
  if (!t.code) return sheet({
    label: 'Invite', cls: 'small', html: `${top('Invite')}<div class="scroll"><p class="hint">${SHARED ? 'The first time, this needs signal. Try again when you\u2019re back online.' : PREVIEW ? 'Invites switch on once TIKIT is on GitHub with its database. Until then this tab lives on your phone.' : 'Invites need the shared database. The steps are in README on GitHub.'}</p></div>` });
  I = { tab: t.id, place: t.kind === 'pair' ? t.members.find(m => !isMe(m)) : null, say: '', typed: '', found: null };
  const p = uid && known(t).find(x => x.uid === uid);
  if (p) found({ uid, name: p.name, handle: p.handle, known: true });
  sheet({ label: 'Invite', cls: 'small', html: inviteHtml(), closed: () => { I = null; } });
  drawInto(joinLink(t));
}
const joinLink = t => site() + '#join-' + t.code;
function found(f) {
  const t = S.db.tabs[I.tab];
  I.found = f;
  if (t.kind === 'trip') I.place = missing(t).find(m => !invited(m) && sameName(nameOf(m), f.name)) || null;
}
function inviteHtml() {
  const t = S.db.tabs[I.tab], pair = t.kind === 'pair', name = pair ? nameOf(I.place) : t.name, f = I.found;
  if (f) {
    const free = pair ? [] : missing(t).filter(m => !invited(m)), one = first(f.name);
    return `${top(pair ? 'Invite' : 'Invite to ' + t.name)}<div class="scroll meet"><i class="dot huge" style="--h:${hue(f.uid)}">${esc(initials(f.name))}</i><h2>${esc(f.name)}</h2><p class="hint">@${esc(f.handle)}</p>
      ${free.length ? `<h3>Which one are they?</h3><div class="chips wrap" role="radiogroup">${free.map(m => `<button class="chip" role="radio" aria-checked="${I.place === m}" data-do="invite-as" data-id="${m}"><span>${esc(nameOf(m))}</span></button>`).join('')}<button class="chip" role="radio" aria-checked="${!I.place}" data-do="invite-as"><span>Someone new</span></button></div>` : ''}
      <p class="hint">${f.known ? `${esc(one)} will see everything on this tab straight away.` : `${esc(one)} will see everything on this tab once they accept.`}</p>
      <button class="big" data-do="invite-go">Invite ${esc(one)}</button><button class="soft" data-do="invite-back">Not them</button></div>`;
  }
  const link = joinLink(t), who = pair ? first(name) : '', say = pair ? 'Here\u2019s our tab on TIKIT, so we can both see who owes what.' : `Join ${t.name} on TIKIT, so we can all see who owes what.`;
  const near = known(t).sort((a, b) => pair ? sameName(b.name, name) - sameName(a.name, name) : 0).slice(0, 8);
  return `${top(pair ? 'Invite ' + name : 'Invite to ' + t.name)}<div class="scroll">
    <h3 id="themsay">${esc(I.say || 'On TIKIT already?')}</h3>
    <div class="adder"><span class="at"><em>@</em><input id="them" data-in="them" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search" placeholder="Their username" aria-label="Their username" value="${esc(I.typed)}"></span><button class="pill" data-do="invite-find">Find</button></div>
    ${near.length ? `<div class="chips wrap near">${near.map(p => `<button class="chip" data-do="invite-known" data-id="${p.uid}">${dot(p.id)}<span>${esc(p.name)}</span></button>`).join('')}</div>` : ''}
    <h3>${pair ? 'Not yet, or not sure?' : 'Or send everyone the link'}</h3>
    <p class="hint">${pair ? `Send ${esc(who)} this link. It lets them make an account and opens this tab. Whoever opens it first gets the tab, so only send it to ${esc(who)}.` : 'Anyone with this link can join the group, whether or not they have TIKIT yet.'}</p>
    ${navigator.share ? `<button class="big" data-do="share" data-link="${esc(link)}" data-text="${esc(say)}">${icon('share')}Send the link</button>` : ''}<button class="soft" data-do="copy" data-text="${esc(link)}">${icon('copy')}Copy the link</button>
    <p class="hint mid-text">Or they can scan this with their camera.</p><div class="pass"><div class="art"></div></div><p class="url">${esc(link)}</p></div>`;
}

// ---------- adding people ----------
let meetIn = null; // people.js, fetched when the first of these screens opens
const loaded = import('./people.js').then(m => meetIn = m, () => { });
const drawInto = text => loaded.then(() => $$('.art').forEach(el => { el.innerHTML = meetIn ? meetIn.drawCode(text) : '<p>The code needs signal the first time.</p>'; }));
const site = () => location.origin + location.pathname;
const tiles = () => `<div class="tiles"><button data-do="scan-code">${icon('scan')}<b>Scan a code</b></button><button data-do="my-code">${icon('code')}<b>My code</b></button><button data-do="bump">${icon('bump')}<b>Bump phones</b></button></div>`;
const later = what => sheet({ label: what, cls: 'small', html: `${top(what)}<div class="scroll"><p class="hint">This needs both phones on the shared version. It switches on once TIKIT is online with its database.</p></div>` });

// "@sam" finds an account, a pasted invite opens it, and anything else is just a name.
async function lookUp(text) {
  if (!text.startsWith('@')) return { name: text };
  if (!SHARED) { toast('Usernames switch on once TIKIT is online'); return null; }
  try {
    const r = await Store.find(text.slice(1).trim());
    if (!r) toast(`Nobody\u2019s called ${text}`);
    else if (r.self) toast('That\u2019s you');
    else return { name: r.name, uid: r.id, known: r.known };
  } catch { toast('Usernames need signal'); }
  return null;
}
const askThem = (person, who) => who.uid && act(who.known ? { t: 'link', person, uid: who.uid } : { t: 'ask', person, uid: who.uid });
const opened = text => { // what a scanned code or pasted link leads to
  const m = String(text).match(/#(add|join)-([0-9a-f]{20})\b/);
  if (!m) return false;
  closeAll();
  m[1] === 'join' ? joining(m[2]) : meeting(m[2]);
  return true;
};
async function meeting(code) {
  const before = new Set(Object.keys(S.db.tabs));
  try {
    const r = await Store.meet(code, true);
    if (!r.ok) return toast(r.self ? 'That\u2019s your own code' : 'That code doesn\u2019t work any more. Ask them to open theirs again');
    met(r, before);
  } catch { toast('No signal. Try again in a moment'); }
}
function met(r, before) {
  closeAll();
  location.hash = 'tab-' + r.tab;
  toast(before.has(r.tab) ? `This is your tab with ${r.name}` : `You and ${r.name} have a tab now`);
}
async function adding(code) { // someone's code, opened on a phone that isn't on TIKIT yet
  full(`${logo}<p class="lead">Opening the code</p>`);
  let r;
  try { r = await Store.meet(code); } catch { return full(`${logo}<h1>No signal</h1><p class="lead">This code needs the internet to open.</p><button class="big" data-do="reload">Try again</button>`); }
  if (!r.ok) return full(`${logo}<h1>This code has expired</h1><p class="lead">Ask your friend to open theirs again.</p>`);
  J = { add: code };
  full(`${logo}<h1>Start a tab with ${esc(r.name)}</h1><p class="lead">See who owes what, from both sides.</p><label class="field"><span>Pick a name</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="What friends call you"></label><button class="big" data-do="add-go">Start the tab</button>${already()}`);
}
const already = () => `<button class="link again" data-do="copy" data-text="${esc(location.href)}" data-say="Copied. Open TIKIT and paste it into New tab">Already have TIKIT? Copy this, then paste it there</button>`;
const menu = (title, rows) => sheet({ label: title, cls: 'small', html: `${top(title)}<div class="scroll menu">${rows.filter(Boolean).map(([i, text, a, data = {}, sub]) => `<button class="row plain" data-do="${a}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${icon(i)}<span class="txt"><b>${esc(text)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></button>`).join('')}</div>` });
const ask = (title, label, value, button, a, data = {}, note = '') => {
  const s = sheet({ label: title, cls: 'small', html: `${top(title)}<div class="scroll"><label class="field"><span>${label}</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${esc(value)}"></label>${note}<button class="big" data-do="${a}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${button}</button></div>` });
  setTimeout(() => $('#field')?.focus(), 60);
  return s;
};
const field = () => $('#field')?.value.trim().replace(/\s+/g, ' ') || '';

let T = null; // the trip being set up
function tripForm() {
  const known = friends().map(f => f.id);
  return `${top('New group tab')}<div class="scroll"><label class="field"><span>Name</span><input id="field" data-in="trip-name" maxlength="40" autocomplete="off" placeholder="Coast weekend, Mum’s present" value="${esc(T.name)}"></label>
    <h3>Who\u2019s in it?</h3><div class="chips wrap">${known.map(id => `<button class="chip" role="checkbox" aria-checked="${T.ids.has(id)}" data-do="trip-who" data-id="${id}">${dot(id)}<span>${esc(nameOf(id))}</span></button>`).join('')}${T.fresh.map(p => `<button class="chip" role="checkbox" aria-checked="true" data-do="trip-un" data-id="${p.id}"><i class="dot you">${esc(initials(p.name))}</i><span>${esc(p.name)}</span></button>`).join('')}</div>
    <div class="adder"><input id="newbie" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done" placeholder="Name or @username" aria-label="Someone else\u2019s name or username"><button class="pill" data-do="trip-add">Add</button></div>
    <button class="big" data-do="trip-save" ${T.name.trim() && T.ids.size + T.fresh.length ? '' : 'disabled'}>Start the tab</button></div>`;
}
function meHtml() {
  const { me } = S.db;
  return `${top('Settings', 'Done')}<div class="scroll">
    <label class="field"><span>Your name</span><input id="myname" data-in="myname" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="What friends call you" value="${esc(me.name)}"></label>
    ${SHARED ? `<label class="field"><span id="handlesay">Username, so people can add you</span><span class="at"><em>@</em><input id="handle" data-in="handle" maxlength="20" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="${esc(me.handle || '')}"></span></label>` : ''}
    <button class="row plain" data-do="my-code">${icon('code')}<span class="txt"><b>My code</b><span>People scan it to start a tab with you</span></span></button>
    ${SHARED ? `<button class="row plain" data-do="share-app">${icon('share')}<span class="txt"><b>Share TIKIT</b><span>Anyone can make their own account</span></span></button>` : ''}
    <label class="field"><span>Your bank number${me.bank ? '' : ' <em>Not added yet</em>'}</span><input id="mybank" data-in="mybank" maxlength="60" autocomplete="off" placeholder="So friends can pay you back" value="${esc(me.bank || '')}"></label>
    <p class="hint">Friends you share a tab with see this when they go to pay you.</p>
    ${SHARED ? `<h3>Notifications</h3>${Store.canNotify() ? `<label class="check"><input type="checkbox" id="bell" data-in="bell" ${window.Notification?.permission === 'granted' && S.db.flags.bell ? 'checked' : ''}><i class="box">${icon('tick')}</i><span><b>Tell me what\u2019s new</b><span>New tiks, disputes, interest, payments and reminders</span></span></label>` : '<p class="hint">iPhones only allow these once TIKIT is on your Home Screen.</p>'}
      <p class="hint">If you owe someone for a week you get one reminder, then one a day for a week, then two a day.</p>` : ''}
    ${SHARED && !installed() && BROWSER ? `<button class="row plain" data-do="home-screen">${icon('share')}<span class="txt"><b>Put TIKIT on your Home Screen</b></span></button>` : ''}
    <h3>Your categories</h3><div class="chips wrap">${S.db.cats.map(n => `<button class="chip" data-do="cat-del" data-id="${esc(n)}" aria-label="Remove ${esc(n)}">${icon('close')}<span>${esc(n)}</span></button>`).join('')}<button class="chip" data-do="new-cat">${icon('plus')}<span>New</span></button></div>
    <h3>Move your tabs</h3><button class="row plain" data-do="copy-out">${icon('copy')}<span class="txt"><b>Copy all my tabs</b><span>To paste into another copy of TIKIT</span></span></button>
    <div class="adder"><input id="paste" autocomplete="off" placeholder="Paste copied tabs here" aria-label="Paste copied tabs here"><button class="pill" data-do="copy-in">Bring in</button></div>
    ${PREVIEW ? '<p class="hint">This is the try-out, so everything stays on this phone. Usernames, invites, bumping and notifications switch on once TIKIT is online.</p>' : ''}</div>`;
}

// ---------- first open, and invite links ----------
function full(html, name = '') {
  closeAll();
  stage.innerHTML = `<div class="screen gate" data-gate="${name}">${html}</div>`;
  cur = stage.firstElementChild;
  settle(cur);
}
const logo = '<div class="logo"><div class="tee" data-tilt="7"><div class="beam hasl hasr"><i></i><i></i></div></div><i class="post"></i></div>';
const gated = name => cur?.classList.contains('gate') && cur.dataset.gate === name;
function welcome() {
  const suggest = handleFrom(S.db.me.name);
  full(`${logo}<h1>TIKIT</h1><p class="lead">Keep a tab with every friend.</p>
    <label class="field"><span>Your name</span><input id="field" data-in="newname" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="next" placeholder="What friends call you" value="${esc(S.db.me.name)}"></label>
    <label class="field"><span id="newsay">Username, so friends can invite you</span><span class="at"><em>@</em><input id="newhandle" data-in="newhandle" maxlength="20" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${suggest}"></span></label>
    <button class="big" data-do="start">Create account</button><button class="link again" data-do="have-one">Already have an account?</button>`);
}
// "José B" suggests @joseb.
const handleFrom = n => { const h = n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 14); return h && h.length < 3 ? h + 'tik' : h; };

// ---------- the Home Screen ----------
const UA = navigator.userAgent;
const installed = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const BROWSER = /Android/.test(UA) ? 'android' : !/iPhone|iPad|iPod/.test(UA) && !(/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? ''
  : /CriOS|FxiOS|EdgiOS|OPT\/|OPiOS|DuckDuckGo|Vivaldi/.test(UA) ? 'other'
  : /Safari\//.test(UA) && !/Instagram|FBA[NV]|Snapchat|musical_ly|Bytedance|Line\/|GSA\/|LinkedIn|Pinterest|Twitter/.test(UA) ? 'safari' : 'inside';
const steps = () => {
  const b = t => `<b>${t}</b>`, add = `Scroll down and tap ${b('Add to Home Screen')}.`, keep = `Leave ${b('Open as Web App')} on, and tap ${b('Add')}.`, open = 'Open TIKIT from your Home Screen. You\u2019ll already be signed in.';
  const list = BROWSER === 'android' ? ['Tap the three dots beside the address bar.', `Tap ${b('Add to Home screen')}, then ${b('Install')}.`, open]
    : BROWSER === 'inside' ? [`This page is open inside another app. Tap ${icon('more')} or the compass, and open it in ${b('Safari')}.`, 'Follow the steps you see there. You\u2019ll still be signed in.']
    : [BROWSER === 'other' ? `Tap ${icon('share')} ${b('Share')}. It\u2019s by the address bar, or in the menu.` : `Tap ${icon('more')} beside the address bar, then ${icon('share')} ${b('Share')}. If you can already see ${icon('share')}, just tap that.`, add, keep, open];
  return `<ol class="steps">${list.map(x => `<li>${x}</li>`).join('')}</ol>`;
};
// The page's own address is what the icon opens, so while this is showing it carries who you are.
function homeStep(next = 'home') {
  if (installed() || !BROWSER) return begin(next);
  const { me } = S.db;
  history.replaceState(history.state, '', '#me-' + me.id + '.' + me.key + '.' + encodeURIComponent(me.name));
  full(`<div class="springs"><i></i><p><img src="icon-180.png" alt=""><span>TIKIT</span></p><i></i></div><h1>Put TIKIT on your Home Screen</h1><p class="lead">It opens like an app, keeps you signed in, and can tell you when a tab changes.</p>
    ${steps()}<p class="hint">This page signs in as you, so don\u2019t send it to anyone.</p><button class="link again" data-do="skip-home" data-to="${esc(next)}">Not now</button>`, me.homed ? '' : 'home');
}
function homeDone(next) { // the copy on the Home Screen has been opened
  history.replaceState(history.state, '', '#home');
  full(`<div class="springs"><i></i><p><img src="icon-180.png" alt=""><span>TIKIT</span></p><i></i></div><h1>You\u2019re all set</h1><p class="lead">TIKIT is on your Home Screen. Open it from there from now on.</p><button class="big" data-do="skip-home" data-to="${esc(next)}">Carry on here</button>`);
}
function bellStep() { // the first time it's opened from the Home Screen, which is the first time an iPhone allows this
  if (!Store.canNotify() || Notification.permission !== 'default') return begin('home');
  full(`<div class="bell">${icon('bell')}</div><h1>Turn on notifications?</h1><p class="lead">TIKIT can tell you when someone adds a tik, disputes one, or pays you back.</p><button class="big" data-do="bell-on">Turn on notifications</button><button class="link again" data-do="skip-home" data-to="home">Not now</button>`);
}
let J = null;
async function joining(code) {
  full(`${logo}<p class="lead">Opening your invite</p>`);
  try { J = { ...await Store.peek(code), code, pick: null }; } catch { return full(`${logo}<h1>No signal</h1><p class="lead">Your invite needs the internet to open.</p><button class="big" data-do="reload">Try again</button>`); }
  if (J.here) { history.replaceState(history.state, '', '#home'); S.db.me.joined = true; await Store.sync(); return begin('tab-' + J.tab); }
  if (!J.ok || (J.kind === 'pair' && !J.free.length)) return full(`${logo}<h1>This link has been used</h1><p class="lead">${J.host ? `Ask ${esc(J.host)} to open your tab\u2019s menu and tap \u201c\u2026 has a new phone\u201d, then try this link again.` : 'Ask your friend for a new one.'}</p><button class="big" data-do="to-home">Open TIKIT</button>`);
  J.pick = J.kind === 'pair' ? J.free[0].id : null;
  joinHtml();
}
function joinHtml() {
  const pair = J.kind === 'pair', known = S.db.me.joined;
  full(`${logo}<h1>${pair ? `Your tab with ${esc(J.host)}` : esc(J.name)}</h1><p class="lead">${pair ? 'See who owes what, and add your side.' : `${esc(J.host)} started this group tab.`}</p>
    ${pair ? '' : `<h3>Which one are you?</h3><div class="chips wrap" role="radiogroup">${J.free.map(p => `<button class="chip" role="radio" aria-checked="${J.pick === p.id}" data-do="i-am" data-id="${p.id}"><span>${esc(p.name)}</span></button>`).join('')}<button class="chip" role="radio" aria-checked="${J.pick === 'new'}" data-do="i-am" data-id="new"><span>Someone else</span></button></div>`}
    ${known ? '' : `<label class="field"><span>Pick a name</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="go" value="${esc(J.typed ?? (pair ? J.free[0].name : J.free.find(p => p.id === J.pick)?.name || ''))}"></label>`}
    <button class="big" data-do="join" ${J.pick ? '' : 'disabled'}>${pair ? 'Open the tab' : 'Join the group'}</button>${known ? '' : already()}`);
}

// ---------- what every button does ----------
const DO = {
  scope(d) { const to = d.id ? 'board-' + d.id : 'board'; history.replaceState(history.state, '', '#' + to); trail[trail.length - 1] = to; refresh(); cur.scrollTop = 0; },
  noop() { }, back, close: shut, reload: () => location.reload(),
  go: d => { closeAll(); go(d.to); },
  entry: d => entrySheet(d.id),
  me: () => sheet({ label: 'Settings', html: meHtml() }),

  add(d) {
    if (d.trip) return pad({ tab: d.trip });
    if (d.id) return pad({ friend: d.id });
    const list = friends(), trips = tabsOf('trip');
    if (!list.length && !trips.length) return DO['new-friend']();
    const last = [...trips.map(t => ({ tab: t.id, at: Math.max(t.at, ...live(t.id).map(e => e.at)) })), ...list.filter(f => f.tabs.length).map(f => ({ friend: f.key, at: f.last }))].sort((a, b) => b.at - a.at)[0] || { friend: list[0].key };
    delete last.at;
    pad(last);
  },
  where() {
    menu('Whose tab?', [...friends().map(f => ['person', f.name, 'to-tab', { friend: f.key }]), ...tabsOf('trip').map(t => ['ticket', t.name, 'to-tab', { tab: t.id }]), ['plus', 'Someone new', 'new-friend']]);
  },
  'to-tab'(d) { shut(); Object.assign(D, { friend: d.friend || null, tab: d.tab || null, payer: null, who: null, mode: null, scanBy: null, typed: {}, brush: null, kind: 'owe' }); redraw(); },
  cat(d) { D.cat = D.cat === d.id ? null : d.id; markCat(D.cat); },
  'new-cat'() { ask('New category', 'Name', '', 'Add it', 'cat-save'); },
  'cat-save'() {
    const n = field();
    if (!n) return;
    if (!S.db.cats.includes(n)) { S.db.cats.push(n); Store.save(); }
    shut();
    if (D) { D.cat = 'x:' + n; redraw(); $('.cats [aria-checked=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); } else open.at(-1)?.set(meHtml());
  },
  'cat-del'(d) { S.db.cats = S.db.cats.filter(n => n !== d.id); Store.save(); open.at(-1).set(meHtml()); },

  'save-owe'(d) {
    if (!cents()) return;
    target();
    const t = S.db.tabs[D.tab], me = mineIn(t), them = t.members.find(m => !isMe(m)), theirs = d.way === 'in';
    write({ kind: 'owe', cents: cents(), payer: theirs ? me : them, shares: { [theirs ? them : me]: cents() } }, `${D.edit ? 'Changed to' : 'Added'} ${C.money(theirs ? cents() : -cents(), true)}, ${cap(D.title.trim()) || C.catName(D.cat || 'misc')}`);
  },
  pay(d) {
    const f = friend(d.id), c = f.book.net;
    pad({ friend: f.key, kind: 'pay', owed: c, hint: c > 0 ? 'in' : c < 0 ? 'out' : '', digits: c ? C.fromCents(Math.abs(c)) : '', first: true });
  },
  'save-pay'(d) {
    if (!cents()) return;
    const name = nameOf(D.friend), k = D.friend;
    target();
    const t = S.db.tabs[D.tab], me = mineIn(t), them = t.members.find(m => !isMe(m)), theirs = d.way === 'in';
    write({ kind: 'pay', title: '', cat: 'cash', cents: cents(), payer: theirs ? them : me, shares: { [theirs ? me : them]: cents() } }, theirs ? `${name} paid you ${C.money(cents())}` : `You paid ${name} ${C.money(cents())}`);
    if (!friend(k).book.net) punch(name);
  },
  'to-pad'() { D.step = 'pad'; if (S.db.tabs[D.tab].kind === 'pair' && !D.edit) D.kind = 'owe'; redraw(); },
  'to-split'() { D.fix = null; toSplit(); },
  payer(d) { if (D.scanBy === D.payer) D.scanBy = d.id; D.payer = d.id; redraw(); },
  mode(d) { D.mode = d.id; D.rest = false; if (d.id === 'items' && D.items.length) D.step = 'items'; redraw(); },
  rest() { D.rest = !D.rest; redraw(); },
  'use-total'() { D.digits = C.fromCents(cents() - plan().left); redraw(); },
  'use-read'() { D.digits = C.fromCents(D.read); redraw(); },
  'save-split'() {
    const p = plan(), shares = Object.fromEntries(Object.entries(p.shares).filter(([, c]) => c));
    if (!ready(p)) return;
    const split = D.mode === 'even' ? { mode: 'even', who: p.ids } : D.mode === 'each' ? { mode: 'each', typed: D.typed, rest: D.rest } : { mode: 'items', items: D.items, rest: D.rest };
    write({ kind: 'split', cents: cents(), payer: D.payer, shares, split }, `${D.edit ? 'Saved' : 'Added'} ${cap(D.title.trim()) || C.catName(D.cat || 'misc')}, ${C.money(cents())}`);
  },

  'who-scans'(d) {
    const e = d.id && S.db.entries[d.id], ids = e ? S.db.tabs[e.tab].members : party();
    menu('Who scans it?', ids.map(id => ['person', nameOf(id), 'scanner', { id, entry: d.id || '' }, id === (e ? e.payer : D.payer) ? 'Paid the bill' : '']));
  },
  scanner(d) { shut(); if (d.entry) act({ t: 'scan', id: d.entry, who: d.id }); else { D.scanBy = d.id; redraw(); } },
  'ask-scan'() { const n = nameOf(D.scanBy); write({ kind: 'split', cents: cents(), payer: D.payer, shares: {}, scanBy: D.scanBy, split: { mode: 'items', items: [] } }, `Waiting for ${n} to scan it`); },
  fill: d => edit(d.id, true),
  'type-items'() { D.step = 'items'; if (!D.items.length) DO['item-add'](); else redraw(); },
  brush(d) { D.brush = d.id; redraw(); },
  take(d) {
    const i = D.items.find(x => x.id === d.id), all = party();
    if (D.brush === 'all') i.who = i.who.length === all.length ? [] : [...all];
    else i.who = i.who.includes(D.brush) ? i.who.filter(x => x !== D.brush) : [...i.who, D.brush];
    redraw();
  },
  fix(d) { D.fix = d.id || null; D.items = D.items.filter(i => i.id === D.fix || i.cents); redraw(); $('#iname')?.focus(); },
  'item-add'() { const i = { id: Store.uuid(), name: '', cents: 0, who: [] }; D.items = [...D.items.filter(x => x.cents), i]; D.fix = i.id; redraw(); $('#iname')?.focus(); },
  'item-del'(d) { D.items = D.items.filter(i => i.id !== d.id); D.fix = null; redraw(); },

  edit: d => edit(d.id),
  delete(d) { shut(); act({ t: 'delete', id: d.id }); toast('Deleted', () => act({ t: 'restore', id: d.id })); },
  dispute(d) {
    const e = S.db.entries[d.id], t = S.db.tabs[e.tab], mine = e.by === S.db.me.id, who = mine ? 'you two' : nameOf(e.by);
    sheet({ label: 'Dispute', cls: 'small', html: `${top('Dispute it?', 'Cancel')}<div class="scroll"><div class="alarm">${WARN}<p><b>${esc(cap(titleOf(e)))}, ${C.money(e.cents)}</b><span>It stops counting until ${mine ? 'you two sort it out' : `it\u2019s sorted out, and ${esc(who)} gets told`}.</span></p></div><label class="field"><span>What\u2019s wrong with it?</span><input id="field" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Leave empty if it\u2019s obvious"></label><button class="big warnbig" data-do="dispute-go" data-id="${d.id}">Dispute it</button></div>` });
  },
  'dispute-go'(d) { const note = field(); shut(); act({ t: 'dispute', id: d.id, note }); toast('Paused. It isn\u2019t counted any more'); },
  clear(d) { act({ t: 'clear', id: d.id }); toast('It counts again'); },
  look() { const src = $('#slip img')?.src; if (src) sheet({ label: 'Photo', cls: 'photo', html: `${top('')}<div class="scroll"><img src="${src}" alt="Photo of the receipt"></div>` }); },

  interest(d) { Q = { id: d.id, rate: 5, own: false, every: 'week' }; sheet({ label: 'Add interest', cls: 'small', html: askHtml() }); },
  rate(d) { Q.rate = Number(d.id); Q.own = false; open.at(-1).set(askHtml()); },
  every(d) { Q.every = d.id; open.at(-1).set(askHtml()); },
  'interest-go'() { const e = S.db.entries[Q.id], rate = Math.round(Number(Q.rate) * 100) / 100; shut(); act({ t: 'interest', id: e.id, rate, every: Q.every }); },
  agree(d) { const e = S.db.entries[d.id]; act({ t: 'agree', id: d.id, rate: e.interest.rate, every: e.interest.every, cents: e.cents }); toast(`Agreed. ${say(e.interest)}, starting today`); },
  refuse(d) { act({ t: 'refuse', id: d.id }); toast('No interest on that one'); },
  stop(d) { const on = C.owers(S.db.entries[d.id]).some(p => C.runsFrom(S.db.entries[d.id], p)); act({ t: 'stop', id: d.id }); toast(on ? 'Stopped. What\u2019s been added so far stays' : 'Taken back'); },
  'bank-edit'(d) {
    const own = d.id === 'me', name = own ? '' : first(nameOf(d.id));
    ask(own ? 'Your bank number' : `${name}\u2019s bank number`, 'Bank account number', (own ? S.db.me.bank : S.db.banks?.[d.id]) || '', 'Save', 'bank-save', { id: d.id }, `<p class="hint">${own ? 'Friends you share a tab with see this when they go to pay you.' : 'This stays on your phone.'}</p>`);
  },
  'bank-save'(d) { const v = field(); shut(); if (d.id === 'me') { if (v !== S.db.me.bank) act({ t: 'bank', bank: v }); } else Store.keepBank(d.id, v); fillBanks(); },

  settle(d) { const t = S.db.tabs[d.id], s = sheet({ label: 'Settle up', cls: 'settle', html: settleHtml(t), closed: () => { watch = null; } }); watch = () => { s.set(settleHtml(t)); fillBanks(); }; fillBanks(); },
  plans(d) { plans = d.id; open.at(-1).set(settleHtml(S.db.tabs[d.tab])); fillBanks(); },
  paid(d) {
    const t = S.db.tabs[d.id], b = tripBook(t), who = k => t.members.find(m => keyOf(m) === k), now = Date.now(), c = Number(d.c);
    const base = { tab: t.id, title: '', cat: 'cash', day: C.dayOf(), photo: false, scanBy: null, split: null };
    const moves = plans === 'few' ? C.swapMoves(b.each, b.few).map(m => ({ from: who(m.from), to: who(m.to), cents: m.cents })) : [], ops = [];
    if (moves.length) ops.push({ t: 'entry', e: { ...base, id: Store.uuid(), kind: 'swap', cents: 0, payer: null, shares: {}, moves, at: now - 1 } });
    ops.push({ t: 'entry', e: { ...base, id: Store.uuid(), kind: 'pay', cents: c, payer: who(d.from), shares: { [who(d.to)]: c }, at: now } });
    act(...ops);
    if (!tripBook(t).few.length) { closeAll(); punch(t.name); } else toast('Marked as paid', () => act(...ops.map(o => ({ t: 'delete', id: o.e.id })).reverse()));
  },

  'new-friend'() {
    sheet({ label: 'New tab', cls: 'small', html: `${top('New tab')}<div class="scroll"><label class="field"><span>Who\u2019s it with?</span><input id="field" maxlength="200" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Name or @username"></label>
      <button class="big" data-do="friend-save">Start the tab</button><h3>With them right now?</h3>${tiles()}<p class="hint">Not sure if they have TIKIT? Just use their name. You can invite them to the tab any time.</p></div>` });
  },
  async 'friend-save'() {
    const text = field(), back = D;
    if (!text) return $('#field').focus();
    if (SHARED && opened(text)) return;
    const who = await lookUp(text.slice(0, 40));
    if (!who) return;
    const have = who.uid && friend(who.uid);
    shut();
    if (back) shut();
    const id = have?.id || Store.uuid(), tab = have?.tabs[0] || newTab('pair', '', [id], have ? [] : [{ id, name: who.name }]);
    if (!have) askThem(id, who);
    if (back && D) { Object.assign(D, { friend: id, tab, kind: 'owe', payer: null, who: null, mode: null }); redraw(); } else { closeAll(); go('friend-' + keyOf(id)); }
  },
  wants(d) {
    const a = S.db.asks.find(x => x.person === d.id);
    if (a) sheet({ label: 'Share a tab', cls: 'small', html: `${top('')}<div class="scroll meet"><i class="dot huge" style="--h:${hue(a.handle)}">${esc(initials(a.name))}</i><h2>${esc(a.name)}</h2><p class="hint">@${esc(a.handle)} ${a.group ? `wants you in ${esc(a.group)}` : 'started a tab for the two of you'}. Nothing counts on your side until you accept.</p><button class="big" data-do="yes" data-id="${a.person}">Accept</button><button class="soft" data-do="no" data-id="${a.person}">No thanks</button></div>` });
  },
  async yes(d) {
    closeAll();
    act({ t: 'yes', person: d.id });
    for (let i = 0; i < 12; i++) {
      await new Promise(r => setTimeout(r, 250));
      const t = Object.values(S.db.tabs).find(x => !x.gone && x.members.includes(d.id));
      if (t) { location.hash = 'tab-' + t.id; return; }
    }
    if (S.live) toast('That tab isn\u2019t there any more');
  },
  no(d) { closeAll(); act({ t: 'no', person: d.id }); },
  'my-code'() {
    const { me } = S.db, link = site() + '#add-' + me.card;
    sheet({ label: 'My code', cls: 'small', html: `${top('My code')}<div class="scroll"><div class="pass"><div class="art"></div><p><b>${esc(me.name || 'You')}</b>${me.handle ? `<span>@${esc(me.handle)}</span>` : ''}</p></div>
      ${SHARED ? `<p class="hint mid-text">They scan this in TIKIT, or with their camera if they\u2019re new, and you both have a tab.</p>${navigator.share ? `<button class="big" data-do="share" data-link="${esc(link)}" data-text="Start a tab with me on TIKIT.">${icon('share')}Send it instead</button>` : `<button class="big" data-do="copy" data-text="${esc(link)}">${icon('copy')}Copy the link</button>`}<button class="soft" data-do="scan-code">${icon('scan')}Scan theirs</button><button class="link again" data-do="new-card">Get a new code and switch this one off</button>`
        : '<p class="hint mid-text">This is how your code will look. It starts working once TIKIT is online.</p>'}</div>` });
    drawInto(SHARED && me.card ? link : 'TIKIT');
  },
  async 'new-card'() { try { await Store.newCard(); shut(); DO['my-code'](); toast('New code made. The old one is off'); } catch { toast('That needs signal'); } },
  async 'scan-code'() {
    if (!SHARED) return later('Scan a code');
    let stop = null;
    const s = sheet({ label: 'Scan a code', cls: 'scanner', closed: () => stop?.(), html: `${top('Scan a code')}<div class="lens"><video playsinline muted></video><i></i></div><p class="hint">Point it at their TIKIT code, or a tab\u2019s invite code.</p><label class="soft">${icon('camera')}Use a photo of a code<input type="file" id="codephoto" data-in="codephoto" accept="image/*"></label>` });
    try {
      await loaded;
      stop = await meetIn.watch($('video', s.el), t => opened(t) || (toast('That isn\u2019t a TIKIT code'), false));
      if (!s.el.isConnected || !open.includes(s)) stop();
    } catch (e) { const l = $('.lens', s.el); if (l) l.innerHTML = `<p>${e.message === 'reader' ? 'The scanner needs signal the first time.' : 'TIKIT can\u2019t use the camera. Allow it in your iPhone\u2019s Settings, or use a photo below.'}</p>`; }
  },
  bump() {
    if (!SHARED) return later('Bump phones');
    let stop = null, busy = false;
    const s = sheet({ label: 'Bump phones', cls: 'small', closed: () => stop?.(), html: `${top('Bump phones')}<div class="scroll meet"><div class="bumper"><i></i><i></i></div><h2 id="bsay">Knock your phones together</h2><p class="hint" id="bsub">You both need this screen open.</p></div>` });
    const tell = (a, b) => { if ($('#bsay')) { $('#bsay').textContent = a; $('#bsub').textContent = b; } };
    const shy = () => tell('TIKIT can\u2019t feel the bump', 'Allow motion when your iPhone asks, or scan their code instead.');
    const felt = async t => {
      if (busy || !open.includes(s)) return;
      busy = true;
      $('.bumper', s.el)?.classList.add('hit');
      tell('Felt it', 'Looking for the other phone.');
      try {
        let list = await Store.bump(Math.round(performance.now() - t));
        for (let i = 0; !list.length && i < 9 && open.includes(s); i++) { await new Promise(r => setTimeout(r, 450)); list = await Store.bump(); }
        if (!open.includes(s)) return;
        if (list.length) return nextMatch(s, list, stop);
        tell('No match yet', 'Check they have this open too, then knock again.');
      } catch { tell('No signal', 'Bumping needs the internet on both phones.'); }
      $('.bumper', s.el)?.classList.remove('hit');
      busy = false;
    };
    // iPhones only allow this straight from a tap, so it can't wait for anything first.
    if (meetIn) meetIn.feel(felt).then(f => { stop = f; if (!open.includes(s)) f(); }, shy); else shy();
  },
  async 'bump-go'(d) { // both phones ask, and the tab starts once both have said yes
    const s = open.at(-1), before = new Set(Object.keys(S.db.tabs));
    for (let i = 0; open.includes(s); i++) {
      let r;
      try { r = await Store.meet(d.code, true); } catch { return toast('No signal. Try again in a moment'); }
      if (!open.includes(s)) return;
      if (!r.ok) { shut(); return toast('That took too long. Bump again'); }
      if (!r.wait) return met(r, before);
      if (!i) s.set(`${top('Bump phones')}<div class="scroll meet"><i class="dot huge" style="--h:${hue(r.handle)}">${esc(initials(r.name))}</i><h2>Waiting for ${esc(r.name)}</h2><p class="hint">Their phone is asking the same thing. Your tab starts when they say yes.</p></div>`);
      await new Promise(f => setTimeout(f, 900));
    }
  },
  'friend-menu'(d) {
    const f = friend(d.id), p = Store.personFor(f.key), me = S.db.me.id, tabs = f.tabs.map(t => S.db.tabs[t]);
    const mine = tabs.some(t => t.by === me), started = Object.values(S.db.tabs).some(t => !t.gone && !t.example && t.by === me && t.members.some(m => keyOf(m) === f.key));
    menu(f.name, [invited(f.id) && ['close', 'Take back the invite', 'no', { id: f.id }], tabs.length && !p.uid && !invited(f.id) && ['invite', `Invite ${f.name} to this tab`, 'invite', { id: f.key }], p.by === me && !p.uid && ['pen', 'Rename', 'rename', { id: p.id }],
      p.uid && started && ['swap', `${f.name} has a new phone`, 'unlink', { id: f.id }, 'Lets the invite link work for them again'],
      tabs.length && (mine ? ['bin', 'Remove this tab', 'drop', { id: f.key, name: f.name }] : ['close', 'Leave this tab', 'drop', { id: f.key, name: f.name }])]);
  },
  'trip-menu'(d) {
    const t = S.db.tabs[d.id];
    if (t.example) return menu(t.name, [['bin', 'Remove the example', 'drop-example']]);
    menu(t.name, [['share', 'Invite to this group', 'invite', { id: t.id }], ['invite', 'Add someone', 'trip-more', { id: t.id }], ['pen', 'Rename', 'rename', { id: t.id }],
      t.by === S.db.me.id ? ['bin', 'Remove this group tab', 'drop', { id: t.id, name: t.name }] : ['close', 'Leave this group', 'drop', { id: t.id, name: t.name }]]);
  },
  invite(d) { if (open.length) shut(); invite(d.id, d.uid); },
  async 'invite-find'() {
    const h = (I.typed = $('#them').value.trim().replace(/^@/, '').toLowerCase()), say = t => { if (I) { I.say = t; if ($('#themsay')) $('#themsay').textContent = t; } };
    if (h.length < 3) { say('Usernames are at least 3 letters'); return $('#them').focus(); }
    let r;
    try { r = await Store.find(h); } catch (e) { return say(e.message); }
    if (!I) return;
    if (!r) return say(`Nobody\u2019s called @${h}. Check the spelling, or send the link`);
    if (r.self) return say('That\u2019s you');
    if (S.db.tabs[I.tab].members.some(m => keyOf(m) === r.id)) return say(`${r.name} is already in this group`);
    found({ uid: r.id, name: r.name, handle: r.handle, known: r.known });
    open.at(-1).set(inviteHtml());
  },
  'invite-known'(d) { const p = known(S.db.tabs[I.tab]).find(x => x.uid === d.id); found({ uid: p.uid, name: p.name, handle: p.handle, known: true }); open.at(-1).set(inviteHtml()); },
  'invite-as'(d) { I.place = d.id || null; open.at(-1).set(inviteHtml()); },
  'invite-back'() { I.found = null; I.say = ''; open.at(-1).set(inviteHtml()); drawInto(joinLink(S.db.tabs[I.tab])); },
  'invite-go'() {
    const { tab, found: f } = I, ops = [], t = S.db.tabs[tab];
    let { place } = I, have = !place && f.known && Store.personFor(f.uid);
    if (have) ops.push({ t: 'add', id: tab, person: have.id });
    else {
      if (!place) ops.push({ t: 'person', id: place = Store.uuid(), name: f.name }, { t: 'add', id: tab, person: place });
      ops.push({ t: f.known ? 'link' : 'ask', person: place, uid: f.uid });
    }
    closeAll();
    toast(f.known ? `${f.name} can see this tab now` : `Invite sent to ${f.name}`);
    act(...ops);
    if (t.kind === 'pair' && where().startsWith('friend-')) { history.replaceState(history.state, '', '#friend-' + keyOf(place)); trail[trail.length - 1] = where(); refresh(); }
  },
  async 'share-app'() { const link = site(); try { if (navigator.share) await navigator.share({ text: 'Let\u2019s keep our tab on TIKIT.', url: link }); else { await navigator.clipboard.writeText(link); toast('Link copied'); } } catch { } },
  async share(d) { try { await navigator.share({ text: d.text, url: d.link }); shut(); } catch { } },
  async copy(d) { try { await navigator.clipboard.writeText(d.text); toast(d.say || 'Copied'); } catch { toast('Press and hold the link to copy it'); } },
  rename(d) { shut(); const t = S.db.tabs[d.id]; ask('Rename', 'Name', t ? t.name : nameOf(d.id), 'Save', 'rename-go', { id: d.id }); },
  'rename-go'(d) { const name = field(); if (!name) return; shut(); act(S.db.tabs[d.id] ? { t: 'rename', id: d.id, name } : { t: 'person', id: d.id, name }); },
  unlink(d) {
    const as = Store.uuid();
    closeAll();
    act({ t: 'unlink', person: d.id, as });
    history.replaceState(history.state, '', '#friend-' + as); trail[trail.length - 1] = where(); refresh();
    const has = Object.values(S.db.tabs).filter(t => !t.gone && t.members.includes(as)), t = has.find(t => t.kind === 'pair') || has[0];
    if (t) invite(t.id); // the next thing to do is always to send them the link
  },
  drop(d) {
    const ops = ending(d.id), out = ops.every(o => o.t === 'leave'), group = S.db.tabs[d.id], who = group ? 'Everyone else keeps it' : `${esc(first(d.name))} keeps their side of it`;
    shut();
    sheet({ label: out ? 'Leave' : 'Remove', cls: 'small', html: `${top(`${out ? 'Leave' : 'Remove'} ${group ? d.name : 'this tab'}?`, 'Cancel')}<div class="scroll"><p class="hint">${out ? `It comes off your phone. ${who}, and anything you owe still stands.` : 'Everything on it goes for everyone who can see it. This can\u2019t be undone.'}</p><button class="big danger" data-do="drop-go" data-id="${d.id}">${out ? 'Leave it' : 'Remove it'}</button></div>` });
  },
  'drop-go'(d) { closeAll(); act(...ending(d.id)); if (where() !== 'home') back(); },

  'new-trip'() { T = { name: '', ids: new Set(), fresh: [] }; sheet({ label: 'New group tab', html: tripForm(), closed: () => { T = null; } }); },
  'trip-who'(d) { T.ids.has(d.id) ? T.ids.delete(d.id) : T.ids.add(d.id); open.at(-1).set(tripForm()); },
  'trip-un'(d) { T.fresh = T.fresh.filter(p => p.id !== d.id); open.at(-1).set(tripForm()); },
  async 'trip-add'() {
    const n = $('#newbie').value.trim(), who = n && await lookUp(n), have = who?.uid && friend(who.uid);
    if (!who || !T) return;
    if (have) T.ids.add(have.id); else if (!who.uid || !T.fresh.some(p => p.uid === who.uid)) T.fresh.push({ id: Store.uuid(), ...who });
    open.at(-1).set(tripForm());
    $('#newbie').focus();
  },
  'trip-save'() { const { name, ids, fresh } = T, id = newTab('trip', name.trim(), [...ids, ...fresh.map(p => p.id)], fresh.map(p => ({ id: p.id, name: p.name }))); fresh.forEach(p => askThem(p.id, p)); closeAll(); go('trip-' + id); },
  'trip-more'(d) {
    shut();
    const t = S.db.tabs[d.id], can = friends().filter(f => !t.members.some(m => keyOf(m) === f.key));
    menu('Add someone', [...can.map(f => ['person', f.name, 'trip-put', { id: t.id, who: f.id }]), ['plus', 'Someone new', 'trip-new', { id: t.id }]]);
  },
  'trip-put'(d) { shut(); act({ t: 'add', id: d.id, person: d.who }); },
  'trip-new'(d) { shut(); ask('Add someone', 'Name or @username', '', 'Add to the group', 'trip-new-go', { id: d.id }); },
  async 'trip-new-go'(d) {
    const n = field(), who = n && await lookUp(n), id = Store.uuid(), have = who?.uid && friend(who.uid);
    if (!who) return;
    shut();
    if (have) return S.db.tabs[d.id].members.some(m => keyOf(m) === have.key) ? toast(`${who.name} is already in`) : act({ t: 'add', id: d.id, person: have.id });
    act({ t: 'person', id, name: who.name }, { t: 'add', id: d.id, person: id });
    askThem(id, who);
  },
  example() { go('trip-' + Store.example()); },
  'drop-example'() { closeAll(); Store.dropExamples(); go('home'); },

  async 'copy-out'() { try { await navigator.clipboard.writeText(Store.copyOut()); toast('Copied. Paste it into Settings on the other copy'); } catch { toast('Copying isn\u2019t allowed here'); } },
  'copy-in'() { try { const n = Store.copyIn($('#paste').value.trim()); shut(); toast(n === 1 ? 'Brought in 1 tik' : `Brought in ${n} tiks`); } catch { toast('That isn\u2019t a copy of TIKIT tabs'); } },
  'home-screen'() { const to = where(); closeAll(); homeStep(to); },
  'skip-home'(d) { history.replaceState(history.state, '', '#home'); begin(d.to || 'home'); },
  async 'bell-on'() {
    const gate = cur?.classList.contains('gate');
    try {
      const on = S.db.flags.bell = !!await Store.notify(true);
      Store.save();
      if (gate) begin('home'); else refresh();
      toast(on ? 'Notifications are on' : 'To turn them on, open your iPhone\u2019s Settings, then Notifications');
    } catch { if (gate) begin('home'); toast('That didn\u2019t work. Try again from Settings in TIKIT'); }
  },
  'have-one'() {
    sheet({ label: 'Already have an account', cls: 'small', html: `${top('Already have one?')}<div class="scroll">${installed()
      ? '<p class="hint">If you made it in Safari, go back there and open TIKIT. In its Settings, tap <b>Put TIKIT on your Home Screen</b>. The new icon opens signed in, and you can delete this one.</p>'
      : '<p class="hint">Your account lives on the phone you made it on. If TIKIT is on your Home Screen, open it from there.</p>'}
      <h3>Got a new phone?</h3><p class="hint">Ask a friend who started a tab with you to open its menu and tap \u201c\u2026 has a new phone\u201d. They\u2019ll send you a link that gives you the tab back.</p></div>` });
  },
  'its-me'() { Store.carryOn(...J.me); history.replaceState(history.state, '', '#home'); Store.sync().then(() => homeStep('home')); },

  async 'add-go'(d, b) {
    const name = field();
    if (!name) return $('#field').focus();
    b.disabled = true;
    try { const r = await Store.meet(J.add, true, name); if (!r.ok) return adding(J.add); homeStep('tab-' + r.tab); } catch (e) { b.disabled = false; toast(e.said ? e.message : 'No signal. Try again in a moment'); }
  },
  async start(d, b) {
    const name = field(), h = $('#newhandle').value, say = t => { if ($('#newsay')) $('#newsay').textContent = t; };
    if (!name) return $('#field').focus();
    if (h && h.length < 3) { say('Usernames are at least 3 letters'); return $('#newhandle').focus(); }
    b.disabled = true;
    try {
      const r = await Store.start(name, h);
      if (r.ok) return homeStep('home');
      say(`@${h} is taken, but this one\u2019s free`);
      $('#newhandle').value = r.free;
    } catch (e) { say(e.offline ? 'No signal. Try again in a moment' : e.said ? e.message : 'Couldn\u2019t reach the shared database. Check config.js, and that setup.sql has been run.'); }
    b.disabled = false;
  },
  'i-am'(d) { const v = $('#field')?.value, names = J.free.map(p => p.name); J.pick = d.id; J.typed = v && !names.includes(v) ? v : undefined; joinHtml(); },
  async join(d, b) {
    const name = S.db.me.name || field(), fresh = !S.db.me.joined;
    if (!name) return $('#field').focus();
    b.disabled = true;
    try {
      const r = await Store.join(J.code, name, J.pick === 'new' ? null : J.pick);
      if (!r.ok) return joining(J.code);
      if (fresh) return homeStep('tab-' + r.tab);
      history.replaceState(history.state, '', '#home');
      begin('tab-' + r.tab);
    } catch (e) { b.disabled = false; toast(e.said ? e.message : 'No signal. Try again in a moment'); }
  },
  'to-home'() { history.replaceState(history.state, '', '#home'); location.reload(); }
};

// Taking a tab away: gone for everyone if you started it, only for you if you didn't.
const ending = id => (S.db.tabs[id] ? [id] : friend(id).tabs).map(x => ({ t: S.db.tabs[x].by === S.db.me.id ? 'drop' : 'leave', id: x }));

function nextMatch(s, list, stop) {
  const p = list[0];
  if (!p) { shut(); return DO.bump(); }
  stop?.();
  s.set(`${top('Bump phones')}<div class="scroll meet"><i class="dot huge" style="--h:${hue(p.handle)}">${esc(initials(p.name))}</i><h2>Is it ${esc(p.name)}?</h2><p class="hint">@${esc(p.handle)}</p><button class="big" data-do="bump-go" data-code="${p.code}">Yes, start a tab</button><button class="soft" data-do="not-them">Not them</button></div>`);
  DO['not-them'] = () => nextMatch(s, list.slice(1));
}

// The moment a tab hits zero.
function punch(name) {
  const el = document.createElement('div');
  el.className = 'punch';
  el.innerHTML = `<div><span>${icon('tick')}</span><b>All square</b><p>You and ${esc(name)} are even</p></div>`;
  if (tabsOf('trip').some(t => t.name === name)) $('p', el).textContent = `Everyone on ${name} is even`;
  document.body.append(el);
  const bye = () => { el.classList.add('bye'); setTimeout(() => el.remove(), 300); };
  el.onclick = bye;
  setTimeout(bye, 1900);
}

function markCat(id) {
  $$('.cats [role=radio]').forEach(b => {
    const on = b.dataset.id === id;
    if (on && b.getAttribute('aria-checked') !== 'true') b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
    b.setAttribute('aria-checked', on);
  });
}

const IN = {
  title(el) { D.title = el.value; if (!D.cat) markCat(C.guessCat(el.value));  },
  day(el) { D.day = el.value || C.dayOf(); $('#dayText').textContent = C.dayText(D.day); },
  async photo(el) { const f = el.files[0]; if (!f) return; try { const { shrink } = await import('./scan.js'); D.photo = await shrink(f); redraw(); } catch { toast('That photo wouldn\u2019t open'); } },
  receipt: el => readFile(el.files[0]),
  even(el) { D.mode = el.checked ? 'even' : 'each'; D.rest = false; redraw(); },
  who(el) { el.checked ? D.who.add(el.value) : D.who.delete(el.value); redraw(); },
  cost(el) { el.value = el.value.replace(',', '.').replace(/[^\d.]/g, ''); D.typed[el.dataset.id] = el.value; const p = plan(); $('#left').innerHTML = leftHtml(p); $('[data-do=save-split]').disabled = !ready(p); },
  iname(el) { D.items.find(i => i.id === el.dataset.id).name = el.value; },
  icents(el) { el.value = el.value.replace(',', '.').replace(/[^\d.]/g, ''); D.items.find(i => i.id === el.dataset.id).cents = C.toCents(el.value); const p = plan(); $('#left').innerHTML = leftHtml(p); $('[data-do=save-split]').disabled = !ready(p); },
  'trip-name'(el) { T.name = el.value; $('[data-do=trip-save]').disabled = !(T.name.trim() && T.ids.size + T.fresh.length); },
  rate(el) { el.value = el.value.replace(',', '.').replace(/[^\d.]/g, ''); Q.rate = el.value; Q.own = true; const e = S.db.entries[Q.id], me = mineIn(S.db.tabs[e.tab]), c = me === e.payer ? C.sum(Object.fromEntries(C.owers(e).map(p => [p, e.shares[p]]))) : e.shares[me], one = C.interestOn(c, Number(el.value) || 0); $('#deal').innerHTML = dealHtml(c, Number(el.value), one); $$('.rates [role=radio]').forEach(b => b.setAttribute('aria-checked', false)); $('[data-do=interest-go]').disabled = !(one > 0 && Number(el.value) <= 100); },
  handle(el) {
    el.value = el.value.toLowerCase().replace(/[^a-z0-9_.]/g, '');
    clearTimeout(IN.h);
    const tell = t => { if ($('#handlesay')) $('#handlesay').textContent = t; };
    tell('Username, so people can add you');
    if (el.value === S.db.me.handle) return;
    if (el.value.length < 3) return tell('At least 3 letters or numbers');
    IN.h = setTimeout(() => Store.setHandle(el.value).then(() => tell(`Saved. People can add you as @${S.db.me.handle}`), e => tell(e.message)), 800);
  },
  newname(el) { const h = $('#newhandle'); if (!h.dataset.own) h.value = handleFrom(el.value); },
  newhandle(el) { el.value = el.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''); el.dataset.own = el.value ? 1 : ''; $('#newsay').textContent = 'Username, so friends can invite you'; },
  them(el) { el.value = el.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''); if (I) { I.typed = el.value; if (I.say) $('#themsay').textContent = I.say = ''; } if (!I?.say && $('#themsay')) $('#themsay').textContent = 'On TIKIT already?'; },
  async codephoto(el) { const f = el.files[0]; if (!f) return; try { const t = await meetIn.readPhoto(f); if (!t) toast('No code found in that photo'); else if (!opened(t)) toast('That isn\u2019t a TIKIT code'); } catch { toast('That photo wouldn\u2019t open'); } },
  mybank(el) { clearTimeout(IN.b); IN.b = setTimeout(() => el.value.trim() !== (S.db.me.bank || '') && act({ t: 'bank', bank: el.value.trim() }), 900); },
  myname(el) { clearTimeout(IN.t); IN.t = setTimeout(() => el.value.trim() && el.value.trim() !== S.db.me.name && act({ t: 'me', name: el.value.trim() }), 700); },
  async bell(el) { const want = el.checked; try { S.db.flags.bell = el.checked = !!await Store.notify(want); Store.save(); if (want && !el.checked) toast('Notifications are off for TIKIT in your iPhone\u2019s Settings'); } catch { el.checked = false; toast('Notifications aren\u2019t set up yet. See README on GitHub'); } }
};

let pressed = false; // digits land the moment a finger does; the click that follows is only for keyboards and VoiceOver
document.addEventListener('pointerdown', e => {
  const k = e.target.closest('[data-key]');
  pressed = !!k;
  if (k) key(k.dataset.key);
});
document.addEventListener('click', e => {
  const k = e.target.closest('[data-key]');
  if (k) { if (!pressed) key(k.dataset.key); pressed = false; return; }
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled) DO[b.dataset.do]?.(b.dataset, b);
});
document.addEventListener('input', e => { const f = e.target.dataset?.in; if (f && !['photo', 'receipt', 'codephoto'].includes(f)) IN[f](e.target); });
document.addEventListener('change', e => { if (['photo', 'receipt', 'codephoto'].includes(e.target.dataset?.in)) IN[e.target.dataset.in](e.target); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') return shut();
  if (e.key === 'Enter' && e.target.matches('#field') && $('#newhandle')) return $('#newhandle').focus();
  if (e.key === 'Enter' && e.target.matches('#field, #newhandle')) return $('.big', e.target.closest('.sheet, .screen'))?.click();
  if (e.key === 'Enter' && e.target.matches('#newbie')) return DO['trip-add']();
  if (e.key === 'Enter' && e.target.matches('#them')) return DO['invite-find']();
  if (e.key === 'Enter' && e.target.matches('input')) return e.target.blur();
  if (D?.step === 'pad' && !e.target.matches('input') && !e.metaKey && !e.ctrlKey) {
    if (/^[\d.]$/.test(e.key)) key(e.key);
    else if (e.key === 'Backspace') key('<');
  }
});

// Keeps a sheet sitting on top of the iPhone keyboard instead of behind it.
const eye = window.visualViewport;
function fit() {
  const gap = Math.max(0, innerHeight - eye.height - eye.offsetTop);
  document.documentElement.style.setProperty('--kb', (gap > 90 ? gap : 0) + 'px');
}
eye?.addEventListener('resize', fit);
eye?.addEventListener('scroll', fit);
document.addEventListener('focusout', () => setTimeout(() => !document.activeElement?.matches('input') && scrollTo(0, 0), 60));

// ---------- starting up ----------
function begin(to) {
  const r = to || where();
  stage.innerHTML = '';
  cur = null;
  if (route(r)) return;
  if (to) history.replaceState(history.state, '', '#' + to);
  trail = where() === 'home' ? ['home'] : ['home', where()];
  paint();
}
Store.onChange(() => {
  if (S.bad) { toast(S.bad); S.bad = null; }
  if (gated('home') && S.db.me.homed) return homeDone($('[data-do=skip-home]', cur).dataset.to);
  if (!cur || cur.classList.contains('gate')) return;
  refresh();
  watch?.();
  const id = open.at(-1)?.el.classList.contains('entry') && $('.entry [data-id]')?.dataset.id;
  if (id) loadPhoto(id);
});
// A newer TIKIT has arrived in the background. Switch to it when nothing is half done.
let newer = false, looked = Date.now();
async function renew() {
  const mid = open.length || D || !cur || cur.classList.contains('gate') || document.activeElement?.matches('input');
  let last = 0;
  try { last = Number(sessionStorage.getItem('renewed')); } catch { }
  if (!newer || mid || Date.now() - last < 60000) return;
  try { sessionStorage.setItem('renewed', Date.now()); } catch { return; }
  await Store.saveNow();
  location.reload();
}
if (!PREVIEW) {
  navigator.serviceWorker?.addEventListener('message', e => {
    if (e.data?.fresh) { newer = true; renew(); }
    if (e.data?.go) location.hash = e.data.go;
  });
  document.addEventListener('visibilitychange', () => { // an app on the Home Screen can stay open for days
    if (document.visibilityState !== 'visible') return;
    renew();
    if (Date.now() - looked > 12e5) { looked = Date.now(); navigator.serviceWorker?.controller?.postMessage('update'); }
  });
}
async function launch(kept) {
  const fresh = await Store.boot(kept?.db);
  const r = where(), own = r.match(/^me-([0-9a-f-]{36})\.([\w-]{20,})\.(.*)$/), claim = own && !S.db.me.joined;
  if (own) { // someone's own link. From the Home Screen it carries on as the same person, and anywhere else it asks first
    own.splice(0, 1);
    try { own[2] = decodeURIComponent(own[2]); } catch { own[2] = ''; } // a link that got cut short
    if (claim && installed()) Store.carryOn(...own);
    history.replaceState(history.state, '', '#home');
  }
  if (fresh && window.TIKIT?.seed) Store.seed(window.TIKIT.seed);
  if (claim && installed()) bellStep();
  else if (claim) { J = { me: own }; full(`${logo}<h1>Is this you${own[2] ? ', ' + esc(own[2]) : ''}?</h1><p class="lead">This link signs this phone in as ${esc(own[2] || 'whoever it belongs to')}.</p><button class="big" data-do="its-me">Yes, sign me in</button><button class="link again" data-do="to-home">No, I\u2019m someone else</button>`); }
  else if (r.startsWith('join-') && SHARED) await joining(r.slice(5));
  else if (r.startsWith('add-') && SHARED && !S.db.me.joined) await adding(r.slice(4));
  else if (SHARED && !S.db.me.joined) welcome();
  else if (r.startsWith('add-') && SHARED) { begin('home'); await meeting(r.slice(4)); }
  else begin();
  if (kept?.draft) { // a half-written entry survives an update to the page
    const { step, who, ...d } = kept.draft;
    pad({ ...d, who: who && new Set(who) });
    if (step === 'split' || step === 'items') { D.step = step; redraw(); }
  }
  Store.startSync();
  if (SHARED && installed() && S.db.me.joined && !S.db.me.homed) act({ t: 'homed' });
  if ('serviceWorker' in navigator && !PREVIEW)
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => setTimeout(() => reg.active?.postMessage('reader'), 4000)).catch(() => { });
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ db: S.db, draft: D && { ...D, sheet: undefined, who: D.who && [...D.who] } }));
hot?.ready ? hot.ready(launch) : launch();
