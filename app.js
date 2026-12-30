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
const blocked = k => (S.db.blocked || []).some(b => b.uid === keyOf(k));
const cats = () => [...C.CATS.map(c => c.id), ...S.db.cats.map(n => 'x:' + n)];

// ---------- small pieces ----------
const tone = c => c > 0 ? 'in' : c < 0 ? 'out' : 'even';
const lead = (c, name) => c > 0 ? `${esc(name)} owes you` : c < 0 ? `You owe ${esc(name)}` : `You and ${esc(name)} are square`;
const tiltOf = (mine, theirs) => mine + theirs ? (theirs - mine) / (theirs + mine) * 7 : 0;
function big(c) { // no plus or minus: the words above it say who owes who
  const [, whole, cents] = C.money(Math.abs(c)).match(/^\$([\d,]+)(\.\d\d)?$/);
  return `<i>$</i>${whole}${cents ? `<small>${cents}</small>` : ''}`;
}
const net = c => `<p class="net ${tone(c)}" data-cents="${c}" style="--n:${C.money(Math.abs(c)).length}">${big(c)}</p>`;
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
// Someone logging in who you can vouch for, and a login that somebody else said was you.
const doors = tabs => (S.db.knocks || []).filter(k => !tabs || tabs.includes(k.tab)).map(k => `<button class="duty-bar" data-do="door" data-id="${k.id}">${icon(k.self ? 'phone' : 'person')}<span><b>${esc(k.name)} is logging in</b><span>${k.self ? 'Is that you?' : 'Is it really them?'}</span></span>${icon('next')}</button>`).join('');
const strange = () => (S.db.lets || []).slice(0, 1).map(l => `<button class="duty-bar" data-do="was-it-you">${icon('phone')}<span><b>${esc(l.by)} let you in elsewhere</b><span>Was that you?</span></span>${icon('next')}</button>`).join('');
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
const status = () => !SHARED ? '' : !S.live ? `<p class="state">${icon('offline')}<span>${S.db.out.length ? 'No signal. Your changes will send later' : 'No signal'}</span></p>` : '';
const waiting = e => S.db.out.some(o => o.e?.id === e.id || o.id === e.id);
const bar = (title, right = '') => `<header class="bar"><button class="glass" data-do="back" aria-label="Back">${icon('back')}</button><h1>${esc(title)}</h1>${right || '<span class="glass off"></span>'}</header>`;

// ---------- home ----------
function home() {
  const list = friends(), trips = tabsOf('trip').sort((a, b) => b.at - a.at);
  const owed = list.reduce((n, f) => n + Math.max(0, f.book.net), 0), owe = list.reduce((n, f) => n + Math.max(0, -f.book.net), 0), c = owed - owe;
  const row = f => {
    const r = f.book.rows[0], stop = f.book.rows.find(x => x.e.dispute);
    const sub = blocked(f.key) ? 'Blocked' : stop ? `${titleOf(stop.e)}, disputed` : r ? `${r.e.kind === 'interest' ? 'Interest on ' + titleOf(r.e) : r.e.kind === 'pay' ? 'Paid back' : titleOf(r.e)}, ${lower(C.dayText(C.dayOf(r.e.kind === 'interest' ? r.e.at : new Date(r.e.day + 'T12:00').getTime())))}` : 'Nothing on the tab yet';
    return `<button class="row" data-do="go" data-to="friend-${f.key}">${scale(tiltOf(f.book.mine, f.book.they).toFixed(1) * 2)}
      <span class="txt"><b>${esc(f.name)}</b><span>${esc(sub)}</span></span>${stop ? WARN : ''}
      <span class="amt ${tone(f.book.net)}">${f.book.net ? C.money(f.book.net, true) : 'Square'}</span></button>`;
  };
  return {
    cls: 'home', html: `
    <header class="bar">${MARK}<span class="tools"><button class="glass" data-do="help" aria-label="Help">${icon('help')}</button><button class="glass" data-do="go" data-to="board" aria-label="Leaderboard">${icon('podium')}</button><button class="glass" data-do="me" aria-label="Your settings${S.db.me.bank ? '' : ', bank number not added'}">${icon('person')}${S.db.me.bank ? '' : '<i class="pip"></i>'}</button></span></header>${status()}
    <section class="hero"><p class="lead">${!list.length ? 'No tabs yet' : c > 0 ? 'Overall, you\u2019re owed' : c < 0 ? 'Overall, you owe' : 'You\u2019re all square'}</p>${net(c)}</section>
    ${tee(owe, owed, 'You owe', 'You\u2019re owed')}<i class="post"></i>
    ${doors()}${strange()}${wants()}${requestBars()}${simpleBars()}${duties().map(e => `<button class="duty-bar" data-do="entry" data-id="${e.id}">${icon('camera')}<span><b>You\u2019re scanning the receipt</b><span>${esc(titleOf(e))}, ${esc(S.db.tabs[e.tab].name || nameOf(S.db.tabs[e.tab].members.find(m => !isMe(m))))}</span></span>${icon('next')}</button>`).join('')}${asks().map(askBar).join('')}${setUp()}${list.length && !S.db.me.bank ? `<button class="duty-bar flag" data-do="bank-edit" data-id="me">${icon('flag')}<span><b>You haven\u2019t added your bank number</b></span>${icon('next')}</button>` : ''}${news()}${chanceBar()}
    <section class="list"><h2>One-on-one tabs</h2>${list.map(row).join('')}
      <button class="row plain" data-do="new-friend">${icon('plus')}<span class="txt"><b>Start a tab with someone</b></span></button>${SHARED && S.db.me.joined && !list.length && !trips.length ? `<button class="row plain quiet" data-do="log-in">${icon('person')}<span class="txt"><b>Not seeing your tabs?</b><span>They could be on another account</span></span></button>` : ''}</section>
    <section class="list"><h2>Group tabs</h2>${trips.map(ticket).join('')}
      <button class="row plain" data-do="new-trip">${icon('plus')}<span class="txt"><b>Start a group tab</b>${trips.length ? '' : '<span>For trips, dinners and presents</span>'}</span></button>
      ${trips.length ? '' : `<button class="row plain quiet" data-do="example">${icon('ticket')}<span class="txt"><b>See an example</b></span></button>`}</section>
    <footer class="dock">${list.length || trips.length ? talkButton() : ''}<button class="big" data-do="add">${icon('plus')}Add</button></footer>` };
}
// Once, for anyone who was here before the latest things were.
const news = () => SHARED && S.db.me.joined && !(S.db.flags.news >= Store.NEWS) ? `<button class="duty-bar" data-do="news">${icon('ask')}<span><b>New: request a tik</b><span>And get told about messages</span></span>${icon('next')}</button>` : '';
const lower = s => s === 'Today' || s === 'Yesterday' ? s.toLowerCase() : s;
function setUp() { // what a new person still has to do
  const { me } = S.db, bar = (pic, to, a, b) => `<button class="duty-bar" data-do="${to}">${icon(pic)}<span><b>${a}</b><span>${b}</span></span>${icon('next')}</button>`;
  if (!SHARED || !me.joined) return '';
  return (!installed() ? BROWSER === 'inside' ? bar('share', 'home-screen', 'Open TIKIT in ' + OUT, `${APP || 'This app'} can forget you when you close it`)
      : BROWSER && !me.homed ? bar('share', 'home-screen', 'Finish setting up', 'Put TIKIT on your Home Screen') : ''
    : deaf() === 'off' && S.db.flags.bell !== false ? bar('bell', 'bell-on', 'Turn on notifications', 'For messages, requests and tiks') : '')
    + (me.handle && !friends().length && !tabsOf('trip').length ? bar('code', 'my-code', `You\u2019re @${esc(me.handle)}`, 'Tell friends, so they can invite you') : '');
}
function ticket(t) {
  const c = tripBook(t).net.get(S.db.me.id) || 0, busy = live(t.id).some(e => e.dispute);
  return `<button class="ticket" data-do="go" data-to="trip-${t.id}"><span class="txt"><b>${esc(t.name)}</b><span>${esc(and([...t.members].sort((a, b) => isMe(b) - isMe(a)).map(nameOf)))}</span></span>
    ${busy ? WARN : ''}<span class="stub ${tone(c)}">${c ? C.money(c, true) : 'Square'}</span></button>`;
}

// ---------- deleted tiks ----------
// They're kept out of sight until someone asks to see them, and they never count.
let bin = null; // the screen they're showing on
const binned = tabs => Object.values(S.db.entries).filter(e => e.gone && tabs.includes(e.tab) && e.kind !== 'swap' && !(e.kind === 'interest' && S.db.entries[e.of]?.gone)).sort((a, b) => b.gone - a.gone);
const binName = n => `${n} deleted tik${n === 1 ? '' : 's'}`;
const paidLine = e => { const to = Object.keys(e.shares)[0]; return `${nameOf(e.payer)} paid ${isMe(to) ? 'you' : nameOf(to)}`; };
const wasFor = e => C.debtsOf({ ...e, gone: null }, true).reduce((n, d) => n + (isMe(d.to) ? d.cents : isMe(d.from) ? -d.cents : 0), 0); // your side of it, back when it counted
const binnedBy = e => `Deleted by ${isMe(e.by) ? 'you' : esc(nameOf(e.by))}, ${lower(C.ago(e.gone))}`;
function binHtml(tabs) {
  const list = binned(tabs);
  if (!list.length) return '';
  if (bin !== where()) return `<section class="list bin"><button class="row plain quiet" data-do="bin">${icon('clock')}<span class="txt"><b>Show ${binName(list.length)}</b></span></button></section>`;
  const row = e => {
    const pair = S.db.tabs[e.tab].kind === 'pair', c = wasFor(e);
    return `<button class="row" data-do="entry" data-id="${e.id}"><span class="cat">${e.kind === 'pay' ? icon('tick') : catIcon(e.cat)}</span><span class="txt"><b><s>${esc(e.kind === 'pay' ? paidLine(e) : e.kind === 'interest' ? 'Interest on ' + titleOf(e) : titleOf(e))}</s></b><span>${binnedBy(e)}</span></span><span class="amt${pair && e.kind !== 'pay' ? ' ' + tone(c) : ''}"><s>${pair && e.kind !== 'pay' ? C.money(c, true) : C.money(e.cents)}</s></span></button>`;
  };
  return `<section class="list bin"><h2>Deleted<button class="link" data-do="bin">Hide</button></h2><p class="hint">Deleted tiks don\u2019t count towards the total.</p>${list.map(row).join('')}</section>`;
}
const binRow = tabs => { const n = binned(tabs).length; return n && ['clock', bin === where() ? `Hide ${binName(n)}` : `Show ${binName(n)}`, 'bin']; };

// ---------- one friend: the T ----------
function friendView(k) {
  const f = friend(k);
  if (!f) return null;
  const { book, name } = f, there = new Set(book.rows.map(r => r.e.id)), extra = {};
  const inside = r => r.e.kind === 'interest' && there.has(r.e.of); // interest shows inside the tik it's on
  book.rows.forEach(r => { if (inside(r) && !r.paused) extra[r.e.of] = (extra[r.e.of] || 0) + r.cents; });
  const rows = book.rows.filter(r => !inside(r)).map(r => ({ ...r, extra: extra[r.e.id] || 0 }));
  const now = rows.filter(r => r.e.at > book.squareAt), past = rows.filter(r => r.e.at <= book.squareAt);
  const top = Math.max(1, ...rows.filter(r => !r.paused && r.e.kind !== 'pay' && (r.e.kind !== 'swap' || passed(r.e))).map(r => Math.abs(r.cents + r.extra)));
  const joined = Store.personFor(f.key)?.uid, t0 = S.db.tabs[f.tabs[0]];
  const match = !joined && t0 && !invited(f.id) && known(t0).find(p => sameName(p.name, name));
  const pay = book.rows.length || book.net, asked = requests(f.tabs).filter(q => !q.how), off = blocked(f.key);
  return {
    cls: 'friend', html: `
    ${bar(name, `<button class="glass" data-do="friend-menu" data-id="${f.key}" aria-label="More">${icon('more')}</button>`)}
    ${off ? `<div class="guest">${dot(f.id)}<p><b>You\u2019ve blocked ${esc(first(name))}</b><span>This is from groups you\u2019re both in</span></p><button class="pill" data-do="unblock" data-id="${f.key}">Unblock</button></div>` : ''}${doors(f.tabs)}${requestBars(f.tabs)}${simpleBars(f.key)}${asks().filter(e => S.db.tabs[e.tab].kind === 'pair' ? f.tabs.includes(e.tab) : keyOf(e.interest.by) === f.key).map(askBar).join('')}
    ${match ? `<button class="duty-bar" data-do="invite" data-id="${f.key}" data-uid="${match.uid}">${icon('invite')}<span><b>${esc(match.name)} is on TIKIT now</b><span>Invite them to this tab</span></span>${icon('next')}</button>` : !joined && t0 ? guest(t0, f.key) : ''}
    <section class="hero"><p class="lead">${lead(book.net, name)}</p>${net(book.net)}</section>
    ${tee(book.mine, book.they, 'You owe', `${esc(first(name))} owes`)}
    <ol class="stem${book.rows.length || asked.length ? '' : ' bare'}">${asked.map(q => ghost(q, top)).join('')}${groups(now, name, top)}
      ${past.length ? `<li class="square"><span>${icon('tick')}</span><b>All square</b><small>${C.dayText(C.dayOf(book.squareAt))}</small></li>${groups(past, name, top, true)}` : ''}
      ${book.rows.length || asked.length ? '' : `<li class="empty"><b>Nothing here yet</b><span>What you owe goes on the left. What ${esc(first(name))} owes goes on the right.</span></li>`}</ol>
    ${binHtml(f.tabs)}
    ${off ? '' : `<footer class="dock">${talkButton(f.key)}${pay ? `<button class="mid" data-do="pay" data-id="${f.key}">Settle up</button>` : ''}<button class="big" data-do="add" data-id="${f.key}">${icon('plus')}Add</button></footer>`}` };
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
  if (e.kind === 'swap' && !passed(e)) return `<li class="paid${past ? ' past' : ''}"><button ${open}><b>${e.simple ? esc(passedOn(e)) : `Fewest payments, ${C.money(c, true)}`}</b><small>${e.simple ? 'Simple settle, ' + lower(day) : day}</small></button></li>`;
  const part = e.kind === 'split' ? `, share of ${C.money(e.cents)}` : '';
  const on = e.interest && C.owers(e).some(p => (isMe(p) || isMe(e.payer) && nameOf(p) === name) && C.runsFrom(e, p));
  const rate = extra ? `${C.money(Math.abs(extra))} is interest${on ? `, ${say(e.interest)}` : ''}` : on ? `${say(e.interest)} interest` : e.interest ? 'Interest not agreed yet' : '';
  return `<li class="twig ${tone(c)}${past ? ' past' : ''}${S.fresh === e.id ? ' fresh' : ''}"><button ${open} style="--w:${Math.max(3, Math.abs(c) / top * 100).toFixed(1)}%;--x:${extra ? (Math.abs(extra / c) * 100).toFixed(1) : 0}%">
    <i></i><b>${C.money(c, true)}</b><span>${esc(e.kind === 'interest' ? 'Interest on ' + titleOf(e) : passed(e) ? `Instead of ${one(e.simple.mid)}` : titleOf(e))}</span><small>${passed(e) ? 'Simple settle, ' + lower(day) : day}${part}${late}</small>${rate ? `<small>${rate}</small>` : ''}</button></li>`;
}

// The entries a simple settle makes. One is a new debt, on the tab of the two people who hadn't been part of it.
// The other two each take something off a tab.
const passed = e => e.simple && [e.simple.payer, e.simple.payee].every(k => e.moves.some(m => keyOf(m.from) === k || keyOf(m.to) === k));
const passedOn = e => `${isMe(e.simple.payer) ? 'You pay' : `${One(e.simple.payer)} pays`} ${one(e.simple.payee)} ${C.money(e.cents)} instead`;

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
  const asked = requests([id]).filter(q => !q.how && q.by === me).map(q => `<button class="row asked" data-do="request-open" data-id="${q.id}"><span class="cat">${icon('ask')}</span><span class="txt"><b>${esc(asking(q))}</b><span>Waiting for ${esc(one(q.to))} to add it</span></span><span class="amt">${q.cents ? C.money(q.cents) : ''}</span></button>`).join('');
  return {
    cls: 'trip', html: `
    ${bar(t.name, `<button class="glass" data-do="trip-menu" data-id="${id}" aria-label="More">${icon('more')}</button>`)}
    ${t.example ? '<p class="note">This group tab is an example. <button class="link" data-do="drop-example">Remove it</button></p>' : ''}
    ${doors([id])}${requestBars([id])}${asks(id).map(askBar).join('')}${guest(t, id)}
    <section class="hero"><p class="lead">${c > 0 ? 'You get back' : c < 0 ? 'You owe' : 'You\u2019re square'}</p>${net(c)}</section>
    ${tee(left, right, 'You owe', 'You\u2019re owed')}
    ${mine.length ? `<ol class="stem ppl">${mine.map(([k, n]) => `<li class="twig ${tone(n)}"><button data-do="go" data-to="friend-${k}" style="--w:${Math.max(3, Math.abs(n) / top * 100).toFixed(1)}%"><i></i><b>${C.money(n, true)}</b><span>${esc(nameOf(k))}</span></button></li>`).join('')}</ol>` : '<i class="post"></i>'}
    ${b.each.length ? `<section class="list"><h2>Everyone<button class="link" data-do="go" data-to="board-${id}">${icon('podium')}Leaderboard</button></h2><div class="stand">${all4.map(([k, n]) => `<p>${dot(k)}<b>${esc(nameOf(k))}</b><span>${n > 0 ? `${k === me ? 'Get' : 'Gets'} back <em>${C.money(n)}</em>` : n < 0 ? `${k === me ? 'Owe' : 'Owes'} <em>${C.money(-n)}</em>` : 'Square'}</span></p>`).join('')}</div></section>` : ''}
    <section class="list"><h2>Everything<span>${C.money(b.spent)} spent</span></h2>${asked + all.map(row).join('') || '<p class="none">Nothing yet. Add the first thing someone paid for.</p>'}</section>
    ${binHtml([id])}
    <footer class="dock">${talkButton(id)}${b.few.length ? `<button class="mid" data-do="settle" data-id="${id}">Settle up</button>` : ''}<button class="big" data-do="add" data-trip="${id}">${icon('plus')}Add</button></footer>` };
}

// ---------- requests ----------
// "Can you put this on our tab?" It's a dashed line until whoever was asked has added it, and nothing counts before then.
const requests = tabs => (S.db.requests || []).filter(q => S.db.tabs[q.tab] && !S.db.tabs[q.tab].gone && (!tabs || tabs.includes(q.tab)) && !blocked(q.by === S.db.me.id ? q.to : q.by));
const forMe = q => !q.how && q.to === S.db.me.id;
const wayOf = q => !q.way ? '' : (q.way === 'in') === (q.by === S.db.me.id) ? 'in' : 'out'; // they owe me, or I owe them, from this side
const asking = q => cap(q.title) || 'A tik';
function ghost(q, top) {
  const way = wayOf(q);
  return `<li class="twig ${way} asked"><button data-do="request-open" data-id="${q.id}" style="--w:${q.cents ? Math.min(100, Math.max(12, q.cents / top * 100)).toFixed(1) : 46}%"><i></i><b>${q.cents ? C.money(way === 'in' ? q.cents : -q.cents, true) : '$?'}</b><span>${esc(asking(q))}</span><small>Waiting for ${q.by === S.db.me.id ? esc(one(q.to)) : 'you'}${waiting(q) ? icon('offline') : ''}</small></button></li>`;
}
function requestBars(tabs) { // the ones waiting for you, and any they've said no to
  const saw = S.db.flags.saw || [];
  return requests(tabs).filter(q => forMe(q) || q.how === 'no' && !saw.includes(q.id)).map(q => {
    const t = S.db.tabs[q.tab], c = q.cents ? C.money(q.cents) : '';
    if (q.how) return `<div class="duty-bar tip">${icon('ask')}<span><b>${esc(One(q.to))} said no</b><span>To ${esc(asking(q))}${c ? ', ' + c : ''}</span></span><button class="fix" data-do="simple-seen" data-id="${q.id}" aria-label="Got it">${icon('close')}</button></div>`;
    return `<button class="duty-bar" data-do="request-open" data-id="${q.id}">${icon('ask')}<span><b>${esc(One(q.by))} requested a tik</b><span>${esc(asking(q))}${t.kind === 'trip' ? ` in ${esc(t.name)}${c ? ', ' + c : ''}` : c ? wayOf(q) === 'in' ? `, they\u2019d owe you ${c}` : `, you\u2019d owe ${c}` : ', how much was it?'}</span></span>${icon('next')}</button>`;
  }).join('');
}
function requestHtml(q) {
  const t = S.db.tabs[q.tab], trip = t.kind === 'trip', mine = q.by === S.db.me.id, who = esc(one(mine ? q.to : q.by)), Who = cap(who), way = wayOf(q), c = q.cents;
  const says = trip ? mine ? `You asked ${who} to add this to ${esc(t.name)}` : `${Who} asked you to add this to ${esc(t.name)}`
    : c ? lead(way === 'in' ? 1 : -1, one(mine ? q.to : q.by)) : mine ? way === 'in' ? `${Who} owes you for this` : `You owe ${who} for this` : way === 'in' ? `${Who} says they owe you for this` : `${Who} says you owe them for this`;
  const note = mine ? `${Who} ${trip ? 'puts in how much, and how it\u2019s split' : c ? 'has to say yes first' : 'puts in how much it was'}. It doesn\u2019t count until then.`
    : trip ? 'If you paid, put in how much it was, and who shares it.' : c ? 'It isn\u2019t on the tab yet. It only counts if you say yes.' : 'Do you know how much it was? It only counts once you\u2019ve put it in.';
  return `${top(mine ? `Waiting for ${one(q.to)}` : `${One(q.by)}\u2019s request`)}<div class="scroll"><div class="head"><span class="cat">${catIcon(q.cat)}</span><h2>${esc(asking(q))}</h2>${c ? `<p class="net ${way || 'even'}" style="--n:7">${big(c)}</p>` : ''}<p>${says}</p></div><p class="hint">${note}</p>${mine ? `<dl><div><dt>Asked</dt><dd>${cap(C.ago(q.at))}</dd></div></dl>` : ''}</div>
    <footer class="ways"><button class="way" data-do="request-no" data-id="${q.id}">${mine ? 'Take it back' : 'No thanks'}</button>${!mine && c && !trip ? `<button class="way hint" data-do="request-yes" data-id="${q.id}">Yes, add it</button>` : `<button class="way hint" data-do="request-add" data-id="${q.id}">${mine ? 'Add it myself' : trip ? 'Add it' : 'Type it in'}</button>`}</footer>
    ${!mine && c && !trip ? `<button class="link again" data-do="request-add" data-id="${q.id}">Change it first</button>` : ''}`;
}
function requestSheet(id) {
  const now = () => (S.db.requests || []).find(q => q.id === id && !q.how && S.db.tabs[q.tab]);
  if (!now()) return toast('That\u2019s been sorted out already');
  const s = sheet({ label: 'Request', cls: 'small request', html: requestHtml(now()), closed: () => { watch = null; } });
  watch = () => { const q = now(); if (q) s.set(requestHtml(q)); else { s.close(); toast('That\u2019s been sorted out already'); } };
}
// Can the tab on the number pad be asked for something? Only if there's someone on the other side of it.
const canAsk = () => { const t = S.db.tabs[D.tab]; return SHARED && !!S.db.me.joined && (D.friend ? !!Store.personFor(D.friend)?.uid && !blocked(D.friend) : !!t && !t.example && t.kind === 'trip' && !!askees(t).length); };
const askees = t => others(t).filter(m => !blocked(m));
const onlyOne = () => { const list = D.friend ? [] : askees(S.db.tabs[D.tab]); if (list.length === 1) D.to = list[0]; }; // nobody else to pick from
const askReady = () => !!(D.title.trim() || cents()) && !(C.isSum(D.digits) && !cents()) && !!(D.friend ? D.side : D.to);

