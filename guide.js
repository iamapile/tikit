// guide.js: the walkthrough, and how to do everything. It's all pretend in here, so nothing touches anyone's real tabs.

// ---------- the simple settle picture ----------
// Three friends in a triangle. The debt goes through the one in the middle, until everyone says yes and it goes straight across.
// The three sentences under it light up as it plays, and they're always there to read. yes: who's agreed so far, for a real
// one, or nothing to play everyone agreeing. rest: what's still owed on the first two lines after. Gives back a way to stop it.
export function relay(root, { icon, calm, faces, names, sums, rest = [], says, yes }) {
  const spots = ['p', 'm', 'q'], line = (cls, d, tip) => `<g class="${cls}"><path pathLength="1" d="${d}"/><path class="tip" d="${tip}"/></g>`;
  root.innerHTML = `<div class="relay"><div class="tri"><svg viewBox="0 0 340 214" aria-hidden="true">${line('a' + (rest[0] ? ' stays' : ''), 'M83.5 130 138 85.8', 'M124.5 85 138.5 84.8 135.4 98.4')}${line('b' + (rest[1] ? ' stays' : ''), 'M202 86 256.5 130', 'M253.9 117.4 257 131 243 130.8')}${line('c', 'M94 154H244', 'M233 144 246 154 233 164')}
      <g class="coin"><circle r="12"/><text y="5.5">$</text></g></svg>
      ${spots.map((s, i) => `<p class="${s}${yes?.[i] ? ' yes' : ''}">${faces[i]}<i class="ok">${icon('tick')}</i>${names[i] === 'You' ? '' : `<b>${names[i]}</b>`}</p>`).join('')}${['a', 'b', 'c'].map((s, i) => `<em class="${s}${sums[i] === '?' ? ' huh' : ''}${rest[i] ? ' stays' : ''}">${sums[i]}${rest[i] ? `<b>${rest[i]}</b>` : ''}</em>`).join('')}</div>
    <ol class="says">${says.map(t => `<li>${t}</li>`).join('')}</ol></div>`;
  const box = root.firstElementChild, coin = box.querySelector('.coin'), all = [...box.querySelectorAll('.tri p')], lines = box.querySelectorAll('.says li');
  let timers = [], run = null;
  const at = (...on) => { box.className = 'relay ' + on.join(' '); lines.forEach((l, i) => l.classList.toggle('lit', on.includes('s' + (i + 1)))); };
  const quit = () => { timers.forEach(clearTimeout); timers = []; run?.cancel(); };
  if (calm) { at('a', 'b', 'c', 'across', 's1', 's2', 's3'); return quit; }
  const spin = (path, ms) => { run?.cancel(); run = coin.animate(path.map(([x, y, o = 1], i) => ({ transform: `translate(${x}px, ${y}px)`, opacity: o, offset: i / (path.length - 1), easing: 'cubic-bezier(.45, 0, .3, 1)' })), { duration: ms, fill: 'both' }); };
  (function play() {
    let t = 0;
    const then = (wait, f) => timers.push(setTimeout(f, t += wait));
    timers = [];
    at();
    run?.cancel();
    if (!yes) all.forEach(p => p.classList.remove('yes'));
    then(450, () => at('a', 's1'));
    then(1700, () => at('a', 'b', 's1', 's2'));
    then(1700, () => spin([[54, 154, 0], [62, 147], [170, 60], [278, 147], [286, 154, 0]], 2300)); // the long way
    then(2300, () => { });
    if (!yes) for (const p of all) then(330, () => p.classList.add('yes'));
    then(yes ? 100 : 750, () => at('a', 'b', 'c', 'across', 's1', 's2', 's3'));
    then(1100, () => spin([[54, 154, 0], [66, 154], [274, 154], [286, 154, 0]], 1300)); // straight there
    then(4300, play);
  })();
  return quit;
}
// Pretend people, for explaining it.
export const example = kit => ({
  ...kit, faces: ['<i class="dot you">You</i>', '<i class="dot" style="--h:205">SA</i>', '<i class="dot" style="--h:312">MA</i>'], names: ['You', 'Sam', 'Max'],
  sums: ['$20', '$20', '$20'], says: ['You owe Sam $20', 'Sam owes Max $20', 'So you pay Max, and that clears both'], yes: null
});

