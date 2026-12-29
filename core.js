// core.js: the sums. Nothing here touches the screen, so it can be tested on its own.
// Every amount is a whole number of cents.

export const CATS = [
  { id: 'food', name: 'Food and drink' },
  { id: 'petrol', name: 'Petrol and travel' },
  { id: 'cash', name: 'Cash' },
  { id: 'shopping', name: 'Shopping' },
  { id: 'misc', name: 'Misc' }
];

const HINTS = {
  food: /\b(food|dinner|lunch|brekk?ie|breakfast|brunch|pizza|burgers?|kebab|coffees?|beers?|pub|bar|drinks?|maccas|snacks?|groceries|takeaway|sushi|curry|chips|wine)\b/i,
  petrol: /\b(petrol|fuel|gas|diesel|servo|tolls?|parking|uber|taxi|bus|train|ferry|flights?|car|rental|hotel|airbnb|motel|campsite)\b/i,
  cash: /\b(cash|atm|lend|lent|loan|borrow(ed)?)\b/i,
  shopping: /\b(shop(ping)?|clothes|shoes|warehouse|gear|tools?|presents?|gifts?|tickets?)\b/i
};
export function guessCat(text) {
  for (const id in HINTS) if (HINTS[id].test(text)) return id;
  return null;
}
export const catName = c => c?.startsWith('x:') ? c.slice(2) : (CATS.find(k => k.id === c) || CATS[4]).name;