// ---------- the leaderboard ----------
const medal = (title, rows, tail = '') => !rows.length ? '' : `<section class="board"><h2>${title}</h2><ol>${rows.join('')}</ol>${tail}</section>`;
const place = (n, face, name, value, note = '') => `<li><em>${n}</em>${face}<b>${esc(name)}</b><span>${value}<small>${note}</small></span></li>`;
const count = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
function boardView(id) { // nothing is everyone on TIKIT, "mine" is the tabs you're in, and anything else is one group
  const t = S.db.tabs[id], all = tabsOf('trip'), open = !id && SHARED;
  if (id && id !== 'mine' && (!t || t.gone)) return null;
  const scope = (to, name) => `<button class="chip" role="radio" aria-checked="${to === (id || (open ? '' : 'mine'))}" data-do="scope" data-id="${to}"><span>${esc(name)}</span></button>`;
  const chips = SHARED || all.length ? `<div class="chips" role="radiogroup" aria-label="Whose leaderboard">${SHARED ? scope('', 'Everyone') : ''}${scope('mine', 'My tabs')}${all.map(g => scope(g.id, g.name)).join('')}</div>` : '';
  return { cls: 'boards', html: `${bar('Leaderboard')}${chips}${open ? publicBoard() : ownBoard(t)}` };
}
function ownBoard(t) {
  const r = C.insights(t ? live(t.id) : live(), keyOf, t ? t.members.map(keyOf) : [S.db.me.id, ...friends().map(f => f.key)]);
  const board = (title, list, value, note, tail) => medal(title, list.slice(0, 8).map((p, i) => place(i + 1, dot(p.key), nameOf(p.key), value(p), note(p))), tail);
  const big1 = r.biggest, most = r.cats[0]?.[1] || 1;
  return `${r.least.length ? '' : '<div class="empty"><b>Nothing to compare yet</b><span>Add a few tiks and this fills up.</span></div>'}
    ${board('Tiks the least', r.least, p => count(p.tiks, 'tik'), p => C.money(p.owed) + ' run up')}
    ${board('Pays the fastest', r.fastest, p => C.waitText(p.wait / p.paid), p => C.money(p.paid) + ' squared', r.slow.length && r.least.length ? `<p class="hint">${esc(and(r.slow.map(p => nameOf(p.key))))} ${r.slow.length > 1 || isMe(r.slow[0].key) ? 'haven\u2019t' : 'hasn\u2019t'} paid anything back yet.</p>` : '')}
    ${!r.fastest.length && r.slow.length ? '<section class="board"><h2>Pays the fastest</h2><p class="hint">Nobody has paid anything back yet, so it\u2019s wide open.</p></section>' : ''}
    ${board('Most generous', r.generous, p => C.money(p.covered), () => 'covered for others')}
    ${board('Disputes the most', r.disputes, p => count(p.disputes, 'dispute'), () => '')}
    ${big1 ? `<section class="board"><h2>Biggest tik</h2><button class="row" data-do="entry" data-id="${big1.id}"><span class="cat">${catIcon(big1.cat)}</span><span class="txt"><b>${esc(titleOf(big1))}</b><span>${esc(nameOf(big1.payer))} covered it</span></span><span class="amt">${C.money(big1.cents)}</span></button></section>` : ''}
    ${r.cats.length > 1 ? `<section class="board"><h2>Where it goes</h2><div class="goes">${r.cats.map(([c, v]) => `<p>${catIcon(c)}<b>${esc(C.catName(c))}</b><span>${C.money(v)}</span><i style="--w:${(v / most * 100).toFixed(1)}%"></i></p>`).join('')}</div></section>` : ''}
    ${r.least.length ? `<p class="hint foot">${t ? 'Everyone in the group sees the same leaderboard.' : 'Only you see this one. It counts the tabs you\u2019re in.'}</p>` : ''}`;
}
// Everyone on TIKIT who's happy to be on it. Usernames and places only: no names, and no amounts.
let ranks = null; // what came back, or false with no signal
const tint = h => HUES[[...h].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length]; // a stranger's colour comes from their username
function publicBoard() {
  const { me, people } = S.db, r = ranks || {};
  const face = p => p.me ? dot(me.id) : `<i class="dot" style="--h:${tint(p.handle)}">${esc(p.handle.replace(/[_.]/g, '').slice(0, 2).toUpperCase())}</i>`;
  const known = p => p.me ? 'You' : Object.values(people).find(x => x.uid && x.handle === p.handle)?.name || '@' + p.handle;
  const board = (title, list = [], value, note = '') => medal(title, list.map(p => place(p.n, face(p), known(p), value(p.v), note)));
  const any = Object.keys(r).length, on = me.board && !me.hidden;
  return `${ranks === null ? '<div class="empty"><b>Getting the leaderboard</b></div>' : ranks === false ? '<div class="empty"><b>No signal</b><span>This one needs the internet. My tabs works without it.</span></div>'
    : any ? '' : '<div class="empty"><b>It\u2019s wide open</b><span>Nobody has shared enough tiks to be on here yet.</span></div>'}
    ${board('Tiks the least', r.least, v => count(v, 'tik'))}${board('Pays the fastest', r.fastest, C.waitText)}${board('Most generous', r.generous, v => count(v, 'tik'), 'covered for others')}${board('Disputes the most', r.disputes, v => count(v, 'dispute'))}
    ${ranks ? `<p class="hint foot">Everyone on TIKIT can see this. You need three tiks with other people to be on \u201cTiks the least\u201d.</p>${me.hidden ? `<p class="hint foot">${esc(me.keeper || 'An admin')} took you off this one.</p>` : boardSwitch()}` : ''}`;
}
const boardSwitch = () => `<label class="check"><input type="checkbox" data-in="board" ${S.db.me.board ? 'checked' : ''}><i class="box">${icon('tick')}</i><span><b>Put me on the leaderboard</b><span>Everyone on TIKIT can see your username, @${esc(S.db.me.handle)}, and how you rank. Never any amounts.</span></span></label>`;
async function rankUp() {
  ranks = await Store.board().catch(() => false);
  if (where() === 'board') refresh();
}

// ---------- looking after accounts ----------
let crowd = null; // everyone with an account, for an admin
const lastSeen = p => p.seen ? `Opened ${lower(C.ago(p.seen))}` : `Made ${lower(C.ago(p.made))}`;
function peopleView() {
  if (!S.db.me.admin) return null;
  const list = crowd || [], empty = list.filter(p => !p.tabs && !p.admin).length;
  return { cls: 'crowd', html: `${bar('Accounts')}${doors()}
    <p class="hint">${crowd === null ? 'Getting the list' : crowd === false ? 'No signal. This needs the internet.' : `${count(list.length, 'account')}${empty ? `, ${empty} with no tabs` : ''}. You can\u2019t see what\u2019s on anyone\u2019s tabs.`}</p>
    <section class="list">${list.map(p => `<button class="row" data-do="account" data-id="${p.id}"><i class="dot" style="--h:${tint(p.handle)}">${esc(initials(p.name))}</i><span class="txt"><b>${esc(p.name)}${p.admin ? ' <small>Admin</small>' : ''}</b><span>@${esc(p.handle)}</span></span><span class="amt even">${p.tabs ? count(p.tabs, 'tab') : 'Empty'}<small>${lastSeen(p)}</small></span></button>`).join('')}</section>
    ${list.length ? `<button class="row plain" data-do="log-in-else">${icon('phone')}<span class="txt"><b>Save your private link</b><span>Nobody else can let an admin back in</span></span></button>` : ''}` };
}
async function gather() {
  crowd = await Store.everyone().catch(() => false);
  if (where() === 'people') refresh();
}