// ---------- the walkthrough ----------
const CARD = [340, 404]; // each picture is drawn at this size, then scaled to fit the phone

export function tour(root, kit, { you, them, keeper, admin, end, done }) {
  const { icon, tee, big, money, tone, WARN, roll, calm } = kit;
  let step = 0, timers = [], playing = null;
  const later = (ms, f) => { if (calm) f(); else timers.push(setTimeout(f, ms)); };
  const quit = () => { timers.forEach(clearTimeout); timers = []; playing?.(); playing = null; };
  const el = html => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };

  // A tab with a friend, made of the same pieces as the real thing.
  function tab(name, { mine = 'You owe', show = 3 } = {}) {
    const box = el(`<div class="demo"><p class="lead"></p><p class="net even" data-cents="0">${big(0)}</p>${tee(0, 0, mine, `${name} owes`)}<ol class="stem"></ol></div>`), tiks = [];
    const q = s => box.querySelector(s), T = q('.tee'), stem = q('.stem');
    const twig = t => el(t.off ? `<ol><li class="stop"><button tabindex="-1">${WARN}<span class="txt"><b>${t.what}, <s>${money(t.c, true)}</s></b><span>${name} disputes this, so it isn\u2019t counted</span></span></button></li></ol>`
      : t.paid ? `<ol><li class="paid"><button tabindex="-1"><b>${t.what}</b></button></li></ol>`
        : `<ol><li class="twig ${tone(t.c)}"><button tabindex="-1" style="--w:${Math.min(100, Math.max(8, Math.abs(t.c) / 36)).toFixed(1)}%"><i></i><b>${money(t.c, true)}</b><span>${t.what}</span></button></li></ol>`).firstElementChild;
    function count() {
      let left = 0, right = 0;
      for (const t of tiks) if (!t.off && !t.paid) t.c > 0 ? right += t.c : left -= t.c;
      if (tiks.some(t => t.paid)) left = right = 0;
      const [l, r] = box.querySelectorAll('.w'), beam = q('.beam'), n = q('.net'), was = Number(n.dataset.cents), now = right - left;
      for (const [w, c] of [[l, left], [r, right]]) { w.classList.toggle('nil', !c); w.querySelector('b').textContent = money(c); }
      beam.classList.toggle('hasl', !!left);
      beam.classList.toggle('hasr', !!right);
      T.style.setProperty('--tilt', left + right ? ((right - left) / (right + left) * 7).toFixed(2) : 0);
      q('.lead').textContent = now > 0 ? `${name} owes you` : now < 0 ? `You owe ${name}` : `You and ${name} are square`;
      n.dataset.cents = now;
      n.className = 'net ' + tone(now);
      if (calm || was === now || !box.isConnected) n.innerHTML = big(now); else roll(n, was, now);
    }
    return {
      box,
      add(what, c, more) { const t = { what, c, ...more }, li = t.li = twig(t); tiks.unshift(t); li.classList.add('lands'); stem.prepend(li); while (stem.children.length > show) stem.lastChild.remove(); count(); return t; },
      change(t, more) { Object.assign(t, more); const li = twig(t); t.li.replaceWith(li); t.li = li; li.classList.add('turns'); count(); }
    };
  }
  const phone = (who, inside = '') => el(`<figure class="ph"><div>${inside}</div><figcaption>${who}</figcaption></figure>`);
  const buttons = html => el(`<div class="try">${html}</div>`);

  const STEPS = [
    { title: 'See who owes who', say: 'What you owe goes on the left. What your friend owes goes on the right. The T tips to the bigger side.',
      draw(card) {
        const t = tab(them);
        card.append(t.box);
        later(500, () => t.add('Cash', 3600));
        later(1500, () => t.add('Petrol', -2000));
        later(2600, () => t.add('Pizza', 1800));
      } },
    { title: 'Add a tik', say: 'A tik is one line on the tab. Put in how much and what it was for, then tap who owes it. Have a go.',
      draw(card) {
        const t = tab(them, { show: 1 }), list = [['Pizza', 1800], ['Coffee', 600], ['Petrol', 2500], ['Movie tickets', 1400], ['Lunch', 1200], ['Parking', 900]];
        let i = 0;
        const ask = buttons(`<p><b></b><span></span></p><div class="ways"><button class="way out"><i>\u2212</i>I owe ${them}</button><button class="way in"><i>+</i>${them} owes me</button></div>`);
        const next = () => { const [what, c] = list[i % list.length], p = ask.firstElementChild; p.children[0].textContent = money(c); p.children[1].textContent = what; if (i) p.animate?.([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], calm ? 0 : 260); };
        ask.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const [what, c] = list[i % list.length]; t.add(what, b.matches('.in') ? c : -c); i++; next(); });
        next();
        card.append(t.box, ask);
      } },
    { title: 'You both see it', say: 'Invite your friend with their username or a link. Then you can both add to the tab, see the same thing, and chat about it.',
      draw(card) {
        const a = tab(them, { show: 2 }), b = tab(you, { show: 2 }), A = phone('Your phone'), B = phone(`${them}\u2019s phone`);
        A.firstElementChild.append(a.box); B.firstElementChild.append(b.box);
        const pair = el('<div class="pair"></div>');
        pair.append(A, B);
        card.append(pair);
        const both = (what, c, first, second) => { first.add(what, first === a ? c : -c); later(650, () => second.add(what, second === a ? c : -c)); };
        later(500, () => both('Cash', 3600, a, b));
        later(2100, () => both('Petrol', -2000, b, a));
        later(3700, () => both('Pizza', 1800, a, b));
      } },
    { title: 'Not right? Say so', say: 'Dispute a tik and it stops counting until you\u2019ve sorted it out. And if you delete one of yours by mistake, you can bring it back.',
      draw(card) {
        const t = tab(them, { show: 2 });
        t.add('Petrol', -2000);
        const pizza = t.add('Pizza', 5400), b = buttons(`<button class="big">Dispute it</button>`), press = b.firstElementChild;
        press.addEventListener('click', () => { t.change(pizza, { off: !pizza.off }); press.textContent = pizza.off ? 'It\u2019s fine, count it' : 'Dispute it'; });
        card.append(t.box, b);
      } },
    { title: 'Settle up', say: 'Pay each other however you like, then mark it paid. TIKIT keeps count, but it never moves your money. In a group, it finds the fewest payments.',
      draw(card) {
        const t = tab(them, { show: 2 });
        t.add('Petrol', -2000); t.add('Pizza', 5400);
        const b = buttons(`<button class="big">${them} paid me $34</button>`), press = b.firstElementChild;
        press.addEventListener('click', () => {
          press.disabled = true;
          t.add(`${them} paid you $34`, 0, { paid: true });
          later(650, () => { const s = el(`<div class="stamp"><span>${icon('tick')}</span><b>All square</b></div>`); card.append(s); });
        });
        card.append(t.box, b);
      } },
    { title: 'Simple settle', say: 'When a debt goes through someone in the middle, skip them. It only happens if all three of you say yes.',
      draw(card) {
        const box = el('<div class="slot"></div>');
        card.append(box);
        playing = relay(box, example({ icon, calm }));
      } },
    { title: admin ? 'Getting friends back in' : 'Getting back in', say: admin ? 'There\u2019s no password. When a friend\u2019s locked out, they type their username and a number comes up. Tap the same number on your phone, and they\u2019re back in.' : `There\u2019s no password. Type your username and a number comes up. Tap the same number where you\u2019re still logged in, or ask ${keeper || 'a friend'} to, and everything\u2019s back.`,
      draw(card) {
        const who = admin ? them : you; // whoever's logging in
        const A = phone(admin ? `${them}\u2019s phone` : 'Your new phone'), B = phone(admin ? 'Your phone' : `${keeper || them}\u2019s phone`), a = A.firstElementChild, b = B.firstElementChild, pair = el('<div class="pair"></div>'), user = '@' + who.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 9);
        pair.append(A, B);
        card.append(pair);
        const lit = p => { A.classList.toggle('dim', p === B); B.classList.toggle('dim', p === A); };
        const nums = `<div class="mini-nums"><i>12</i><i class="yes">47</i><i>83</i></div>`;
        const number = '<h4>Your number</h4><p class="num">47</p><p class="say">Waiting</p>', which = `<h4>Which number does ${who} see?</h4>${nums}`;
        if (calm) { a.innerHTML = number; b.innerHTML = which; b.querySelector('.yes').classList.add('hit'); return; }
        (function play() {
          a.innerHTML = `<h4>Log in</h4><p class="typed"><span></span></p><p class="press">Log in</p>`;
          b.innerHTML = `<h4>TIKIT</h4><p class="bone"></p><p class="bone"></p><p class="bone short"></p>`;
          lit(A);
          const box = a.querySelector('.typed span');
          [...user].forEach((c, i) => later(500 + i * 110, () => { box.textContent += c; }));
          later(1900, () => a.querySelector('.press').classList.add('hit'));
          later(2300, () => { a.innerHTML = number; });
          later(3000, () => { lit(B); b.innerHTML = `<p class="note1">${icon('person')}<span>${who} is logging in</span></p><p class="bone"></p><p class="bone short"></p>`; });
          later(4100, () => { b.innerHTML = which; });
          later(5400, () => b.querySelector('.yes').classList.add('hit'));
          later(6100, () => {
            const t = tab(admin ? you : them, { show: 2 }), way = admin ? -1 : 1;
            A.classList.remove('dim');
            b.innerHTML = `<p class="done">${icon('tick')}</p><h4>${who} is in</h4>`;
            a.innerHTML = '';
            a.append(t.box);
            t.add('Petrol', -2000 * way); t.add('Pizza', 5400 * way);
          });
          later(10500, play);
        })();
      } }
  ];

  root.innerHTML = `<header><button class="glass" data-tour="back" aria-label="Back">${icon('back')}</button><p class="dots" aria-hidden="true">${STEPS.map(() => '<i></i>').join('')}</p><button class="link" data-tour="skip">Skip</button></header>
    <div class="scene"><div class="card"></div></div>
    <div class="tell"><h2 tabindex="-1"></h2><p></p></div><footer><button class="big" data-tour="next"></button></footer>`;
  const $ = q => root.querySelector(q), scene = $('.scene');
  const fit = () => { const k = Math.min(scene.clientWidth / CARD[0], scene.clientHeight / CARD[1], 1.16); scene.style.setProperty('--k', k.toFixed(3)); };
  const sizes = new ResizeObserver(fit);
  sizes.observe(scene);
  function go(n) {
    if (n < 0) return;
    if (n >= STEPS.length) return finish(true);
    quit();
    const s = STEPS[n], card = document.createElement('div'), last = n === STEPS.length - 1;
    card.className = 'card' + (n > step ? ' ahead' : n < step ? ' behind' : '');
    step = n;
    $('.card').replaceWith(card);
    fit();
    s.draw(card);
    $('.tell h2').textContent = s.title;
    $('.tell p').textContent = s.say;
    $('[data-tour=next]').textContent = last ? end : 'Next';
    $('[data-tour=back]').classList.toggle('off', !n);
    $('[data-tour=skip]').classList.toggle('off', last);
    root.querySelectorAll('.dots i').forEach((d, i) => { d.className = i < n ? 'been' : i === n ? 'on' : ''; });
    root.setAttribute('aria-label', `Walkthrough, ${n + 1} of ${STEPS.length}`);
    $('.tell h2').focus({ preventScroll: true });
  }
  const finish = all => { stop(); done(all); };
  let x0 = null, y0 = 0;
  root.addEventListener('click', e => { const b = e.target.closest('[data-tour]'); if (b) b.dataset.tour === 'skip' ? finish(false) : go(step + (b.dataset.tour === 'next' ? 1 : -1)); });
  root.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
  root.addEventListener('pointerup', e => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !(dx < 0 && step === STEPS.length - 1)) go(step + (dx < 0 ? 1 : -1));
  });
  root.addEventListener('keydown', e => { if (e.key === 'ArrowRight' && step < STEPS.length - 1) go(step + 1); if (e.key === 'ArrowLeft') go(step - 1); });
  const stop = () => { quit(); sizes.disconnect(); };
  go(0);
  return stop;
}