// ---------- money ----------
export function money(cents, sign = false) {
  const n = Math.abs(cents), c = n % 100;
  const whole = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const mark = cents < 0 ? '\u2212' : sign && cents > 0 ? '+' : '';
  return mark + '$' + whole + (c ? '.' + String(c).padStart(2, '0') : '');
}
export function toCents(text) {
  const m = String(text ?? '').replace(/[$,\s]/g, '').match(/^(\d{0,7})(?:\.(\d{0,2})\d*)?$/);
  if (!m || (!m[1] && !m[2])) return 0;
  return Number(m[1] || 0) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
export const fromCents = c => c % 100 ? (c / 100).toFixed(2) : String(c / 100);

// ---------- sums on the number pad ----------
// "15+22+40/2" in cents. Times and divide go before plus and minus, the same as an iPhone's calculator, and brackets go first.
// It's all whole numbers until the end, so it's never a cent out. A sum that can't be done, like dividing by 0, gives NaN.
export const isSum = text => /[-+*/(]/.test(text || '');
export function work(text) {
  const bits = String(text ?? '').match(/\d+\.?\d*|\.\d*|[-+*/()]/g) || [];
  let i = 0;
  const part = () => { // a number, or whatever's in brackets. Nothing if it hasn't been typed yet
    if (bits[i] === '(') { i++; const v = total(); if (bits[i] === ')') i++; return v; }
    return /^[\d.]/.test(bits[i] || '') ? [BigInt(toCents(bits[i++])), 100n] : null;
  };
  const product = () => {
    let v = part();
    while (v && /[*/]/.test(bits[i] || '')) {
      const by = bits[i++], w = part();
      if (!w) break;
      if (by === '/' && !w[0]) throw new RangeError('divided by 0');
      v = by === '*' ? [v[0] * w[0], v[1] * w[1]] : w[0] < 0n ? [-v[0] * w[1], v[1] * -w[0]] : [v[0] * w[1], v[1] * w[0]];
    }
    return v;
  };
  const total = () => {
    let v = product();
    while (v && /[-+]/.test(bits[i] || '')) {
      const plus = bits[i++] === '+', w = product();
      if (!w) break;
      v = [v[0] * w[1] + (plus ? w[0] : -w[0]) * v[1], v[1] * w[1]];
    }
    return v;
  };
  try {
    const [n, d] = total() || [0n, 1n], size = (n < 0n ? -n : n) * 200n;
    return Number((size + d) / (2n * d)) * (n < 0n ? -1 : 1); // half a cent rounds up
  } catch { return NaN; }
}
const SIGNS = { '+': ' + ', '-': ' \u2212 ', '*': ' \u00d7 ', '/': ' \u00f7 ' };
export const sumText = text => text.replace(/\d{4,}/g, n => n.replace(/\B(?=(\d{3})+$)/g, ',')).replace(/[-+*/]/g, s => SIGNS[s]);
// What's on the pad after one more key. Bracketed is what = does: it ties up everything so far, so the next key works on all of it.
export function press(text, key) {
  const num = text.match(/[\d.]*$/)[0], done = text.endsWith(')'); // the number being typed
  if (key === '<') return done ? text.slice(1, -1) : text.slice(0, -1);
  if (/^[-+*/]$/.test(key)) return text ? text.replace(/[-+*/.]$/, '') + key : '';
  if (key === '=') { const s = text.replace(/[-+*/.]+$/, ''); return done || !/[-+*/]/.test(s) ? s : `(${s})`; }
  if (done) return key === '.' ? '0.' : key; // a new number after = starts again
  if (key === '.') return num.includes('.') ? text : text + (num ? '' : '0') + '.';
  if (/\.\d\d$/.test(num) || !num.includes('.') && num.length >= 6) return text;
  return num === '0' ? text.slice(0, -1) + key : text + key;
}

// ---------- splitting ----------
// Shares always add back up to the total. Any odd cent goes to whoever is listed first.
export function evenSplit(cents, ids, first) {
  const list = first && ids.includes(first) ? [first, ...ids.filter(i => i !== first)] : ids;
  const base = Math.floor(cents / list.length);
  let odd = cents - base * list.length;
  const out = {};
  for (const id of list) out[id] = base + (odd-- > 0 ? 1 : 0);
  return out;
}
export function addShares(a, b) {
  const out = { ...a };
  for (const id in b) out[id] = (out[id] || 0) + b[id];
  return out;
}
export const sum = shares => Object.values(shares || {}).reduce((t, c) => t + c, 0);
export function itemShares(items) {
  let out = {};
  items.forEach((it, n) => {
    if (!it.who?.length) return;
    out = addShares(out, evenSplit(it.cents, it.who, it.who[n % it.who.length]));
  });
  return out;
}

// ---------- who owes whom ----------
export const isPaused = e => !!(e.dispute || e.scanBy);

// What one entry does: a list of "from owes to".
export function debtsOf(e, evenIfPaused = false) {
  if (e.gone || (isPaused(e) && !evenIfPaused)) return [];
  if (e.kind === 'swap') return (e.moves || []).map(m => ({ from: m.from, to: m.to, cents: m.cents }));
  const out = [];
  for (const id in e.shares || {}) {
    if (id === e.payer || !e.shares[id]) continue;
    // Works for payments too: whoever takes the money is now down by that much to whoever paid it.
    out.push({ from: id, to: e.payer, cents: e.shares[id] });
  }
  return out;
}

// What an entry is worth between two people, from "me" looking at "them".
// Above zero: they owe me. Below zero: I owe them.
export function effect(e, keyOf, me, them, evenIfPaused) {
  let c = 0;
  for (const d of debtsOf(e, evenIfPaused)) {
    const f = keyOf(d.from), t = keyOf(d.to);
    if (f === them && t === me) c += d.cents;
    else if (f === me && t === them) c -= d.cents;
  }
  return c;
}

// The whole story between two people: the net, what each owes, and every entry, newest first.
// "always" lets a tab list an entry that has no split yet, such as a receipt still to be scanned.
export function pairBook(entries, keyOf, me, them, always = () => false) {
  const rows = [];
  for (const e of entries) {
    if (e.gone) continue;
    const cents = effect(e, keyOf, me, them, true);
    if (cents || always(e)) rows.push({ e, cents, paused: isPaused(e) });
  }
  rows.sort((a, b) => a.e.at - b.e.at || (a.e.id < b.e.id ? -1 : 1));
  let they = 0, mine = 0, squareAt = 0, since = 0, was = 0;
  for (const r of rows) {
    if (r.paused) continue;
    const c = r.cents, settling = r.e.kind === 'pay' || r.e.kind === 'swap';
    if (settling) {
      if (c > 0) { mine -= c; if (mine < 0) { they -= mine; mine = 0; } }
      else { they += c; if (they < 0) { mine -= they; they = 0; } }
    } else if (c > 0) they += c;
    else mine -= c;
    const net = they - mine;
    if (!net) { they = mine = 0; squareAt = r.e.at; since = 0; }
    else if (Math.sign(net) !== Math.sign(was)) since = r.e.at;
    else if (r.e.kind === 'pay' && Math.sign(c) !== Math.sign(net)) since = r.e.at; // a payment restarts the week
    was = net;
  }
  return { net: they - mine, they, mine, rows: rows.reverse(), squareAt, since };
}

// ---------- trips ----------
export function tripBook(entries, keyOf, keys) {
  const net = new Map(keys.map(k => [k, 0])), share = new Map(keys.map(k => [k, 0])), pairs = new Map();
  let spent = 0;
  for (const e of entries) {
    if (e.gone || isPaused(e)) continue;
    if (e.kind === 'split' || e.kind === 'owe') {
      spent += e.cents;
      for (const id in e.shares) share.set(keyOf(id), (share.get(keyOf(id)) || 0) + e.shares[id]);
    }
    for (const d of debtsOf(e)) {
      const f = keyOf(d.from), t = keyOf(d.to);
      if (f === t) continue;
      net.set(f, (net.get(f) || 0) - d.cents);
      net.set(t, (net.get(t) || 0) + d.cents);
      const [a, b, c] = f < t ? [f, t, d.cents] : [t, f, -d.cents];
      pairs.set(a + '|' + b, (pairs.get(a + '|' + b) || 0) + c);
    }
  }
  const each = [];
  for (const [k, c] of pairs) {
    if (!c) continue;
    const [a, b] = k.split('|');
    each.push(c > 0 ? { from: a, to: b, cents: c } : { from: b, to: a, cents: -c });
  }
  each.sort((x, y) => y.cents - x.cents);
  return { net, share, spent, each, few: fewest(net) };
}

// The smallest possible number of payments that clears everybody.
// People are cut into as many groups that cancel out as possible; a group of n needs n - 1 payments.
export function fewest(net) {
  const ppl = [...net].filter(([, c]) => c).map(([id, c]) => ({ id, c }));
  const n = ppl.length;
  if (!n) return [];
  let groups = [ppl];
  if (n > 3 && n <= 14) {
    const size = 1 << n, total = new Float64Array(size), best = new Int8Array(size), pick = new Int8Array(size);
    for (let m = 1; m < size; m++) {
      const low = 31 - Math.clz32(m & -m);
      total[m] = total[m & (m - 1)] + ppl[low].c;
      let b = -1, p = 0;
      for (let i = 0; i < n; i++) if (m >> i & 1 && best[m ^ 1 << i] > b) { b = best[m ^ 1 << i]; p = i; }
      best[m] = b + (total[m] === 0 ? 1 : 0);
      pick[m] = p;
    }
    groups = [];
    for (let m = size - 1; m;) {
      if (total[m] === 0) groups.push([]);
      groups[groups.length - 1].push(ppl[pick[m]]);
      m ^= 1 << pick[m];
    }
  }
  const out = [];
  for (const g of groups) {
    const owe = g.filter(p => p.c < 0).map(p => ({ id: p.id, c: -p.c })).sort((a, b) => b.c - a.c);
    const get = g.filter(p => p.c > 0).map(p => ({ id: p.id, c: p.c })).sort((a, b) => b.c - a.c);
    let i = 0, j = 0;
    while (i < owe.length && j < get.length) {
      const c = Math.min(owe[i].c, get[j].c);
      if (c > 0) out.push({ from: owe[i].id, to: get[j].id, cents: c });
      if (!(owe[i].c -= c)) i++;
      if (!(get[j].c -= c)) j++;
    }
  }
  return out.sort((x, y) => y.cents - x.cents);
}

// The moves that turn "who owes whom now" into "who owes whom under the plan",
// without changing what anyone is up or down overall.
export function swapMoves(now, plan) {
  const d = new Map();
  const put = (list, k) => list.forEach(p => {
    const [a, b, c] = p.from < p.to ? [p.from, p.to, p.cents] : [p.to, p.from, -p.cents];
    d.set(a + '|' + b, (d.get(a + '|' + b) || 0) + c * k);
  });
  put(plan, 1);
  put(now, -1);
  const out = [];
  for (const [k, c] of d) {
    if (!c) continue;
    const [a, b] = k.split('|');
    out.push(c > 0 ? { from: a, to: b, cents: c } : { from: b, to: a, cents: -c });
  }
  return out;
}

// ---------- interest ----------
// Interest sits on one tik and has terms: { rate: 5, every: 'week', by, at, ok: { person: when }, done: { person: n } }.
// It only runs for someone once both they and whoever they owe have said yes.
export const owers = e => Object.keys(e.shares || {}).filter(p => p !== e.payer && e.shares[p] > 0);
export function runsFrom(e, person) {
  const ok = e.interest?.ok;
  return ok?.[e.payer] && ok[person] ? Math.max(ok[e.payer], ok[person]) : 0;
}
export function dueAt(from, every, n) {
  if (every !== 'month') return from + n * 7 * 864e5;
  const d = new Date(from), day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
}
export const interestOn = (cents, rate) => Math.round(cents * rate / 100);

// Works out every charge that has fallen due. Each one becomes a small tik of its own, tied to the first by "of".
// A charge is on the tik's amount, or on what's still owed between the two people if that's less.
// With interest on several tiks, the oldest takes its part of what's owed first, so nothing is charged twice.
// setup.sql does exactly the same for shared tabs.
export function accrue(entries, keyOf, now, newId) {
  const made = [], due = [], all = entries.filter(e => !e.gone);
  const on = all.filter(e => e.interest && e.kind !== 'interest');
  for (const e of on) for (const p of owers(e)) {
    const from = runsFrom(e, p);
    if (!from) continue;
    for (let n = (e.interest.done?.[p] || 0) + 1; dueAt(from, e.interest.every, n) <= now; n++) due.push({ e, p, n, at: dueAt(from, e.interest.every, n) });
  }
  due.sort((a, b) => a.at - b.at || a.e.at - b.e.at || (a.e.id < b.e.id ? -1 : 1));
  for (const { e, p, n, at } of due) {
    (e.interest.done ||= {})[p] = n;
    if (isPaused(e)) continue;
    const them = keyOf(p), me = keyOf(e.payer);
    let left = [...all, ...made].reduce((t, x) => t + (x.at < at && !stopped(x, all) ? effect(x, keyOf, me, them) : 0), 0);
    for (const o of on.filter(o => o !== e && !isPaused(o) && (o.at < e.at || (o.at === e.at && o.id < e.id)) && keyOf(o.payer) === me))
      for (const q of owers(o)) if (keyOf(q) === them && runsFrom(o, q) && runsFrom(o, q) < at) left -= Math.min(o.shares[q], Math.max(0, left));
    const cents = interestOn(Math.min(e.shares[p], Math.max(0, left)), e.interest.rate);
    if (cents > 0) made.push({ id: newId(), tab: e.tab, kind: 'interest', of: e.id, title: e.title, cat: e.cat, day: dayOf(at), cents, payer: e.payer, shares: { [p]: cents }, by: e.by, at, log: [], dispute: null, gone: null, scanBy: null });
  }
  return made;
}
// Interest follows its tik: if that's disputed or deleted, the interest on it stops counting too.
const stopped = (x, all) => {
  if (x.kind !== 'interest') return false;
  const first = all.find(e => e.id === x.of);
  return !first || !!first.gone || isPaused(first);
};
export function settleInterest(entries) {
  const by = new Map(entries.map(e => [e.id, e]));
  return entries.map(e => {
    if (e.kind !== 'interest') return e;
    const first = by.get(e.of);
    return !first || first.gone ? { ...e, gone: first?.gone || 1 } : isPaused(first) ? { ...e, dispute: e.dispute || first.dispute || { by: '', at: 0 } } : e;
  });
}

// ---------- the leaderboard ----------
// For each person: how many tiks they've run up, how much they've covered for others, and how quickly
// they square what they owe. Anything that brings a debt down counts as paying back, oldest debt first:
// handing over money, or covering something for the other person.
export function insights(entries, keyOf, keys) {
  const who = new Map(keys.map(k => [k, { key: k, tiks: 0, owed: 0, gave: 0, covered: 0, paid: 0, wait: 0, disputes: 0 }]));
  const at = k => who.get(k) || who.set(k, { key: k, tiks: 0, owed: 0, gave: 0, covered: 0, paid: 0, wait: 0, disputes: 0 }).get(k);
  const lines = new Map(), line = (a, b) => lines.get(a + '|' + b) || lines.set(a + '|' + b, []).get(a + '|' + b);
  const cats = {};
  let biggest = null;
  const take = (a, b, cents, each) => { // bring down what a owes b, oldest first; returns what's left of the amount
    const q = line(a, b);
    while (cents > 0 && q.length) {
      const c = Math.min(cents, q[0].cents);
      each(c, q[0].at);
      cents -= c;
      if (!(q[0].cents -= c)) q.shift();
    }
    return cents;
  };
  for (const e of [...entries].sort((a, b) => a.at - b.at)) {
    if (e.gone) continue;
    const said = new Set([e.dispute?.by, ...(e.log || []).map(l => l.was?.dispute?.by)].filter(Boolean));
    said.forEach(k => { if (who.has(keyOf(k))) at(keyOf(k)).disputes++; });
    if (isPaused(e) || e.kind === 'interest') continue;
    const debts = debtsOf(e).map(d => ({ a: keyOf(d.from), b: keyOf(d.to), cents: d.cents })).filter(d => d.a !== d.b);
    if (e.kind === 'swap') { // passing debts along isn't paying them, so they keep their age
      const old = new Map(), more = [];
      for (const d of debts) {
        const left = take(d.b, d.a, d.cents, (c, t) => { old.has(d.b) || old.set(d.b, []); old.get(d.b).push({ cents: c, at: t }); });
        if (left) more.push({ ...d, cents: left });
      }
      for (const d of more) {
        let c = d.cents;
        const pool = old.get(d.a) || [];
        while (c > 0) {
          const p = pool[0] || { cents: c, at: e.at }, n = Math.min(c, p.cents);
          line(d.a, d.b).push({ cents: n, at: p.at });
          c -= n;
          if (pool[0] && !(pool[0].cents -= n)) pool.shift();
        }
        line(d.a, d.b).sort((x, y) => x.at - y.at);
      }
      continue;
    }
    if (e.kind !== 'pay') {
      cats[e.cat] = (cats[e.cat] || 0) + e.cents;
      if (!biggest || e.cents > biggest.cents) biggest = e;
    }
    for (const d of debts) {
      if (e.kind !== 'pay') { at(d.a).tiks++; at(d.a).owed += d.cents; at(d.b).gave++; at(d.b).covered += d.cents; }
      const left = take(d.b, d.a, d.cents, (c, t) => { const p = at(d.b); p.paid += c; p.wait += c * (e.at - t); });
      if (left && e.kind !== 'pay') line(d.a, d.b).push({ cents: left, at: e.at });
    }
  }
  const all = [...who.values()].filter(p => p.tiks || p.covered || p.paid || p.disputes);
  const by = (list, f) => list.sort((a, b) => f(a, b) || (a.key < b.key ? -1 : 1));
  return {
    least: by(all.slice(), (a, b) => a.tiks - b.tiks || a.owed - b.owed),
    fastest: by(all.filter(p => p.paid), (a, b) => a.wait / a.paid - b.wait / b.paid),
    slow: all.filter(p => !p.paid && p.tiks),
    generous: by(all.filter(p => p.covered), (a, b) => b.covered - a.covered),
    disputes: by(all.filter(p => p.disputes), (a, b) => b.disputes - a.disputes),
    cats: Object.entries(cats).sort((a, b) => b[1] - a[1]), biggest
  };
}
export function waitText(ms) {
  const d = ms / 864e5;
  if (d < 1) return 'Same day';
  if (d < 14) { const n = Math.round(d); return n + (n === 1 ? ' day' : ' days'); }
  if (d < 70) return Math.round(d / 7) + ' weeks';
  return Math.round(d / 30.4) + ' months';
}

// ---------- dates ----------
export const dayOf = (t = Date.now()) => {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayText(day, now = Date.now()) {
  if (day === dayOf(now)) return 'Today';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day === dayOf(y)) return 'Yesterday';
  const [yr, m, d] = day.split('-').map(Number);
  return d + ' ' + MONTHS[m - 1] + (yr === new Date(now).getFullYear() ? '' : ' ' + yr);
}
export function ago(t, now = Date.now()) {
  const m = Math.round((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24);
  return d < 7 ? d + (d === 1 ? ' day ago' : ' days ago') : dayText(dayOf(t), now);
}

// ---------- reading a receipt ----------
const SKIP = /\b(sub\s?-?total|total|tax|gst|vat|change|tender(ed)?|cash|eftpos|visa|master\s?card|amex|card|balance|amount\s+(due|paid)|approved|rounding|savings|credit|debit|payment|paid|points?)\b/i;
const DULL = /\b(abn|acn|ph(one)?|tel|table|order|invoice|receipt|date|time|server|cashier|guests?|covers?|thank|www|\.com|surname|terminal|account|ref(erence)?|street|st|road|rd)\b/i;
const EXTRA = /\b(tip|gratuity|surcharge|service|delivery|discount|less)\b/i;
const PRICE = /(-\s?)?\$?\s?([0-9OoIlSB]{1,5})\s?[., ]\s?([0-9OoIlSB]{2})(?![0-9])\s*(-|[A-Za-z*#]{0,2})\s*$/;
const digits = s => s.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8');

// The reader sees a receipt as a column of names and a column of prices. This puts each row back together
// from where the words sit on the page, allowing for a photo taken at a slight angle.
export function rowsOf(words, lines) {
  const ws = words.filter(w => w.text.trim() && w.bbox.x1 > w.bbox.x0).map(({ text, bbox: b }) => ({ text: text.trim(), x: b.x0, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, h: b.y1 - b.y0 }));
  if (!ws.length) return '';
  const mid = list => list.sort((a, b) => a - b)[list.length >> 1];
  const slopes = lines.map(l => l.baseline).filter(b => b && b.x1 - b.x0 > 150).map(b => (b.y1 - b.y0) / (b.x1 - b.x0));
  const lean = slopes.length ? mid(slopes) : 0, tall = mid(ws.map(w => w.h));
  ws.forEach(w => { w.y = w.cy - w.cx * lean; });
  ws.sort((a, b) => a.y - b.y);
  const rows = [];
  for (const w of ws) {
    const r = rows.at(-1);
    if (r && w.y - r.y < tall * .62) { r.list.push(w); r.y += (w.y - r.y) / r.list.length; } else rows.push({ y: w.y, list: [w] });
  }
  return rows.map(r => r.list.sort((a, b) => a.x - b.x).map(w => w.text).join(' ')).join('\n');
}

export function readReceipt(text) {
  const items = [];
  let total = 0, title = '', carry = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/[|_~=«»]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (!line) continue;
    const m = line.match(PRICE);
    if (!m || !/\d/.test(m[2] + m[3])) {
      if (!title && !items.length && /^[A-Za-z0-9&' .-]*[A-Za-z]{4}[A-Za-z0-9&' .-]*$/.test(line) && !SKIP.test(line) && !DULL.test(line)) title = tidy(line);
      carry = /[A-Za-z]{3}/.test(line) && !SKIP.test(line) && !(DULL.test(line) && /\d/.test(line)) && line.length < 40 ? line : '';
      continue;
    }
    let cents = Number(digits(m[2])) * 100 + Number(digits(m[3]));
    if (m[1] || m[4] === '-') cents = -cents;
    const before = line.slice(0, m.index).trim();
    if (/total|amount\s+due|balance\s+due/i.test(before) && !/sub/i.test(before)) total = Math.max(total, cents);
    if (SKIP.test(before)) { carry = ''; continue; }
    let name = tidy(before.replace(/\s*[@x]\s*\$?\d+[.,]\d{2}\s*(ea(ch)?)?$/i, ''));
    if (carry && (!/[A-Za-z]{2}/.test(name) || /^[a-z]/.test(name))) name = tidy(carry + (name ? ' ' + name : ''));
    carry = '';
    if (!/[A-Za-z]{2}/.test(name) || !cents || Math.abs(cents) > 500000) continue;
    // "2 x Burger $44" becomes two burgers at $22, so they can go to different people.
    const many = name.match(/^(\d{1,2})\s*[x\u00d7@]?\s+(?=[A-Za-z]{2})/i), n = many ? Number(many[1]) : 1;
    if (many && (n === 1 || (n <= 6 && cents % n === 0))) name = tidy(name.slice(many[0].length));
    const each = many && n > 1 && n <= 6 && cents % n === 0 ? n : 1;
    for (let i = 0; i < each; i++) items.push({ name, cents: cents / each, extra: EXTRA.test(name) || cents < 0 });
  }
  return { items, total, title: title.length > 2 && title.length < 32 ? title : '' };
}
function tidy(s) {
  s = s.replace(/[.\-:*'"`,;]+$/g, '').replace(/^[^A-Za-z0-9]+/, '').replace(/\s{2,}/g, ' ').trim();
  if (s.length > 3 && s === s.toUpperCase()) s = s[0] + s.slice(1).toLowerCase();
  return s.slice(0, 40);
}