// ---------- moving between screens ----------
const where = () => location.hash.slice(1) || 'home';
let trail = [], cur = null, swiped = 0;
let deep = history.state?.n || 0; // how many of TIKIT's own screens are behind this one
history.replaceState({ n: deep }, '');
function view(route) {
  const [, kind, id] = route.match(/^([a-z]+)-?(.*)$/) || [];
  return (kind === 'friend' ? friendView(id) : kind === 'trip' ? tripView(id) : kind === 'board' ? boardView(id) : kind === 'people' ? peopleView() : kind === 'chats' ? chatsView() : kind === 'chat' ? chatView(id) : null) || home();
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
  if (linkIn(r) || ownLink(r)) return location.reload();
  if (!S.db || SHARED && !S.db.me.joined) return; // nobody's logged in, so there's nowhere to go
  if (history.state?.n === undefined) history.replaceState({ n: ++deep }, ''); else deep = history.state.n;
  if (route(r)) return;
  closeAll();
  const pop = trail.at(-2) === r || r === 'home';
  if (pop) { trail.pop(); if (trail.at(-1) !== r) trail = [r]; } else trail.push(r);
  paint(Date.now() - swiped < 900 ? '' : pop ? 'pop' : 'push');
});
// Links from notifications: open the right tab, then the entry on top of it.
function route(r) {
  const m = r.match(/^(entry|tab|chat|simple|request)-(.+)$/);
  if (!m) return false;
  if (m[1] === 'simple' || m[1] === 'request') {
    closeAll();
    history.replaceState(history.state, '', '#home');
    trail = ['home'];
    due = m[2];
    paint();
    openDue();
    setTimeout(() => { if (due === m[2]) { due = null; toast(S.live ? 'That\u2019s been sorted out already' : 'That needs signal'); } }, 7000);
    return true;
  }
  if (m[1] === 'chat') {
    const t = S.db.tabs[m[2]], k = t?.kind === 'pair' && keyOf(t.members.find(x => !isMe(x)));
    if (!k && (trail.length > 1 || cur)) return false; // opened from inside TIKIT, like any other screen
    const to = 'chat-' + (k || m[2]);
    closeAll();
    history.replaceState(history.state, '', '#' + to);
    trail = ['home', (t?.kind === 'trip' ? 'trip-' : 'friend-') + (k || m[2]), to];
    paint();
    return true;
  }
  const e = m[1] === 'entry' && S.db.entries[m[2]], t = S.db.tabs[e ? e.tab : m[2]];
  const to = !t ? 'home' : t.kind === 'trip' ? 'trip-' + t.id : 'friend-' + keyOf(t.members.find(x => !isMe(x)));
  history.replaceState(history.state, '', '#' + to);
  trail = ['home', to];
  paint();
  if (e) entrySheet(e.id);
  return true;
}
function paint(dir) {
  bin = null;
  follow();
  if (where() === 'board' && SHARED) rankUp();
  if (where() === 'people' && S.db.me.admin) gather();
  const v = view(where()), old = cur, el = document.createElement('div');
  el.className = 'screen ' + v.cls;
  el.innerHTML = v.html;
  stage.append(el);
  cur = el;
  settle(el);
  liven(v, true);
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
  if (v.live && cur.dataset.live === where()) return liven(v);
  const kept = document.activeElement?.closest?.('.screen') ? document.activeElement.dataset : null;
  cur.className = 'screen ' + v.cls;
  cur.innerHTML = v.html;
  cur.scrollTop = y;
  settle(cur, tilt, was);
  liven(v, true);
  if (kept?.do) $(`[data-do="${kept.do}"]${kept.id ? `[data-id="${kept.id}"]` : ''}`, cur)?.focus({ preventScroll: true });
}
function liven(v, first) { // a chat fills itself in, and keeps filling
  cur.dataset.live = v.live ? where() : '';
  v.live?.(cur, first);
  Store.look(v.look);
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
function sheet({ html, cls = '', label, closed, flat }) { // flat: it can't be dragged away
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
  if (!flat) drag(s, veil);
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
function toast(text, undo, word = 'Undo') {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button class="link">${word}</button>` : ''}`;
  el.classList.add('on');
  if (undo) $('button', el).onclick = () => { el.classList.remove('on'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 5200 : 3200);
}
// A message or a request that came in while TIKIT was open on something else. A phone with notifications on has said so already.
function arrived() {
  const list = S.came;
  S.came = null;
  if (S.bell || !list?.length || document.visibilityState !== 'visible') return;
  const x = list.at(-1), t = S.db.tabs[x.tab], ask = !!x.to;
  if (!t || t.gone || blocked(x.by)) return;
  const k = t.kind === 'trip' ? t.id : keyOf(t.members.find(m => !isMe(m))), c = talk(k);
  if (!ask && (!c || hushed(c) || where() === 'chat-' + k)) return;
  toast(ask ? `${One(x.by)} requested a tik: ${asking(x)}` : `${first(author(x))}${c.trip ? ` in ${c.name}` : ''}: ${gist(x)}`, !open.length && (() => ask ? requestSheet(x.id) : go('chat-' + k)), 'Open');
}

// ---------- adding something ----------
let D = null; // what's being written right now
const cents = () => Math.max(0, C.work(D.digits) || 0); // what's typed can be a sum, like 15+22+40/2
const party = () => S.db.tabs[D.tab]?.members || [];
function pad(o) {
  D = { id: Store.uuid(), tab: null, friend: null, kind: 'owe', digits: '', title: '', cat: null, day: null, mode: null, payer: null, who: null, typed: {}, items: [], rest: false, share: null, among: null, scanBy: null, photo: null, step: 'pad', brush: null, fix: null, edit: null, ask: false, side: null, to: null, req: null, ...o };
  if (D.ask) onlyOne();
  D.sheet = sheet({ cls: 'pad still', label: 'Add', html: padHtml(), closed: () => { D = null; } });
  show();
  fillBanks();
}
const redraw = () => { if (!D) return; D.sheet.el.classList.toggle('still', D.step === 'pad'); D.sheet.set(D.step === 'split' ? splitHtml() : D.step === 'items' ? itemsHtml() : D.step === 'reading' ? readingHtml() : padHtml()); if (D.step === 'pad') show(); fillBanks(); };

function padHtml() {
  if (D.ask) return requestPad();
  const trip = S.db.tabs[D.tab]?.kind === 'trip', name = D.friend ? nameOf(D.friend) : '', short = first(name), pay = D.kind === 'pay';
  const pick = D.cat || C.guessCat(D.title);
  const ways = trip || D.kind === 'split' ? '<button class="big" data-do="to-split">Next</button>'
    : pay ? `<button class="way${D.hint === 'out' ? ' hint' : ''}" data-do="save-pay" data-way="out">I paid ${esc(short)}</button><button class="way${D.hint === 'in' ? ' hint' : ''}" data-do="save-pay" data-way="in">${esc(short)} paid me</button>`
      : `<button class="way out${D.way === 'in' ? ' dim' : ''}" data-do="save-owe" data-way="out"><i>\u2212</i>I owe ${esc(short)}</button><button class="way in${D.way === 'out' ? ' dim' : ''}" data-do="save-owe" data-way="in"><i>+</i>${esc(short)} owes me</button>`;
  return `<header class="top"><button class="link" data-do="close">Cancel</button>
    ${D.edit || pay || D.req ? `<h2>${pay ? 'Settle up' : D.edit ? 'Change it' : esc(D.head)}</h2>` : `<button class="where" data-do="where"><span>${esc(trip ? S.db.tabs[D.tab].name : name)}</span>${icon('down')}</button>`}${D.edit || pay ? '<span></span>' : `<label class="link scan-in${D.req ? ' short' : ''}">${icon('scan')}<span>Scan receipt</span><input type="file" id="receipt" data-in="receipt" accept="image/*" aria-label="Scan a receipt"></label>`}</header>
    <output class="amount" id="amount" aria-live="polite"></output>
    ${pay ? `<div class="scroll"><p class="hint">${D.owed ? `${lead(D.owed, name)} ${C.money(Math.abs(D.owed))}. Change the amount if it\u2019s only part of it.` : 'You two are square right now.'}</p>${D.owed ? bankSlot(D.owed < 0 ? D.friend : 'me') : ''}${D.owed && SHARED && Store.personFor(D.friend)?.uid ? `<button class="pass-on" data-do="simple" data-id="${D.friend}">${icon('swap')}<span><b>Simple settle</b><span>${D.owed < 0 ? `Pay someone ${esc(short)} owes` : `${esc(short)} pays someone you owe`}</span></span>${icon('next')}</button>` : ''}</div>` : `
    <input class="what" id="what" data-in="title" placeholder="What\u2019s it for?" maxlength="80" autocomplete="off" enterkeyhint="done" value="${esc(D.title)}" aria-label="What\u2019s it for?">
    <div class="cats" role="radiogroup" aria-label="Category">${cats().map(c => `<button role="radio" aria-checked="${c === pick}" data-do="cat" data-id="${esc(c)}">${catIcon(c)}<span>${esc(C.catName(c))}</span></button>`).join('')}<button data-do="new-cat">${icon('plus')}<span>New</span></button></div>
    <div class="opts">${dayOpt()}
      <label class="${D.photo ? 'on' : ''}">${icon(D.photo ? 'tick' : 'camera')}<span>Photo</span><input type="file" id="photo" data-in="photo" accept="image/*" aria-label="${D.photo ? 'Photo added. Change it' : 'Add a photo'}"></label>
      ${trip || D.edit ? '' : `<button data-do="to-split" aria-label="Split a bill">${icon('split')}<span>Split</span></button>`}${!D.edit && !D.req && canAsk() ? askOpt() : ''}</div>`}
    ${keysHtml()}
    <footer class="ways">${ways}</footer>`;
}
const dayOpt = () => `<label>${icon('day')}<span id="dayText">${C.dayText(D.day || C.dayOf())}</span><input type="date" id="day" data-in="day" max="${C.dayOf()}" value="${D.day || C.dayOf()}" aria-label="Date"></label>`;
const askOpt = () => `<button${D.ask ? ' class="on"' : ''} data-do="ask-mode" aria-pressed="${D.ask}">${icon(D.ask ? 'tick' : 'ask')}<span>Request</span></button>`;
function keysHtml() {
  const NAMES = { '<': 'Delete', '.': 'Point', '/': 'Divide', '*': 'Times', '-': 'Minus', '+': 'Plus' }, FACES = { '<': icon('erase'), '/': '\u00f7', '*': '\u00d7', '-': '\u2212' };
  const key = k => `<button data-key="${k}"${/[-+*/]/.test(k) ? ' class="op"' : ''} aria-label="${NAMES[k] || k}">${FACES[k] || k}</button>`;
  return `<div class="keys">${['1', '2', '3', '/', '4', '5', '6', '*', '7', '8', '9', '-', '.', '0', '<', '+'].map(key).join('')}</div>`;
}
// The same pad, for asking somebody else to add it. The amount can be left out, because often only they know it.
function requestPad() {
  const t = S.db.tabs[D.tab], trip = !D.friend, name = trip ? '' : nameOf(D.friend), short = first(name), who = trip ? D.to && one(keyOf(D.to)) : short;
  const side = (id, text) => `<button role="radio" class="${id}" aria-checked="${D.side === id}" data-do="side" data-id="${id}">${esc(text)}</button>`;
  return `<header class="top"><button class="link" data-do="close">Cancel</button><button class="where" data-do="where"><span>${esc(trip ? t.name : name)}</span>${icon('down')}</button><span></span></header>
    <output class="amount" id="amount" aria-live="polite"></output>
    <input class="what" id="what" data-in="title" placeholder="What\u2019s it for?" maxlength="80" autocomplete="off" enterkeyhint="done" value="${esc(D.title)}" aria-label="What\u2019s it for?">
    ${trip ? `<div class="chips askees" role="radiogroup" aria-label="Who should add it?">${askees(t).map(m => chip(m, D.to === m, 'ask-who')).join('')}</div>` : `<div class="seg sides" role="radiogroup" aria-label="Who owes it?">${side('out', `I owe ${short}`)}${side('in', `${short} owes me`)}</div>`}
    <p class="hint">${trip ? 'Pick whoever paid. They put in how much it was, and who shares it.' : `Not sure how much? Leave it out, and ${esc(short)} puts it in. It only counts once they say yes.`}</p>
    <div class="opts">${dayOpt()}${askOpt()}</div>
    ${keysHtml()}
    <footer class="ways"><button class="big" data-do="request-go">${who ? `Ask ${esc(who)}` : 'Ask them'}</button></footer>`;
}
function show() { // the big number, and whether the buttons are ready
  const a = $('#amount');
  if (!a) return;
  const sum = C.isSum(D.digits), [w, c] = (sum ? C.fromCents(cents()) : D.digits).split('.'), whole = w ? Number(w).toLocaleString('en-US') : '0';
  // A sum sits above what it comes to. The = ties up what's been typed so far, so halving it halves all of it.
  a.innerHTML = D.ask && !D.digits ? '<span><i>$</i>?</span>' : `${sum ? `<span class="sums"><span>${C.sumText(D.digits)}</span>${C.press(D.digits, '=') !== D.digits ? '<button data-key="=" aria-label="Equals">=</button>' : ''}</span>` : ''}<span><i>$</i>${whole}${c === undefined ? '' : `<small>.${c}</small>`}</span>`;
  a.classList.toggle('nil', sum ? !cents() : !D.digits);
  a.classList.toggle('sum', sum);
  a.style.setProperty('--n', whole.length + (c === undefined ? 1 : c.length + 2));
  const line = $('.sums span', a);
  if (line) { line.scrollLeft = line.scrollWidth; line.classList.toggle('long', line.scrollLeft > 0); }
  $$('.ways button').forEach(b => { b.disabled = D.ask ? !askReady() : !cents() && b.dataset.do !== 'to-split'; });
}
function key(k) {
  if (!D || D.step !== 'pad') return;
  const s = C.press(D.first && /[\d.]/.test(k) ? '' : D.digits, k); // a filled-in amount is replaced by the first number you press
  if (k !== '<' && (C.work(s) > 99999999 || s.length > 200)) return;
  D.first = false;
  D.digits = s;
  show();
}

// It's for a different tab after all, so whoever was picked on the last one isn't any more.
const retab = (friend, tab) => Object.assign(D, { friend, tab, to: null, kind: 'owe', payer: null, who: null, mode: null, scanBy: null, typed: {}, brush: null, rest: false, share: null, among: null, items: D.items.map(({ auto, ...i }) => ({ ...i, who: [] })) });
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
  const old = D.edit && S.db.entries[D.edit], fresh = !old, id = fresh ? D.id : D.edit, photo = D.photo, request = fresh && D.req || undefined, asked = request ? D.asker : old?.split?.asked;
  if (C.isSum(D.digits) && e.kind !== 'pay') e.split = { ...e.split, sum: D.digits.replace(/[-+*/.]+$/, '') }; // so everyone can see how it was worked out
  if (asked) e.split = { ...e.split, asked };
  S.fresh = id;
  act({ t: 'entry', request, e: { id, tab: D.tab, title: D.title.trim(), cat: D.cat || C.guessCat(D.title) || 'misc', day: D.day || C.dayOf(), at: old?.at || Date.now(), photo: !!photo || !!old?.photo, scanBy: null, split: null, ...e } });
  if (photo) Store.addPhoto(id, photo);
  closeAll();
  setTimeout(() => { if (S.fresh === id) S.fresh = null; }, 1500);
  toast(say, fresh && (() => act({ t: 'delete', id })));
}

// ---------- splitting a bill ----------
function toSplit() {
  if (!cents() && !D.edit && D.step !== 'pad') return DO['to-pad'](); // a receipt that couldn't be read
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
  const left = total - C.sum(shares), had = party().filter(i => shares[i]), eat = left < 0 && had.length ? had : among(had);
  if (D.rest && left && (left > 0 || D.mode === 'items')) {
    const extra = C.evenSplit(Math.abs(left), eat, D.payer), all = { ...shares };
    for (const i of eat) all[i] = (all[i] || 0) + Math.sign(left) * extra[i];
    if (Object.values(all).every(c => c >= 0)) return { shares: all, left: 0, rest: left, ids: eat };
  }
  return { shares, left, rest: 0, ids: eat };
}
// Who splits whatever nobody's been given. Unless someone's been picked, it's the people who've already had something, once
// there's two of them, and everyone until then.
function among(had) {
  const some = D.among || (D.share && D.share.size < party().length ? D.share : had.length > 1 ? new Set(had) : null);
  return some ? party().filter(i => some.has(i)) : party();
}
const names3 = ids => and([...ids].sort((a, b) => isMe(b) - isMe(a)).map(i => isMe(i) ? 'you' : first(nameOf(i))));
const pickers = (ids, act, label) => `<div class="chips wrap pickers" role="group" aria-label="${label}">${party().map(id => `<button class="chip" role="checkbox" aria-checked="${ids.includes(id)}" data-do="${act}" data-id="${id}">${dot(id)}<span>${esc(isMe(id) ? 'You' : first(nameOf(id)))}</span></button>`).join('')}</div>`;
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
  const items = D.mode === 'items', all = items ? 'items' : 'costs', ids = p.ids, n = ids.length, group = party().length > 2;
  const who = n === 1 ? (isMe(ids[0]) ? 'all yours' : `all ${first(nameOf(ids[0]))}\u2019s`) : n === party().length && group ? 'split between everyone' : `split between ${names3(ids)}`;
  const given = items && D.items.some(i => i.auto);
  if (D.rest && !p.left && (p.rest || given)) return `<div class="left done"><p>${given ? `The rest is ${esc(who)}` : `<b>${C.money(Math.abs(p.rest))}</b> ${p.rest > 0 ? 'left over' : 'off'}, ${esc(who)}${n > 1 ? `, ${C.money(Math.floor(Math.abs(p.rest) / n))} each` : ''}`}</p><button class="link" data-do="rest">Undo</button></div>`;
  if (p.left > 0) {
    const go = n === 1 ? (isMe(ids[0]) ? 'It\u2019s all mine' : `It\u2019s all ${first(nameOf(ids[0]))}\u2019s`) : n === party().length && group ? 'Split it between everyone' : n === 2 && ids.some(isMe) ? `Split it with ${first(nameOf(ids.find(i => !isMe(i))))}` : `Split it between ${names3(ids)}`;
    if (!items && !C.sum(p.shares)) return `<div class="left"><p><b>${C.money(p.left)}</b> left over</p></div>`;
    return `<div class="left${group ? ' sharing' : ''}"><p><b>${C.money(p.left)}</b> left over${group ? '. Who shares it?' : ''}</p>${group ? pickers(ids, 'among', 'Who shares it?') : ''}<button class="pill" data-do="rest">${esc(go)}</button></div>`;
  }
  if (p.left < 0) return `<div class="left bad"><p>The ${all} add up to <b>${C.money(-p.left)}</b> more than ${C.money(cents())}</p>${D.mode === 'items' ? '<button class="pill" data-do="rest">Take it off evenly</button>' : ''}<button class="pill" data-do="use-total">Make the total ${C.money(cents() - p.left)}</button></div>`;
  return `<div class="left done"><p>${icon('tick')} It all adds up</p></div>`;
}

// ---------- receipts ----------
function dutyHtml() {
  const id = D.scanBy ||= D.payer, me = isMe(id), old = D.edit && S.db.entries[D.edit]?.scanBy;
  if (D.items.length) return `<button class="big" data-do="type-items">See who had what</button><label class="soft">${icon('camera')}Scan it again<input type="file" id="receipt" data-in="receipt" accept="image/*"></label>`;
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
  const p = plan(), sofar = C.itemShares(D.items), all = D.brush === 'all', set = shared(), every = set.length === party().length, group = party().length > 2;
  D.brush ||= mineIn(S.db.tabs[D.tab]);
  const mine = i => all ? sameWho(i.who, set) : i.who.includes(D.brush), moved = D.items.filter(i => i.who.length > 1 && !sameWho(i.who, set)).length;
  const row = i => D.fix === i.id ? `<div class="item fixing"><input id="iname" data-in="iname" data-id="${i.id}" value="${esc(i.name)}" placeholder="Item" maxlength="40" aria-label="Item"><em>$</em><input id="icents" class="cost" data-in="icents" data-id="${i.id}" inputmode="decimal" value="${i.cents ? C.fromCents(i.cents) : ''}" placeholder="0" aria-label="Price"><button data-do="item-del" data-id="${i.id}" aria-label="Remove">${icon('bin')}</button><button data-do="fix" data-id="" aria-label="Done">${icon('tick')}</button></div>`
    : `<div class="item${i.who.length ? '' : ' free'}${mine(i) ? ' mine' : ''}"><button class="take" data-do="take" data-id="${i.id}" aria-pressed="${mine(i)}"><b>${esc(i.name || 'Item')}</b><span class="has">${i.who.length === party().length && i.who.length > 2 ? '<em>Everyone</em>' : i.who.map(dot).join('') || '<em>Nobody yet</em>'}</span><span class="price">${C.money(i.cents)}</span></button><button class="fix" data-do="fix" data-id="${i.id}" aria-label="Change ${esc(i.name)}">${icon('pen')}</button></div>`;
  return `<header class="top"><button class="link" data-do="to-split">Back</button><h2>Who had what?</h2><span class="sum">${C.money(cents())}</span></header>
    <button class="paidby" data-do="who-paid">${dot(D.payer)}<span>${isMe(D.payer) ? 'You' : esc(first(nameOf(D.payer)))} paid</span>${icon('down')}</button>
    <p class="hint">${all && group ? 'Pick who\u2019s sharing, then tap what they shared.' : all ? 'Tap what you both shared.' : 'Tap a person, then what they had.'}</p>
    <div class="chips brushes" role="radiogroup" aria-label="Person"><button class="chip" role="radio" aria-checked="${all}" data-do="brush" data-id="all"><i class="dot you">${every ? 'All' : set.length}</i><span>Shared</span><small>${every ? group ? 'Everyone' : 'Both' : esc(set.map(i => isMe(i) ? 'You' : first(nameOf(i))).join(', '))}</small></button>${party().map(id => chip(id, D.brush === id, 'brush', `<small>${C.money((p.rest ? p.shares : sofar)[id] || 0)}</small>`)).join('')}</div>
    ${all && group ? pickers(set, 'share-by', 'Who shares it?') + (moved ? `<button class="pill all-shared" data-do="share-all">${moved === 1 ? 'Change the one that\u2019s already shared' : `Change all ${moved} that are already shared`}</button>` : '') : ''}
    <div class="scroll">${D.read && D.read !== cents() ? `<div class="left"><p>The receipt says <b>${C.money(D.read)}</b></p><button class="pill" data-do="use-read">Use that total</button></div>` : ''}<div class="items">${D.items.map(row).join('')}<button class="row plain" data-do="item-add">${icon('plus')}<span class="txt"><b>Add an item</b></span></button></div>
    <div id="left">${D.items.length ? leftHtml(p) : ''}</div></div>
    <footer><button class="big" data-do="save-split" ${ready(p) ? '' : 'disabled'}>${D.edit ? 'Save it' : 'Add it'}</button></footer>`;
}

const shared = () => party().filter(i => !D.share || D.share.has(i)); // who "Shared" means. Everyone, until someone's taken out
const sameWho = (a, b) => a.length === b.length && b.every(i => a.includes(i));

// ---------- one entry ----------
function entrySheet(id) {
  const s = sheet({ cls: 'entry', label: 'Tik', html: entryHtml(id), closed: () => { watch = null; } });
  watch = () => S.db.entries[id] ? s.set(entryHtml(id)) : s.close();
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
  const alone = them.every(m => !S.db.people[m]?.uid), c = wasFor(e), gone = !!e.gone;
  const added = chargesOn(id).reduce((n, x) => n + x.cents * (isMe(x.payer) ? 1 : isMe(Object.keys(x.shares)[0]) ? -1 : 0), 0);
  const who = Object.keys(e.shares || {}), pair = t.kind === 'pair', other = nameOf(them[0]);
  const title = e.kind === 'interest' ? 'Interest on ' + titleOf(e) : e.kind === 'pay' ? paidLine(e) : e.simple ? 'Simple settle' : e.kind === 'swap' ? 'Switched to fewest payments' : titleOf(e);
  const word = gone ? '' : e.kind === 'owe' ? lead(c, other) + (added ? `, with ${C.money(Math.abs(added))} interest` : '') : e.kind === 'interest' ? 'Added by the interest you both agreed to' : e.kind === 'split' ? `${esc(nameOf(e.payer))} paid` : e.kind === 'pay' ? 'Comes off what\u2019s owed' : '';
  const items = e.split?.mode === 'items' ? e.split.items || [] : [];
  const canStop = !gone && e.kind !== 'swap' && !e.dispute && (!mine || alone);
  const DID = { interest: 'asked for', agree: 'agreed to', refuse: 'said no to', stop: 'stopped' };
  const log = (e.log || []).map((l, i, a) => ({ ...l, text: l.did ? `${DID[l.did]} ${say(l)} interest` : changed(l.was, a.slice(i + 1).find(x => x.was?.cents !== undefined)?.was || e) })).filter(l => l.text).reverse();
  return `${top('', 'Close', mine && !gone && (e.kind === 'owe' || e.kind === 'split') ? `<button class="link" data-do="edit" data-id="${id}">Edit</button>` : '')}
    <div class="scroll"><div class="head"><span class="cat">${e.kind === 'pay' ? icon('tick') : e.kind === 'swap' ? icon('swap') : catIcon(e.cat)}</span><h2>${esc(cap(title))}</h2>
      ${e.simple ? passed(e) ? `<p class="net ${tone(c)}" style="--n:7">${big(c)}</p><p>${lead(c, other)}, instead of ${esc(one(e.simple.mid))}</p>` : `<p>${esc(passedOn(e))}, so it\u2019s off your tab with ${esc(other)}.</p>` : e.kind === 'swap' ? '<p>Everyone is up or down exactly what they were. There are just fewer payments to make.</p>' : `<p class="net ${e.kind === 'owe' && !e.dispute && !gone ? tone(c) : 'even'}${e.dispute || gone ? ' cut' : ''}" style="--n:7">${big(e.kind === 'owe' ? c + added : e.cents)}</p><p>${word}</p>`}</div>
    ${gone ? `<div class="binbox">${icon('bin')}<p><b>Deleted</b><span>By ${mine ? 'you' : esc(nameOf(e.by))}, ${lower(C.ago(e.gone))}. It isn\u2019t counted.</span></p>${mine ? `<button class="pill" data-do="restore" data-id="${id}">Bring it back</button>` : ''}</div>`
      : e.dispute ? `<div class="alarm">${WARN}<p><b>Paused</b><span>${mine && e.dispute.by === me ? `${esc(other)} disputes this` : e.dispute.by === me ? 'You dispute this' : `${esc(nameOf(e.dispute.by))} disputes this`}, so it isn\u2019t counted until it\u2019s sorted.</span>${e.dispute.note ? `<q>${esc(e.dispute.note)}</q>` : ''}</p>
      ${e.dispute.by === me ? `<button class="pill" data-do="clear" data-id="${id}">It\u2019s fine, count it</button>` : mine ? `<button class="pill" data-do="edit" data-id="${id}">Fix it</button>` : ''}</div>` : ''}
    ${e.scanBy && !gone ? `<div class="duty">${dot(e.scanBy)}<p><b>${isMe(e.scanBy) ? 'You\u2019re scanning the receipt' : `Waiting for ${esc(nameOf(e.scanBy))}`}</b><span>Counts once it\u2019s split</span></p><button class="pill" data-do="who-scans" data-id="${id}">Change</button></div><button class="big" data-do="fill" data-id="${id}">${icon('camera')}${isMe(e.scanBy) ? 'Scan the receipt' : 'Scan it myself'}</button>` : ''}
    ${e.kind === 'split' && who.length ? `<div class="shares">${who.filter(i => e.shares[i]).map(i => `<div class="share">${dot(i)}<b>${esc(nameOf(i))}</b><span>${C.money(e.shares[i])}</span></div>`).join('')}</div>` : ''}
    ${items.length ? `<h3>What everyone had</h3><div class="had">${items.map(i => `<p><b>${esc(i.name)}</b><span>${esc(i.who.length === t.members.length && i.who.length > 2 ? 'Everyone' : and(i.who.map(nameOf)))}</span><em>${C.money(i.cents)}</em></p>`).join('')}</div>` : ''}
    ${rateBox(e, t)}
    <div id="slip"></div>
    ${!gone && talk(pair ? keyOf(them[0]) : t.id) ? `<button class="soft" data-do="ask-about" data-id="${id}">${icon('chat')}Ask about this</button>` : ''}
    <dl>${gone && e.dispute ? `<div><dt>Disputed by</dt><dd>${isMe(e.dispute.by) ? mine ? esc(other) : 'You' : esc(nameOf(e.dispute.by))}</dd></div>${e.dispute.note ? `<div><dt>Why</dt><dd>${esc(e.dispute.note)}</dd></div>` : ''}` : ''}${e.split?.sum ? `<div class="worked"><dt>Worked out</dt><dd>${esc(C.sumText(String(e.split.sum)))}</dd></div>` : ''}<div><dt>Date</dt><dd>${C.dayText(e.kind === 'interest' ? C.dayOf(e.at) : e.day)}</dd></div>${e.kind === 'owe' || e.kind === 'split' ? `<div><dt>Category</dt><dd>${esc(C.catName(e.cat))}</dd></div>` : ''}${e.simple ? `<div><dt>Agreed by</dt><dd>You, ${esc(and([e.simple.payer, e.simple.mid, e.simple.payee].filter(k => !isMe(k)).map(One)))}</dd></div>` : ''}<div><dt>${e.simple ? 'Asked' : 'Added'} by</dt><dd>${mine ? 'You' : esc(nameOf(e.by))}, ${C.ago(e.at)}</dd></div>${e.split?.asked ? `<div><dt>Requested by</dt><dd>${esc(nameOf(e.split.asked))}</dd></div>` : ''}${pair ? '' : `<div><dt>Group tab</dt><dd>${esc(t.name)}</dd></div>`}</dl>
    ${log.length ? `<h3>Changes</h3><div class="log">${log.map(l => `<p>${esc(cap(nameOf(l.by)))} ${esc(l.text)}<span>${C.ago(l.at)}</span></p>`).join('')}</div>` : ''}
    <div class="acts">${canStop ? `<button class="soft warnish" data-do="dispute" data-id="${id}">${WARN}${mine ? `${esc(pair ? other : 'Someone')} disputes this` : 'Dispute this'}</button>` : ''}${e.simple && !gone ? `<button class="soft" data-do="simple-undo" data-id="${e.simple.id}">Undo it</button><button class="link again" data-do="help" data-id="simple">How does this work?</button>` : mine && !gone ? `<button class="soft" data-do="delete" data-id="${id}">${icon('bin')}Delete</button>` : ''}</div></div>`;
}
// ---------- interest ----------
function rateBox(e, t) {
  const me = mineIn(t), id = e.id, terms = e.interest;
  if (e.gone || !['owe', 'split'].includes(e.kind) || e.dispute || e.scanBy || !onTik(e, me)) return '';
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
    id: e.id, edit: id, tab: e.tab, friend: t.kind === 'pair' ? keyOf(t.members.find(m => !isMe(m))) : null, kind: e.kind, digits: s.sum && C.work(s.sum) === e.cents ? s.sum : e.cents ? C.fromCents(e.cents) : '', first: true, title: e.title, cat: e.cat, day: e.day,
    payer: e.payer, who: new Set(s.mode === 'even' ? s.who || Object.keys(e.shares) : t.members), mode: s.mode || null, typed: s.typed || {}, items: (s.items || []).map(i => ({ ...i })), rest: !!s.rest, among: s.rest ? new Set(s.among || Object.keys(e.shares)) : null, scanBy: e.scanBy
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

// ---------- chat ----------
// One for each friend, covering every tab that's just the two of you, and one for each group.
const others = t => t.members.filter(m => !isMe(m) && S.db.people[m]?.uid);
function talk(k) {
  const t = S.db.tabs[k];
  if (!SHARED || !S.db.me.joined || blocked(k)) return null;
  if (t) return t.gone || t.example || t.kind !== 'trip' || !others(t).length ? null : { key: k, tabs: [k], name: t.name, trip: t };
  const p = Store.personFor(k), on = x => x.members.some(m => keyOf(m) === k), pairs = tabsOf('pair').filter(on).sort((a, b) => a.at - b.at);
  return p?.uid && !isMe(p.id) && (pairs.length || tabsOf('trip').some(on)) ? { key: k, tabs: pairs.map(x => x.id), name: nameOf(k) } : null;
}
const talks = () => [...new Set(Object.values(S.db.tabs).filter(t => !t.gone).flatMap(t => t.kind === 'trip' ? [t.id] : others(t).map(keyOf)))].map(talk).filter(Boolean);
const unsent = () => new Set(S.db.out.filter(o => o.t === 'msg').map(o => o.id));
function said(c) { // what's still waiting for signal goes last, whatever this phone's clock says
  const wait = unsent();
  return Object.values(S.db.messages).filter(m => c.tabs.includes(m.tab)).sort((a, b) => wait.has(a.id) - wait.has(b.id) || a.at - b.at || (a.id < b.id ? -1 : 1));
}
const unread = c => said(c).filter(m => m.by !== S.db.me.id && !m.gone && m.at > (S.db.reads[m.tab] || 0) + 1);
const hushed = c => c.tabs.some(t => S.db.muted?.includes(t));
const author = m => Store.personFor(m.by) ? nameOf(m.by) : m.name;
function talkButton(k) { // for one tab, or for all of them
  const list = k ? [talk(k)].filter(Boolean) : talks(), n = list.reduce((x, c) => x + unread(c).length, 0);
  if (!SHARED || !S.db.me.joined || k && !list.length) return '';
  return `<button class="talk" data-do="go" data-to="${k ? 'chat-' + k : 'chats'}" aria-label="${k ? 'Chat' : 'Chats'}${n ? `, ${n} new` : ''}">${icon('chat')}${badge(n)}</button>`;
}
const badge = n => n ? `<em class="badge">${n > 99 ? '99+' : n}</em>` : '';
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const gist = m => m.gone ? 'Message deleted' : m.body.replace(/\s+/g, ' ');

function chatsView() {
  if (!SHARED || !S.db.me.joined) return null;
  const list = talks().map(c => ({ c, last: said(c).at(-1), n: unread(c).length })).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0) || (a.c.name < b.c.name ? -1 : 1));
  const out = friends().filter(f => f.tabs.length && !Store.personFor(f.key)?.uid);
  const row = ({ c, last, n }) => `<button class="row${n ? ' unread' : ''}" data-do="go" data-to="chat-${c.key}">${c.trip ? `<span class="cat">${icon('ticket')}</span>` : dot(c.key)}
    <span class="txt"><b>${esc(c.name)}</b><span>${last ? esc(`${last.by === S.db.me.id ? 'You: ' : c.trip ? author(last) + ': ' : ''}${gist(last)}`) : 'Say hello'}</span></span>${hushed(c) ? icon('hush') : ''}
    ${last ? `<span class="amt even"><small>${C.dayOf(last.at) === C.dayOf() ? clock(last.at) : C.dayText(C.dayOf(last.at))}</small>${badge(n)}</span>` : ''}</button>`;
  return { cls: 'chats', html: `${bar('Chats')}${status()}
    ${list.length ? `<section class="list">${list.map(row).join('')}</section>` : '<div class="empty"><b>Nobody to chat to yet</b><span>Once a friend has joined one of your tabs, you can message each other here.</span></div>'}
    ${out.length ? `<section class="list"><h2>Not on TIKIT yet</h2>${out.map(f => `<button class="row plain" data-do="invite" data-id="${f.key}">${icon('invite')}<span class="txt"><b>${esc(f.name)}</b><span>${invited(f.id) ? 'Invited, but no answer yet' : 'Invite them to your tab'}</span></span></button>`).join('')}</section>` : ''}` };
}