// ---------- how to do everything ----------
// Each one is a question, at most four short steps, and a button that goes there. The words in <b> are what's written on the
// real buttons, and a test checks that they still are.
export function how({ on, app, browser, keeper, admin, icon, homeSteps }) { // on: logged in. app: opened from the Home Screen
  const person = icon('person'), more = icon('more'), who = keeper ? `<em>${keeper}</em>` : 'a friend';
  const tabs = ['Using a tab', [
    { id: 'add', q: 'Add something someone owes', s: ['Open your tab with them and tap <b>Add</b>.', 'Type how much, and what it was for.', 'Tap who owes it. It shows on both your phones.'], note: 'The number pad does sums. After a big shop, put in their things, plus half of what you shared: 15 + 22 + 40 \u00f7 2.', go: ['Add something', 'add'] },
    { id: 'scan', q: 'Scan a receipt', s: ['Tap <b>Add</b>, then <b>Scan receipt</b> at the top. It works one-on-one and in groups.', 'Tap a person, then what they had. For things people shared, tap <b>Shared</b> first.', 'Anything left? Pick who shares it at the bottom, then tap <b>Split it with \u2026</b>'], note: 'Someone wasn\u2019t there? Tap <b>Shared</b> and take them out. If it\u2019s saved already, tap it, then <b>Edit</b> and <b>Next</b>.', go: ['Scan one', 'add'] },
    { id: 'start', q: 'Start a tab with someone', s: ['On the first screen, tap <b>Start a tab with someone</b>.', 'Type their name. You can use the tab on your own for as long as you like.', 'When you want them to see it too, tap <b>Invite</b> on it.'], go: ['Start a tab', 'new-friend'] },
    { id: 'invite', q: 'Get a friend onto a tab', s: ['Open the tab and tap <b>Invite</b>.', 'If they have TIKIT, type their username. If they don\u2019t, send them the link.', 'Once they say yes, the tab\u2019s on both your phones.'], note: 'Together right now? Tap <b>Start a tab with someone</b>, then <b>Scan a code</b> or <b>Bump phones</b>.' },
    { id: 'request', q: 'Request a tik', s: ['Open your tab with them, tap <b>Add</b>, then <b>Request</b>.', 'Say what it\u2019s for, and who owes it. If only they know how much, leave the amount out.', 'They say yes, or put in how much. Then it\u2019s on the tab.'], note: 'It\u2019s a dashed line until they answer, and it doesn\u2019t count. In a group, ask whoever paid.', go: ['Request something', 'request'] },
    { id: 'split', q: 'Split a bill', s: ['Tap <b>Add</b>, type the total, then tap <b>Split</b>. In a group, tap <b>Next</b>.', 'Pick who paid. Leave <b>Even split</b> ticked, and untick anyone who wasn\u2019t in it.', 'If people had different things, untick <b>Even split</b> and type what each person owes.'], go: ['Split something', 'add'] },
    { id: 'group', q: 'Share costs in a group', s: ['On the first screen, tap <b>Start a group tab</b>, and put everyone in.', 'Everyone adds what they paid for.', 'Tap <b>Settle up</b> to see who pays who, in the fewest payments.'], go: ['Start a group tab', 'new-trip'] },
    { id: 'pay', q: 'Pay someone back', s: ['Open the tab and tap <b>Settle up</b>. Their bank number\u2019s there to copy.', 'Pay them in your bank\u2019s app. TIKIT never moves money.', 'Come back and tap <b>I paid \u2026</b> to take it off the tab.'] },
    { id: 'simple', q: 'Simple settle, for three friends', scene: true, s: ['Open your tab with one of them, and tap <b>Settle up</b>, then <b>Simple settle</b>.', 'Pick who else is in it. All three of you need a one-on-one tab with each other.', 'TIKIT asks them. Once everyone\u2019s said yes, the tabs change by themselves.'], note: 'Nobody pays more than they owed before, and nobody sees what\u2019s on a tab they aren\u2019t on. You see an amount once whoever owes it says yes.' },
    { id: 'chat', q: 'Message a friend, or a group', s: [`Open the tab and tap ${icon('chat')} at the bottom.`, 'Type your message and tap the arrow.', 'To ask about one tik, tap the tik, then <b>Ask about this</b>.'], note: `Only the people on that tab can see it, once they\u2019ve joined. To stop the notifications, open the chat, tap ${more}, then <b>Mute</b>.`, go: ['Open my chats', 'go', { to: 'chats' }] },
    { id: 'wrong', q: 'Something on a tab is wrong', s: ['Tap the tik, then <b>Dispute this</b>.', 'It stops counting, and whoever added it gets told.', 'They can fix it, or you can tap <b>It\u2019s fine, count it</b>.'] },
    { id: 'delete', q: 'Change, delete or bring back a tik', s: ['Tap a tik you added, then <b>Edit</b> or <b>Delete</b>.', 'Deleted ones are at the end of the tab. Tap <b>Show \u2026 deleted tiks</b>.', 'Tap one of yours, then <b>Bring it back</b>.'] },
    { id: 'interest', q: 'Charge interest', s: ['Tap the tik, then <b>Add interest</b>.', 'Pick how much, and how often.', 'It only starts if the other person agrees.'] },
    { id: 'board', q: 'The leaderboard', s: [`Tap ${icon('podium')} at the top. <b>Everyone</b> is the public one.`, 'It shows usernames and places, never amounts.', 'To come off it, untick <b>Put me on the leaderboard</b>, there or in Settings.'], go: ['Open it', 'go', { to: 'board' }] },
    { id: 'leave', q: 'Remove a tab, or leave one', s: [`Open it and tap ${more}.`, '<b>Remove this tab</b> takes it away for everyone, if you started it.', '<b>Leave this tab</b> only takes it off your phone.'] },
    { id: 'block', q: 'Block someone', s: [`Open your tab with them, tap ${more}, then <b>Block \u2026</b>`, 'They can\u2019t message you, request tiks, or start a tab with you. Your tab with them goes out of sight, and they aren\u2019t told.', `Changed your mind? Tap ${person}, then <b>Blocked people</b>. The tab comes back with everything on it.`], note: 'If you\u2019re in a group together, you both stay in it.' }
  ]];
  const getIn = ['Getting in', [
    { id: 'back', q: 'I can\u2019t get in, or my tabs are gone', s: [on ? 'Tap <b>Log in</b> below and type your username.' : 'Tap <b>I have an account</b> and type your username.',
      `A number comes up. Open TIKIT anywhere you\u2019re still logged in${admin ? '' : `, or ask ${who} to open it`}.`, 'Tap <b>\u2026 is logging in</b> at the top, then the same number. Everything\u2019s back.'],
      note: admin ? 'You\u2019re an admin, so nobody else can let you in. Save your private link, so you\u2019ve always got a way back.'
        : `Your tabs are never lost. If they\u2019re missing, you\u2019re in a different account. Can\u2019t remember your username? A friend can see it at the top of the ${more} menu on your tab.`, go: ['Log in', 'log-in'] },
    admin ? { id: 'let-in', q: 'Let someone back in', s: ['Tell them to open TIKIT, tap <b>I have an account</b>, and type their username.', 'Tap <b>\u2026 is logging in</b> at the top of your first screen.', 'Ask which number they see, and tap it. If they aren\u2019t logging in right now, it isn\u2019t them.'] }
      : { id: 'let-in', q: 'My friend can\u2019t get in', s: [`Open your tab with them, tap ${more}, then <b>\u2026 can\u2019t get in</b>. Send them the link.`, 'They tap their name, and a number comes up.', 'Tap <b>\u2026 is logging in</b> at the top of your first screen, then the number they tell you.'], note: keeper ? `If it doesn\u2019t show up on your phone, ${who} can do it.` : '' },
    { id: 'used', q: 'A link says the tab\u2019s already shared', s: ['That\u2019s fine. It usually means you\u2019ve opened it before, on another phone or in another app.', 'Tap your name to log in, and the tab opens.'] },
    { id: 'else', q: 'Use TIKIT on another phone, or in Safari too', s: ['Open TIKIT there, tap <b>I have an account</b>, and type your username.', 'It shows a number. Here, tap <b>\u2026 is logging in</b> at the top, then the same number.'], go: ['Show me', 'log-in-else'] },
    { id: 'out', q: 'Log out, or switch accounts', s: [`Tap ${person}, then <b>Log out</b> at the bottom.`, 'To be someone else, tap <b>Use another account</b>.', 'To come back, tap your name.'], go: ['Log out', 'log-out'] },
    { id: 'lost', q: 'Be ready in case I lose my phone', s: [`Tap ${person}, then <b>Log in elsewhere</b>.`, 'Tap <b>Copy my private link</b>, and save it in your Notes.', 'Opening it on a new phone logs you straight in, so don\u2019t send it to anyone.'], go: ['Show me', 'log-in-else'] },
    ...admin ? [{ id: 'admin', q: 'Look after accounts', s: [`Tap ${person}, then <b>Accounts</b>.`, 'Tap someone to delete an empty account, or take them off the leaderboard.'], note: 'You can see usernames and when people last opened TIKIT. You can\u2019t see their tabs or their chats.', go: ['Show me', 'go', { to: 'people' }] }] : []
  ]];
  const setUp = ['Setting up', [
    { id: 'home', q: 'Put TIKIT on my Home Screen', s: app ? ['It\u2019s there already. That\u2019s where you opened it from.'] : homeSteps, ...(browser && !app && on ? { go: ['Show me', 'home-screen'] } : {}) },
    { id: 'bell', q: 'Get notifications for messages and tiks', s: ['Open TIKIT from your Home Screen. iPhones only allow them there.', `Tap ${person}, then tick <b>Tell me what\u2019s new</b>.`, 'Still nothing? In your iPhone\u2019s Settings, tap Notifications, then TIKIT, and turn on Allow Notifications.'], note: 'Your friends have to turn them on too, on their own phones.' },
    { id: 'bank', q: 'Let friends see my bank number', s: [`Tap ${person} and type it under <b>Your bank number</b>.`, 'Friends you share a tab with see it when they go to pay you.'], go: ['Add it', 'bank-edit', { id: 'me' }] },
    ...keeper && !admin ? [{ id: 'keeper', q: `What ${keeper} can see`, s: [`${keeper} looks after TIKIT, so they can let you back in, and delete accounts with nothing on them.`, 'They can see your username, and when you last opened TIKIT.', 'They can\u2019t see your bank number, your chats, or anything on tabs they aren\u2019t on.', 'If they ever let someone into your account, TIKIT asks you whether it was you.'], note: `Everything\u2019s kept in a private database that ${keeper} set up, so don\u2019t put passwords or card numbers in a chat.` }] : []
  ]];
  return on ? [tabs, getIn, setUp] : [getIn, setUp, tabs];
}