let about = null; // the tik your next message is about: { key, id }
function chatView(k) {
  const c = talk(k);
  if (!c) return null;
  const draft = S.db.drafts[c.tabs[0] || k] || '';
  return {
    cls: 'chat', look: c.tabs, live: (el, first) => fillChat(el, c, first), html: `
    <header class="bar"><button class="glass" data-do="back" aria-label="Back">${icon('back')}</button><button class="with" data-do="go" data-to="${c.trip ? 'trip-' : 'friend-'}${k}"></button><button class="glass" data-do="talk-menu" data-id="${k}" aria-label="More">${icon('more')}</button></header>
    <div class="rqs"></div><div class="lines${c.trip ? ' group' : ''}" role="log" aria-label="Messages" tabindex="-1"></div><button class="pill down" data-do="to-end">New messages</button>
    <footer class="write"><div class="hear"></div><div class="re"></div><div class="typebox"><button class="extra" data-do="talk-add" data-id="${k}" aria-label="Add or request a tik">${icon('plus')}</button><textarea id="say" data-in="say" rows="1" maxlength="1000" placeholder="Message" enterkeyhint="send" aria-label="Message ${esc(c.name)}">${esc(draft)}</textarea><button class="send" data-do="send" aria-label="Send" ${draft.trim() ? '' : 'disabled'}>${icon('up')}</button></div></footer>` };
}
function fillChat(el, c, first) { // only what's changed, so whatever's being typed is left alone
  const box = $('.lines', el), list = said(c), t = c.trip, n = (!t && friend(c.key)?.book.net) || 0, was = el.had;
  const head = `<b>${esc(c.name)}${hushed(c) ? icon('hush') : ''}</b><span class="${tone(n)}">${t ? esc(and(t.members.filter(m => !isMe(m)).map(m => first1(m)))) : n > 0 ? `Owes you ${C.money(n)}` : n < 0 ? `You owe ${C.money(-n)}` : 'All square'}</span>`;
  if (el.head !== head) $('.with', el).innerHTML = el.head = head;
  const waits = requestBars(c.tabs), hear = hearHtml(c);
  if (el.waits !== waits || el.hear !== hear) {
    const low = el.low !== false;
    $('.rqs', el).innerHTML = el.waits = waits;
    $('.hear', el).innerHTML = el.hear = hear;
    if (low) box.scrollTop = box.scrollHeight; // those two take some of the room, so stay at the end
  }
  if (first) {
    el.from = unread(c)[0]?.id;
    box.addEventListener('scroll', () => { el.low = box.scrollHeight - box.scrollTop - box.clientHeight < 70; if (el.low) $('.down', el).classList.remove('on'); }, { passive: true });
    grow($('#say', el));
  }
  const html = linesHtml(c, list, el.from);
  if (html !== el.lines) {
    const fresh = list.filter(m => !was?.has(m.id)), low = first || el.low !== false, mine = fresh.some(m => m.by === S.db.me.id);
    box.innerHTML = el.lines = html;
    el.had = new Set(list.map(m => m.id));
    if (!first && !calm.matches) for (const m of fresh) $(`[data-m="${m.id}"]`, box)?.classList.add('pop');
    if (low || mine) { box.scrollTop = box.scrollHeight; el.low = true; } else if (fresh.length) $('.down', el).classList.add('on');
    const at = first && $('.when.new', box);
    if (at && box.scrollHeight - at.offsetTop > box.clientHeight) { box.scrollTop = at.offsetTop - 12; el.low = false; } // start where they left off
  }
  const e = about?.key === c.key && S.db.entries[about.id], re = e && !e.gone ? `${catIcon(e.cat)}<p>About <b>${esc(titleOf(e))}</b></p><button data-do="about-off" aria-label="Take it off">${icon('close')}</button>` : '';
  if (el.re !== re) $('.re', el).innerHTML = el.re = re;
  const say = $('#say', el), back = S.db.drafts[c.tabs[0]];
  if (back && !say.value) { say.value = back; IN.say(say); } // words that couldn't be sent
  // Only other people's messages count, because this phone's clock could be ahead of everyone else's.
  for (const tab of c.tabs) Store.seen(tab, Math.max(0, ...list.filter(m => m.tab === tab && m.by !== S.db.me.id).map(m => m.at)));
}
const first1 = m => first(nameOf(m));
// What's stopping this phone from saying when there's a message, if anything is.
function deaf() {
  if (!SHARED || !S.db.me.joined) return '';
  if (Store.canNotify()) return Notification.permission === 'denied' ? 'denied' : S.bell === false || S.bell === null && Notification.permission === 'default' ? 'off' : '';
  return !installed() && BROWSER && !ANDROID ? 'home' : ''; // iPhones only allow it from the Home Screen
}
function hearHtml(c) { // offered where it matters, then left alone for two weeks after a "not now"
  const why = deaf(), { quiet, bell } = S.db.flags;
  if (!why || why === 'off' && bell === false || hushed(c) || quiet > Date.now() - 14 * 864e5) return ''; // false: switched off here on purpose
  return `<div class="duty-bar tip"><button data-do="bell-fix">${icon('bell')}<span><b>Get told when ${c.trip ? 'there\u2019s a new message' : `${esc(first(c.name))} messages you`}</b><span>${why === 'off' ? 'Turn on notifications' : why === 'denied' ? 'They\u2019re switched off for TIKIT' : 'Put TIKIT on your Home Screen first'}</span></span></button><button class="fix" data-do="bell-later" aria-label="Not now">${icon('close')}</button></div>`;
}
const bellHelp = () => sheet({ label: 'Turn on notifications', cls: 'small', html: `${top('Turn on notifications')}<div class="scroll"><p class="hint">They\u2019re switched off for TIKIT on this ${BROWSER ? ANDROID ? 'phone' : 'iPhone' : 'computer'}, and only you can switch them back on.</p><ol class="steps">${(!BROWSER ? ['Click the symbol at the start of the address bar.', 'Allow <b>Notifications</b>, then come back here.']
  : ANDROID ? ['Press and hold the TIKIT icon, then tap <b>App info</b>.', 'Tap <b>Notifications</b>, and turn them on.', 'Come back here. They\u2019ll be on.'] : ['Open your iPhone\u2019s <b>Settings</b>, and tap <b>Notifications</b>.', 'Find <b>TIKIT</b>, and turn on <b>Allow Notifications</b>.', 'Come back here. They\u2019ll be on.']).map(x => `<li>${x}</li>`).join('')}</ol></div>` });
const LINK = /\bhttps?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]}]/g;
function linked(text) {
  let out = '', at = 0;
  for (const m of text.matchAll(LINK)) { out += `${esc(text.slice(at, m.index))}<a href="${esc(m[0])}" target="_blank" rel="noopener noreferrer">${esc(m[0])}</a>`; at = m.index + m[0].length; }
  return out + esc(text.slice(at));
}
const letters = s => window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(s)].length : [...s].length;
const allEmoji = s => s.length < 40 && /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f\u20e3])+$/u.test(s = s.replace(/\s/g, '')) && letters(s) < 4;
function linesHtml(c, list, from) {
  const me = S.db.me.id, wait = unsent(), out = c.trip ? missing(c.trip) : [];
  const apart = (a, b) => !a || C.dayOf(a.at) !== C.dayOf(b.at) || b.at - a.at > 36e5, run = (a, b) => a && b && a.by === b.by && !apart(a, b) && b.at - a.at < 3e5;
  const note = out.length ? `<p class="when">${esc(and(out.map(first1)))} ${out.length > 1 ? 'aren\u2019t' : 'isn\u2019t'} on TIKIT yet, so they can\u2019t see this</p>` : '';
  if (!list.length) return `<div class="empty">${icon('chat')}<b>Say hello</b><span>${c.trip ? `Everyone on ${esc(c.name)} can see what you write here.` : `Only you and ${esc(c.name)} can see this.`} To ask about a tik, tap it, then \u201cAsk about this\u201d.</span></div>${note}`;
  return note + list.map((m, i) => {
    const p = list[i - 1], n = list[i + 1], mine = m.by === me, e = m.about && S.db.entries[m.about], solo = !e && !m.gone && allEmoji(m.body);
    return `${apart(p, m) ? `<p class="when">${C.dayText(C.dayOf(m.at))}, ${clock(m.at)}</p>` : ''}${m.id === from && i ? '<p class="when new"><span>New</span></p>' : ''}<div class="bub${mine ? ' mine' : ''}${run(p, m) ? '' : ' opens'}${run(m, n) ? '' : ' ends'}${solo ? ' solo' : ''}${m.gone ? ' gone' : ''}${wait.has(m.id) ? ' wait' : ''}" data-m="${m.id}">${c.trip && !mine && !run(p, m) ? `<small>${esc(author(m))}</small>` : ''}${c.trip && !mine && !run(m, n) ? dot(m.by) : ''}
      <div class="b" ${m.gone ? '' : `role="button" tabindex="0" data-do="said" data-id="${m.id}"`}>${e ? `<button class="about" data-do="entry" data-id="${e.id}">${e.kind === 'pay' ? icon('tick') : catIcon(e.cat)}<span>${e.gone ? '<s>' : ''}${esc(e.kind === 'pay' ? paidLine(e) : titleOf(e))}, ${C.money(e.cents)}${e.gone ? '</s>' : ''}</span></button>` : ''}${m.gone ? 'Message deleted' : `<span>${linked(m.body)}</span>`}</div></div>`;
  }).join('') + (wait.size && !S.live && list.some(m => wait.has(m.id)) ? `<p class="when">${icon('offline')}Sends when there\u2019s signal</p>` : '');
}
function grow(el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 136) + 'px'; }

// ---------- simple settle ----------
// You owe Sam and Sam owes Max, so you pay Max, and that clears both. It takes a yes from all three. What somebody else
// owes is never shown until they've said yes, so if you're the one paying, you're asking without knowing.
const pals = (a, b) => (S.db.pals || []).some(p => p.includes(a) && p.includes(b)); // two friends of yours who have a tab with each other
const ready3 = () => friends().filter(f => f.tabs.length && Store.personFor(f.key)?.uid);
const one = k => isMe(k) ? 'you' : first(nameOf(k)), One = k => cap(one(k));
const openSimple = z => (S.db.simples || []).find(x => !x.how && !x.undo && x.payer === z.payer && x.mid === z.mid && x.payee === z.payee);
function trios(k) { // everyone it could work with, starting from one friend's tab. The ones that are sure to work come first
  const me = S.db.me.id, all = ready3(), f = all.find(x => x.key === k), net = f?.book.net;
  if (!net) return [];
  const near = all.filter(x => x !== f && pals(x.key, k));
  return net > 0 ? near.filter(x => x.book.net < 0).map(x => ({ payer: k, mid: me, payee: x.key }))
    : [...near.filter(x => x.book.net > 0).map(x => ({ payer: x.key, mid: me, payee: k })), ...near.filter(x => x.book.net <= 0).map(x => ({ payer: me, mid: k, payee: x.key }))];
}
function chance() { // you're in the middle, and it would clear most of what's on both tabs
  const me = S.db.me.id, all = ready3(), skip = S.db.flags.skips || {};
  return all.filter(x => x.book.net > 0).flatMap(a => all.filter(b => b.book.net < 0 && pals(a.key, b.key)).map(b => ({ payer: a.key, mid: me, payee: b.key, cents: Math.min(a.book.net, -b.book.net), top: Math.max(a.book.net, -b.book.net) })))
    .filter(z => z.cents >= 500 && z.cents * 2 >= z.top && !openSimple(z) && !(skip[z.payer + z.payee] > Date.now() - 14 * 864e5)).sort((a, b) => b.cents - a.cents)[0];
}
// One of them in words, from where you are in it.
function inWords(z) {
  const me = S.db.me.id, { payer, mid, payee, undo } = z, netOf = k => friend(k)?.book.net || 0;
  const c = z.cents ?? (me === mid ? Math.max(0, Math.min(netOf(payer), -netOf(payee))) : null), known = c !== null;
  const a = me === payer ? -netOf(mid) : me === mid ? netOf(payer) : c, b = me === mid ? -netOf(payee) : me === payee ? netOf(mid) : c; // what's owed on each of the two tabs
  const all = known && a === c && b === c, owes = (x, y, n) => `${One(x)} ${isMe(x) ? 'owe' : 'owes'} ${one(y)}${n ? ' ' + C.money(n) : ''}`, pay = isMe(payer) ? 'you pay' : `${One(payer)} pays`;
  const mine = !known ? [] : me === payer ? [[mid, c], [payee, -c]] : me === mid ? [[payer, -c], [payee, c]] : [[mid, -c], [payer, c]];
  const says = undo ? [] : known ? [owes(payer, mid, a), owes(mid, payee, b), `So ${pay} ${one(payee)}${all ? '' : ' ' + C.money(c)}, and that ${all ? 'clears' : 'comes off'} both`]
    : [owes(payer, mid, a), `If ${One(mid)} owes ${one(payee)} too`, `then ${pay} ${one(payee)}, and that clears both`];
  return {
    c, says, sums: known ? [C.money(a), C.money(b), C.money(c)] : [C.money(a), '?', ''], rest: known ? [a - c, b - c].map(x => x > 0 ? C.money(x) : '') : [],
    can: undo ? 'Undo this simple settle?' : `Can ${one(payer)} pay ${one(payee)} instead of ${one(mid)}?`,
    changes: mine.map(([k, d]) => [k, netOf(k), netOf(k) + (undo ? -d : d)]),
    left: z.yes ? [payer, mid, payee].filter(k => !z.yes.includes(k)) : []
  };
}
const stand = c => `<span class="${tone(c)}">${c > 0 ? `Owes you ${C.money(c)}` : c < 0 ? `You owe ${C.money(-c)}` : 'Square'}</span>`;
const after = list => list.length ? `<h3>What changes for you</h3><div class="after">${list.map(([k, a, b]) => `<p>${dot(k)}<b>${esc(nameOf(k))}</b><span>${stand(a)}${icon('next')}${a * b > 0 ? `<span class="${tone(b)}">${C.money(Math.abs(b))}</span>` : stand(b)}</span></p>`).join('')}</div>` : '';
let Z = null; // the one being asked for
function simpleHtml(z) {
  const w = inWords(z), me = S.db.me.id, { payer, mid, payee } = z, slot = z.undo ? '' : '<div class="slot"></div>';
  const page = (title, body, foot) => `${top('Simple settle', z.id ? 'Close' : 'Cancel', `<button class="glass tiny" data-do="help" data-id="simple" aria-label="How it works">${icon('help')}</button>`)}<div class="scroll"><h2 class="ask">${title}</h2>${body}</div><footer>${foot}</footer>`;
  if (!z.id) { // asking
    const them = me === mid ? `${esc(One(payer))} and ${esc(One(payee))}` : esc(One(mid));
    return page(me === mid ? `${esc(One(payer))} pays ${esc(One(payee))} for you` : `Pay ${esc(One(payee))} instead of ${esc(One(mid))}`,
      `${slot}${after(w.changes)}<p class="hint">${me === mid ? 'Nothing changes unless all three of you say yes.' : `What ${esc(One(mid))} owes is private, so ${esc(One(mid))} gets asked first, then ${esc(One(payee))}. Nothing changes unless you all say yes, and you never owe more than you do now.`}</p>`,
      `<button class="big" data-do="simple-ask">Ask ${them}</button>`);
  }
  const mine = z.yes.includes(me), by = isMe(z.by) ? 'You' : esc(One(z.by));
  if (!mine && !w.c && !z.undo) return page(`${by} asked for a simple settle`, `<p class="hint">It only works if you owe ${esc(One(payee))} something. Your tab with ${esc(One(payee))} says you don\u2019t, so there\u2019s nothing to pass on.</p>`, `<button class="big" data-do="simple-no" data-id="${z.id}">Tell ${esc(One(payer))} no</button>`);
  if (!mine) return page(esc(w.can), `${slot}${z.undo ? `<p class="hint">${by} wants to put it back how it was.</p>` : ''}${after(w.changes)}<p class="hint">${me === mid && z.by === payer && !z.undo ? `If you say yes, ${esc(One(payer))} sees that you owe ${esc(One(payee))} ${C.money(w.c)}. ` : ''}${w.left.length > 1 ? `${esc(One(w.left.find(k => k !== me)))} has to say yes too.` : 'Everyone else has said yes.'}</p>`,
    `<div class="ways"><button class="way" data-do="simple-no" data-id="${z.id}">No thanks</button><button class="way hint" data-do="simple-yes" data-id="${z.id}" data-c="${w.c}">Yes, do it</button></div>`);
  return page(`Waiting for ${esc(and((me === payer && z.cents === null ? [mid] : w.left).map(One)))}`, `${slot}${after(w.changes)}<p class="hint">${z.undo ? 'It goes back how it was' : 'It happens'} once ${esc(and(w.left.map(One)))} ${w.left.length > 1 ? 'have both said yes' : 'says yes'}. Until then, nothing changes.</p>`,
    `<button class="soft" data-do="simple-no" data-id="${z.id}">${z.by === me ? 'Take it back' : 'Change my mind'}</button>`);
}
function simpleDone(z) { // everyone said yes
  const me = S.db.me.id, c = C.money(z.cents || Object.values(S.db.entries).find(e => e.simple?.id === z.id)?.cents || 0), then = me === z.payer ? friend(z.payee) : null;
  const say = z.undo ? 'It\u2019s been undone, so your tabs are back how they were.' : me === z.payer ? `You owe ${esc(One(z.payee))} that ${c} now, instead of ${esc(One(z.mid))}.` : me === z.mid ? `${esc(One(z.payer))} is paying ${esc(One(z.payee))} the ${c}, so it\u2019s off both your tabs.` : `${esc(One(z.payer))} owes you that ${c} now, instead of ${esc(One(z.mid))}.`;
  return `${top('')}<div class="scroll meet"><div class="yay">${icon('tick')}</div><h2>Everyone said yes</h2><p class="hint">${say}</p></div><footer>${then && then.book.net < 0 && !z.undo ? `<button class="big" data-do="pay" data-id="${then.key}">Pay ${esc(One(z.payee))}</button><button class="soft" data-do="close">Later</button>` : '<button class="big" data-do="close">Done</button>'}</footer>`;
}
const wentThrough = z => z.undo ? !Object.values(S.db.entries).some(e => e.simple?.id === z.undo && !e.gone) : Object.values(S.db.entries).some(e => e.simple?.id === z.id && !e.gone);
function simpleSheet(z) {
  let stop = null, was = '', last = z;
  const s = sheet({ label: 'Simple settle', cls: 'simple', html: '', closed: () => { stop?.(); watch = null; Z = null; } });
  if (!z.id) Z = z;
  watch = () => {
    const now = z.id ? S.db.simples.find(x => x.id === z.id && !x.how) : z;
    if (now) last = now;
    if (!now && !wentThrough(last)) { s.close(); return toast('That simple settle is off, so nothing changed'); }
    const html = now ? simpleHtml(now) : simpleDone(last);
    if (html === was) return;
    if (!now) DO['simple-seen']({ id: z.id }); // so the first screen doesn't say it again
    stop?.(); stop = null;
    s.set(was = html);
    const slot = $('.slot', s.el), w = now && inWords(now), who = [last.payer, last.mid, last.payee];
    if (slot) guide().then(g => { if (g && slot.isConnected) stop = g.relay(slot, { icon, calm: calm.matches, faces: who.map(dot), names: who.map(k => esc(One(k))), sums: w.sums, rest: w.rest, says: w.says.map(esc), yes: now.yes ? who.map(k => now.yes.includes(k)) : null }); });
  };
  watch();
}
let due = null; // the simple settle or request that a notification was about, which might not have arrived yet
function openDue() {
  if (!due || open.length) return;
  const z = S.db.simples?.find(x => x.id === due && !x.how), q = requests().find(x => x.id === due && !x.how);
  if (!z && !q) return;
  due = null;
  if (z) simpleSheet(z); else requestSheet(q.id);
}
// What's going on with them, for the first screen and for one friend's tab.
function simpleBars(k) {
  const me = S.db.me.id, gone = S.db.flags.saw || [], list = (S.db.simples || []).filter(z => !gone.includes(z.id) && (!k || [z.payer, z.mid, z.payee].includes(k)));
  const told = (z, a, b, who) => { const say = `${icon(z.how === 'done' ? 'tick' : 'swap')}<span><b>${a}</b><span>${b}</span></span>`; return `<div class="duty-bar tip">${who && who !== k ? `<button data-do="go" data-to="friend-${who}">${say}</button>` : say}<button class="fix" data-do="simple-seen" data-id="${z.id}" aria-label="Got it">${icon('close')}</button></div>`; };
  return list.sort((a, b) => a.yes.includes(me) - b.yes.includes(me)).map(z => {
    if (z.how === 'done') {
      const who = me === z.payer ? z.payee : me === z.payee ? z.payer : null, c = C.money(z.cents);
      return told(z, z.undo ? 'The simple settle is undone' : 'Everyone said yes', z.undo ? 'Your tabs are back how they were' : me === z.payer ? `You owe ${esc(one(z.payee))} that ${c} now, instead of ${esc(one(z.mid))}` : me === z.mid ? `${esc(One(z.payer))} is paying ${esc(one(z.payee))}, so ${c} is off both your tabs` : `${esc(One(z.payer))} owes you that ${c} now, instead of ${esc(one(z.mid))}`, !z.undo && who);
    }
    if (z.how) return z.how === 'no' ? told(z, `${esc(One(z.no))} said no`, `To ${z.undo ? 'undoing the' : 'the'} simple settle. Nothing changed`) : told(z, 'The simple settle didn\u2019t happen', 'Something on the tabs changed first');
    const w = inWords(z), mine = z.yes.includes(me);
    return `<button class="duty-bar" data-do="simple-open" data-id="${z.id}">${icon('swap')}<span><b>${mine ? `Simple settle with ${esc(and([z.payer, z.mid, z.payee].filter(x => !isMe(x)).map(One)))}` : esc(w.can)}</b><span>${mine ? `Waiting for ${esc(and((me === z.payer && z.cents === null ? [z.mid] : w.left).map(One)))}` : `${esc(One(z.by))} is asking`}</span></span>${icon('next')}</button>`;
  }).join('');
}
function chanceBar() {
  const z = chance();
  return z ? `<div class="duty-bar tip"><button data-do="simple-new" data-payer="${z.payer}" data-mid="${z.mid}" data-payee="${z.payee}">${icon('swap')}<span><b>${esc(One(z.payer))} could pay ${esc(One(z.payee))} for you</b><span>It takes ${C.money(z.cents)} off both your tabs</span></span></button><button class="fix" data-do="simple-skip" data-id="${z.payer + z.payee}" aria-label="Not now">${icon('close')}</button></div>` : '';
}

// ---------- people, invites, settings ----------
const sameName = (a, b) => a.trim().split(/\s+/)[0].toLowerCase() === b.trim().split(/\s+/)[0].toLowerCase();
// People you already share something with, who aren't in this tab.
const known = t => {
  const on = new Set(Object.values(S.db.tabs).filter(x => !x.gone).flatMap(x => x.members.map(keyOf)));
  return [...new Map(Object.values(S.db.people).filter(p => p.uid && !isMe(p.id) && !blocked(p.uid) && on.has(p.uid) && !t.members.some(m => keyOf(m) === p.uid)).map(p => [p.uid, p])).values()];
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

const isBlocked = name => `You\u2019ve blocked ${name}. Unblock them in Settings first`;
// "@sam" finds an account, a pasted invite opens it, and anything else is just a name.
async function lookUp(text) {
  if (!text.startsWith('@')) return { name: text };
  if (!SHARED) { toast('Usernames switch on once TIKIT is online'); return null; }
  try {
    const r = await Store.find(text.slice(1).trim());
    if (!r) toast(`Nobody\u2019s called ${text}`);
    else if (r.self) toast('That\u2019s you');
    else if (blocked(r.id)) toast(isBlocked(r.name));
    else return { name: r.name, uid: r.id, known: r.known };
  } catch { toast('Usernames need signal'); }
  return null;
}
const askThem = (person, who) => who.uid && act(who.known ? { t: 'link', person, uid: who.uid } : { t: 'ask', person, uid: who.uid });
const opened = text => { // what a scanned code or pasted link leads to
  const own = ownLink((String(text).split('#')[1] || '').split(/\s/)[0]), m = String(text).match(/#(add|join)-([0-9a-f]{20})\b/);
  if (!own && !m) return false;
  closeAll();
  if (own) S.db.me.joined ? claim(own) : Store.carryOn(...own).then(() => entered());
  else if (m[1] === 'join') joining(m[2]);
  else S.db.me.joined ? meeting(m[2]) : adding(m[2]);
  return true;
};
async function meeting(code) {
  const before = new Set(Object.keys(S.db.tabs));
  try {
    const r = await Store.meet(code, true);
    if (!r.ok) return toast(r.blocked ? isBlocked(r.name) : r.self ? 'That\u2019s your own code' : 'That code doesn\u2019t work any more. Ask them to open theirs again');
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
  full(`${logo}<h1>Start a tab with ${esc(r.name)}</h1><p class="lead">See who owes what, from both sides.</p><label class="field"><span>Pick a name</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="go" placeholder="What friends call you"></label><button class="big" data-do="add-go">Start the tab</button>${already()}<button class="link again" data-do="tour">What\u2019s TIKIT?</button>`, '', '');
}
const already = () => '<button class="soft" data-do="log-in">I have an account</button>';
const menu = (title, rows, sub = '') => sheet({ label: title, cls: 'small', html: `${top(title)}${sub ? `<p class="hint mid-text">${sub}</p>` : ''}<div class="scroll menu">${rows.filter(Boolean).map(([i, text, a, data = {}, sub]) => `<button class="row plain" data-do="${a}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${icon(i)}<span class="txt"><b>${esc(text)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></button>`).join('')}</div>` });
const ask = (title, label, value, button, a, data = {}, note = '') => {
  const s = sheet({ label: title, cls: 'small', html: `${top(title)}<div class="scroll"><label class="field"><span>${label}</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${esc(value)}"></label>${note}<button class="big" data-do="${a}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${button}</button></div>` });
  setTimeout(() => $('#field')?.focus(), 60);
  return s;
};
const field = () => $('#field')?.value.trim().replace(/\s+/g, ' ') || '';

let T = null; // the trip being set up
function tripForm() {
  const known = friends().filter(f => !blocked(f.key)).map(f => f.id);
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
    <button class="row plain" data-do="help">${icon('help')}<span class="txt"><b>How TIKIT works</b><span>The walkthrough, and simple steps</span></span></button>
    <button class="row plain" data-do="my-code">${icon('code')}<span class="txt"><b>My code</b><span>People scan it to start a tab with you</span></span></button>
    ${SHARED ? `<button class="row plain" data-do="share-app">${icon('share')}<span class="txt"><b>Share TIKIT</b><span>Anyone can make their own account</span></span></button>` : ''}
    <label class="field"><span>Your bank number${me.bank ? '' : ' <em>Not added yet</em>'}</span><input id="mybank" data-in="mybank" maxlength="60" autocomplete="off" placeholder="So friends can pay you back" value="${esc(me.bank || '')}"></label>
    <p class="hint">Friends you share a tab with see this when they go to pay you.</p>
    ${SHARED ? `<h3>Notifications</h3>${Store.canNotify() ? `<label class="check"><input type="checkbox" id="bell" data-in="bell" ${window.Notification?.permission === 'granted' && S.db.flags.bell && S.bell !== false ? 'checked' : ''}><i class="box">${icon('tick')}</i><span><b>Tell me what\u2019s new</b><span>Messages, requests, new tiks, disputes, interest, payments and reminders</span></span></label>` : `<p class="hint">${installed() ? 'This iPhone needs a newer version of iOS before it can do this.' : 'iPhones only allow these once TIKIT is on your Home Screen.'}</p>`}
      <p class="hint">If you owe someone for a week you get one reminder, then one a day for a week, then two a day.</p>` : ''}
    ${SHARED && me.toured !== undefined ? `<h3>Leaderboard</h3>${me.hidden ? `<p class="hint">${esc(me.keeper || 'An admin')} took you off the public one.</p>` : boardSwitch()}` : ''}
    ${SHARED && !installed() && BROWSER ? `<button class="row plain" data-do="home-screen">${icon('share')}<span class="txt"><b>Put TIKIT on your Home Screen</b></span></button>` : ''}
    <h3>Your categories</h3><div class="chips wrap">${S.db.cats.map(n => `<button class="chip" data-do="cat-del" data-id="${esc(n)}" aria-label="Remove ${esc(n)}">${icon('close')}<span>${esc(n)}</span></button>`).join('')}<button class="chip" data-do="new-cat">${icon('plus')}<span>New</span></button></div>
    <h3>Move your tabs</h3><button class="row plain" data-do="copy-out">${icon('copy')}<span class="txt"><b>Copy all my tabs</b><span>To paste into another copy of TIKIT</span></span></button>
    <div class="adder"><input id="paste" autocomplete="off" placeholder="Paste copied tabs here" aria-label="Paste copied tabs here"><button class="pill" data-do="copy-in">Bring in</button></div>
    ${SHARED ? `<h3>Your account</h3>${me.admin ? `<button class="row plain" data-do="go" data-to="people">${icon('people')}<span class="txt"><b>Accounts</b><span>Let people in, delete empty ones</span></span></button>` : ''}<button class="row plain" data-do="log-in-else">${icon('phone')}<span class="txt"><b>Log in elsewhere</b><span>${installed() ? 'On another phone, or in Safari' : 'On another phone, or your Home Screen'}</span></span></button>
    ${S.db.blocked?.length ? `<button class="row plain" data-do="blocked">${icon('block')}<span class="txt"><b>Blocked people</b><span>${S.db.blocked.length === 1 ? '1 person' : S.db.blocked.length + ' people'}</span></span></button>` : ''}
    <button class="row plain" data-do="log-out">${icon('exit')}<span class="txt"><b>Log out</b><span>You\u2019re @${esc(me.handle)} here</span></span></button>` : ''}
    ${PREVIEW ? '<p class="hint">This is the try-out, so everything stays on this phone. Usernames, invites, bumping and notifications switch on once TIKIT is online.</p>' : ''}</div>`;
}

// ---------- first open, and logging in ----------
function full(html, name = '', help) { // help: what the ? in the corner opens at
  closeAll();
  Store.look();
  stage.innerHTML = `<div class="screen gate" data-gate="${name}">${html}${help === undefined ? '' : `<button class="glass corner" data-do="help" data-id="${help}" aria-label="Help">${icon('help')}</button>`}</div>`;
  cur = stage.firstElementChild;
  settle(cur);
}
const logo = '<div class="logo"><div class="tee" data-tilt="7"><div class="beam hasl hasr"><i></i><i></i></div></div><i class="post"></i></div>';
const gated = name => cur?.classList.contains('gate') && cur.dataset.gate === name;
const face = a => `<i class="dot" style="--h:${hue(a.id)}">${esc(initials(a.name || '?'))}</i>`;
function welcome() {
  const were = Store.away.filter(a => !a.off);
  if (were.length) return full(`${logo}<h1>Who\u2019s this?</h1><p class="lead">Tap your name to get back in.</p>
    <div class="who">${were.map(a => `<div><button class="duty-bar" data-do="back-in" data-id="${a.id}">${face(a)}<span><b>${esc(a.name)}</b><span>@${esc(a.handle)}</span></span>${icon('next')}</button><button class="fix" data-do="take-off" data-id="${a.id}" aria-label="Take ${esc(a.name)} off this phone">${icon('close')}</button></div>`).join('')}</div>
    <button class="big" data-do="log-in">Use another account</button><button class="soft" data-do="new-account">I\u2019m new here</button>`, '', 'back');
  full(`${logo}<h1>TIKIT</h1><p class="lead">Keep a tab with every friend.</p>
    <button class="big" data-do="new-account">I\u2019m new here</button><button class="soft" data-do="log-in">I have an account</button><button class="link again" data-do="tour">See how it works</button>`, '', '');
}
const goBack = '<button class="link again" data-do="reload">Back</button>';
function signUp() {
  const suggest = handleFrom(S.db.me.name);
  full(`<h1>Make your account</h1><p class="lead">There\u2019s no password to remember.</p>
    <label class="field"><span>Your name</span><input id="field" data-in="newname" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="next" placeholder="What friends call you" value="${esc(S.db.me.name)}"></label>
    <label class="field"><span id="newsay">Username, so friends can invite you</span><span class="at"><em>@</em><input id="newhandle" data-in="newhandle" maxlength="20" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${suggest}"></span></label>
    <button class="big" data-do="start">Create account</button>${goBack}`, '', '');
}
// "José B" suggests @joseb.
const handleFrom = n => { const h = n.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 14); return h && h.length < 3 ? h + 'tik' : h; };
// Logging in is a username, then a number that someone who can vouch for them taps on another phone.
function logIn(typed = '', say = '') {
  const link = linkIn(where()) && !installed() && J?.free?.length;
  full(`<h1>Log in</h1><p class="lead">There\u2019s no password. You\u2019ll get a number, and someone taps it to show it\u2019s you.</p>
    <label class="field"><span id="loginsay">${esc(say || 'Your username')}</span><span class="at"><em>@</em><input id="loginbox" data-in="loginbox" maxlength="21" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" value="${esc(typed)}"></span></label>
    <button class="big" data-do="log-in-go">Log in</button><button class="link again" data-do="have-code">I have a code or a private link</button>${goBack}
    ${link ? `<div class="aside"><p><b>Is TIKIT on your Home Screen already?</b><span>Copy this link, open TIKIT from there, and paste it into New tab.</span></p><button class="pill" data-do="copy" data-text="${esc(location.href)}" data-say="Copied. Open TIKIT and paste it into New tab">Copy</button></div>` : ''}`, 'login', 'back');
}
async function askIn(who) { await Store.knock({ ...who, to: linkIn(where()) ? where() : 'home' }); return atDoor(); } // an invite they opened is still there after
async function atDoor() { // shows the number, and waits for someone to tap it
  const { code, handle, to } = S.db.flags.knock;
  let shown = 0, page = null;
  full(`${logo}<p class="lead">One moment</p>`, 'door');
  page = cur;
  for (let i = 0; cur === page; i++) {
    let r = null;
    if (document.visibilityState === 'visible') try { r = await Store.atDoor(); } catch (e) { if (!i) return e.said ? logIn(handle, e.message) : noSignal('Logging in'); }
    if (cur !== page) return;
    if (r?.in) return entered(code ? 'join-' + code : to);
    if (r?.no) return full(`${logo}<h1>You weren\u2019t let in</h1><p class="lead">Either someone said it wasn\u2019t you, or you tried again from somewhere else.</p><button class="big" data-do="${code ? 'reload' : 'log-in'}" data-typed="${esc(handle || '')}">Try again</button><button class="link again" data-do="to-home">Open TIKIT</button>`);
    if (r && !r.ok && !code) return logIn(handle, `Nobody\u2019s called @${handle}. Check the spelling`);
    if (r && (r.open || !r.ok)) return joining(code, { only: r.open && r.host });
    if (r && r.num !== shown) {
      shown = r.num;
      const one = esc(first(r.name)), help = r.host || r.keeper;
      full(`<p class="lead">${one}, your number is</p><h1 class="number">${r.num}</h1>
        <ol class="steps"><li>Open TIKIT anywhere you\u2019re still logged in${help ? `, or ask <b>${esc(help)}</b> to open it` : ''}.</li><li>Tap <b>${one} is logging in</b> at the top.</li><li>Tap <b>${r.num}</b>. Then this opens by itself.</li></ol>
        ${help ? `<button class="big" data-do="nudge" data-id="${esc(help)}" data-name="${one}" data-num="${r.num}">${icon('share')}Tell ${esc(first(help))}</button>`
          : `<p class="hint">Not logged in anywhere? ${r.admin ? 'You\u2019re an admin, so nobody else can let you in. Paste your private link, or a code from Supabase.' : 'Open the link to a tab you share with a friend, and they can do it for you.'}</p>`}
        <button class="link again" data-do="have-code">I have a code or a private link</button><button class="link again" data-do="stop-knock">Cancel</button>`, 'door', 'back');
      page = cur;
    }
    await nap(i < 60 ? 2500 : 8000);
  }
}
const nap = ms => new Promise(f => { // or until they come back from telling someone the number
  const up = () => { clearTimeout(t); document.removeEventListener('visibilitychange', up); f(); }, t = setTimeout(up, ms);
  document.addEventListener('visibilitychange', up);
});
const codeHtml = () => `${top('Log in')}<div class="scroll"><h3 id="codesay">Got a code?</h3><p class="hint">The page with the Home Screen steps shows one.</p>
    <div class="adder"><input id="codebox" class="codebox" maxlength="12" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="ABCD 2345" aria-label="Your code"><button class="pill" data-do="code-go">Log in</button></div>
    <h3 id="lostsay">Got your private link?</h3><p class="hint">Paste it here. A link to one of your tabs works too.</p>
    <div class="adder"><input id="lostbox" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="Paste the link" aria-label="Your link"><button class="pill" data-do="lost-go">Open</button></div></div>`;
const spaced = c => c.slice(0, 4) + ' ' + c.slice(4);
const numbers = k => `<div class="nums">${k.nums.map(n => `<button data-do="let-in" data-id="${k.id}" data-num="${n}">${n}</button>`).join('')}</div>`;
function elseHtml() {
  const k = (S.db.knocks || []).find(x => x.self && x.nums);
  return `${top('Log in elsewhere')}<div class="scroll"><ol class="steps"><li>Open TIKIT there. It\u2019s at <b class="pick">${esc((location.host + location.pathname).replace(/\/$/, ''))}</b></li><li>Tap <b>I have an account</b> and type <b>${esc(S.db.me.handle)}</b>.</li><li>It shows a number. Tap the same one here.</li></ol>
    ${k ? numbers(k) : '<p class="waits">The numbers show up here</p>'}
    <h3>In case you lose this phone</h3><p class="hint">Your private link logs you in on any phone, any time. Save it in your Notes, and don\u2019t send it to anyone.</p>
    <button class="soft" data-do="copy" data-text="${esc(site() + '#' + myLink())}" data-say="Copied. Now save it in your Notes">${icon('copy')}Copy my private link</button></div>`;
}

// ---------- where TIKIT is open ----------
const UA = navigator.userAgent;
const installed = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
// Browsers inside other apps. The first few are known to forget you as soon as you close them.
const APP = ([[/FBAN\/Mess|MessengerLite|FB_IAB\/(MESSENGER|Orca)/i, 'Messenger'], [/FBAN|FBAV|FB_IAB/, 'Facebook'], [/Instagram/, 'Instagram'], [/Snapchat/, 'Snapchat'], [/musical_ly|Bytedance|TikTok/i, 'TikTok'],
  [/GSA\//, 'Google'], [/LinkedIn/, 'LinkedIn'], [/Pinterest/, 'Pinterest'], [/Twitter/, 'X'], [/\bLine\//, 'LINE']].find(([r]) => r.test(UA)) || [])[1] || '';
const FORGETS = ['Messenger', 'Facebook', 'Instagram', 'Snapchat', 'TikTok'].includes(APP);
const ANDROID = /Android/.test(UA), OUT = ANDROID ? 'your browser' : 'Safari';
const BROWSER = !ANDROID && !/iPhone|iPad|iPod/.test(UA) && !(/Macintosh/.test(UA) && navigator.maxTouchPoints > 1) ? ''
  : APP || ANDROID && /; wv\)/.test(UA) ? 'inside' : ANDROID ? 'android'
  : /CriOS|FxiOS|EdgiOS|OPT\/|OPiOS|DuckDuckGo|Vivaldi/.test(UA) ? 'other' : /Safari\//.test(UA) ? 'safari' : 'inside';
const wayOut = hash => ANDROID ? `intent://${location.host}${location.pathname}${hash}#Intent;scheme=https;end` : 'x-safari-' + site() + hash;
const outHtml = hash => `<a class="big" href="${esc(wayOut(hash))}">Open in ${OUT}</a><p class="hint">Nothing happened? Tap ${icon('more')} in the corner, then <b>Open in ${ANDROID ? 'browser' : 'browser</b> or <b>Open in Safari'}</b>.</p>`;
function inside() { // nothing would be remembered here, so don't let anyone make an account or use up their invite
  full(`${logo}<h1>Open this in ${OUT}</h1><p class="lead">${APP ? `You\u2019re in the browser inside ${APP}. ${FORGETS ? 'It forgets you as soon as you close it.' : 'It might not remember you.'}` : 'This page is open inside another app, which might not remember you.'}</p>${outHtml(location.hash)}
    <button class="soft" data-do="copy" data-text="${esc(location.href)}" data-say="Copied. Now paste it into ${OUT}">${icon('copy')}Copy the link</button>${FORGETS ? '' : '<button class="link again" data-do="stay">Carry on here anyway</button>'}`);
}

// ---------- the Home Screen ----------
// An iPhone's icon opens the address the page was loaded at, and shares nothing with Safari. So the page gets loaded at
// your own link first, which logs the icon in as you. Some versions use the address showing now, so it stays there too.
const BORN = location.hash.slice(1);
const myLink = () => { const { id, key, name } = S.db.me; return `me-${id}.${key}.${encodeURIComponent(name)}`; };
function ownLink(r) { // [id, key, name]
  const m = r.match(/^me-([0-9a-f-]{36})\.([\w-]{20,})(?:\.(.*))?$/);
  if (!m) return null;
  let name = '';
  try { name = decodeURIComponent(m[3] || ''); } catch { } // a link that got cut short
  return [m[1], m[2], name];
}
const isMine = own => !!own && own[0] === S.db.me.id && S.db.me.joined;
const bornMine = () => { const own = ownLink(BORN); return isMine(own) && own[1] === S.db.me.key; };
const jot = { // a note to this page from itself, for after it reloads
  put(v) { try { sessionStorage.setItem('then', JSON.stringify(v)); return true; } catch { return false; } },
  take() { try { const v = JSON.parse(sessionStorage.getItem('then')); sessionStorage.removeItem('then'); return v; } catch { return null; } }
};
async function reloadAt(hash, then) {
  if (then) jot.put(then);
  await Store.saveNow();
  history.replaceState(history.state, '', '#' + hash);
  location.reload();
}
const guide = () => import('./guide.js').catch(() => null); // the walkthrough and the how-to, fetched when they're wanted
// Once for everyone: a look around, and a word about the leaderboard before anyone's on it.
let offered = false;
function offer() {
  const { me } = S.db;
  if (offered || me.toured !== false || !me.joined || open.length || D || !cur || cur.classList.contains('gate')) return;
  offered = true;
  let look = false;
  const s = sheet({ label: 'A quick look around', cls: 'small', html: `${top('')}<div class="scroll meet"><div class="peek">${tee(1, 2, '', '')}<i class="post"></i></div><h2>Want a quick look around?</h2><p class="hint">It takes about a minute. It\u2019s always there under ? at the top, with simple steps for everything else.</p>
      ${me.board === null ? boardSwitch() : ''}<button class="big" data-look="1">Show me around</button><button class="soft" data-do="close">Not now</button></div>`,
    closed() { const box = $('#boardin', s.el); act({ t: 'toured', ...(box ? { board: box.checked } : {}) }); if (look) { S.db.flags.news = Store.NEWS; DO.tour(); } } });
  const box = $('[data-in=board]', s.el);
  if (box) { box.checked = true; box.id = 'boardin'; box.removeAttribute('data-in'); } // saved when this closes
  s.el.addEventListener('click', e => { if (e.target.closest('[data-look]')) { look = true; s.close(); } });
  settle($('.peek', s.el));
}
const stepList = () => {
  const b = t => `<b>${t}</b>`, add = `Scroll down and tap ${b('Add to Home Screen')}.`, keep = `Leave ${b('Open as Web App')} on, and tap ${b('Add')}.`, open = 'Open TIKIT from your Home Screen. You\u2019ll already be logged in.';
  const list = ANDROID ? ['Tap the three dots beside the address bar.', `Tap ${b('Add to Home screen')}, then ${b('Install')}.`, open]
    : [BROWSER === 'other' ? `Tap ${icon('share')} ${b('Share')}. It\u2019s by the address bar, or in the menu.` : `Tap ${icon('more')} beside the address bar, then ${icon('share')} ${b('Share')}. If you can already see ${icon('share')}, just tap that.`, add, keep, open];
  return list;
};
const steps = () => `<ol class="steps">${stepList().map(x => `<li>${x}</li>`).join('')}</ol>`;
const springs = '<div class="springs"><i></i><p><img src="icon-180.png" alt=""><span>TIKIT</span></p><i></i></div>';
const notNow = to => `<button class="link again" data-do="skip-home" data-to="${esc(to)}">Not now</button>`;
async function homeStep(next = 'home') {
  if (installed() || !BROWSER) return arrive(next);
  if (BROWSER !== 'inside' && !bornMine()) return reloadAt(myLink(), { step: true, to: next });
  await freshen();
  const { me } = S.db;
  if (!me.joined) return;
  if (BROWSER === 'inside') {
    history.replaceState(history.state, '', '#' + myLink());
    return full(`${springs}<h1>Open TIKIT in ${OUT}</h1><p class="lead">${APP ? `${APP}\u2019s own browser` : 'The app you\u2019re in'} can forget you when you close it. ${OUT === 'Safari' ? OUT : 'Your browser'} won\u2019t, and you\u2019ll already be logged in.</p>${outHtml(location.hash)}${notNow(next)}`);
  }
  history.replaceState(history.state, '', '#' + myLink());
  full(`${springs}<h1>Put TIKIT on your Home Screen</h1><p class="lead">It opens like an app, keeps you logged in, and can tell you when a tab changes.</p>
    ${steps()}<p class="hint">Don\u2019t send this page to anyone. It logs in as you.<span id="incase"></span></p>${notNow(next)}`, me.homed ? '' : 'home', 'home');
  if (!ANDROID) inCase();
}
async function inCase() { // a code to fall back on, in case the icon opens logged out
  const page = cur;
  for (;;) {
    const code = await Store.getCode().catch(() => null);
    if (cur !== page) return;
    if (code) $('#incase').innerHTML = ` If the new icon opens logged out, your code to log in is <b>${spaced(code)}</b>.`;
    await new Promise(r => setTimeout(r, code ? 6e5 : 15e3));
    if (cur !== page) return;
  }
}
function homeDone(next) { // the copy on the Home Screen has been opened
  history.replaceState(history.state, '', '#home');
  full(`${springs}<h1>You\u2019re all set</h1><p class="lead">TIKIT is on your Home Screen. Open it from there from now on.</p><button class="big" data-do="skip-home" data-to="${esc(next)}">Carry on here</button>`);
}
function bellStep(next = 'home') { // the first time it's opened from the Home Screen, which is the first time an iPhone allows this
  if (!Store.canNotify() || Notification.permission !== 'default') return arrive(next);
  full(`<div class="bell">${icon('bell')}</div><h1>Turn on notifications?</h1><p class="lead">TIKIT can tell you when someone messages you, requests a tik, or pays you back.</p><button class="big" data-do="bell-on" data-to="${esc(next)}">Turn on notifications</button>${notNow(next)}`);
}
// Straight after logging in, here or from another account. Starting the page again leaves nothing behind from before.
const entered = (to = 'home') => installed() || !BROWSER ? reloadAt(to) : homeStep(to);
const startOver = () => reloadAt('home');

// ---------- invite links ----------
let J = null;
const linkIn = to => to.match(/^(join|add)-(.+)$/);
function arrive(to) { // "to" can be a screen or somebody's link
  const m = linkIn(to);
  if (!m) return begin(to);
  if (m[1] === 'join') return joining(m[2]);
  begin('home');
  return meeting(m[2]);
}
// An icon made from someone's link opens that link every time, so remember which ones have been dealt with.
const dealt = code => S.db.flags.links?.includes(code) || Object.values(S.db.tabs).some(t => !t.gone && t.code === code);
function dealtWith(code) { S.db.flags.links = [...new Set([...S.db.flags.links || [], code])].slice(-20); Store.save(); }
const noSignal = what => full(`${logo}<h1>No signal</h1><p class="lead">${what} needs the internet to open.</p><button class="big" data-do="reload">Try again</button>${S.db.me.joined ? '<button class="link again" data-do="to-home">Open TIKIT</button>' : ''}`);
// only: a friend who could let them into this tab, but not vouch for the rest of the account. icon: it's the icon's own address, not a link they just opened.
async function joining(code, { only, icon } = {}) {
  const { me, tabs, flags } = S.db, have = me.joined && Object.values(tabs).find(t => !t.gone && t.code === code);
  if (have) { history.replaceState(history.state, '', '#home'); return begin('tab-' + have.id); }
  if (flags.knock?.code === code) return void atDoor(); // already asked, and waiting
  full(`${logo}<p class="lead">Opening your invite</p>`);
  try { J = { taken: [], ...await Store.peek(code), code, only, pick: null }; } catch (e) { if (e.said) { history.replaceState(history.state, '', '#home'); begin('home'); return toast(e.message); } return icon ? begin('home') : noSignal('Your invite'); }
  if (J.here) { history.replaceState(history.state, '', '#home'); await Store.sync(); return begin('tab-' + J.tab); }
  if (icon && !J.ok) { dealtWith(code); return begin('home'); } // that tab is long gone
  if (!J.ok || (J.kind === 'pair' && !J.free.length)) return usedHtml();
  J.pick = J.kind === 'pair' ? J.free[0].id : null;
  joinHtml();
}
function joinHtml() {
  const pair = J.kind === 'pair', known = S.db.me.joined;
  full(`${logo}<h1>${pair ? `Your tab with ${esc(J.host)}` : esc(J.name)}</h1><p class="lead">${J.only ? `${esc(J.only)} let you into this one. You have other tabs that ${esc(first(J.only))} isn\u2019t on, so those are still in your old account. Log in with your username to get back to it.` : pair ? 'See who owes what, and add your side.' : `${esc(J.host)} started this group tab.`}</p>
    ${pair ? '' : `<h3>Which one are you?</h3><div class="chips wrap" role="radiogroup">${J.free.map(p => `<button class="chip" role="radio" aria-checked="${J.pick === p.id}" data-do="i-am" data-id="${p.id}"><span>${esc(p.name)}</span></button>`).join('')}<button class="chip" role="radio" aria-checked="${J.pick === 'new'}" data-do="i-am" data-id="new"><span>Someone else</span></button></div>`}
    ${known ? '' : `<label class="field"><span>Pick a name</span><input id="field" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="go" value="${esc(J.typed ?? (pair ? J.free[0].name : J.free.find(p => p.id === J.pick)?.name || ''))}"></label>`}
    <button class="big" data-do="join" ${J.pick ? '' : 'disabled'}>${pair ? 'Open the tab' : 'Join the group'}</button>${known ? '' : already()}${!pair && J.taken.length ? '<button class="link again" data-do="was-in">I\u2019m already in this group</button>' : ''}${known ? '' : '<button class="link again" data-do="tour">What\u2019s TIKIT?</button>'}`, '', '');
}
// A link to a tab that's already shared. Usually it's one of the people on it, somewhere that doesn't know them.
function usedHtml() {
  const { me } = S.db, pair = J.kind === 'pair';
  if (!J.taken.length) return full(`${logo}<h1>This link doesn\u2019t work any more</h1><p class="lead">The tab it opened isn\u2019t there now. Ask your friend for a new link.</p><button class="big" data-do="not-mine">Open TIKIT</button>`);
  full(`${logo}<h1>Which one are you?</h1><p class="lead">${pair ? 'This tab is already shared by these two.' : `These people are already in ${esc(J.name)}.`} Tap your name to log in.${me.joined ? ` You\u2019re @${esc(me.handle)} at the moment, so this switches you over.` : ''}</p>
    <div class="who">${J.taken.map(p => `<div><button class="duty-bar" data-do="thats-me" data-id="${p.id}">${face(p)}<span><b>${esc(p.name)}</b></span>${icon('next')}</button></div>`).join('')}</div>
    <button class="link again" data-do="${pair ? 'not-mine' : 'reload'}">${me.joined && pair ? 'Neither, open TIKIT' : 'I\u2019m someone else'}</button>`, '', 'used');
}
function claim(own) { // someone's own link, opened in a browser
  const { me } = S.db, name = own[2];
  J = { me: own };
  full(me.joined ? `${logo}<h1>Switch to ${esc(name || 'another account')}?</h1><p class="lead">You\u2019re ${esc(me.name)}, @${esc(me.handle)}, here at the moment. This phone remembers both.</p><button class="big" data-do="its-me">Switch</button><button class="link again" data-do="to-home">Stay as ${esc(me.name)}</button>`
    : `${logo}<h1>Is this you${name ? ', ' + esc(name) : ''}?</h1><p class="lead">This link logs this phone in as ${esc(name || 'whoever it belongs to')}.</p><button class="big" data-do="its-me">Yes, log me in</button><button class="link again" data-do="to-home">No, I\u2019m someone else</button>`);
}

// ---------- what every button does ----------
const DO = {
  scope(d) { const to = d.id ? 'board-' + d.id : 'board'; history.replaceState(history.state, '', '#' + to); trail[trail.length - 1] = to; if (!d.id && SHARED) rankUp(); refresh(); cur.scrollTop = 0; },
  noop() { }, back, close: shut, reload: () => location.reload(),
  go: d => { closeAll(); go(d.to); },
  entry: d => entrySheet(d.id),
  me: () => sheet({ label: 'Settings', html: meHtml() }),

  add(d) {
    const ask = !!d.ask, more = ask ? { ask } : {};
    if (d.trip) return pad({ tab: d.trip, ...more });
    if (d.id) return pad({ friend: d.id, ...more });
    const list = friends().filter(f => !blocked(f.key) && (!ask || Store.personFor(f.key)?.uid)), trips = tabsOf('trip').filter(t => !ask || !t.example && askees(t).length);
    if (!list.length && !trips.length) return ask ? toast('First, invite a friend to one of your tabs') : DO['new-friend']();
    const last = [...trips.map(t => ({ tab: t.id, at: Math.max(t.at, ...live(t.id).map(e => e.at)) })), ...list.filter(f => f.tabs.length).map(f => ({ friend: f.key, at: f.last }))].sort((a, b) => b.at - a.at)[0] || { friend: list[0].key };
    delete last.at;
    pad({ ...last, ...more });
  },
  request: d => DO.add({ ...d, ask: 1 }),
  where() {
    menu('Whose tab?', [...friends().filter(f => !blocked(f.key)).map(f => ['person', f.name, 'to-tab', { friend: f.key }]), ...tabsOf('trip').map(t => ['ticket', t.name, 'to-tab', { tab: t.id }]), ['plus', 'Someone new', 'new-friend']]);
  },
  'to-tab'(d) { shut(); retab(d.friend || null, d.tab || null); if (D.ask && !canAsk()) { D.ask = false; toast(d.friend ? `${first(nameOf(d.friend))} isn\u2019t on TIKIT yet, so add it yourself` : 'Nobody else is on that one yet, so add it yourself'); } redraw(); },
  'ask-mode'() { D.ask = !D.ask; if (D.ask) onlyOne(); redraw(); },
  side(d) { D.side = d.id; redraw(); },
  'ask-who'(d) { D.to = d.id; redraw(); },
  'request-go'() {
    if (!askReady()) return;
    target();
    const t = S.db.tabs[D.tab], pair = t.kind === 'pair', to = keyOf(pair ? t.members.find(m => !isMe(m)) : D.to), id = D.id, title = D.title.trim();
    act({ t: 'request', id, tab: t.id, to, title, cat: D.cat || C.guessCat(title) || 'misc', day: D.day || C.dayOf(), cents: cents() || null, way: pair ? D.side : null, at: Date.now() });
    closeAll();
    toast(`Asked ${one(to)}`, () => act({ t: 'request-no', id }));
  },
  'request-open'(d) { requestSheet(d.id); },
  'request-yes'(d) {
    const q = requests().find(x => x.id === d.id);
    if (!q) return shut();
    const t = S.db.tabs[q.tab], me = mineIn(t), them = t.members.find(m => !isMe(m)), theirs = wayOf(q) === 'in', id = Store.uuid(), c = q.cents;
    closeAll();
    S.fresh = id;
    act({ t: 'entry', request: q.id, e: { id, tab: t.id, kind: 'owe', title: q.title, cat: q.cat, day: q.day, cents: c, payer: theirs ? me : them, shares: { [theirs ? them : me]: c }, at: Date.now(), photo: false, scanBy: null, split: { asked: q.by } } });
    setTimeout(() => { if (S.fresh === id) S.fresh = null; }, 1500);
    toast(`Added ${C.money(theirs ? c : -c, true)}, ${asking(q)}`, () => act({ t: 'delete', id }));
  },
  'request-add'(d) { // on the number pad, with what's known filled in
    const q = requests().find(x => x.id === d.id);
    if (!q) return shut();
    const t = S.db.tabs[q.tab], pair = t.kind === 'pair';
    closeAll();
    pad({ req: q.id, asker: q.by, head: q.by === S.db.me.id ? 'Add it' : `${One(q.by)}\u2019s request`, tab: t.id, friend: pair ? keyOf(t.members.find(m => !isMe(m))) : null, title: q.title, cat: q.cat === 'misc' ? null : q.cat, day: q.day, digits: q.cents ? C.fromCents(q.cents) : '', first: true, way: wayOf(q) });
  },
  'request-no'(d) {
    const q = requests().find(x => x.id === d.id), mine = q?.by === S.db.me.id;
    closeAll();
    act({ t: 'request-no', id: d.id });
    toast(mine ? 'Taken back' : `Said no. ${q ? One(q.by) : 'They'} will be told`);
  },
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
  'to-split'() { // a receipt that's been read already goes back to who had what, not to scanning it again
    const from = D.step;
    D.fix = null;
    toSplit();
    if (from === 'pad' && D.step === 'split' && D.mode === 'items' && D.items.length) { D.step = 'items'; redraw(); }
  },
  payer(d) { if (D.scanBy === D.payer) D.scanBy = d.id; D.payer = d.id; redraw(); },
  mode(d) { D.mode = d.id; D.rest = false; D.among = null; if (d.id === 'items' && D.items.length) D.step = 'items'; redraw(); },
  rest() { // what nobody's been given goes to whoever's picked, item by item, along with anything that isn't on the list
    const { ids, left } = plan();
    if (D.rest) for (const i of D.items) { if (i.auto) { i.who = []; delete i.auto; } } else if (left > 0) { D.among = new Set(ids); if (D.mode === 'items') for (const i of D.items) if (!i.who.length) Object.assign(i, { who: ids, auto: true }); }
    D.rest = !D.rest;
    redraw();
  },
  among(d) { const on = new Set(plan().ids); on.has(d.id) ? on.size > 1 && on.delete(d.id) : on.add(d.id); D.among = on; const l = $('#left'); if (l) l.innerHTML = leftHtml(plan()); },
  'share-by'(d) { const on = new Set(shared()); on.has(d.id) ? on.size > 1 && on.delete(d.id) : on.add(d.id); D.share = on.size === party().length ? null : on; redraw(); },
  'share-all'() { for (const i of D.items) if (i.who.length > 1) { i.who = shared(); delete i.auto; } redraw(); },
  'who-paid'() {
    if (party().length === 2) { D.payer = D.scanBy = party().find(i => i !== D.payer); return redraw(); }
    menu('Who paid?', party().map(id => ['person', nameOf(id), 'paid-is', { id }]));
  },
  'paid-is'(d) { shut(); D.payer = D.scanBy = d.id; redraw(); },
  'use-total'() { D.digits = C.fromCents(cents() - plan().left); redraw(); },
  'use-read'() { D.digits = C.fromCents(D.read); redraw(); },
  'save-split'() {
    const p = plan(), shares = Object.fromEntries(Object.entries(p.shares).filter(([, c]) => c));
    if (!ready(p)) return;
    const split = D.mode === 'even' ? { mode: 'even', who: p.ids } : D.mode === 'each' ? { mode: 'each', typed: D.typed, rest: D.rest } : { mode: 'items', items: D.items.map(({ auto, ...i }) => i), rest: D.rest };
    if (D.rest) split.among = p.ids;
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
    const i = D.items.find(x => x.id === d.id), set = shared();
    delete i.auto;
    if (D.brush === 'all') i.who = sameWho(i.who, set) ? [] : set;
    else i.who = i.who.includes(D.brush) ? i.who.filter(x => x !== D.brush) : [...i.who, D.brush];
    redraw();
  },
  fix(d) { D.fix = d.id || null; D.items = D.items.filter(i => i.id === D.fix || i.cents); redraw(); $('#iname')?.focus(); },
  'item-add'() { const i = { id: Store.uuid(), name: '', cents: 0, who: [] }; D.items = [...D.items.filter(x => x.cents), i]; D.fix = i.id; redraw(); $('#iname')?.focus(); },
  'item-del'(d) { D.items = D.items.filter(i => i.id !== d.id); D.fix = null; redraw(); },

  edit: d => edit(d.id),
  delete(d) { shut(); act({ t: 'delete', id: d.id }); toast('Deleted', () => act({ t: 'restore', id: d.id })); },
  restore(d) { act({ t: 'restore', id: d.id }); toast(S.db.entries[d.id].dispute ? 'It\u2019s back, and still disputed' : 'It counts again'); },
  bin() { // from the end of the tab, or from its menu
    if (open.length) closeAll();
    bin = bin === where() ? null : where();
    refresh();
    if (bin) $('.bin', cur)?.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  },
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

  // Chat
  send() {
    const k = where().slice(5), c = talk(k), box = $('#say'), body = box?.value.trim();
    if (!c || !body) return;
    if (/#me-[0-9a-f-]{36}\./i.test(body)) return toast('That\u2019s a private link. Anyone who has it can log in as you, so it wasn\u2019t sent');
    const re = about?.key === k ? about.id : null, tab = c.tabs[0] || newTab('pair', '', [Store.personFor(k).id]);
    delete S.db.drafts[tab]; delete S.db.drafts[k];
    about = null;
    box.value = '';
    IN.say(box);
    IN.sent = Date.now();
    act({ t: 'msg', id: Store.uuid(), tab, body, at: Date.now(), ...(re ? { about: re } : {}) });
    box.focus({ preventScroll: true });
  },
  'to-end'() { const box = $('.lines', cur); box.scrollTo({ top: box.scrollHeight, behavior: calm.matches ? 'auto' : 'smooth' }); },
  said(d) { // one message
    const m = S.db.messages[d.id];
    if (m) menu(m.by === S.db.me.id ? 'Your message' : author(m), [['copy', 'Copy', 'say-copy', { id: d.id }], m.by === S.db.me.id ? ['bin', 'Delete', 'unsay', { id: d.id }, 'It goes for everyone'] : !blocked(m.by) && ['block', `Block ${first(author(m))}`, 'block', { id: m.by, name: author(m) }]], `${C.dayText(C.dayOf(m.at))}, ${clock(m.at)}`);
  },
  async 'say-copy'(d) { const text = S.db.messages[d.id]?.body || ''; shut(); try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copying isn\u2019t allowed here'); } },
  unsay(d) { shut(); act({ t: 'unmsg', id: d.id }); },
  'talk-add'(d) {
    const c = talk(d.id), to = c?.trip ? { trip: d.id } : { id: d.id };
    if (c) menu(c.trip ? c.name : `You and ${first(c.name)}`, [['plus', 'Add a tik', 'talk-tik', to, 'You know how much it was'], ['ask', 'Request a tik', 'talk-tik', { ...to, ask: 1 }, c.trip ? 'Whoever paid puts it in' : `${first(c.name)} says yes, or puts in how much`]]);
  },
  'talk-tik'(d) { shut(); DO.add({ ...d }); },
  'talk-menu'(d) {
    const c = talk(d.id);
    if (c) menu(c.name, [[c.trip ? 'ticket' : 'person', 'Open the tab', 'go', { to: (c.trip ? 'trip-' : 'friend-') + d.id }], c.tabs.length && (hushed(c) ? ['bell', 'Unmute', 'mute', { id: d.id, on: '' }, 'Get told about new messages again'] : ['hush', 'Mute', 'mute', { id: d.id, on: 1 }, 'Messages still arrive, quietly']), !c.trip && ['block', `Block ${first(c.name)}`, 'block', { id: d.id }], ['help', 'Help', 'help', { id: 'chat' }]]);
  },
  mute(d) { shut(); act(...talk(d.id).tabs.map(tab => ({ t: 'mute', tab, on: !!d.on }))); toast(d.on ? 'Muted' : 'You\u2019ll get told about new messages'); },
  'ask-about'(d) {
    const e = S.db.entries[d.id], t = S.db.tabs[e.tab], k = t.kind === 'pair' ? keyOf(t.members.find(m => !isMe(m))) : t.id;
    about = { key: k, id: d.id };
    closeAll();
    if (where() === 'chat-' + k) { refresh(); $('#say')?.focus(); } else go('chat-' + k);
  },
  'about-off'() { about = null; refresh(); },

  // Simple settle
  simple(d) {
    const list = trios(d.id), name = One(d.id), owed = friend(d.id)?.book.net || 0;
    if (list.length === 1) return simpleSheet(openSimple(list[0]) || list[0]);
    const row = z => {
      const [a, b, i] = isMe(z.payer) ? [`Pay ${one(z.payee)}`, `If ${name} owes ${one(z.payee)}`, z.payee] : z.payer === d.id ? [`${name} pays ${one(z.payee)}`, `You owe ${one(z.payee)} ${C.money(-friend(z.payee).book.net)}`, z.payee] : [`${One(z.payer)} pays ${name}`, `${One(z.payer)} owes you ${C.money(friend(z.payer).book.net)}`, z.payer];
      return `<button class="row" data-do="simple-new" data-payer="${z.payer}" data-mid="${z.mid}" data-payee="${z.payee}">${dot(i)}<span class="txt"><b>${esc(a)}</b><span>${esc(b)}</span></span>${icon('next')}</button>`;
    };
    const s = sheet({ label: 'Simple settle', cls: 'simple small', closed: () => stop?.(), html: `${top('Simple settle')}<div class="scroll">${list.length ? `<h2 class="ask">Who else is in it?</h2><section class="list">${list.map(row).join('')}</section>`
      : `<h2 class="ask">Three friends, one payment</h2><div class="slot"></div><p class="hint">${owed < 0 ? `This works if ${esc(name)} owes someone who has a tab with both of you.` : `This works if you owe someone who has a tab with ${esc(name)} too.`} Nobody fits right now. Everyone in it needs a one-on-one tab with the other two.</p>`}</div>` });
    let stop = null;
    if (!list.length) guide().then(g => { const slot = $('.slot', s.el); if (g && slot) stop = g.relay(slot, g.example({ icon, calm: calm.matches })); });
  },
  'simple-new'(d) { const z = { payer: d.payer, mid: d.mid, payee: d.payee }; if (open.at(-1)?.el.classList.contains('small')) shut(); simpleSheet(openSimple(z) || z); },
  'simple-open'(d) { const z = S.db.simples.find(x => x.id === d.id); if (z) simpleSheet(z); },
  'simple-seen'(d) { S.db.flags.saw = [...S.db.flags.saw || [], d.id].slice(-30); Store.save(); refresh(); },
  'simple-skip'(d) { S.db.flags.skips = { ...S.db.flags.skips, [d.id]: Date.now() }; Store.save(); refresh(); },
  async 'simple-ask'(d, b) {
    const z = Z, w = inWords(z);
    b.disabled = true;
    try {
      const why = await Store.settle3({ t: 'simple', id: Store.uuid(), ...z, ...(isMe(z.mid) ? { cents: w.c } : {}) });
      if (why) return toast(why);
      closeAll();
      toast(isMe(z.mid) ? `Asked ${One(z.payer)} and ${One(z.payee)}` : `Asked ${One(z.mid)}`);
    } catch (e) { toast(e.message); } finally { b.disabled = false; }
  },
  async 'simple-yes'(d, b) {
    const all = $$('.ways button', b.parentNode.parentNode);
    all.forEach(x => { x.disabled = true; });
    try { const why = await Store.settle3({ t: 'simple-yes', id: d.id, cents: Number(d.c) || 0, day: C.dayOf() }); if (why) toast(why); } catch (e) { toast(e.message); }
    all.forEach(x => { x.disabled = false; });
  },
  async 'simple-no'(d, b) {
    const z = S.db.simples.find(x => x.id === d.id);
    b.disabled = true;
    try {
      const why = await Store.settle3({ t: 'simple-no', id: d.id }).finally(() => { b.disabled = false; });
      if (open.at(-1)?.el.classList.contains('simple')) shut();
      toast(why || (isMe(z?.by) ? 'Taken back' : 'Nothing changes. They\u2019ll be told'));
    } catch (e) { toast(e.message); }
  },
  'simple-undo'(d) {
    const e = Object.values(S.db.entries).find(x => x.simple?.id === d.id && !x.gone), on = S.db.simples.find(z => z.undo === d.id && !z.how);
    if (on) return simpleSheet(on);
    const them = and([e.simple.payer, e.simple.mid, e.simple.payee].filter(k => !isMe(k)).map(One));
    sheet({ label: 'Undo it', cls: 'small', html: `${top('Undo it?', 'Cancel')}<div class="scroll"><p class="hint">All three of you agreed to it, so all three have to agree to undo it. Your tabs go back how they were once ${esc(them)} say yes too.</p><button class="big" data-do="simple-undo-go" data-id="${d.id}">Ask ${esc(them)}</button></div>` });
  },
  async 'simple-undo-go'(d, b) {
    b.disabled = true;
    try { const why = await Store.settle3({ t: 'simple', id: Store.uuid(), undo: d.id }); closeAll(); toast(why || 'Asked them both'); } catch (e) { toast(e.message); b.disabled = false; }
  },
  news() { // the latest first, and then anything they missed before that
    const missed = !S.db.flags.news, why = deaf();
    S.db.flags.news = Store.NEWS;
    Store.save();
    const bit = (pic, title, text) => `<div class="bit"><span class="talk">${icon(pic)}</span><p><b>${title}</b><span>${text}</span></p></div>`;
    sheet({ label: 'What\u2019s new', cls: 'whatsnew', closed: refresh, html: `${top('What\u2019s new', 'Done')}<div class="scroll">
      ${bit('ask', 'Request a tik', 'Ask a friend to put something on your tab. Leave the amount out if only they know it. Tap Add, then Request.')}
      ${bit('bell', 'Get told about messages', why ? 'TIKIT can tell you when someone writes to you or requests a tik, even when it\u2019s closed.' : 'You\u2019re all set. TIKIT tells you when someone writes to you or requests a tik.')}
      ${bit('block', 'Block someone', 'They can\u2019t message you, request tiks, or start a tab with you. It\u2019s in the menu on your tab with them.')}
      ${missed ? `<h3>Also new</h3>${bit('chat', 'Chat', 'Message a friend, or a whole group. Tap this at the bottom of the screen.')}${bit('sums', 'Sums', 'The number pad adds up, takes away, times and divides.')}${bit('scan', 'Receipts', 'Scan one on any tab, and pick who shares what\u2019s left.')}${bit('swap', 'Simple settle', 'When a debt goes through someone in the middle, skip them. It\u2019s in Settle up.')}` : ''}</div>
      <footer>${why ? `<button class="big" data-do="bell-news">${why === 'home' ? 'Put TIKIT on my Home Screen' : 'Turn on notifications'}</button><button class="soft" data-do="close">Not now</button>` : '<button class="big" data-do="close">Got it</button>'}</footer>` });
  },
  'bell-news'() { const why = deaf(); shut(); if (why) DO['bell-fix'](); },
  'bell-fix'() { const why = deaf(); if (why === 'home') DO['home-screen'](); else if (why === 'denied') bellHelp(); else if (why) DO['bell-on']({}); },
  'bell-later'() { S.db.flags.quiet = Date.now(); Store.save(); refresh(); },

  // Blocking
  block(d) { // asks first, because their tab goes out of sight
    const k = d.id, p = Store.personFor(k), name = d.name || nameOf(k), who = esc(first(name)), f = friend(k), c = f ? C.sum(f.book.rows.filter(r => f.tabs.includes(r.e.tab) && !r.paused).map(r => r.cents)) : 0, group = tabsOf('trip').some(t => t.members.some(m => keyOf(m) === k));
    if (open.length) shut();
    sheet({ label: 'Block', cls: 'small', html: `${top(`Block ${first(name)}?`, 'Cancel')}<div class="scroll"><p class="hint">${who} can\u2019t message you, request tiks, or start a tab with you. They aren\u2019t told.</p>
      ${f?.tabs.length ? `<p class="hint">Your tab with them goes out of sight, and it all comes back if you unblock them.${c ? ` Nothing on it\u2019s wiped, so the ${C.money(Math.abs(c))} ${c > 0 ? 'they owe you' : 'you owe them'} still stands.` : ''}</p>` : ''}${group ? '<p class="hint">You\u2019ll both still be in any group you share.</p>' : ''}
      <button class="big danger" data-do="block-go" data-id="${esc(k)}" data-name="${esc(name)}" data-handle="${esc(d.handle || p?.handle || '')}">Block ${who}</button></div>` });
  },
  'block-go'(d) {
    closeAll();
    act({ t: 'block', uid: d.id, on: true, name: d.name, handle: d.handle });
    if (['friend-' + d.id, 'chat-' + d.id].includes(where())) { history.replaceState(history.state, '', '#home'); trail = ['home']; paint('pop'); }
    toast(`${first(d.name)} is blocked`, () => DO.unblock({ id: d.id, quiet: 1 }));
  },
  unblock(d) {
    const b = S.db.blocked.find(x => x.uid === d.id);
    act({ t: 'block', uid: d.id, on: false });
    if (open.at(-1)?.el.classList.contains('blocks')) { if (S.db.blocked.length) open.at(-1).set(blocksHtml()); else closeAll(); }
    if (b) toast(`${first(b.name || 'They')} is unblocked`);
  },
  blocked() { sheet({ label: 'Blocked people', cls: 'small blocks', html: blocksHtml() }); },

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
    if (back && D) { retab(id, tab); redraw(); } else { closeAll(); go('friend-' + keyOf(id)); }
  },
  wants(d) {
    const a = S.db.asks.find(x => x.person === d.id);
    if (a) sheet({ label: 'Share a tab', cls: 'small', html: `${top('')}<div class="scroll meet"><i class="dot huge" style="--h:${hue(a.handle)}">${esc(initials(a.name))}</i><h2>${esc(a.name)}</h2><p class="hint">@${esc(a.handle)} ${a.group ? `wants you in ${esc(a.group)}` : 'started a tab for the two of you'}. Nothing counts on your side until you accept.</p><button class="big" data-do="yes" data-id="${a.person}">Accept</button><button class="soft" data-do="no" data-id="${a.person}">No thanks</button>${a.uid ? `<button class="link again" data-do="block" data-id="${a.uid}" data-name="${esc(a.name)}" data-handle="${esc(a.handle)}">Block ${esc(first(a.name))}</button>` : ''}</div>` });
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
    const mine = tabs.some(t => t.by === me);
    const off = blocked(f.key);
    menu(f.name, [p.uid && !off && ['ask', 'Request a tik', 'talk-tik', { id: f.key, ask: 1 }], invited(f.id) && ['close', 'Take back the invite', 'no', { id: f.id }], tabs.length && !p.uid && !invited(f.id) && ['invite', `Invite ${f.name} to this tab`, 'invite', { id: f.key }], p.by === me && !p.uid && ['pen', 'Rename', 'rename', { id: p.id }],
      SHARED && tabs.length && p.uid && ['phone', `${f.name} can\u2019t get in`, 'lost', { id: f.key }, 'On a new phone, or logged out'], binRow(f.tabs), p.uid && ['block', `${off ? 'Unblock' : 'Block'} ${first(f.name)}`, off ? 'menu-unblock' : 'block', { id: f.key }],
      tabs.length && (mine ? ['bin', 'Remove this tab', 'drop', { id: f.key, name: f.name }] : ['close', 'Leave this tab', 'drop', { id: f.key, name: f.name }]), ['help', 'Help', 'help']],
      p.uid && p.handle ? `Logs in as <b>@${esc(p.handle)}</b>` : '');
  },
  'menu-unblock'(d) { shut(); DO.unblock(d); },
  'trip-menu'(d) {
    const t = S.db.tabs[d.id];
    if (t.example) return menu(t.name, [binRow([t.id]), ['bin', 'Remove the example', 'drop-example']]);
    menu(t.name, [SHARED && askees(t).length && ['ask', 'Request a tik', 'talk-tik', { trip: t.id, ask: 1 }], ['share', 'Invite to this group', 'invite', { id: t.id }], ['invite', 'Add someone', 'trip-more', { id: t.id }], ['pen', 'Rename', 'rename', { id: t.id }], binRow([t.id]),
      t.by === S.db.me.id ? ['bin', 'Remove this group tab', 'drop', { id: t.id, name: t.name }] : ['close', 'Leave this group', 'drop', { id: t.id, name: t.name }], ['help', 'Help', 'help']]);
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
    if (blocked(r.id)) return say(isBlocked(r.name));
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
  lost(d) { // a friend who can't get in opens the link again, and that asks you
    const f = friend(d.id), one = first(f.name), link = joinLink(S.db.tabs[f.tabs[0]]);
    shut();
    sheet({ label: `${one} can\u2019t get in`, cls: 'small', html: `${top(`${one} can\u2019t get in`)}<div class="scroll"><ol class="steps"><li>Send ${esc(one)} the link to this tab.</li><li>They tap their name, and a number comes up.</li><li>Tap <b>${esc(one)} is logging in</b> at the top of your first screen, then the number they tell you.</li></ol>
      ${navigator.share ? `<button class="big" data-do="share" data-link="${esc(link)}" data-text="To get back into TIKIT, open this, tap your name, and tell me the number you see.">${icon('share')}Send the link</button>` : ''}<button class="soft" data-do="copy" data-text="${esc(link)}">${icon('copy')}Copy the link</button></div>` });
  },
  door(d) { // is it really them? They have to be looking at one of these numbers
    const k = (S.db.knocks || []).find(x => x.id === d.id), one = k && esc(first(k.name));
    if (k) sheet({ label: 'Logging in', cls: 'small', html: `${top('')}<div class="scroll meet"><i class="dot huge" style="--h:${hue(k.uid)}">${esc(initials(k.name))}</i><h2>${k.self ? 'Is that you logging in?' : `Is it really ${one}?`}</h2>
      <p class="hint">${k.self ? 'Tap the number you see on the other screen.' : k.nums ? `Ask ${one} which number is on their screen, and tap it here. If they aren\u2019t logging in right now, it isn\u2019t them.` : `Someone says they\u2019re ${one}, on a new phone or logged out. Only say yes if you know it\u2019s really them.`}</p>
      ${k.nums ? numbers(k) : `<button class="big" data-do="let-in" data-id="${k.id}">Yes, it\u2019s ${one}</button>`}<button class="soft" data-do="keep-out" data-id="${k.id}">${k.self ? 'That\u2019s not me' : `It\u2019s not ${one}`}</button></div>` });
  },
  async 'let-in'(d, b) {
    const k = (S.db.knocks || []).find(x => x.id === d.id), all = $$('.nums button');
    if (!k) return closeAll();
    b.classList.add('hit');
    all.forEach(x => { x.disabled = true; });
    try {
      const why = await Store.answer(d.id, true, Number(d.num) || 0);
      closeAll();
      toast(why || (k.self ? 'You\u2019re in on the other one' : `${k.name} is in`));
    } catch (e) { toast(e.message); b.classList.remove('hit'); all.forEach(x => { x.disabled = false; }); }
  },
  async 'keep-out'(d) { try { await Store.answer(d.id, false); closeAll(); toast('They weren\u2019t let in'); } catch (e) { toast(e.message); } },
  'was-it-you'() {
    const l = S.db.lets?.[0];
    if (l) sheet({ label: 'Was that you?', cls: 'small', html: `${top('')}<div class="scroll meet"><div class="bell">${icon('phone')}</div><h2>Was that you?</h2><p class="hint">${esc(l.by)} said it was you logging in on another phone or browser, ${lower(C.ago(l.at))}.</p><button class="big" data-do="was-me">Yes, that was me</button><button class="soft" data-do="not-me">No, log them out</button></div>` });
  },
  'was-me'() { closeAll(); act({ t: 'was-me' }); },
  'not-me'() { closeAll(); act({ t: 'not-me' }); toast('They\u2019re logged out'); if (S.db.flags.bell) setTimeout(() => Store.notify(true).catch(() => { }), 3000); },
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
    const t = S.db.tabs[d.id], can = friends().filter(f => !blocked(f.key) && !t.members.some(m => keyOf(m) === f.key));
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
  'skip-home'(d) { history.replaceState(history.state, '', '#home'); arrive(d.to || 'home'); },
  async 'bell-on'(d) {
    const gate = cur?.classList.contains('gate'), to = d.to || 'home';
    try {
      const on = S.bell = !!await Store.notify(true);
      if (on) S.db.flags.bell = true; else delete S.db.flags.bell; // they did want it, so it comes on by itself once the phone allows it
      Store.save();
      if (gate) arrive(to); else refresh();
      if (on) toast('Notifications are on'); else if (!gate && Notification.permission === 'denied') bellHelp(); else toast('They\u2019re still off. You can turn them on in Settings here, any time');
    } catch { if (gate) arrive(to); toast('That didn\u2019t work. Try again from Settings in TIKIT'); }
  },
  async 'its-me'(d, b) { b.disabled = true; await Store.carryOn(...J.me); entered(); },
  'log-in': d => logIn(d.typed || ''),
  'log-in-go'(d, b) {
    const box = $('#loginbox'), h = box.value, say = t => { $('#loginsay').textContent = t; box.focus(); };
    if (h.length < 3) return say('Usernames are at least 3 letters');
    if (S.db.me.joined && h === S.db.me.handle) return say('That\u2019s who you are here already');
    b.disabled = true;
    askIn({ handle: h });
  },
  'thats-me'(d, b) { b.disabled = true; askIn(d.handle ? { handle: d.handle } : { code: J.code, person: d.id }); },
  'someone-new'(d) { shut(); $('#newhandle').value = d.id; $('#newsay').textContent = `@${d.id} is free`; },
  'have-code'() { sheet({ label: 'Log in', cls: 'small', html: codeHtml() }); },
  async 'code-go'(d, b) {
    const box = $('#codebox'), code = box.value.replace(/[^0-9a-z]/gi, ''), say = t => { if ($('#codesay')) $('#codesay').textContent = t; };
    if (code.length !== 8) { say('Codes have 8 letters and numbers'); return box.focus(); }
    b.disabled = true;
    try {
      if (await Store.logIn(code)) return entered(J?.code ? 'join-' + J.code : 'home');
      say('That code didn\u2019t work. Get a new one and try again');
    } catch (e) { say(e.offline ? 'No signal. Try again in a moment' : e.message); }
    b.disabled = false;
  },
  'lost-go'() { if (!opened($('#lostbox').value.trim())) { $('#lostsay').textContent = 'That isn\u2019t a TIKIT link'; $('#lostbox').focus(); } },
  'log-in-else'() { // waits here for the numbers, so there's nowhere else to look
    const quick = setInterval(() => Store.sync(), 2500), s = sheet({ label: 'Log in elsewhere', cls: 'small', html: elseHtml(), closed: () => { watch = null; clearInterval(quick); } });
    let was = elseHtml();
    watch = () => { const now = elseHtml(); if (now !== was && open.at(-1) === s) s.set(was = now); };
  },
  'log-out'() {
    const { me, out } = S.db, n = S.live ? 0 : out.length;
    sheet({ label: 'Log out', cls: 'small', html: `${top('Log out?', 'Cancel')}<div class="scroll"><p class="hint">This phone remembers @${esc(me.handle)}, so you can get back in with one tap. Your tabs stay as they are, and notifications stop here.</p>${n ? '<p class="hint">Some changes are still waiting for signal. They\u2019ll be sent once you log back in here.</p>' : ''}<button class="big" data-do="log-out-go">Log out</button></div>` });
  },
  async 'log-out-go'(d, b) { b.disabled = true; await Store.logOut(); startOver(); },
  async 'back-in'(d, b) { b.disabled = true; if (await Store.backIn(d.id)) entered(); else { await Store.takeOff(d.id); logIn(d.handle || ''); } },
  'take-off'(d) {
    const a = Store.away.find(x => x.id === d.id);
    sheet({ label: 'Take it off this phone', cls: 'small', html: `${top('Take it off this phone?', 'Cancel')}<div class="scroll"><p class="hint">You\u2019d have to log in to @${esc(a.handle)} again to get back into it here, the same as on a new phone.</p><button class="big danger" data-do="take-off-go" data-id="${d.id}">Take it off</button></div>` });
  },
  async 'take-off-go'(d) { await Store.takeOff(d.id); welcome(); },
  'new-account': signUp,
  stay() { S.db.flags.stay = true; reloadAt(where()); },
  'was-in': () => usedHtml(),
  async 'stop-knock'(d, b) { b.disabled = true; await Store.unknock(); reloadAt(where()); },
  'not-mine'() { if (installed() && J?.code) dealtWith(J.code); startOver(); },
  async nudge(d) {
    const text = `I\u2019m logging in to TIKIT. Can you open it, tap \u201c${d.name} is logging in\u201d, then tap ${d.num}?`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast(`Copied. Send it to ${d.id}`); } } catch { }
  },

  async tour() {
    const g = await guide();
    if (!g) return toast('That needs signal the first time');
    closeAll();
    const { me } = S.db, fresh = !me.joined && where() === 'home', you = first(me.name || 'Alex');
    let stop = null;
    const s = sheet({ label: 'Walkthrough', cls: 'tour', flat: true, html: '', closed: () => stop?.() });
    stop = g.tour(s.el, { icon, tee, big, money: C.money, tone, WARN, roll, calm: calm.matches }, {
      you, them: /^sam/i.test(you) ? 'Jo' : 'Sam', keeper: me.admin ? '' : first(me.keeper || ''), admin: me.admin, end: fresh ? 'Make my account' : 'Done',
      done(all) { s.close(); if (!all) return; if (fresh) signUp(); else if (me.joined) toast('Tap ? at the top to see it again'); }
    });
  },
  async help(d) {
    const g = await guide(), { me } = S.db, on = !SHARED || !!me.joined;
    if (!g) return toast('That needs signal the first time');
    closeAll();
    const one = t => `<details class="how" name="how" id="how-${t.id}"${d.id === t.id ? ' open' : ''}><summary><b>${t.q}</b>${icon('down')}</summary><ol class="steps">${t.s.map(x => `<li>${x}</li>`).join('')}</ol>${t.scene ? '<div class="slot"></div>' : ''}${t.note ? `<p class="hint">${t.note}</p>` : ''}${t.go && (on || t.go[1] === 'log-in') ? `<button class="soft" data-do="${t.go[1]}" ${Object.entries(t.go[2] || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${t.go[0]}</button>` : ''}</details>`;
    const groups = g.how({ on, app: installed(), browser: BROWSER, keeper: me.admin ? '' : esc(first(me.keeper || '')), admin: me.admin, icon, homeSteps: stepList() });
    let stop = null;
    const s = sheet({ label: 'Help', cls: 'help', closed: () => stop?.(), html: `${top('Help', 'Done')}<div class="scroll"><button class="tourcard" data-do="tour"><span class="peek">${tee(1, 2, '', '')}<i class="post"></i></span><span class="txt"><b>Take the walkthrough</b><span>What TIKIT does, in about a minute</span></span>${icon('next')}</button>
      ${groups.map(([name, list]) => `<h3>${name}</h3>${list.map(one).join('')}`).join('')}</div>` });
    settle($('.tourcard', s.el));
    const slot = $('.slot', s.el), topic = slot?.closest('details'), play = () => { stop?.(); stop = topic.open ? g.relay(slot, g.example({ icon, calm: calm.matches })) : null; };
    if (topic) { topic.addEventListener('toggle', play); if (topic.open) play(); }
    if (d.id) setTimeout(() => $('#how-' + d.id, s.el)?.scrollIntoView({ block: 'nearest' }), 60);
  },

  account(d) { // one person, for an admin
    const p = (crowd || []).find(x => x.id === d.id);
    if (p) sheet({ label: p.name, cls: 'small', html: `${top('')}<div class="scroll meet"><i class="dot huge" style="--h:${tint(p.handle)}">${esc(initials(p.name))}</i><h2>${esc(p.name)}</h2><p class="hint">@${esc(p.handle)}</p>
      <dl><div><dt>Tabs</dt><dd>${p.tabs || 'None'}</dd></div><div><dt>Last opened</dt><dd>${p.seen ? cap(C.ago(p.seen)) : 'Not since the last update'}</dd></div><div><dt>Made</dt><dd>${cap(C.ago(p.made))}</dd></div><div><dt>On their Home Screen</dt><dd>${p.home ? 'Yes' : 'Not yet'}</dd></div></dl>
      ${p.board || p.hidden ? `<button class="soft" data-do="hide" data-id="${p.id}" data-on="${p.hidden ? '' : 1}">${p.hidden ? 'Put them back on the leaderboard' : 'Take them off the leaderboard'}</button>` : ''}
      ${p.admin ? '' : p.tabs ? '<p class="hint">Only accounts with no tabs can be deleted.</p>' : `<button class="soft" data-do="remove" data-id="${p.id}">${icon('bin')}Delete this account</button>`}</div>` });
  },
  async hide(d) { try { await Store.admin({ t: 'hide', uid: d.id, on: !!d.on }); closeAll(); toast(d.on ? 'They\u2019re off the leaderboard' : 'They\u2019re back on it'); gather(); } catch (e) { toast(e.message); } },
  remove(d) {
    const p = crowd.find(x => x.id === d.id);
    sheet({ label: 'Delete', cls: 'small', html: `${top(`Delete @${p.handle}?`, 'Cancel')}<div class="scroll"><p class="hint">There\u2019s nothing on this account. Any phone using it gets logged out, and the username\u2019s free again. This can\u2019t be undone.</p><button class="big danger" data-do="remove-go" data-id="${p.id}">Delete it</button></div>` });
  },
  async 'remove-go'(d, b) { b.disabled = true; try { await Store.admin({ t: 'remove', uid: d.id }); toast('Deleted'); } catch (e) { toast(e.message); } closeAll(); gather(); },

  async 'add-go'(d, b) {
    const name = field();
    if (!name) return $('#field').focus();
    b.disabled = true;
    try { const r = await Store.meet(J.add, true, name); if (!r.ok) return adding(J.add); dealtWith(J.add); homeStep('tab-' + r.tab); } catch (e) { b.disabled = false; toast(e.said ? e.message : 'No signal. Try again in a moment'); }
  },
  async start(d, b) {
    const name = field(), h = $('#newhandle').value, say = t => { if ($('#newsay')) $('#newsay').textContent = t; };
    if (!name) return $('#field').focus();
    if (h && h.length < 3) { say('Usernames are at least 3 letters'); return $('#newhandle').focus(); }
    b.disabled = true;
    try {
      const r = await Store.start(name, h);
      if (r.ok) return homeStep('home');
      sheet({ label: 'Is that you?', cls: 'small', html: `${top('')}<div class="scroll meet"><i class="dot huge" style="--h:${tint(h)}">${esc(h.slice(0, 2).toUpperCase())}</i><h2>Are you @${esc(h)}?</h2><p class="hint">Someone already has that username. If it\u2019s you, log in instead of starting again, and all your tabs will be there.</p>
        <button class="big" data-do="thats-me" data-handle="${esc(h)}">Yes, log me in</button><button class="soft" data-do="someone-new" data-id="${esc(r.free)}">No, I\u2019m new here</button></div>` });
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
  'to-home': startOver
};

// Taking a tab away: gone for everyone if you started it, only for you if you didn't.
const blocksHtml = () => `${top('Blocked people')}<div class="scroll"><p class="hint">They can\u2019t message you, request tiks, or start a tab with you, and they haven\u2019t been told. If you unblock someone, your tab with them comes back.</p>${S.db.blocked.map(b => `<div class="row"><i class="dot" style="--h:${hue(b.uid)}">${esc(initials(b.name || '?'))}</i><span class="txt"><b>${esc(b.name)}</b><span>${b.handle ? '@' + esc(b.handle) : ''}</span></span><button class="pill" data-do="unblock" data-id="${b.uid}">Unblock</button></div>`).join('')}</div>`;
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
  title(el) { D.title = el.value; if (D.ask) show(); else if (!D.cat) markCat(C.guessCat(el.value)); },
  say(el) {
    const k = where().slice(5), c = talk(k), at = c?.tabs[0] || k;
    if (el.value.trim()) S.db.drafts[at] = el.value; else delete S.db.drafts[at];
    $('.send', cur).disabled = !el.value.trim();
    grow(el);
    clearTimeout(IN.d);
    IN.d = setTimeout(Store.save, 600);
  },
  day(el) { D.day = el.value || C.dayOf(); $('#dayText').textContent = C.dayText(D.day); },
  async photo(el) { const f = el.files[0]; if (!f) return; try { const { shrink } = await import('./scan.js'); D.photo = await shrink(f); redraw(); } catch { toast('That photo wouldn\u2019t open'); } },
  receipt(el) {
    if (D.step === 'pad' && el.files[0]) { // straight from the number pad
      target();
      Object.assign(D, { kind: 'split', mode: 'items', payer: D.payer || mineIn(S.db.tabs[D.tab]), who: D.who || new Set(party()) });
    }
    readFile(el.files[0]);
  },
  even(el) { D.mode = el.checked ? 'even' : 'each'; D.rest = false; D.among = null; redraw(); },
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
  loginbox(el) { el.value = el.value.toLowerCase().normalize('NFD').replace(/[^a-z0-9_.]/g, ''); $('#loginsay').textContent = 'Your username'; },
  board(el) { act({ t: 'board', on: el.checked }); toast(el.checked ? 'You\u2019re on the leaderboard' : 'You\u2019re off the leaderboard'); if (where() === 'board') setTimeout(rankUp, 900); },
  newname(el) { const h = $('#newhandle'); if (!h.dataset.own) h.value = handleFrom(el.value); },
  newhandle(el) { el.value = el.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''); el.dataset.own = el.value ? 1 : ''; $('#newsay').textContent = 'Username, so friends can invite you'; },
  them(el) { el.value = el.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''); if (I) { I.typed = el.value; if (I.say) $('#themsay').textContent = I.say = ''; } if (!I?.say && $('#themsay')) $('#themsay').textContent = 'On TIKIT already?'; },
  async codephoto(el) { const f = el.files[0]; if (!f) return; try { const t = await meetIn.readPhoto(f); if (!t) toast('No code found in that photo'); else if (!opened(t)) toast('That isn\u2019t a TIKIT code'); } catch { toast('That photo wouldn\u2019t open'); } },
  mybank(el) { clearTimeout(IN.b); IN.b = setTimeout(() => el.value.trim() !== (S.db.me.bank || '') && act({ t: 'bank', bank: el.value.trim() }), 900); },
  myname(el) { clearTimeout(IN.t); IN.t = setTimeout(() => el.value.trim() && el.value.trim() !== S.db.me.name && act({ t: 'me', name: el.value.trim() }), 700); },
  async bell(el) { const want = el.checked; try { const on = S.bell = el.checked = !!await Store.notify(want); if (want && !on) delete S.db.flags.bell; else S.db.flags.bell = on; if (!want) S.db.flags.quiet = Date.now(); Store.save(); if (want && !on) bellHelp(); } catch { el.checked = false; toast('Notifications aren\u2019t set up yet. See README on GitHub'); } }
};

let pressed = false, holding = 0; // digits land the moment a finger does; the click that follows is only for keyboards and VoiceOver
document.addEventListener('pointerdown', e => {
  const k = e.target.closest('[data-key]');
  pressed = !!k;
  if (!k) return;
  key(k.dataset.key);
  clearTimeout(holding);
  if (k.dataset.key === '<') holding = setTimeout(() => { if (D?.step === 'pad') { D.digits = ''; show(); } }, 600); // hold it to clear the lot
});
for (const up of ['pointerup', 'pointercancel']) document.addEventListener(up, () => clearTimeout(holding));
document.addEventListener('mousedown', e => { if (e.target.closest('.send')) e.preventDefault(); }); // so the keyboard stays up
document.addEventListener('beforeinput', e => { // Return sends. On a computer, Shift and Return makes a new line
  if (e.target.id !== 'say') return;
  if (/^insert(LineBreak|Paragraph)$/.test(e.inputType) && !(shifted && matchMedia('(hover: hover)').matches)) { e.preventDefault(); DO.send(); }
  else if (e.inputType === 'insertReplacementText' && Date.now() - IN.sent < 250 && !e.target.value) e.preventDefault(); // autocorrect, arriving after the words have gone
});
let shifted = false;
document.addEventListener('click', e => {
  const link = e.target.closest('.bub a');
  if (link) {
    if (/#me-/.test(link.href)) { e.preventDefault(); toast('That link logs you in as somebody else, so TIKIT won\u2019t open it from a chat'); } else if (link.href.startsWith(site() + '#') && opened(link.href)) e.preventDefault();
    return;
  }
  const k = e.target.closest('[data-key]');
  if (k) { if (!pressed) key(k.dataset.key); pressed = false; return; }
  const b = e.target.closest('[data-do]');
  if (b && !b.disabled) DO[b.dataset.do]?.(b.dataset, b);
});
document.addEventListener('input', e => { const f = e.target.dataset?.in; if (f && !['photo', 'receipt', 'codephoto'].includes(f)) IN[f](e.target); });
document.addEventListener('change', e => { if (['photo', 'receipt', 'codephoto'].includes(e.target.dataset?.in)) IN[e.target.dataset.in](e.target); });
document.addEventListener('keydown', e => {
  shifted = e.shiftKey;
  if (e.key === 'Escape') return shut();
  if (e.key === 'Enter' && e.target.matches('.b[role=button]')) return e.target.click();
  if (e.key === 'Enter' && e.target.matches('#field') && $('#newhandle')) return $('#newhandle').focus();
  if (e.key === 'Enter' && e.target.matches('#codebox')) return DO['code-go'](null, $('[data-do=code-go]'));
  if (e.key === 'Enter' && e.target.matches('#lostbox')) return DO['lost-go']();
  if (e.key === 'Enter' && e.target.matches('#field, #newhandle, #loginbox')) return $('.big', e.target.closest('.sheet, .screen'))?.click();
  if (e.key === 'Enter' && e.target.matches('#newbie')) return DO['trip-add']();
  if (e.key === 'Enter' && e.target.matches('#them')) return DO['invite-find']();
  if (e.key === 'Enter' && e.target.matches('input')) return e.target.blur();
  if (D?.step === 'pad' && !e.target.matches('input, textarea') && !e.metaKey && !e.ctrlKey) {
    if (/^[\d.+\-*/=]$/.test(e.key)) { e.preventDefault(); key(e.key); }
    else if (e.key === 'Backspace') key('<');
  }
});

// Keeps a sheet sitting on top of the iPhone keyboard instead of behind it.
const eye = window.visualViewport;
function fit() {
  const gap = Math.max(0, innerHeight - eye.height - eye.offsetTop), up = innerHeight - eye.height > 90, root = document.documentElement;
  root.style.setProperty('--kb', (gap > 90 ? gap : 0) + 'px');
  root.style.setProperty('--vt', (up ? eye.offsetTop : 0) + 'px'); // a chat fills exactly what's left above the keyboard
  root.style.setProperty('--vh', up ? eye.height + 'px' : '100%');
  root.classList.toggle('typing', up);
  const box = cur?.classList.contains('chat') && $('.lines', cur);
  if (box && cur.low !== false) box.scrollTop = box.scrollHeight;
}
eye?.addEventListener('resize', fit);
eye?.addEventListener('scroll', fit);
document.addEventListener('focusout', () => setTimeout(() => !document.activeElement?.matches('input, textarea') && scrollTo(0, 0), 60));

// ---------- starting up ----------
function begin(to) {
  const r = to || where();
  setTimeout(offer, 900);
  stage.innerHTML = '';
  cur = null;
  if (route(r)) return;
  if (to) history.replaceState(history.state, '', '#' + to);
  trail = where() === 'home' ? ['home'] : ['home', where()];
  paint();
}
Store.onChange(why => {
  if (why === 'out') { welcome(); return toast('You\u2019ve been logged out here'); }
  if (S.bad) { toast(S.bad); S.bad = null; }
  if (gated('home') && S.db.me.homed) return homeDone($('[data-do=skip-home]', cur).dataset.to);
  if (!cur || cur.classList.contains('gate')) return;
  refresh();
  watch?.();
  openDue();
  offer();
  arrived();
  const id = open.at(-1)?.el.classList.contains('entry') && $('.entry [data-id]')?.dataset.id;
  if (id) loadPhoto(id);
});
// A newer TIKIT has arrived in the background. Switch to it when nothing is half done.
let newer = false, looked = Date.now();
async function renew() {
  const mid = open.length || D || !cur || gated('home') || document.activeElement?.matches('input, textarea') || $$('input', cur).some(i => i.value !== i.defaultValue);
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
    if (e.data?.sync) Store.sync();
  });
  document.addEventListener('visibilitychange', () => { // an app on the Home Screen can stay open for days
    if (document.visibilityState !== 'visible') return;
    if (S.db?.me.joined && S.bell !== true) Store.ring().catch(() => { }); // they may have just allowed notifications in Settings
    renew();
    if (Date.now() - looked > 12e5) { looked = Date.now(); navigator.serviceWorker?.controller?.postMessage('update'); }
  });
}
async function firstScreen() {
  const own = ownLink(where()), { flags } = S.db, out = () => SHARED && !S.db.me.joined, clean = to => history.replaceState(history.state, '', '#' + to);
  const closed = () => BROWSER === 'inside' && !installed() && out() && !flags.stay; // a browser that would forget them
  if (own && installed()) { // the icon's own address: it logs in the first time, and after that it's only the way in
    if (out() && !flags.knock && !Store.away.some(a => a.id === own[0])) await Store.carryOn(...own);
    clean('home');
  } else if (own && isMine(own)) {
    const then = jot.take();
    if (!then) await freshen();
    if (out()) return; // that login doesn't work any more, and the front page is up
    if (!then || then.step) return !then && S.db.me.homed ? homeDone('home') : homeStep(then?.to);
    clean(then.to);
  } else if (own && !closed()) { clean('home'); return claim(own); }
  if (!SHARED) return begin();
  if (await freshen() && installed()) { const to = where(); clean('home'); return bellStep(to); }
  let link = linkIn(where());
  if (link && installed() && dealt(link[2])) { clean('home'); link = null; }
  if (closed()) return inside();
  const k = flags.knock; // TIKIT got closed while they were waiting to be let in
  if (k && !k.code && (!link || k.to === where()) && (out() || Date.now() - k.at < 36e5)) return void atDoor();
  if (out()) return !link ? welcome() : link[1] === 'join' ? joining(link[2]) : adding(link[2]);
  // Someone might make an icon from Safari's own menu, without being shown how. It should open logged in too.
  if (!installed() && ['safari', 'other'].includes(BROWSER) && !S.db.me.homed && !bornMine() && navigator.onLine && jot.put({ to: where() })) return reloadAt(myLink());
  if (link && installed()) {
    if (link[1] === 'join') return joining(link[2], { icon: true });
    dealtWith(link[2]);
  }
  return link ? arrive(where()) : begin();
}
async function freshen() { // just logged in here, so everything has to arrive first
  const { me, flags } = S.db;
  if (!me.joined || !flags.fresh) return false;
  full(`${logo}<p class="lead">Opening your tabs</p>`);
  await Store.sync();
  delete flags.fresh;
  Store.save();
  return S.db.me.joined;
}
async function launch(kept) {
  const slow = [setTimeout(() => full(`${logo}<p class="lead">Opening TIKIT</p>`), 1500),
    setTimeout(() => full(`${logo}<h1>Still opening</h1><p class="lead">This phone is taking a while to open what\u2019s saved. Nothing is lost.</p><button class="big" data-do="reload">Try again</button>`), 9000)];
  const fresh = await Store.boot(kept?.db);
  slow.forEach(clearTimeout);
  if (fresh && window.TIKIT?.seed) Store.seed(window.TIKIT.seed);
  await firstScreen();
  if (kept?.draft) { // a half-written entry survives an update to the page
    const { step, who, ...d } = kept.draft;
    pad({ ...d, who: who && new Set(who) });
    if (step === 'split' || step === 'items') { D.step = step; redraw(); }
  }
  Store.startSync();
  if ('serviceWorker' in navigator && !PREVIEW)
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => setTimeout(() => reg.active?.postMessage('reader'), 4000)).catch(() => { });
  if (!installed() || !SHARED || !S.db.me.joined) return;
  if (!S.db.me.homed) act({ t: 'homed' });
  Store.ring().catch(() => { });
  navigator.storage?.persist?.().catch(() => { });
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ db: S.db, draft: D && { ...D, sheet: undefined, who: D.who && [...D.who] } }));
hot?.ready ? hot.ready(launch) : launch();
