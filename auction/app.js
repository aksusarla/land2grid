// The reverse auction page (/auction/). One page, three seats: the buyer, a
// developer and the land2grid team.
//
// Nothing here decides anything. Who may see what, whose bid counts, the
// ranking and the clock all come from the database
// (supabase/migrations/20261230_reverse_auction.sql). This file draws what
// auction_view() returns for the person signed in, and sends their actions.
(() => {
  const { TYPES, LAND, GRID, DOCS, FIELDS, DOC, FIELD, STEPS, fmt, size, energy } = Plan;
  const $ = id => document.getElementById(id), app = $('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const html = (el, h) => { if (el && el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } };
  const text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const say = t => text($('msg'), t);
  const MAIL = 'contact@land2grid.com', PHONE = '+91 89203 39597';
  const MATTERS = [['price', 'Price'], ['tech', 'Technical plan'], ['track', 'Track record'], ['ready', 'Land and grid'], ['fin', 'Finances']];
  const RATINGS = ['AA', 'A', 'BBB', 'BB', 'None'];
  const STATES = ['Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Gujarat', 'Haryana', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
  const STEP = { request: 0, submitted: 0, scheduled: 1, short: 1, live: 2, closed: 3, decided: 3 };

  // ---------------- What the database says when it refuses ----------------
  const WHY = {
    not_yours: 'You can\'t open or change this auction.', not_approved: 'Your account isn\'t approved yet.', moved_on: 'This auction has moved on. We\'ve refreshed the page.',
    real_off: 'Real auctions are switched off for now.', not_named: 'Only the people named for this auction can do that.', closed: 'The auction isn\'t taking bids now.',
    not_verified: 'We haven\'t verified your application yet.', no_opening: 'You didn\'t send an opening price, so you can\'t bid in this round.', paused: 'The auction is paused. You can bid again when it resumes.',
    room_shut: 'The bidding room isn\'t open now.', not_in_room: 'Join the bidding room first.', terms: 'Accept the auction terms first.', terms_draft: 'A lawyer has to approve the auction terms before a real auction can be set up.', not_bidder: 'Only the person named in your company\'s authority letter can send prices.', other_screen: 'Your bidding is open on another screen.',
    sure: 'Confirm the price before it can go in. Press the button again.', slow_down: 'That was very quick. Wait a second and press again.', too_late: 'Applications have closed. Contact the land2grid team.', few_bidders: 'Choose at least three developers, so there is real competition.',
    no_buyer: 'That company has no approved buyer login yet.', no_test_logins: 'There is no approved test login to share it with.', need_reason: 'Tell us why, in a few words.',
    bad_note: 'Write a short note first.', bad_date: 'Pick a date and time in the future.', bad_apply_by: 'Applications must close before the auction starts, and not in the past.', bad_minutes: 'Set a length between 5 and 240 minutes.',
    bad_extra: 'Set extra time between 0 and 30 minutes, and no longer than the auction.', bad_cut: 'Set the smallest cut as a whole number from 1 to 50 paise.', bad_record: 'A developer has more projects on time than projects in all. Check the records.',
    bad_on_time: 'Enter projects on time as a whole number.', bad_projects: 'Enter projects in all as a whole number.', bad_team: 'Name at least one person from our team.', bad_company: 'One of these companies can\'t be used here. Refresh and try again.',
    bad_units: 'Enter how many units you use a month, in lakh.', bad_state: 'Choose a state.', bad_start: 'Enter when you want the power to start.', bad_cap: 'Enter the most you\'d pay as rupees a unit, such as 6.00.', bad_weights: 'Move at least one slider above zero.',
    bad_tech: 'Give a technical score from 0 to 100.', bad_form: 'Something in the form isn\'t filled in properly. Check it and send again.', bad_count: 'Enter the number of modules in digits.', bad_inverters: 'Enter the number of inverters in digits.', bad_pct: 'Enter the share of land in hand as 0 to 100.',
    offline: 'We couldn\'t reach the server. Check your connection and try again.', login: 'Your login has expired. Log in again.', setup: 'The reverse auction isn\'t switched on yet.'
  };
  const why = e => WHY[e.message] || (/^no_file/.test(e.message) ? 'One of your files didn\'t reach us. Add it again.' : 'Something went wrong. Try again.');

  // ---------------- State ----------------
  let client, home = null, view = null, options = null;
  let id = null, seat = null;                 // which auction, and whose seat (practice only)
  let mates = [];                             // the open developer seats in a practice auction
  let clock = null;                           // { at: performance.now() when it ends, left }
  let page = '';                              // 'review:<id>', 'choose:<id>', 'plan' or 'cancel'
  let drawn = '', timer = 0, turn = 0, misses = 0, busy = false, door = '';
  let asked = null;                           // the price waiting in the confirm box
  let app0 = null;                            // the application being filled in
  let room = null, tour = null;               // auction_room(), and the guide that is open
  let gate = null, me0 = '', beats = 0;       // what auction_gate() says, and the name on this account
  let seen = null;                            // what the reviewer's own read found
  let weights = null;

  async function rpc(name, args) {
    let r;
    try { r = await client.rpc(name, args); } catch (e) { throw Error('offline'); }
    if (!r.error) return r.data;
    const m = r.error.message || '', c = r.error.code || '';
    if (c === 'PGRST202' || c === '42883') throw Error('setup');
    if (/^PGRST30/.test(c) || r.status === 401) throw Error('login');
    if (!c || /fetch|network/i.test(m)) throw Error('offline');
    throw Error(m);
  }

  // ---------------- Words and numbers ----------------
  const rs = paise => '₹' + (paise / 100).toFixed(2);
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const zone = { timeZone: 'Asia/Kolkata' };
  const day = d => new Date(d).toLocaleDateString('en-IN', { ...zone, weekday: 'long', day: 'numeric', month: 'long' });
  const hour = d => new Date(d).toLocaleTimeString('en-IN', { ...zone, hour: 'numeric', minute: '2-digit' });
  const exact = d => new Date(d).toLocaleTimeString('en-GB', zone);
  const isoDay = d => new Date(d).toLocaleDateString('en-CA', zone);
  const isoTime = d => new Date(d).toLocaleTimeString('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' });
  const pad = n => String(n).padStart(2, '0');
  const timer2 = s => (s >= 3600 ? Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(Math.floor(s) % 60);
  const lakh = x => x >= 100 ? `₹${fmt(+(x / 100).toFixed(2))} crore` : `₹${fmt(+x.toFixed(2))} lakh`;
  const paise = n => n === 1 ? '1 paisa' : n + ' paise';
  const num = v => { const t = String(v ?? '').replace(/[₹,\s]/g, ''); return t ? Number(t) : NaN; };
  const inPaise = v => { const n = num(v) * 100; return Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : NaN; };
  const ask = v => `${fmt(v.need.units)} lakh units a month · ${esc(v.need.state)} · ${esc(v.need.years)} years from ${esc(v.need.start)}`;
  const share = (w, k) => w[k] / (MATTERS.reduce((a, m) => a + w[m[0]], 0) || 1);
  const scoring = v => MATTERS.map(m => `${m[1]} ${Math.round(share(v.weights, m[0]) * 100)}%`).join(' · ');
  const late = b => b.projects > 0 ? `${b.on_time} of ${b.projects} past projects on time` : 'No past projects';
  const rated = b => b.rating === 'None' ? 'Not rated' : 'Credit rating ' + b.rating;
  const kit = (type, kwp) => [TYPES[type] && TYPES[type][1] + ' modules', kwp && size(kwp)].filter(Boolean).join(', ');

  // ---------------- Shared pieces ----------------
  const msg = (c = '') => `<p id="msg" class="msg ${c}" role="status"></p>`;
  const bar = b => `<span class="bar"><i style="width:${+b.pp}%"></i><i style="width:${+b.op}%"></i></span>`;
  const key = '<p class="key"><span>Points for price</span><span>Points for plan and record</span></p>';
  const select = (sid, o, v, first) => `<select id="${sid}">${first ? '<option value="">Choose</option>' : ''}${Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const contact = topic => `<div class="act"><a class="go" href="mailto:${MAIL}?subject=${encodeURIComponent(topic)}">Email the land2grid team</a><a class="line" href="tel:${PHONE.replace(/ /g, '')}">Call ${PHONE}</a></div>`;
  // 'deskp' is the front page, 'live' an auction that is on, 'door' the centred
  // steps for getting in. Everything else is an ordinary page.
  const look = c => { document.body.className = c; };
  const plainPage = (h, p, more = '') => { drawn = ''; look(''); app.innerHTML = `<h1>${h}</h1><p class="q">${p}</p>${more}`; };
  const checkList = c => `<ul class="checks">${c.map(x => `<li><span class="dot ${x[0] === true ? 'y' : x[0] === false ? 'x' : ''}" aria-hidden="true">${x[0] === true ? '✓' : x[0] === false ? '!' : ''}</span><span class="n ${x[0] === false ? 'bad' : x[0] ? '' : 'q'}">${esc(x[1])}</span></li>`).join('')}</ul>`;
  function outline(l) {
    if (!l || !Array.isArray(l.shape) || !l.shape.length) return '';
    const k = Math.cos(l.lat * Math.PI / 180), pts = l.shape.flat(), xs = pts.map(p => p[0] * k), ys = pts.map(p => -p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1e-6, h = Math.max(...ys) - y0 || 1e-6, z = Math.min(300 / w, 140 / h);
    const at = p => ((p[0] * k - x0) * z + (340 - w * z) / 2).toFixed(1) + ' ' + ((-p[1] - y0) * z + (170 - h * z) / 2).toFixed(1);
    return `<svg class="land" viewBox="0 0 340 170" role="img" aria-label="Outline of the land">${l.shape.map(s => `<path d="M${s.map(at).join('L')}Z" fill="var(--tint)" stroke="var(--hot)" stroke-width="2" stroke-linejoin="round"/>`).join('')}</svg>`;
  }
  function found({ rep: p, land: l }) {
    const out = [], add = (k, v) => v && out.push([k, v]);
    if (p) { add('Plant size', p.kwp && size(+p.kwp)); add('Yearly output', p.energy && energy(+p.energy)); add('Performance ratio', p.pr && fmt(p.pr) + '%'); add('DC to AC', p.kwp && p.kwac && (p.kwp / p.kwac).toFixed(2)); }
    if (l) { add('Land', l.acres && fmt(l.acres) + ' acres'); add('Centre', l.lat != null && (+l.lat).toFixed(3) + ', ' + (+l.lon).toFixed(3)); }
    return out.length ? `<div class="facts">${out.map(o => `<div><small>${o[0]}</small><b>${esc(o[1])}</b></div>`).join('')}</div>` : '';
  }

  // Live screens share one shape: the answer first and big on the left, the
  // clock and the supporting lists on the right.
  const clockBox = (more = '') => `<section class="panel clock"><h2>Time left</h2><b id="time"></b><small id="endsat"></small>${more}</section>`;
  const facts = (v, h = 'This auction') => `<section class="panel facts2"><h2>${h}</h2><dl>${[['Power', fmt(v.need.units) + ' lakh units a month'], ['State', esc(v.need.state)], ['Contract', `${esc(v.need.years)} years`], ['Starts by', esc(v.need.start)], ...(v.phase === 'live' && v.seat !== 'buyer' ? [] : [['Limit', rs(v.cap) + ' a unit']])].map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl></section>`;
  const mix = v => `<section class="panel"><h2>How offers are scored</h2><ul class="mix">${MATTERS.map(m => { const n = Math.round(share(v.weights, m[0]) * 100); return `<li><span>${m[1]}</span><b>${n}%</b><span class="track"><i style="width:${n}%"></i></span></li>`; }).join('')}</ul></section>`;
  const desk = (main, side) => `<div class="desk"><div class="main">${main}</div><aside>${side}</aside></div>`;
  // Three columns that fill the window: a strip with the answer, then the lists.
  const boardOf = (top, low) => `<p class="warn note2" id="ext"></p><div class="board"><div class="strip"${top.length ? '' : ' hidden'}>${top.join('')}</div><div class="panes">${low.join('')}</div></div>`;
  const lines = list => `<dl class="now">${list.map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl>`;
  const plot = (h, windows = true) => `<div class="bartop"><h2>${h}</h2><div class="legend" id="legend"></div>${windows ? '<div class="seg" role="group" aria-label="Show the last">' + [['5', '5m'], ['60', '1h'], ['0', 'All']].map(w => `<button type="button" data-win="${w[0]}">${w[1]}</button>`).join('') + '</div>' : ''}</div><div class="chart" id="chart"></div>`;
  const fall = (now, open) => open > now ? `<span class="fell">▼ ${((open - now) / 100).toFixed(2)}</span>` : '<span class="q">0.00</span>';

  // ---------------- The buyer ----------------
  const BUYER = {
    request(v) {
      const n = v.need, w = weights = { ...v.weights };
      return `<h1>What power do you need?</h1><p class="q">Send this once. Our team checks it, then opens it to developers.</p>
      ${v.note ? `<div class="panel"><h2>Our team asked for a change</h2><p>${esc(v.note)}</p></div>` : ''}
      <form id="need" class="halves" novalidate><div class="panel"><h2>Your power</h2><div class="grid">
      <label for="units">Units a month, in lakh<input id="units" inputmode="decimal" value="${esc(n.units)}"></label>
      <label for="state">State${select('state', Object.fromEntries(STATES.map(s => [s, s])), n.state, 1)}</label>
      <label for="start">Start by<input id="start" maxlength="40" placeholder="October 2027" value="${esc(n.start)}"></label>
      <label for="years">Contract length${select('years', { 10: '10 years', 15: '15 years', 20: '20 years', 25: '25 years' }, String(n.years || 15))}</label>
      <label for="cap">Most you'd pay, ₹ a unit<input id="cap" inputmode="decimal" value="${v.cap ? (v.cap / 100).toFixed(2) : ''}"></label></div></div>
      <fieldset class="panel"><h2>What matters to you?</h2><p class="q" style="margin:6px 0 16px">The cheapest offer doesn't win by default. Slide to change how offers are scored.</p>
      ${MATTERS.map(m => `<label class="w" for="w-${m[0]}">${m[1]}<input type="range" id="w-${m[0]}" min="0" max="100" step="5" value="${w[m[0]]}"><b id="o-${m[0]}"></b></label>`).join('')}</fieldset>
      <div class="act"><button class="go">Send request</button>${msg('bad')}</div></form>`;
    },
    submitted: v => `<h1>We have your request</h1><p class="q">Our team is checking it. The next step opens here once they approve it.</p><div class="panel"><dl><dt>Power</dt><dd>${ask(v)}</dd><dt>Most you'd pay</dt><dd>${rs(v.cap)} a unit</dd><dt>Scoring</dt><dd>${scoring(v)}</dd></dl></div>`,
    scheduled: v => `<h1>Your auction is on ${day(v.starts)} at ${hour(v.starts)}</h1><p class="q">${v.invited} developers are invited. Only those we verify can bid.</p>` + desk(`<section class="panel"><h2>What happens when</h2><ol class="line3">${[[day(v.apply_by), 'Applications close', ''], [hour(Date.parse(v.starts) - 18e5), 'The bidding room opens', 'Ask to join from this page. We let you in and email you a code.'], [hour(v.starts), 'The auction starts', `It runs for ${v.minutes} minutes. You watch every offer live.`], ['After it closes', 'You choose', 'Pick any developer, or no one.']].map(x => `<li><span>${x[0]}</span><div><b>${x[1]}</b>${x[2] ? `<small>${x[2]}</small>` : ''}</div></li>`).join('')}</ol></section>`, facts(v, 'Your request') + mix(v)),
    short: () => `<h1>Too few developers sent a price</h1><p class="q">A live auction needs at least three. Our team will contact you about a new date, or show you the prices we have.</p>`,
    live: v => boardOf([`<section class="panel hero"><h1>Best offer so far</h1><p class="price">₹<span id="best"></span><small>a unit</small><span id="since"></span></p><p class="q" id="leadsay"></p></section>`,
      `<section class="panel facts2">${lines([['Below your limit', '<span id="under"></span>'], ['You save', '<span id="saves"></span>'], ['Lowest price offered', '<span id="low"></span>']])}</section>`, clockBox()],
      [`<section class="panel flush"><div class="bartop"><h2>All offers</h2><small>Best score first, out of 100</small></div><div class="fill"><table><thead><tr><th></th><th>Bidder</th><th class="num">Tariff</th><th class="num">Change</th><th class="num">Score</th></tr></thead><tbody id="list"></tbody></table></div><div class="note">${key}</div></section>`,
      `<section class="panel flush">${plot('How prices have moved')}</section>`,
      `<section class="panel flush"><div class="bartop"><h2>Latest bids</h2></div><div class="fill"><table><tbody id="log"></tbody></table></div><p class="note">Names appear when it closes.</p></section>`]),
    closed(v) {
      if (!v.list) return '<h1>The auction has closed</h1><p class="q">No offers came in.</p>';
      if (/^choose:/.test(page)) return BUYER.confirm(v);
      return `<h1>Choose your developer</h1><p class="q">Best score first. You can pick any of them, or none.</p><div style="margin:16px 0 10px">${key}</div><ul class="offers">${v.list.map((b, k) => `<li class="offer"><b class="pos">${k + 1}</b><div><h2>${esc(b.name)}</h2><small${b.projects > 0 && b.on_time / b.projects >= .6 ? '' : ' class="warn"'}>${late(b)}</small>
        <small>${[esc(kit(b.type, +b.kwp)), LAND[b.land], GRID[b.grid], rated(b)].filter(Boolean).join(' · ')}</small></div>
        <div class="amt">${rs(b.paise)}${b.low ? '<small>Lowest price</small>' : ''}</div><div class="sc">${bar(b)}<b>${(+b.score).toFixed(1)}</b>${k ? '' : '<small>Best score</small>'}</div><button class="pick ${k ? 'line' : 'go'}" data-go="choose:${b.id}">Choose</button></li>`).join('')}</ul>
        <div class="act"><button class="txt" data-go="choose:none">Choose none of these</button></div>`;
    },
    confirm(v) {
      const c = page.slice(7), k = v.list.findIndex(b => b.id === c), b = v.list[k];
      return `<h1>${b ? `Choose ${esc(b.name)} at ${rs(b.paise)}?` : 'Choose none of them?'}</h1><p class="q">You can't change this afterwards. ${b ? 'Next, you both agree the contract. Nothing is signed until then.' : 'You owe nothing to any developer.'}</p>
        <form id="choose" novalidate><div class="panel">${k === 0 ? `<p style="margin:0">${late(b)}. ${rated(b)}. Score ${(+b.score).toFixed(1)}, the best.</p>` : `<label for="reason">${b ? `${esc(b.name)} isn't first on score. Why did you choose them?` : 'Why none of them?'}<textarea id="reason" rows="2" maxlength="500"></textarea></label><small style="margin-top:8px">This is kept in the auction's record.</small>`}</div>
        <div class="act"><button class="go">Yes, that's my choice</button><button type="button" class="line" data-go="">Go back</button>${msg('bad')}</div></form>`;
    },
    decided(v) {
      const b = (v.list || []).find(x => x.id === v.chosen);
      return b ? `<h1>You chose ${esc(b.name)} at ${rs(b.paise)}</h1><p class="q">Next, you both agree the contract. Our team will contact you. Nothing is signed until then.</p>` : '<h1>You chose none</h1><p class="q">The auction is over and you owe nothing to any developer.</p>';
    }
  };

  // ---------------- A developer ----------------
  const DEV = {
    request: () => '<h1>No invitations yet</h1><p class="q">When our team approves a buyer\'s request that fits you, it appears here.</p>',
    submitted: () => DEV.request(),
    scheduled(v) {
      const me = v.me;
      if (me.status === 'sent') return `<h1>We're checking your application</h1><p class="q">You can send your opening price here once we verify it.</p><div class="panel">${found(me.app)}</div>`;
      if (me.status === 'verified') return `<h1>You're verified. Send your opening price</h1><p class="q">The auction is on ${day(v.starts)} at ${hour(v.starts)}.</p>` + desk(`<form id="bid" class="panel bid" novalidate><div class="act"><label for="price">Opening price, ₹ a unit<input id="price" class="figure" inputmode="decimal" autocomplete="off"></label><button class="go">${me.paise ? 'Change it' : 'Send'}</button></div>${msg()}</form>
        <section class="panel"><h2>Before you send it</h2><ul class="plain"><li>Quote one price delivered to the buyer's meter, with all charges in, fixed for the whole contract.</li><li>Without an opening price you can't join the live round.</li><li>The bidding room opens at ${hour(Date.parse(v.starts) - 18e5)} on the day. Ask to join from this page.</li></ul></section>`, facts(v));
      return DEV.apply(v);
    },
    // One page at a time, like a job application. Everything is saved in this
    // browser as they go, and the last page shows it all before it is sent.
    apply(v) {
      const a = app0, n = Math.min(a.step || 0, STEPS.length - 1), p = STEPS[n], last = n === STEPS.length - 1, open = STEPS.map(x => !Plan.missing(a, x).length);
      const reach = k => k <= n || open.slice(0, k).every(Boolean), wrong = a.tried ? Object.fromEntries(Plan.missing(a, p)) : {}, all = Plan.checks(a, v.need.units);
      const err = k => wrong[k] ? `<small class="bad" id="e-${k}">${wrong[k]}</small>` : '', aria = k => wrong[k] ? ` aria-invalid="true" aria-describedby="e-${k}"` : '';
      const file = k => { const d = DOC[k], f = a.files[k]; return `<div class="up${f ? ' has' : ''}"><span class="n"><strong>${d[1]}</strong><small style="overflow-wrap:anywhere">${esc(f ? f.name : d[2] + '.')}</small>${err('u-' + k)}</span>${f ? '<span class="dot y" aria-hidden="true">✓</span>' : ''}<label class="file">${f ? 'Replace' : 'Choose file'}<span class="vh"> ${d[1]}</span><input type="file" id="u-${k}" accept="${d[3]}"${aria('u-' + k)}></label></div>`; };
      const field = k => { const f = FIELD[k], c = typeof f[2] === 'object'; return `<label for="a-${k}">${f[1]}${c ? select('a-' + k, f[2], a.f[k], 1).replace('<select', '<select' + aria('a-' + k)) : `<input id="a-${k}" maxlength="200"${f[2] ? ' inputmode="numeric"' : ''}${aria('a-' + k)} value="${esc(a.f[k])}">`}${err('a-' + k)}</label>`; };
      const shown = k => { const f = FIELD[k], x = a.f[k]; return esc(typeof f[2] === 'object' ? f[2][x] : x) || '<span class="bad">Missing</span>'; };
      const sum = (x, k) => `<section class="panel"><div class="top"><h2>${x.t}</h2><button type="button" class="txt" data-step="${k}">Edit<span class="vh"> ${x.t}</span></button></div><dl>${x.fields.map(f => `<dt>${FIELD[f][1]}</dt><dd>${shown(f)}</dd>`).join('')}${x.docs.map(d => `<dt>${DOC[d][1]}</dt><dd style="overflow-wrap:anywhere">${a.files[d] ? esc(a.files[d].name) : '<span class="bad">Missing</span>'}</dd>`).join('')}</dl></section>`;
      const facts = p.id === 'plant' ? found({ rep: a.rep }) : p.id === 'land' ? found({ land: a.land }) : '';
      const sample = a.files.lay && a.files.lay.name === 'sample-layout.pdf' && (last || p.id === 'plant') ? '<div class="act"><button type="button" class="line" data-do="fix">Use the corrected sample layout</button></div>' : '';
      return `<div class="wiz"><nav aria-label="Application pages"><h1>Your application</h1><p class="q">${ask(v)}</p><ol>${STEPS.map((x, k) => `<li><button type="button" data-step="${k}"${k === n ? ' aria-current="step"' : ''}${reach(k) ? '' : ' disabled'}><span class="dot ${k !== n && open[k] && k < STEPS.length - 1 ? 'y' : ''}" aria-hidden="true">${k !== n && open[k] && k < STEPS.length - 1 ? '✓' : k + 1}</span>${x.t}</button></li>`).join('')}</ol><p class="q">Apply by ${day(v.apply_by)}, ${hour(v.apply_by)}. Your answers are saved in this browser.</p>${v.practice ? '<button type="button" class="line" data-do="sample">Fill in with samples</button>' : ''}</nav>
      <form id="apply" novalidate>${v.me.note ? `<div class="panel ask"><h2>Our team asked for changes</h2><p>${esc(v.me.note)}</p></div>` : ''}
      <p class="q at">Page ${n + 1} of ${STEPS.length}</p><h2 class="big" id="page-h" tabindex="-1">${p.t}</h2><p class="q">${p.q}</p>
      <p id="said" class="${a.failed ? 'bad' : 'good'}" role="status">${esc(a.said || '')}</p>
      ${last ? STEPS.slice(0, -1).map(sum).join('') + `<section class="panel"><h2>Do your files and answers agree?</h2>${checkList(all)}${sample}</section>
        <div id="why"${all.some(c => c[0] === false) ? '' : ' hidden'}><section class="panel"><label for="a-note">Something doesn't match. Tell us why, or go back and fix it<textarea id="a-note" rows="3" maxlength="500">${esc(a.note)}</textarea></label></section></div>`
        : `<section class="panel">${p.docs.map(file).join('')}</section>${facts || (p.id === 'land' && a.land) ? `<section class="panel">${p.id === 'land' ? outline(a.land) : ''}${facts}</section>` : ''}<section class="panel"><div class="grid">${p.fields.map(field).join('')}</div></section><div id="chk"></div>${sample}`}
      <div class="act foot3">${n ? `<button type="button" class="line" data-step="${n - 1}">Back</button>` : ''}<button class="go">${last ? 'Send application' : 'Save and continue'}</button>${msg('bad')}</div>
      <p class="q">Only you and the land2grid team can open your files.</p></form></div>`;
    },

    short: v => `<h1>The auction hasn't started</h1><p class="q">Fewer than three developers sent an opening price. Our team will write to you about what happens next.${v.me.paise ? ' Nobody has seen your price.' : ''}</p>`,
    live: v => v.me.paise == null ? '<h1>This auction has started</h1><p class="q">You didn\'t send an opening price in time, so you can\'t take part in this round.</p>' : boardOf([], [`<section class="panel flush"><div class="rankline"><h1>Your rank</h1><b class="rank" id="rk" aria-live="polite"></b><span class="q" id="of"></span></div>
      <form id="bid" class="bid" novalidate><label for="price">New tariff, ₹ a unit<span class="step"><button type="button" class="line" data-by="-1" aria-label="Lower by ${paise(v.cut)}">−</button><input id="price" class="figure" inputmode="decimal" autocomplete="off" value="${((v.me.paise - v.cut) / 100).toFixed(2)}"><button type="button" class="line" data-by="1" aria-label="Raise by ${paise(v.cut)}">+</button></span></label><button class="go">Submit bid</button>${msg()}</form></section>`,
      `<section class="panel flush"><div class="bartop"><h2>Ranking</h2><small>Other bidders are hidden</small></div><div class="fill"><table><tbody id="board"></tbody></table></div><p class="note" id="receipt"></p></section>`,
      `<section class="panel clock facts2"><h2>Time left</h2><b id="time"></b><small id="endsat"></small>${lines([['Your tariff now', '<span id="mine"></span>'], ['On price alone', '<span id="ps"></span>'], ['Buyer\'s limit', rs(v.cap)]])}${lines([['Power', fmt(v.need.units) + ' lakh units a month'], ['State', esc(v.need.state)], ['Contract', `${esc(v.need.years)} years`], ['Starts by', esc(v.need.start)]]).replace('now', 'now less')}</section>`]).replace('class="board"', 'class="board one"'),
    closed: v => v.place ? `<h1>You finished ${nth(v.place)} at ${rs(v.me.paise)}</h1><p class="q">The buyer is choosing now. Your offer stands until they do.</p>${DEV.receipt(v)}` : '<h1>The auction has closed</h1><p class="q">You didn\'t have a price in this one.</p>',
    decided: v => `<h1>${{ you: 'The buyer chose you', none: 'The buyer chose no one', other: 'The buyer chose another developer' }[v.result]}</h1><p class="q">${v.result === 'you' ? `Next, you both agree the contract at ${rs(v.me.paise)} a unit. Our team will contact you.` : 'Thank you for bidding.'}</p>${v.place ? DEV.receipt(v) : ''}`,
    receipt: v => `<div class="panel"><h2>Your receipt</h2><p>${rs(v.me.paise)} a unit, received ${day(v.me.at)} at ${exact(v.me.at)}.</p><p class="q" style="overflow-wrap:anywhere">Fingerprint ${esc(v.me.receipt)}. Keep it: it proves what you bid and when.</p></div>`
  };

  // ---------------- The logo while something loads ----------------
  // The half-sun sweeps open like a clock hand. The markup is in index.html, so it is
  // there before this file is.
  const BOOT = $('boot').outerHTML;
  const loader = t => BOOT.replace(/(<p class[^>]*>)[^<]*/, (_, a) => a + t);
  // Already on screen? Then only the words change, so it doesn't blink.
  const loading = t => { look('door'); if (app.children.length === 1 && $('boot')) text($('boot').lastElementChild, t); else app.innerHTML = loader(t); };

  // ---------------- Before anyone starts ----------------
  const termsText = () => gate.terms.body.map((x, k) => `<h2>${k + 1}. ${esc(x.h)}</h2><ul>${x.p.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`).join('') + `<p class="q">Version ${gate.terms.version}</p>`;
  // Joining the bidding room: ask, be let in, enter the code from the email.
  const JOIN = ['Ask to join', 'We let you in', 'Enter your code'];
  const path = n => `<ol class="path">${JOIN.map((t, i) => `<li${i === n ? ' aria-current="step"' : i < n ? ' class="past"' : ''}><span class="dot ${i < n ? 'y' : ''}" aria-hidden="true">${i < n ? '✓' : i + 1}</span>${t}</li>`).join('')}</ol>`;
  const about = v => `<div class="when"><b>${v.phase === 'live' ? 'The auction is on now' : 'Starts in <span id="count"></span>'}</b><small>${ask(v)}</small></div>`;
  const ROOM = {
    outside: v => `${path(0)}<h1>Join the bidding room</h1><p class="q">Someone from land2grid lets each person in, like in a video call.</p>${about(v)}
      <div class="act"><button class="go big" data-do="knock">Ask to join</button></div>${msg('bad')}`,
    waiting: v => `${path(1)}${loader('Asking to be let in')}<p class="q">Keep this page open. When we let you in, a code goes to ${esc(room.email)}.</p>${about(v)}
      ${solo() ? '<div class="act"><button class="line" data-seat="">Practice: switch to land2grid and let yourself in</button></div>' : `<p class="q">Waiting long? Call <a href="tel:${PHONE.replace(/ /g, '')}">${PHONE}</a>.</p>`}`,
    let_in: v => `${path(2)}<h1>We've let you in</h1><p class="q">Accept the terms, then enter the 6-digit code we sent to <b>${esc(room.email)}</b>. It works for 10 minutes.</p>
      ${room.code ? `<p class="hint">Practice only: your code is <b>${room.code}</b>. In a real auction it comes only by email.</p>` : ''}
      <form id="enter" class="panel" novalidate><label class="tick" for="again-yes"><input type="checkbox" id="again-yes">${v.seat === 'dev' ? 'I accept the auction terms. Every price I confirm is a firm offer.' : 'I accept the auction terms.'}</label>
      <details><summary>Read the terms again</summary><div class="terms" tabindex="0" role="region" aria-label="Auction terms">${termsText()}</div></details>
      <label for="door-code">Your code<input id="door-code" class="digits" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"></label>
      <button class="go big">Enter the room</button>${msg('bad')}</form>
      <p class="q">No email? Check spam, or <button type="button" class="txt" data-do="newCode">send a new code</button>.</p>`,
    refused: () => `<h1>We couldn't let you in</h1><p class="q">Call us and we'll sort it out. You can ask again after a minute.</p><div class="act"><a class="go" href="tel:${PHONE.replace(/ /g, '')}">Call ${PHONE}</a><button class="line" data-do="knock">Ask again</button></div>${msg('bad')}`,
    // Inside, before the start.
    inside: v => `<p class="ok">✓ You're in the bidding room</p><h1 class="count" id="count"></h1><p class="q">until the auction starts at ${hour(v.starts)}. This page changes by itself. Keep it open.</p>
      ${v.seat === 'dev' ? `<form id="bid" class="panel bid" novalidate><div class="act"><label for="price">Your opening price, ₹ a unit<input id="price" inputmode="decimal" autocomplete="off" placeholder="${(v.me.paise / 100).toFixed(2)}"></label><button class="go">Change it</button></div>${msg()}</form>` : `<div class="panel"><p style="margin:0">You'll see every offer live by bidder number, best score first. Names appear when it closes.</p></div>`}
      <div class="act"><button class="line" data-do="guide">Show me how it works</button></div>`
  };
  const solo = () => view && view.practice && home && home.role === 'team';
  const GATE = {
    terms: () => `<h1>Read and accept the auction terms</h1><p class="q">Everyone in an auction accepts the same terms: buyers, developers and land2grid. Scroll to the end to accept.</p>
      ${gate.terms.draft ? '<p class="warn">These terms are a draft for practice auctions. A lawyer is still to check them.</p>' : ''}
      <div class="panel terms" id="terms" tabindex="0" role="region" aria-label="Auction terms">${termsText()}</div>
      <form id="agree" novalidate><label class="tick" for="yes"><input type="checkbox" id="yes" disabled>I have read these terms and accept them${gate.company && view.seat !== 'team' && !(home && home.role === 'team') ? ' for ' + esc(gate.company) : ''}.</label>
      <div class="act"><button class="go" id="agree-go" disabled>Accept and continue</button>${msg('bad')}</div></form><p class="q">Your name, the time and the exact wording go into the auction's record.</p>`,
    screen: () => `<h1>Your bidding is open on another screen</h1><p class="q">Prices count from one login at a time. If you carry on here, the other screen stops working for bids at once.</p><div class="act"><button class="go" data-do="here">Use this screen instead</button>${msg('bad')}</div><p class="q">If that wasn't you, call us now on <a href="tel:${PHONE.replace(/ /g, '')}">${PHONE}</a> and change your password.</p>`
  };
  // Where someone is at the door: 'outside' to 'inside', or null when the room
  // doesn't matter. A developer without an opening price sends that first.
  const atDoor = v => !room || !room.open || v.seat === 'team' || !['scheduled', 'live'].includes(v.phase) || (v.seat === 'dev' && (v.me.status !== 'verified' || v.me.paise == null)) ? null
    : room.status !== 'in' ? room.status : v.phase === 'scheduled' ? 'inside' : null;
  // Which of those pages is in the way, if any. Once it's all over, neither is.
  const blocked = v => !gate || ['decided', 'cancelled'].includes(v.phase) || (v.phase === 'closed' && v.seat !== 'buyer') ? null
    : !gate.ok ? 'terms' : gate.elsewhere && ['scheduled', 'live'].includes(v.phase) && (!room || !room.open || room.status === 'in') ? 'screen' : null;
  const readTerms = () => { const t = $('terms'); if (t && t.scrollTop + t.clientHeight >= t.scrollHeight - 24) $('yes').disabled = false; };
  document.addEventListener('scroll', e => { if (e.target.id === 'terms') readTerms(); }, true);

  // ---------------- The land2grid team ----------------
  const recordForm = (k, b) => `<div class="grid"><label for="r-${k}-on_time">Projects on time<input id="r-${k}-on_time" type="number" min="0" value="${b.on_time ?? 0}"></label><label for="r-${k}-projects">Projects in all<input id="r-${k}-projects" type="number" min="0" value="${b.projects ?? 0}"></label>
    <label for="r-${k}-rating">Credit rating${select(`r-${k}-rating`, Object.fromEntries(RATINGS.map(x => [x, x === 'None' ? 'Not rated' : x])), b.rating || 'None')}</label></div>`;
  const STAT = { invited: 'Hasn\'t applied yet', sent: 'Ready for you to check', back: 'Sent back for changes', verified: 'Verified' };
  const TEAM = {
    request: v => `<h1>Waiting for ${esc(v.title)}</h1><p class="q">They fill in the request for power on their own screen. Nothing opens for developers until you approve it.</p>`,
    submitted: v => TEAM.plan(v),
    plan(v) {
      const first = v.phase === 'submitted', soon = Date.now() + 14 * 864e5, st = first ? soon : v.starts, ap = first ? soon - 3 * 864e5 : v.apply_by;
      const old = Object.fromEntries((v.bidders || []).map(b => [b.company, b]));
      const list = v.practice ? v.bidders : (options ? options.companies : []).filter(c => c.partners > 0 && c.id !== v.buyer_company).map(c => ({ ...(c.last || {}), ...(old[c.id] || {}), id: c.id, name: c.name, on: !!old[c.id] }));
      return `<h1>${first ? `${esc(v.title)} wants power` : 'Change the auction'}</h1><p class="q">Set the date and pick at least three developers.</p><div class="desk"><div class="main"><form id="plan" novalidate><div class="panel"><h2>Auction settings</h2><div class="grid">
      <label for="s-date">Auction date<input id="s-date" type="date" value="${isoDay(st)}"></label><label for="s-time">Start time, IST<input id="s-time" type="time" value="${first ? '11:00' : isoTime(st)}"></label>
      <label for="s-apply">Applications close, 6 pm<input id="s-apply" type="date" value="${isoDay(ap)}"></label>
      <label for="s-minutes">Length, minutes<input id="s-minutes" type="number" min="5" max="240" value="${v.minutes}"></label><label for="s-extra">Extra time for late bids, minutes<input id="s-extra" type="number" min="0" max="30" value="${v.extra}"></label><label for="s-cut">Smallest cut, paise<input id="s-cut" type="number" min="1" max="50" value="${v.cut}"></label></div>
      <p class="q">If first place changes in the last few minutes, the clock goes back to the extra time you set. Zero turns this off. Added time stops after two hours in all.</p></div>
      <div class="panel"><h2>Developers to invite</h2><p class="q" style="margin:6px 0 14px">Only our team can see or edit these records. Pick at least three.</p>${list.length ? `<ul>${list.map((b, i) => `<li><label for="d-${i}"><input type="checkbox" id="d-${i}" data-id="${b.id}"${v.practice || b.on ? ' checked' : ''}><span class="n" style="font-weight:400"><strong>${esc(b.name)}</strong><small>${late({ on_time: b.on_time || 0, projects: b.projects || 0 })} · ${rated({ rating: b.rating || 'None' })}</small></span></label><details><summary>Edit record</summary>${recordForm(i, b)}</details></li>`).join('')}</ul>` : '<p class="q">No approved developer companies yet. Approve them in Admin first.</p>'}</div>
      ${v.practice || !options ? '' : `<div class="panel"><h2>Who from our team can see the bids?</h2><p class="q" style="margin:6px 0 14px">Nobody else on the team sees prices, and every first look is recorded.</p><ul>${options.staff.map(p => `<li><label for="t-${p.id}"><input type="checkbox" id="t-${p.id}" data-team="${p.id}"${v.team.includes(p.id) ? ' checked' : ''}>${esc(p.name)}</label></li>`).join('')}</ul></div>`}
      <div class="act"><button class="go">${first ? 'Approve and invite' : 'Save changes'}</button>${first ? '<button type="button" class="line" data-go="return">Send back to the buyer</button>' : '<button type="button" class="line" data-go="">Go back</button>'}${msg('bad')}</div></form></div><aside>${facts(v, 'What the buyer wants')}${mix(v)}</aside></div>`;
    },
    back: v => `<h1>Send it back to ${esc(v.title)}?</h1><form id="return" novalidate><div class="panel"><label for="note">What should they change?<textarea id="note" rows="3" maxlength="500"></textarea></label></div><div class="act"><button class="go">Send back</button><button type="button" class="line" data-go="">Go back</button>${msg('bad')}</div></form>`,
    scheduled(v) {
      const priced = v.bidders.filter(b => b.priced).length;
      return `<h1>${esc(v.title)}, ${day(v.starts)} at ${hour(v.starts)}</h1><p class="q">${priced} of ${v.bidders.length} opening prices are in. Nobody can see them until it starts.</p>` + desk(`<div id="inroom"></div>
      <section class="panel"><h2>Applications</h2><ul>${v.bidders.map(b => { const f = b.app && b.app.f; return `<li><span class="n"><strong>${esc(b.name)}</strong><small>${b.status === 'verified' ? [esc(kit(f && f.type, b.app && b.app.rep && +b.app.rep.kwp)), 'Technical score ' + b.tech].filter(Boolean).join(' · ') : STAT[b.status]}</small></span>${b.status === 'sent' && v.named ? `<button class="go" data-go="review:${b.id}">Check</button>` : b.status === 'verified' && v.named && f && b.app.files ? `<button class="line" data-go="review:${b.id}">Verified, open again</button>` : `<span class="${b.status === 'verified' ? 'good' : 'q'}">${b.status === 'verified' ? (b.priced ? 'Verified, price in' : 'Verified') : 'Waiting'}</span>`}</li>`; }).join('')}</ul></section>`,
        `<section class="panel facts2"><h2>Settings</h2><dl>${[['Length', v.minutes + ' minutes'], ['Extra time', v.extra ? v.extra + ' minutes' : 'Off'], ['Smallest cut', paise(v.cut)], ['Applications', 'Close ' + day(v.apply_by)]].map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl><div class="act"><button class="line" data-go="plan">Change</button></div></section>${facts(v, 'What the buyer wants')}`);
    },
    review(v) {
      const b = v.bidders.find(x => x.id === page.slice(7)), a = b.app, s = seen || {}, ready = s.id === b.id && s.ready;
      const x = { rep: s.rep, land: s.land, lay: s.lay, f: a.f }, off = ready && a.rep && s.rep && a.rep.kwp && Math.abs(s.rep.kwp / a.rep.kwp - 1) > .01;
      return `<h1>${esc(b.name)}</h1><p class="q">Compare what they told us with their files, then verify or send it back. Check that the authority letter names ${esc(a.f.who || 'the bidder')}, on the company's letterhead, signed by a director.</p><div class="two"><div>
      <div class="panel"><h2>What their files say</h2>${ready ? found(x) || '<p class="q">We couldn\'t read figures from these files. Check them by eye.</p>' : '<p class="q">Reading their files again…</p>'}${s.said ? `<p class="bad">${esc(s.said)}</p>` : ''}${off ? '<p class="bad">The figures they sent don\'t match this file. Treat this one with care.</p>' : ''}</div>
      <div class="panel"><h2>What they told us</h2><dl>${FIELDS.map(f => `<dt>${f[1]}</dt><dd>${esc(typeof f[2] === 'object' ? f[2][a.f[f[0]]] : a.f[f[0]])}</dd>`).join('')}${a.note ? `<dt>Their note</dt><dd>${esc(a.note)}</dd>` : ''}</dl></div>
      <div class="panel"><h2>Files</h2><ul>${DOCS.filter(d => a.files[d[0]]).map(d => `<li><span class="n">${d[1]}<small style="overflow-wrap:anywhere">${esc(a.files[d[0]].name)}</small></span><button class="line" data-file="${esc(a.files[d[0]].path)}" data-name="${esc(a.files[d[0]].name)}">Download</button></li>`).join('')}</ul></div></div>
      <form id="verify" class="panel side" novalidate><h2>Automatic checks</h2>${ready ? checkList(Plan.checks(x, v.need.units)) + outline(s.land) : ''}
      <div class="grid" style="margin-top:14px"><label for="v-land">Land, from the papers${select('v-land', LAND, a.f.land)}</label><label for="v-grid">Grid, from the papers${select('v-grid', GRID, a.f.grid)}</label></div>
      <label for="v-tech" style="margin-top:14px">Technical score, out of 100<input id="v-tech" type="number" min="0" max="100" value="${ready ? Plan.suggest(x, v.need.units) : ''}"></label><small style="margin:6px 0 14px">Suggested from the checks, module type and ALMM listing. Change it if you disagree.</small>
      <label for="v-note">What should they fix?<textarea id="v-note" rows="2" maxlength="500"></textarea></label><div class="act"><button class="go">Verify</button><button type="button" class="line" data-do="sendBack">Send back</button><button type="button" class="txt" data-go="">Cancel</button></div>${msg('bad')}</form></div>`;
    },
    short: v => `<h1>Only ${v.bidders.filter(b => b.priced).length} opening prices came in</h1><p class="q">A live auction needs at least three. Ask ${esc(v.title)} which they'd like, then pick one.</p><div class="act"><button class="go" data-go="plan">Set a new date</button><button class="line" data-do="compare">Show the buyer the prices we have</button></div>${msg('bad')}`,
    live: v => v.named === false ? '<h1>This auction is live</h1><p class="q">You\'re not named for it, so prices are hidden from you. This visit was recorded.</p>' : boardOf([`<section class="panel hero"><h1><span id="lead"></span> is leading</h1><p class="price">₹<span id="best"></span><small>a unit</small></p></section>`,
      `<section class="panel facts2">${lines([['Lowest tariff', '₹<span id="low2"></span>'], ['Buyer\'s limit', rs(v.cap)], ['Buyer', esc(v.title)]])}</section>`,
      clockBox('<div class="act"><button class="line" data-do="pause" id="pause"></button><button class="line" data-do="add">Add 5 minutes</button></div>' + msg('bad'))],
      [`<section class="panel flush"><div class="bartop"><h2>All bidders</h2><small>Best score first, out of 100</small></div><div class="fill"><table class="tall2"><thead><tr><th></th><th>Developer</th><th class="num">Tariff</th><th class="num">Change</th><th class="num">Score</th></tr></thead><tbody id="tb"></tbody></table></div><div class="note">${key}</div></section>`,
      `<section class="panel flush">${plot('How prices have moved')}</section>`,
      `<div class="stack"><div id="inroom"></div><section class="panel flush"><div class="bartop"><h2>Latest bids</h2></div><div class="fill"><table><tbody id="log"></tbody></table></div></section></div>`]),
    closed(v) {
      if (v.named === false) return '<h1>This auction has closed</h1><p class="q">Only the people named for it can see the prices.</p>';
      const b = v.bidders.find(x => x.id === v.chosen), list = v.bidders.filter(x => x.place);
      return `<h1>${v.phase === 'closed' ? 'The buyer is choosing now' : b ? 'The buyer chose ' + esc(b.name) : 'The buyer chose no one'}</h1>${v.reason ? `<p class="q">Their reason: ${esc(v.reason)}</p>` : ''}<section class="panel flush"><table><thead><tr><th></th><th>Developer</th><th class="num">Tariff</th><th class="num">Score</th></tr></thead><tbody>${list.map((x, k) => `<tr${x.id === v.chosen ? ' class="first"' : ''}><td>${k + 1}</td><td><strong>${esc(x.name)}</strong>${x.id === v.chosen ? '<small>Chosen</small>' : ''}</td><td class="num px">${rs(x.paise)}</td><td class="num">${bar(x)}<b>${(+x.score).toFixed(1)}</b></td></tr>`).join('')}</tbody></table><div class="note">${key}</div></section>
      <div class="act"><button class="line" data-do="record">Download the full record</button>${msg()}</div>`;
    },
    decided: v => TEAM.closed(v),
    cancel: v => `<h1>Cancel this auction?</h1><p class="q">It ends for the buyer and every developer, and can't be restarted.</p><form id="cancel" novalidate><div class="panel"><label for="note">Why? This is kept in the record.<textarea id="note" rows="2" maxlength="500"></textarea></label></div><div class="act"><button class="go">Cancel the auction</button><button type="button" class="line" data-go="">Go back</button>${msg('bad')}</div></form>`
  };

  // ---------------- Your auctions ----------------
  const PHASE = { request: 'Waiting for the buyer', submitted: 'Request ready to check', scheduled: 'Scheduled', short: 'Too few prices', live: 'Live now', closed: 'Buyer is choosing', decided: 'Finished' };
  const row = a => `<li><span class="n"><strong>${esc(a.title || `${fmt(a.units)} lakh units a month, ${a.state}`)}</strong><small>${a.practice ? 'Practice · ' : ''}${PHASE[a.phase]}${a.phase === 'scheduled' ? `, ${day(a.starts)} at ${hour(a.starts)}` : ''}</small></span><button class="${a.phase === 'live' ? 'go' : 'line'}" data-open="${a.id}">Open</button></li>`;
  const LOBBY = {
    none: () => '<h1>Nothing for you here</h1><p class="q">Reverse auctions are for power buyers, developers and the land2grid auction team.</p>',
    person: () => `<div class="empty" aria-hidden="true"></div><h1>No reverse auction scheduled for you right now</h1><p class="q">When we set one up for your company, it opens here. For anything else, contact the land2grid team.</p>${contact('Reverse auction')}`,
    team: h => `<h1>Reverse auctions</h1><p class="q">${h.real_on ? 'Open one for a buyer, or walk through a practice auction with made-up companies.' : 'Real auctions stay off until the lawyer has answered the CERC question. Practice auctions work in full, and customers can\'t see them.'}</p>
      <div class="pair"><div><form id="practice" class="panel" novalidate><div><h2>Practice auction</h2><p class="q">You take each seat in turn: buyer, developer and land2grid.</p><label for="p-share" class="tick" style="margin-top:18px"><input type="checkbox" id="p-share">Also show it to our test buyer and test developer logins</label></div><div class="act"><button class="go">Start a practice auction</button>${msg('bad')}</div></form>
      ${h.real_on && options ? `<form id="create" class="panel" style="margin-top:20px" novalidate><h2>New auction</h2><div class="act"><label for="c-co">Buyer${select('c-co', Object.fromEntries(options.companies.filter(c => c.buyers > 0).map(c => [c.id, esc(c.name)])), '', 1)}</label><button class="go">Open the request form for them</button></div></form>` : ''}</div>
      <div class="panel"><h2>Open and past auctions</h2>${h.auctions.length ? `<ul>${[...h.auctions.filter(a => !a.practice), ...h.auctions.filter(a => a.practice).slice(0, 5)].map(row).join('')}</ul>` : '<p class="q">None yet. Start a practice auction and it appears here.</p>'}</div></div>`,
    list: h => `<h1>Your auctions</h1><div class="panel"><ul>${h.auctions.map(row).join('')}</ul></div>`
  };

  // ---------------- Drawing ----------------
  // The page is rebuilt only when something structural changes, so a refresh
  // from the server never wipes a form someone is filling in.
  const shape = v => JSON.stringify([v.id, v.seat, v.phase, page, v.chosen, v.note, v.starts, v.named, v.cancelled, v.me && [v.me.status, v.me.note, v.me.paise != null], page ? 0 : (v.bidders || []).map(b => [b.id, b.status, b.priced]), page.startsWith('review') && seen && [seen.id, seen.ready], blocked(v), gate && gate.mine, atDoor(v), room && [room.open, room.code]]);

  function draw(force) {
    const v = view;
    if (!v) return;
    // A side page only makes sense in its own phase.
    const fits = { plan: ['submitted', 'scheduled', 'short'], return: ['submitted'], review: ['scheduled'], choose: ['closed'], cancel: ['request', 'submitted', 'scheduled', 'short', 'live', 'closed'] }[page.split(':')[0]];
    if (page && !(fits && fits.includes(v.phase))) page = '';
    const s = shape(v);
    if (force || s !== drawn) {
      drawn = s;
      const role = { buyer: BUYER, dev: DEV, team: TEAM }[v.seat];
      let make = role[v.phase];
      const stop = blocked(v);
      const at = stop ? null : atDoor(v);
      if (stop) make = GATE[stop];
      else if (at) make = ROOM[at];
      else if (v.phase === 'cancelled') make = () => `<h1>This auction was cancelled</h1><p class="q">Contact the land2grid team with any questions.</p>${contact('Cancelled auction')}`;
      else if (v.seat === 'team' && page === 'plan') make = TEAM.plan;
      else if (v.seat === 'team' && page === 'return') make = TEAM.back;
      else if (v.seat === 'team' && page === 'cancel') make = TEAM.cancel;
      else if (v.seat === 'team' && page.startsWith('review')) make = TEAM.review;
      if (v.seat === 'dev' && ['invited', 'back'].includes(v.me.status)) loadDraft(v);
      look(at || stop === 'screen' ? 'door' : !stop && v.phase === 'live' && v.named !== false && (v.seat !== 'dev' || v.me.paise != null) ? 'live' : ''); app.innerHTML = make(v);
      if ($('bid') && v.phase === 'scheduled' && v.me.paise) say(`${rs(v.me.paise)} is in. Nobody can see it until the auction starts.`);
      if ($('bid') && v.phase === 'live') say(`Go lower by ${paise(v.cut)} or more. You can't go back up.`);
      if ($('bid') && gate && gate.mine === false) {
        say(`Only ${gate.bidder}, named in your authority letter, can send prices. You can watch.`);
        for (const x of $('bid').querySelectorAll('input, button')) x.disabled = true;
      }
      sliders(); gauge(); frame(); readTerms(); drawnGuide();
    }
    live(); people();
  }

  function frame() {
    const v = view, n = v ? (v.phase === 'scheduled' && room && room.open ? 2 : STEP[v.phase]) : null;
    $('steps').hidden = n == null;
    if (n != null) $('steps').innerHTML = ['Request', 'Apply', 'Auction', 'Choose'].map((s, i) => `<li${i === n ? ' aria-current="step"' : i < n ? ' class="past"' : ''}>${s}</li>`).join('');
    const mine = v && v.practice && home.role === 'team';
    $('dock').hidden = !mine;
    if (mine) $('seats').innerHTML = [['buyer', 'Buyer'], ...(mates.length > 1 ? mates : mates.map(m => [m[0], 'Developer'])), [null, 'land2grid']].map(x => `<button data-seat="${x[0] || ''}" aria-pressed="${seat === x[0]}">${esc(x[1])}</button>`).join('');
    const skip = v && { request: 'Fill in a sample request', submitted: 'Approve with sample settings', scheduled: room && room.open ? 'Start the auction' : 'Open the bidding room', short: 'Skip to auction day', live: v.left > 300 ? 'Skip to the last minute' : 'Skip ahead' }[v.phase];
    $('next').innerHTML = mine ? `${skip ? `<button class="line" data-do="skip">${skip}</button>` : ''}<button class="txt" data-do="leave">Leave</button>` : '';
    $('foot').innerHTML = `<span>${v && v.practice ? 'Practice auction. Made-up companies, and customers can\'t see it. ' : ''}Times are in India Standard Time.</span><span>${!mine && v && v.seat === 'team' && !['decided', 'cancelled'].includes(v.phase) ? '<button class="txt" data-go="cancel">Cancel this auction</button>' : ''}<a href="mailto:${MAIL}">Ask the land2grid team</a></span>`;
  }

  // ---------------- Price history, for the chart ----------------
  // Loaded once, then each refresh adds what changed. It holds only prices
  // this person's screen already shows. A developer's screen has no chart.
  let tape = null, win = '0', chart = null;
  async function past(v) {
    const t = tape = { id: v.id, seat, by: {} };
    const put = rows => { t.by = {}; for (const [k, at, p] of rows) (t.by[k] = t.by[k] || []).push([Date.parse(at), p]); };
    try { put(await rpc('auction_tape', { p_id: v.id, p_as: seat })); } catch (e) { t.part = true; /* the chart starts from now */ }
    if (tape === t && view && view.id === t.id) live();
  }
  const priced = v => v.seat === 'buyer' ? v.list.map(b => ({ k: String(b.n), name: 'Bidder ' + b.n, short: 'Bidder ' + b.n, p: b.paise }))
      : v.bidders.filter(b => b.place).map(b => ({ k: b.id, name: b.name, short: b.name.length > 12 ? b.name.slice(0, 11) + '…' : b.name, p: b.paise, at: b.bid_at, open: b.opening }));
  function follow(v) {
    if (!tape || tape.id !== v.id || tape.seat !== seat) past(v);
    const now = Date.parse(v.now), t0 = Date.parse(v.starts);
    for (const b of priced(v)) {
      const line = tape.by[b.k] = tape.by[b.k] || (b.open ? [[t0, b.open]] : []), last = line[line.length - 1];
      if (!last || last[1] !== b.p) line.push([last && b.at ? Math.max(last[0], Date.parse(b.at)) : now, b.p]);
    }
    // By bidder number, so land2grid and the buyer see the same colours.
    const no = v.seat === 'team' ? Object.fromEntries(v.bidders.map(b => [b.id, b.seat])) : {};
    const keys = Object.keys(tape.by).sort((a, b) => (no[a] || +a || 0) - (no[b] || +b || 0));
    tape.hue = Object.fromEntries(keys.map((k, i) => [k, Chart.color(i)]));
    if (!$('chart')) return;
    if (!chart || chart.box !== $('chart')) chart = { box: $('chart'), ...Chart.make($('chart')) };
    const list = priced(v), first = Math.min(...Object.values(tape.by).map(l => l[0][0])), from = win === '0' ? first : Math.max(first, now - win * 6e4);
    chart.set({ series: list.map(b => ({ ...b, color: tape.hue[b.k], pts: tape.by[b.k] })), lead: list[0].k, cap: v.cap, t0: from, t1: now });
    html($('legend'), keys.map(k => list.find(b => b.k === k)).filter(Boolean).slice(0, 6).map(b => `<span>${chip(b.k)}${esc(b.name)}</span>`).join(''));
    document.querySelectorAll('[data-win]').forEach(b => b.setAttribute('aria-pressed', b.dataset.win === win));
  }
  const chip = k => `<i class="chip" style="background:${tape.hue[k]}"></i>`;
  const opened = k => tape.by[k][0][1];

  // The parts that move while an auction is live.
  function live() {
    const v = view;
    if (!v || v.phase !== 'live') return;
    tick();
    text($('endsat'), v.paused ? 'The clock is stopped for everyone.' : `Ends at ${hour(v.ends)}`);
    text($('ext'), v.extended ? 'A late bid added time, so everyone can respond.' : '');
    if (v.seat === 'dev' ? v.me.paise == null : !(v.list || v.bidders.some(b => b.place))) return;
    if (v.seat !== 'dev') follow(v);
    if ($('list')) {
      const top = v.list[0], open = opened(String(top.n));
      Chart.roll($('best'), (top.paise / 100).toFixed(2));
      html($('since'), tape.part || open === top.paise ? '' : fall(top.paise, open));
      text($('leadsay'), `Bidder ${top.n} leads with a score of ${(+top.score).toFixed(1)}.${top.low ? ' It\'s also the lowest price.' : ' It isn\'t the lowest price, but its plan and record score higher.'}`);
      text($('under'), rs(v.cap - top.paise)); text($('saves'), lakh(v.need.units * (v.cap - top.paise) / 100) + ' a month'); text($('low'), rs(Math.min(...v.list.map(b => b.paise))));
      Chart.rank($('list'), 'tr', v.list.map((b, k) => ({ k: b.n, price: b.paise, cls: k ? '' : 'first', html: `<td>${k + 1}</td><td>${chip(b.n)}Bidder ${b.n}</td><td class="num px">${(b.paise / 100).toFixed(2)}</td><td class="num">${tape.part ? '' : fall(b.paise, opened(String(b.n)))}</td><td class="num">${bar(b)}<b>${(+b.score).toFixed(1)}</b></td>` })));
      const all = Object.entries(tape.by).flatMap(([k, l]) => l.slice(1).map((p, i) => ({ k, at: p[0], p: p[1], was: l[i][1] }))).sort((a, b) => b.at - a.at).slice(0, 40);
      feed(all.map(x => ({ k: x.k + x.at, html: `<td class="q">${exact(x.at)}</td><td>${chip(x.k)}Bidder ${x.k}</td><td class="num px">${(x.p / 100).toFixed(2)}</td><td class="num">${fall(x.p, x.was)}</td>` })));
    }
    if ($('rk')) {
      const was = $('rk').textContent;
      text($('rk'), nth(v.place)); text($('of'), `of ${v.field} bidders`); text($('mine'), rs(v.me.paise));
      if (was && was !== nth(v.place) && !matchMedia('(prefers-reduced-motion:reduce)').matches) $('rk').animate([{ transform: `translateY(${v.place < parseInt(was) ? 16 : -16}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
      text($('ps'), v.price_place === 1 ? 'L1, the lowest' : v.price_place === v.field ? 'H1, the highest' : 'L' + v.price_place);
      // The server sends only how many are bidding, so there is no name behind the blur.
      const rows = []; let other = 0;
      for (let k = 1; k <= v.field; k++) rows.push(k === v.place ? { k: 'me', cls: 'me', html: `<td>${k}</td><td>You</td><td class="num px">${(v.me.paise / 100).toFixed(2)}</td>` } : { k: 'x' + other++, html: `<td>${k}</td><td><span class="blur" aria-hidden="true">Hidden bidder</span><span class="vh">Name hidden</span></td><td class="num"><span class="blur" aria-hidden="true">0.00</span></td>` });
      Chart.rank($('board'), 'tr', rows);
      text($('receipt'), `Last received ${rs(v.me.paise)} at ${exact(v.me.at)}. Receipt ${v.me.receipt.slice(0, 16)}.`);
    }
    if ($('tb')) {
      const list = v.bidders.filter(b => b.place), now = Date.parse(v.now);
      text($('lead'), list[0].name); text($('pause'), v.paused ? 'Resume' : 'Pause');
      Chart.roll($('best'), (list[0].paise / 100).toFixed(2)); Chart.roll($('low2'), (Math.min(...list.map(b => b.paise)) / 100).toFixed(2));
      Chart.rank($('tb'), 'tr', list.map(b => {
        const ago = b.bid_at ? Math.max(0, Math.round((now - Date.parse(b.bid_at)) / 1000)) : null;
        const bits = [b.price_place === 1 ? 'Lowest price' : b.price_place === list.length ? 'Highest price' : nth(b.price_place) + ' on price', b.projects > 0 ? `${b.on_time} of ${b.projects} on time` : 'No past projects', ago == null ? 'no bids yet' : 'bid ' + (ago < 60 ? ago + ' sec ago' : ago < 3600 ? Math.floor(ago / 60) + ' min ago' : Math.floor(ago / 3600) + ' hr ago')];
        return { k: b.id, price: b.paise, cls: b.place === 1 ? 'first' : '', html: `<td>${b.place}</td><td><strong>${chip(b.id)}${esc(b.name)}</strong><small>${bits.join(', ')}</small></td><td class="num px">${(b.paise / 100).toFixed(2)}</td><td class="num">${fall(b.paise, b.opening)}</td><td class="num">${bar(b)}<b>${(+b.score).toFixed(1)}</b></td>` };
      }));
      const hue = Object.fromEntries(list.map(b => [b.name, b.id]));
      feed((v.log || []).map(l => ({ k: l.at + l.kind, html: `<td class="q">${exact(l.at)}</td>` + (l.kind === 'bid' ? `<td>${hue[l.name] ? chip(hue[l.name]) : ''}${esc(l.name)}</td><td class="num px">${(l.paise / 100).toFixed(2)}</td>`
        : `<td colspan="2" class="q">${{ extended: 'New leader near the end, time added', paused: 'land2grid paused the auction', resumed: 'land2grid resumed the auction', added: 'land2grid added 5 minutes' }[l.kind]}</td>`) })));
    }
  }
  function feed(rows) {
    if (!rows.length) { if (!$('log').children.length) $('log').innerHTML = '<tr data-k="none"><td class="q">No new bids yet</td></tr>'; return; }
    Chart.rank($('log'), 'tr', rows);
  }
  function tick() {
    const v = view;
    if (!v || v.phase !== 'live' || !$('time')) return;
    const left = v.paused ? clock.left : Math.max(0, (clock.at - performance.now()) / 1000);
    $('time').classList.toggle('hot', !v.paused && left < 60); 
    text($('time'), v.paused ? 'Paused' : misses > 2 ? 'Reconnecting' : timer2(Math.ceil(left)));
    if (!v.paused && left <= 0 && !clock.asked) { clock.asked = 1; soon(300); }
  }
  setInterval(tick, 200);

  const sliders = () => { if ($('need')) MATTERS.forEach(m => text($('o-' + m[0]), Math.round(share(weights, m[0]) * 100) + '%')); };
  // What the files say about the answers on this page, once there is something to compare.
  const gauge = () => {
    if (!$('chk')) return;
    const c = Plan.checks(app0, view.need.units), here = STEPS[app0.step || 0].checks.map(k => c[k]).filter(x => x[0] !== null);
    html($('chk'), here.length ? `<section class="panel"><h2>Checked against your files</h2>${checkList(here)}</section>` : '');
  };

  // ---------------- Keeping up to date ----------------
  const soon = ms => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
  let starts0 = 0;                            // when it starts, on this page's own clock
  function take(v) {
    view = v; misses = 0; starts0 = v.starts ? performance.now() + Date.parse(v.starts) - Date.parse(v.now) : 0;
    clock = v.left != null ? { at: performance.now() + v.left * 1000, left: +v.left } : null;
    if (v.seat === 'team' && v.practice) mates = (v.bidders || []).filter(b => b.me).sort((a, b) => a.name.localeCompare(b.name)).map(b => [b.id, b.name]);
    draw();
  }
  function wait() {
    const v = view;
    if (!v) return 60000;
    if (misses) return Math.min(8000, 1000 * 2 ** (misses - 1));
    if (document.hidden) return 15000;
    if (v.phase === 'live') return 1000;
    if (room && room.open) return 2000;
    const until = v.phase === 'scheduled' ? Date.parse(v.starts) - Date.parse(v.now) : Infinity;
    return Math.max(500, Math.min(10000, until + 200));
  }
  async function refresh() {
    clearTimeout(timer);
    if (!id) return;
    const t = ++turn;
    try {
      const v = await rpc('auction_view', { p_id: id, p_as: seat });
      if (t !== turn) return;      // a newer answer is already on screen
      if (!gate || (v.seat === 'dev' && v.phase === 'live' && ++beats % 10 === 0)) {
        // Before the January update is run in the database there is no gate.
        const g = await rpc('auction_gate', { p_id: id, p_as: seat }).catch(e => { if (e.message === 'setup') return { ok: true }; if (!gate) throw e; return gate; });
        if (t !== turn) return;
        gate = g;
      }
      // The room matters from 30 minutes before the start.
      if (v.phase === 'live' || (v.phase === 'scheduled' && Date.parse(v.starts) - Date.parse(v.now) < 18e5 + 2000)) {
        if (!(room && room.status === 'in') || v.seat === 'team') {
          const r = await rpc('auction_room', { p_id: id, p_as: seat }).catch(e => { if (e.message === 'setup') return { open: false }; if (!room) throw e; return room; });
          if (t !== turn) return;
          room = r;
        }
      } else room = null;
      if (v.phase === 'closed' && (!view || view.phase !== 'closed')) post(v);
      take(v);
      if (await atTheDoor(v)) return;
    } catch (e) {
      if (t !== turn) return;
      if (e.message !== 'offline') { if (!WHY[e.message]) console.error(e); return stop(e); }
      misses++;
      if (!view) plainPage('We couldn\'t load this auction', 'Check your connection. We\'ll keep trying.');
    }
    soon(wait());
  }
  function stop(e) {
    clearTimeout(timer); view = null; frame();
    if (e.message === 'login') return plainPage('Log in again', 'Your login has expired.', loginLink());
    plainPage(e.message === 'not_yours' ? 'You can\'t open this auction' : 'This isn\'t working right now', why(e), '<div class="act"><button class="line" data-do="leave">Go to your auctions</button></div>');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && id) refresh(); });

  // Runs one action: sends it, shows why if it was refused, then refreshes.
  async function act(fn) {
    if (busy) return false;
    busy = true; app.setAttribute('aria-busy', 'true');
    try { await fn(); return true; } catch (e) {
      if (e.message === 'two_step') { await twoStep(); return false; }
      if (e.message === 'login') { stop(e); return false; }
      if (['moved_on', 'closed', 'paused'].includes(e.message)) await refresh();
      say(why(e)); return false;
    } finally { busy = false; app.removeAttribute('aria-busy'); }
  }
  const step = async (name, args) => { const ok = await act(() => rpc(name, args)); if (ok) { page = ''; await refresh(); scrollTo(0, 0); } return ok; };

  // ---------------- Moving around ----------------
  function open(next, as) {
    id = next; seat = as || null; page = ''; view = null; drawn = ''; seen = null; app0 = null; gate = null; room = null; closeGuide(); turn++;
    if (id) loading('Opening the auction');
    const q = new URLSearchParams(); if (id) q.set('a', id); if (seat) q.set('as', seat);
    history.replaceState(null, '', '/auction/' + (id ? '?' + q : ''));
    return id ? refresh() : lobby();
  }
  async function lobby() {
    clearTimeout(timer); view = null; mates = []; people();
    loading('Loading your auctions');
    try { home = await rpc('auction_home'); if (home.role === 'team') options = await rpc('auction_options'); } catch (e) { return stop(e); }
    frame(); drawn = '';
    look('');
    app.innerHTML = home.role === 'none' ? LOBBY.none() : home.role === 'team' ? LOBBY.team(home) : home.auctions.length ? LOBBY.list(home) : LOBBY.person();
  }

  // ---------------- The developer's application ----------------
  // Kept in this browser until it is sent, so a closed tab loses nothing.
  const draftKey = v => 'l2g-auction-' + v.id + '-' + v.me.id;
  function loadDraft(v) {
    if (app0) return;
    app0 = Plan.blank(); app0.f.who = home && home.role === 'team' ? '' : me0;
    try { const d = JSON.parse(localStorage.getItem(draftKey(v))); if (d && d.f && d.files) app0 = { ...app0, ...d, f: { ...app0.f, ...d.f } }; else if (v.me.app.f) app0 = { ...app0, ...v.me.app, f: { ...app0.f, ...v.me.app.f }, note: v.me.app.note || '' }; } catch (e) {}
  }
  function saveDraft() {
    const { files, rep, land, lay, note, f, step } = app0;
    try { localStorage.setItem(draftKey(view), JSON.stringify({ files, rep, land, lay, note, f, step })); } catch (e) {}
  }
  function turnTo(n) { app0.step = n; app0.tried = false; app0.said = ''; saveDraft(); draw(true); scrollTo(0, 0); if ($('page-h')) $('page-h').focus(); }
  const redraw = () => { const y = scrollY; draw(true); scrollTo(0, y); };

  async function addFile(kind, name, buf) {
    const a = app0, v = view, ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1], doc = DOCS.find(d => d[0] === kind);
    if (!ext || !doc[3].includes('.' + ext.toLowerCase())) throw Error(`Add this as ${doc[2].split(', on')[0]}.`);
    if (buf.byteLength > 4e7) throw Error('This file is over 40 MB. Add a smaller copy.');
    const said = await Plan.read(a, kind, name, buf.slice(0));
    const path = `${v.id}/${v.me.id}/${kind}-${crypto.randomUUID().replace(/-/g, '')}.${ext.toLowerCase()}`;
    const r = await client.storage.from('auction-files').upload(path, new Blob([buf])).catch(() => ({ error: 1 }));
    if (r.error) throw Error('We read this file but couldn\'t save it. Check your connection and add it again.');
    a.files[kind] = { name: name.slice(0, 160), path };
    return said;
  }
  async function adding(first, fn) {
    if (busy) return;
    busy = true; const a = app0, v = view; a.failed = false; a.said = first; redraw();
    try { a.said = await fn(); } catch (e) { a.failed = true; a.said = e.message; }
    busy = false;
    if (app0 === a && view && view.id === v.id && view.seat === 'dev') { saveDraft(); redraw(); }
  }
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(Error('We couldn\'t load the samples. Try again.')); document.head.append(s); });
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;

  // The reviewer's own read of the stored files. What the developer's browser
  // reported is never trusted for the score.
  async function readAgain(b) {
    const s = seen = { id: b.id, ready: false, said: '', f: { ...b.app.f }, files: {} };
    for (const k of ['rep', 'land', 'lay']) {
      const f = b.app.files[k], r = await client.storage.from('auction-files').download(f.path).catch(() => ({ error: 1 }));
      if (r.error) { s.said = 'We couldn\'t fetch all their files. Go back and open this again.'; continue; }
      try { await Plan.read(s, k, f.name, await r.data.arrayBuffer()); } catch (e) { s.said = (k === 'rep' ? 'PVSyst report: ' : 'Land boundary: ') + (k === 'rep' ? 'we couldn\'t read it. Check it by eye.' : 'we couldn\'t read it. Check it by eye.'); }
    }
    s.ready = true;
    if (seen === s && page === 'review:' + b.id) draw();
  }

  // ---------------- The host lets people in ----------------
  // A card in the corner, on whichever land2grid screen is open.
  let title0 = document.title;
  function people() {
    const v = view, on = v && v.seat === 'team' && room && room.open && room.people ? room.people : [], ask = on.filter(p => p.status === 'waiting'), named = p => `${esc(p.name)}<small>${esc(p.from)}${p.buyer ? ', the buyer' : ''}</small>`;
    $('knocks').hidden = !ask.length;
    html($('knocks'), ask.length ? `<h2>${ask.length === 1 ? 'Someone wants to join' : ask.length + ' people want to join'}</h2><ul>${ask.map(p => `<li><span class="n">${named(p)}</span><button class="line" data-refuse="${p.id}">Refuse</button><button class="go" data-admit="${p.id}">Let in</button></li>`).join('')}</ul>${ask.length > 1 ? '<button class="txt" data-admit="all">Let everyone in</button>' : ''}` : '');
    document.title = ask.length ? `(${ask.length}) Waiting to join` : title0;
    if ($('inroom')) html($('inroom'), room && room.open ? `<div class="panel"><h2>Bidding room</h2>${on.length ? `<ul>${on.map(p => `<li><span class="n">${named(p)}</span><span class="${p.status === 'in' ? 'good' : 'q'}">${{ waiting: 'Asking to join', let_in: 'Let in, entering the code', in: 'In the room' }[p.status]}</span></li>`).join('')}</ul>` : '<p class="q">It\'s open. Nobody has asked to join yet. Keep this page open and let people in as they arrive.</p>'}</div>` : '');
  }
  async function admit(who, ok) {
    const list = who === 'all' ? room.people.filter(p => p.status === 'waiting').map(p => p.id) : [who];
    if (!await act(async () => { for (const p of list) room = await rpc('auction_admit', { p_id: id, p_door: p, p_ok: ok }); })) return toast($('msg') && $('msg').textContent || 'That didn\'t work. Try again.');
    people();
    if (ok) mailCodes(list.length === 1 ? 'Let in. We\'ve emailed the code.' : 'Everyone is let in. We\'ve emailed their codes.');
  }
  async function mailCodes(done) {
    const r = client.functions ? await client.functions.invoke('auction-receipts', { body: {} }).catch(() => ({ error: 1 })) : { error: 1 };
    toast(!r.error && r.data && r.data.sent > 0 ? done : 'The code email didn\'t go out. ' + (view && view.practice ? 'In practice the code also shows on their screen.' : 'Call them, and ask them to press "send a new code".'));
  }
  let toasting = 0;
  function toast(t) { text($('toast'), t); $('toast').hidden = false; clearTimeout(toasting); toasting = setTimeout(() => { $('toast').hidden = true; }, 6000); }
  function counting() {
    const v = view;
    if (v && v.phase === 'scheduled' && $('count')) text($('count'), timer2(Math.max(0, Math.ceil((starts0 - performance.now()) / 1000))));
  }
  setInterval(counting, 250);

  // ---------------- Guides ----------------
  // A few short tips that point at the real thing on the screen. Each opens
  // once by itself, and the Guide button in the header brings it back.
  const TIPS = {
    terms: [['#terms', 'Read these first', 'Scroll to the end, tick the box, then press Accept.']],
    need: [['#units', 'Start with your power', 'Your monthly units are on your electricity bill. 5 lakh units is 500,000 kWh.'], ['#cap', 'Set your limit', 'No developer can offer more than this.'], ['fieldset', 'Say what matters', 'Move a slider up to give it more weight. The best score wins, which may not be the cheapest.']],
    apply: [['.wiz nav ol', 'Five short pages', 'A green tick means a page is complete. You can go back to any of them.'], ['.up', 'Add your files', 'We read what we can and fill in the answers for you.'], ['#apply .foot3', 'Save as you go', 'Your answers stay in this browser, so you can finish later.']],
    opening: [['#price', 'Send your opening price', 'It\'s hidden from everyone until the auction starts. You can change it until then.'], ['#bid .go', 'You confirm it next', 'A box shows the price in words before anything is sent.']],
    join: [['.path', 'Three steps to get in', 'Ask to join, wait for us to let you in, then enter the code from your email.']],
    inside: [['#count', 'Nothing to do yet', 'The bidding screen opens by itself when this reaches zero.']],
    bid: [['.rankline', 'Your rank', 'First is best. It counts price, your plan and your record, so the lowest price isn\'t always first.'], ['.step', 'Your new price', 'Type it, or use minus and plus. You can only go lower.'], ['#bid .go', 'Then confirm', 'A box shows the price in words. Nothing is sent until you press Confirm.'], ['#time', 'The clock', 'If the lead changes near the end, everyone gets more time.']],
    watch: [['#list', 'Offers, best first', 'The score counts everything you said matters. Names appear when it closes.'], ['#time', 'The clock', 'You choose after it ends. You can also choose no one.']],
    host: [['#inroom', 'The bidding room', 'It opens 30 minutes before the start. Keep this page open and let people in as they ask.']],
    hostlive: [['#pause', 'Pause if something goes wrong', 'The clock stops for everyone and the lost time is given back.'], ['#tb', 'Everyone\'s prices', 'Only people named for this auction see this table.']]
  };
  function guideFor(v) {
    if (!v) return null;
    const stop = blocked(v), at = stop ? null : atDoor(v);
    if (stop) return stop === 'terms' ? 'terms' : null;
    if (at) return at === 'inside' ? 'inside' : 'join';
    if (v.seat === 'buyer') return { request: 'need', live: 'watch' }[v.phase] || null;
    if (v.seat === 'team') return page ? null : { scheduled: 'host', live: v.named === false ? null : 'hostlive' }[v.phase] || null;
    if (v.phase === 'live') return v.me.paise == null ? null : 'bid';
    return v.phase !== 'scheduled' ? null : v.me.status === 'verified' ? 'opening' : v.me.status === 'sent' ? null : 'apply';
  }
  const guideKey = k => 'l2g-auction-guide-' + k;
  function drawnGuide() {
    const k = guideFor(view);
    $('guide').hidden = !k;
    if (tour && tour.k !== k) closeGuide();
    if (tour) return showTip();
    let seen = true; try { seen = !k || localStorage.getItem(guideKey(k)); } catch (e) {}
    if (k && !seen) openGuide(k);
  }
  function openGuide(k) { try { localStorage.setItem(guideKey(k), '1'); } catch (e) {} tour = { k, n: 0 }; showTip(); }
  function closeGuide() { tour = null; $('tip').hidden = true; document.querySelectorAll('.lit').forEach(x => x.classList.remove('lit')); }
  function showTip() {
    const list = TIPS[tour.k].filter(x => { const e = document.querySelector(x[0]); return e && e.offsetParent !== null; });
    if (!list.length) return closeGuide();
    tour.n = Math.min(tour.n, list.length - 1);
    const t = list[tour.n], last = tour.n === list.length - 1;
    document.querySelectorAll('.lit').forEach(x => x.classList.remove('lit'));
    const e = document.querySelector(t[0]); e.classList.add('lit');
    html($('tip'), `<b>${t[1]}</b><p>${t[2]}</p><div><small>${list.length > 1 ? `${tour.n + 1} of ${list.length}` : ''}</small>${last ? '' : '<button type="button" class="txt" data-tip="close">Skip</button>'}<button type="button" class="go" data-tip="${last ? 'close' : 'next'}">${last ? 'Got it' : 'Next'}</button></div>`);
    $('tip').hidden = false; placeTip(e, true);
  }
  function placeTip(e, scroll) {
    if (scroll) { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 40) e.scrollIntoView({ block: 'center' }); }
    const r = e.getBoundingClientRect(), b = $('tip'), w = b.offsetWidth, h = b.offsetHeight, gap = 14;
    // Beside it if there is room, or else below or above.
    let x = r.right + gap, y = r.top;
    if (x + w > innerWidth - 12) { x = r.left - w - gap; if (x < 12) { x = Math.min(Math.max(12, r.left), innerWidth - w - 12); y = r.bottom + gap + h < innerHeight ? r.bottom + gap : r.top - h - gap; } }
    b.style.left = x + 'px'; b.style.top = Math.max(12, Math.min(y, innerHeight - h - 12)) + 'px';
  }
  const again = () => { if (!tour) return; const e = document.querySelector('.lit'); if (e && e.offsetParent !== null) placeTip(e); else showTip(); };
  addEventListener('resize', again); addEventListener('scroll', again, true); setInterval(again, 500);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && tour && !$('sure').open) closeGuide(); });

  // Asks the auction-receipts function to send any emails that are waiting.
  // The bid is already safe, so nothing here waits for it or reports on it.
  const post = v => { if (!v.practice && client.functions) client.functions.invoke('auction-receipts', { body: {} }).catch(() => {}); };

  // ---------------- Two-step login ----------------
  // Real auctions need a code from an authenticator app as well as a password.
  // In a real auction everyone is asked when they open it, so the code never
  // gets between a bidder and a bid while the clock runs. The database checks too.
  async function atTheDoor(v) {
    if (v.practice || ['decided', 'cancelled'].includes(v.phase) || door === v.id) return false;
    door = v.id;
    const r = await client.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({ error: 1 }));
    return !r.error && r.data.currentLevel !== 'aal2' && view === v ? twoStep() : false;
  }
  async function twoStep() {
    const mfa = client.auth.mfa, all = await mfa.listFactors().catch(() => ({ error: 1 }));
    if (all.error) { say(WHY.offline); return false; }
    let factor = (all.data.totp || [])[0], qr = '';
    if (!factor) {
      for (const f of all.data.all || []) if (f.status !== 'verified') await mfa.unenroll({ factorId: f.id });
      const r = await mfa.enroll({ factorType: 'totp', friendlyName: 'land2grid auction' });
      if (r.error) { say('We couldn\'t set up two-step login. Contact the land2grid team.'); return false; }
      factor = r.data;
      qr = `<div class="panel"><p style="margin:0">Scan this with an authenticator app, such as Google Authenticator.</p><img class="qr" src="${esc(r.data.totp.qr_code)}" alt="QR code for your authenticator app" width="200" height="200"><p class="q" style="overflow-wrap:anywhere">Can't scan it? Type this key: ${esc(r.data.totp.secret)}</p></div>`;
    }
    clearTimeout(timer); turn++;
    plainPage(qr ? 'Set up two-step login' : 'Enter your login code', 'Auctions need a code from your phone as well as your password.', `${qr}<form id="code" class="panel" novalidate data-factor="${esc(factor.id)}"><div class="act"><label for="otp">6-digit code<input id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label><button class="go">Continue</button></div>${msg('bad')}</form>`);
    return true;
  }

  // ---------------- The record ----------------
  async function record() {
    const r = await rpc('auction_record', { p_id: id });
    // A leading = + - @ would run as a formula in a spreadsheet.
    const cell = x => { let t = x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x); if (/^[=+\-@\t\r]/.test(t)) t = '\'' + t; return '"' + t.replace(/"/g, '""') + '"'; };
    const cols = ['no', 'at', 'who', 'what', 'developer', 'paise', 'detail', 'fingerprint'];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + [cols, ...r.rows.map(x => cols.map(c => x[c]))].map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    link.download = 'auction-record.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    say(r.intact ? `All ${r.rows.length} entries match their fingerprints.` : `Warning: entry ${r.bad_no} doesn't match its fingerprint. Someone has changed the record.`);
  }

  // ---------------- Buttons ----------------
  const DO = {
    leave: () => open(null),
    guide: () => { const k = guideFor(view); if (k) openGuide(k === 'inside' && view.seat === 'dev' ? 'opening' : k); },
    knock: async () => { if (await act(async () => { room = await rpc('auction_knock', { p_id: id, p_as: seat }); })) { draw(); soon(1500); } },
    newCode: async () => { if (await act(async () => { room = await rpc('auction_new_code', { p_id: id, p_as: seat }); })) { draw(); mailCodes('We\'ve sent a new code.'); } },
    here: async () => { if (await act(async () => { gate = await rpc('auction_here', { p_id: id, p_as: seat }); })) { await refresh(); draw(true); } },
    skip: async () => { if (await act(() => rpc('auction_practice_skip', { p_id: id }))) { page = ''; app0 = null; await refresh(); scrollTo(0, 0); } },
    sample: () => adding('Reading the files…', async () => {
      if (!window.SAMPLES) await script('/auction/samples.js?v=1');
      const S = window.SAMPLES, said = await addFile('rep', 'sample-pvsyst.pdf', bytes(S.report));
      await addFile('land', 'sample-land.kml', bytes(S.land)); await addFile('lay', 'sample-layout.pdf', bytes(S.layout));
      await addFile('title', 'sample-land-papers.pdf', bytes(S.title)); await addFile('gridp', 'sample-grid-letter.pdf', bytes(S.gridp)); await addFile('auth', 'sample-authority-letter.pdf', bytes(S.title));
      Object.assign(app0.f, { almm: 'yes', land: 'reg', pct: '100', grid: 'app', who: 'Asha Rao', job: 'Head of business development' });
      return said;
    }),
    fix: () => adding('Reading the files…', async () => { if (!window.SAMPLES) await script('/auction/samples.js?v=1'); await addFile('lay', 'sample-layout-corrected.pdf', bytes(window.SAMPLES.fixed)); return 'Corrected layout added. Sizes now match.'; }),
    sendBack: () => { const note = $('v-note').value.trim(); return note ? step('auction_review', { p_id: id, p_bidder: page.slice(7), p: { ok: false, note } }) : say('Tell them what to fix first.'); },
    compare: () => step('auction_control', { p_id: id, p_what: 'compare' }),
    add: async () => { if (await act(() => rpc('auction_control', { p_id: id, p_what: 'add' }))) refresh(); },
    pause: async () => { if (await act(() => rpc('auction_control', { p_id: id, p_what: view.paused ? 'resume' : 'pause' }))) refresh(); },
    record: () => act(record)
  };
  document.addEventListener('click', async e => {
    const t = e.target.closest('button, a'); if (!t) return;
    const d = t.dataset;
    if (d.do) return DO[d.do]();
    if (d.tip) { if (d.tip === 'next') { tour.n++; showTip(); } else closeGuide(); return; }
    if (d.admit) return admit(d.admit, true);
    if (d.refuse) return admit(d.refuse, false);
    if (t.id === 'guide') return DO.guide();
    if (d.step) return turnTo(+d.step);
    if (d.win) { win = d.win; return live(); }
    if (d.open) return open(d.open);
    if (d.seat !== undefined) return open(id, d.seat || null);
    if (d.go !== undefined) {
      page = d.go; if (page === 'plan') options = await rpc('auction_options').catch(() => options);
      draw(true); scrollTo(0, 0);
      if (page.startsWith('review')) readAgain(view.bidders.find(b => b.id === page.slice(7)));
      return;
    }
    if (d.file) return act(async () => {
      const r = await client.storage.from('auction-files').createSignedUrl(d.file, 120, { download: d.name });
      if (r.error) throw Error('offline');
      const link = document.createElement('a'); link.href = r.data.signedUrl; link.rel = 'noopener'; link.click();
    });
    if (d.by) {
      const top = view.me.paise - view.cut, now = inPaise($('price').value);
      $('price').value = (Math.min(top, Math.max(1, (now > 0 ? now : view.me.paise) + d.by * view.cut)) / 100).toFixed(2);
    }
    if (t.id === 'out') { await L2G_AUTH.signOut(); location.href = '/login.html?signedout=1'; }
    if (t.id === 'home') { e.preventDefault(); if (home) open(null); else location.href = '/auction/'; }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'yes') $('agree-go').disabled = !e.target.checked;
    const m = /^u-(\w+)$/.exec(e.target.id), f = m && e.target.files[0];
    if (f) adding('Reading ' + f.name + '…', async () => addFile(m[1], f.name, await f.arrayBuffer()));
  });
  document.addEventListener('input', e => {
    const t = e.target, k = t.id;
    if (/^w-/.test(k)) { weights[k.slice(2)] = +t.value; sliders(); }
    if (/^a-/.test(k)) { if (k === 'a-note') app0.note = t.value; else app0.f[k.slice(2)] = t.value; saveDraft(); gauge(); }
  });

  const SEND = {
    async practice() { let made; if (await act(async () => { made = await rpc('auction_practice', { p_share: $('p-share').checked }); })) { await open(made); await open(made, 'buyer'); } },
    async create() { let made; if (!$('c-co').value) return; if (await act(async () => { made = await rpc('auction_create', { p_company: $('c-co').value }); })) open(made); },
    need() {
      const cap = inPaise($('cap').value), units = num($('units').value);
      if (!(units > 0)) return say(WHY.bad_units);
      if (!$('state').value) return say(WHY.bad_state);
      if ($('start').value.trim().length < 2) return say(WHY.bad_start);
      if (!(cap >= 100 && cap <= 2000)) return say(WHY.bad_cap);
      if (!MATTERS.some(m => weights[m[0]])) return say(WHY.bad_weights);
      return step('auction_request', { p_id: id, p_as: seat, p: { units: String(+units.toFixed(2)), state: $('state').value, start: $('start').value, years: +$('years').value, cap, weights } });
    },
    plan() {
      const at = (d, t) => { const x = new Date(`${d}T${t}:00+05:30`); return isNaN(x) ? null : x.toISOString(); };
      const val = k => $(k).value.trim(), starts = at(val('s-date'), val('s-time')), apply_by = at(val('s-apply'), '18:00');
      if (!starts || Date.parse(starts) < Date.now()) return say(WHY.bad_date);
      if (!apply_by || apply_by > starts) return say(WHY.bad_apply_by);
      const bidders = [...document.querySelectorAll('[data-id]:checked')].map(c => { const k = c.id.slice(2); return { id: c.dataset.id, company: c.dataset.id, on_time: val(`r-${k}-on_time`), projects: val(`r-${k}-projects`), rating: val(`r-${k}-rating`) }; });
      if (bidders.length < 3) return say(WHY.few_bidders);
      return step('auction_schedule', { p_id: id, p: { starts, apply_by, minutes: val('s-minutes'), extra: val('s-extra'), cut: val('s-cut'), bidders, team: [...document.querySelectorAll('[data-team]:checked')].map(c => c.dataset.team) } });
    },
    return: () => step('auction_return', { p_id: id, p_note: $('note').value }),
    cancel: () => step('auction_control', { p_id: id, p_what: 'cancel', p_reason: $('note').value }),
    async apply() {
      const a = app0, v = view, n = a.step || 0, last = n === STEPS.length - 1;
      if (busy) return;
      if (!last) {
        const bad = Plan.missing(a, STEPS[n]);
        if (!bad.length) return turnTo(n + 1);
        a.tried = true; redraw(); $(bad[0][0]).focus();
        return say(bad.length === 1 ? 'One thing is missing on this page.' : `${bad.length} things are missing on this page.`);
      }
      const k = STEPS.findIndex(x => Plan.missing(a, x).length);
      if (k >= 0) { turnTo(k); a.tried = true; redraw(); return say('Finish this page before you send.'); }
      const g = { ...a.f };
      for (const x of ['count', 'inverters', 'pct']) g[x] = String(num(g[x]));
      if (Plan.checks(a, v.need.units).some(c => c[0] === false) && !a.note.trim()) { $('a-note').focus(); return say('Fix what doesn\'t match, or explain it.'); }
      if (await step('auction_apply', { p_id: id, p_as: seat, p: { f: g, files: a.files, note: a.note.trim(), rep: a.rep, land: a.land, lay: a.lay } })) { try { localStorage.removeItem(draftKey(v)); } catch (e) {} app0 = null; }
    },
    async enter() {
      const code = $('door-code').value.replace(/\D/g, '');
      if (!$('again-yes').checked) return say('Accept the terms first.');
      if (code.length !== 6) { $('door-code').focus(); return say('Enter all 6 digits.'); }
      let r;
      if (!await act(async () => { r = await rpc('auction_enter', { p_id: id, p_code: code, p_agree: true, p_as: seat }); })) return;
      if (r.wrong) { $('door-code').select(); return say(r.wrong === 'old' ? 'That code has run out. Send a new one below.' : `That code isn't right. ${r.left === 1 ? 'One try' : r.left + ' tries'} left.`); }
      room = r; gate = null; await refresh();
    },
    async agree() {
      if (!$('yes').checked) return;
      if (await act(async () => { gate = await rpc('auction_agree', { p_id: id, p_version: gate.terms.version, p_as: seat }); })) { await refresh(); draw(true); scrollTo(0, 0); }
    },
    verify() {
      const n = $('v-tech').value.trim();
      if (!/^\d{1,3}$/.test(n) || +n > 100) return say(WHY.bad_tech);
      return step('auction_review', { p_id: id, p_bidder: page.slice(7), p: { ok: true, tech: +n, land: $('v-land').value, grid: $('v-grid').value } });
    },
    async bid() {
      const v = view, n = inPaise($('price').value), open = v.phase === 'scheduled', top = open ? v.cap : v.me.paise - v.cut;
      if (!(n > 0)) return say(`Enter a price in rupees and paise, such as ${(top * (open ? .9 : 1) / 100).toFixed(2)}.`);
      if (n > top) return say(open ? `Enter ${rs(v.cap)} or lower.` : `Enter ${rs(top)} or lower. Your tariff now is ${rs(v.me.paise)}.`);
      if (!open && !filled()) { looking = false; return askFull(); }
      if (busy) return;
      if (n === v.me.paise) return say(`${rs(n)} is already in.`);
      confirmBid(n);
    },
    // The only place a price is sent from, and only for the price in the box.
    async sure() {
      const n = asked && asked.n;
      // A double click on Submit must not run on into Confirm.
      if (!n || busy || performance.now() - asked.at < 600) return;
      if (asked.big && inPaise($('again').value) !== n) return text($('sure-msg'), `That doesn't match ${rs(n)}. Type it again, or go back and change it.`);
      closeSure();
      busy = true; const t = ++turn; say('Sending…');
      try {
        const r = await rpc('auction_bid', { p_id: id, p_paise: n, p_sure: true, p_as: seat });
        if (t === turn) take(r);
        placed(n); post(r);
      } catch (e) {
        if (e.message === 'not_lower') { await refresh(); say(`Enter ${rs(view.me.paise - view.cut)} or lower.`); }
        else if (e.message === 'two_step') { busy = false; return twoStep(); }
        else if (['terms', 'other_screen', 'not_bidder', 'not_in_room'].includes(e.message)) { gate = null; room = null; busy = false; await refresh(); return say(why(e)); }
        else if (e.message === 'offline') {
          // The bid may have arrived even though the answer didn't.
          say('Connection trouble. Checking whether your bid arrived…');
          await refresh();
          if (view && !misses && view.me.paise === n) placed(n); else say(misses ? 'You\'re offline. When you\'re back, check the tariff shown here before you bid again.' : `${rs(n)} didn't arrive. Send it again.`);
        } else { if (['closed', 'moved_on', 'paused'].includes(e.message)) await refresh(); say(why(e)); }
      }
      busy = false; soon(wait());
    },
    choose() {
      const c = page.slice(7), first = view.list[0].id === c, reason = first ? null : $('reason').value.trim();
      if (!first && !reason) return say(WHY.need_reason);
      return step('auction_choose', { p_id: id, p_bidder: c === 'none' ? null : c, p_reason: reason, p_as: seat });
    },
    async code(form) {
      const r = await client.auth.mfa.challengeAndVerify({ factorId: form.dataset.factor, code: $('otp').value.trim() }).catch(() => ({ error: 1 }));
      if (r.error) return say('That code didn\'t work. Enter the newest one from your app.');
      return id ? open(id, seat) : lobby();
    }
  };
  // ---------------- Confirming a price ----------------
  // Every price stops here first. The box shows the number three ways, so a
  // slipped digit or decimal point is easy to spot, and a big drop has to be
  // typed twice. It sits outside #app, so the live refresh can't redraw it.
  const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
  const words = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  const inWords = p => { const r = Math.floor(p / 100), q = p % 100; return [r && words(r) + (r === 1 ? ' rupee' : ' rupees'), q && words(q) + (q === 1 ? ' paisa' : ' paise')].filter(Boolean).join(' and '); };
  function confirmBid(n) {
    const v = view, live = v.phase === 'live', was = v.me.paise, from = was || v.cap, cut = from - n;
    const big = n < from * .9 && (live || n < v.cap * .5);
    asked = { n, big, id: v.id, was, phase: v.phase, at: performance.now() };
    $('sure').innerHTML = `<h2 id="sure-h">${live ? 'Confirm your new tariff' : 'Confirm your opening price'}</h2>
      <p class="amount">${rs(n)}<small>a unit</small></p><p class="spoken">${inWords(n)}</p>
      <dl>${was ? `<dt>Your price now</dt><dd>${rs(was)}</dd>` : ''}<dt>${was ? (cut >= 0 ? 'You\'re lowering it by' : 'You\'re raising it by') : 'Below the buyer\'s limit by'}</dt><dd>${paise(Math.abs(cut))} (${(Math.abs(cut) / from * 100).toFixed(1)}%)</dd>
      ${+v.need.units > 0 ? `<dt>Worth about</dt><dd>${lakh(v.need.units * n / 100)} a month for ${fmt(v.need.units)} lakh units</dd>` : ''}${live ? '<dt>Time left</dt><dd id="sure-t"></dd>' : ''}</dl>
      <p>${live ? 'This is a firm offer to the buyer. You can\'t raise it or take it back.' : 'You can change this until the auction starts. After that it\'s a firm offer, and you can only go lower.'}</p>
      <form id="sureform" novalidate>${big ? `<label for="again" class="big">That's a big drop. Type the price again to confirm it<input id="again" inputmode="decimal" autocomplete="off"></label>` : ''}<p id="sure-msg" class="bad" role="alert"></p>
      <div class="act"><button type="button" class="line" id="sure-no">Go back</button><button class="go">${live ? 'Confirm' : 'Send'} ${rs(n)}</button></div></form>`;
    // Focus starts on the safe choice, so pressing Enter twice sends nothing.
    $('sure').showModal(); $(big ? 'again' : 'sure-no').focus(); checkSure();
  }
  const closeSure = () => { asked = null; if ($('sure').open) $('sure').close(); };
  // Closes the box if what it says has stopped being true.
  function checkSure() {
    if (!asked) return;
    const v = view, a = asked, gone = !v || v.id !== a.id || v.seat !== 'dev' || v.phase !== a.phase;
    if (gone || v.paused || v.me.paise !== a.was) {
      closeSure();
      return say(gone ? 'Your price wasn\'t sent. The auction moved on.' : v.paused ? 'Your price wasn\'t sent. The auction is paused.' : `Your price wasn't sent. It changed to ${rs(v.me.paise)} from another screen.`);
    }
    if (clock) text($('sure-t'), timer2(Math.max(0, (clock.at - performance.now()) / 1000)));
  }
  setInterval(checkSure, 250);
  $('sure').addEventListener('close', () => { if (asked) { asked = null; say('Nothing was sent.'); } if ($('price')) $('price').focus(); });
  $('sure').addEventListener('click', e => { if (e.target.id === 'sure-no') $('sure').close(); });

  // ---------------- Full screen while bidding ----------------
  // Bidders bid in full screen. Leaving it, by choice or by accident, never
  // ends their auction: the price they last confirmed stands, and this screen
  // takes no new price until they come back.
  const canFill = document.fullscreenEnabled, filled = () => !canFill || !!document.fullscreenElement;
  const bidding = () => !!(view && view.seat === 'dev' && view.phase === 'live' && $('bid') && gate && gate.mine !== false);
  let looking = false, wasFull = false;
  const goFull = () => canFill && !document.fullscreenElement ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) : Promise.resolve();
  function askFull() {
    const d = $('full');
    if (!bidding() || filled()) { if (d.open) d.close(); if (!bidding()) looking = false; }
    else if (!d.open && !looking && !$('sure').open) {
      d.innerHTML = `<h2 id="full-h">${wasFull ? 'You left full screen' : 'Bidding runs in full screen'}</h2><p>${wasFull ? `Your last price, <b>${rs(view.me.paise)}</b>, still stands. To send a lower one, go back to full screen.` : 'It keeps everything else out of the way while the clock runs. Press Esc to leave at any time. Your last price always stands.'}</p>
        <dl><dt>Time left</dt><dd id="full-t"></dd></dl><div class="act"><button type="button" class="line" data-full="look">Just watch</button><button type="button" class="go" data-full="go">${wasFull ? 'Go back' : 'Go full screen'}</button></div>`;
      d.showModal();
    }
    if (d.open && clock) text($('full-t'), view.paused ? 'Paused' : timer2(Math.max(0, (clock.at - performance.now()) / 1000)));
    $('refull').hidden = !(bidding() && !filled() && looking);
    if (bidding()) $('bid').classList.toggle('shut', !filled());
  }
  setInterval(askFull, 250);
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement) { wasFull = true; looking = false; } else if (bidding() && $('sure').open) $('sure').close();
    askFull();
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-full]'); if (!b) return; if (b.dataset.full === 'go') goFull(); else { looking = true; $('full').close(); askFull(); } });
  $('full').addEventListener('cancel', e => e.preventDefault());

  function placed(n) {
    if (!view || view.seat !== 'dev') return;
    if (view.phase === 'live') { if ($('price')) $('price').value = ((n - view.cut) / 100).toFixed(2); say(`${rs(n)} is in.`); }
    else say(`${rs(n)} is in. Nobody can see it until the auction starts.`);
  }
  document.addEventListener('submit', e => { e.preventDefault(); const k = e.target.id === 'sureform' ? 'sure' : e.target.id; if (SEND[k]) SEND[k](e.target); });

  // ---------------- Light or dark, and staying up to date ----------------
  const theme = t => { if (t === 'light') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; text($('theme'), t === 'light' ? 'Dark' : 'Light'); };
  let shade = 'light'; try { shade = localStorage.getItem('l2g-auction-theme') || shade; } catch (e) {}
  theme(shade);
  $('theme').addEventListener('click', () => { theme(shade = shade === 'light' ? 'dark' : 'light'); try { localStorage.setItem('l2g-auction-theme', shade); } catch (e) {} });
  // A tab can stay open for days, so it checks for a newer page. A screen that
  // is only being watched reloads by itself. Anywhere someone may be typing or
  // bidding, a bar asks them to refresh.
  const files = h => (h.match(/\/auction\/[a-z]+\.(?:js|css)\?v=\d+/g) || []).sort().join();
  const mine = files(document.documentElement.innerHTML.replace(/<main>[\s\S]*<\/main>/, ''));
  async function newer() {
    if (document.hidden || !$('fresh').hidden) return;
    try {
      const r = await fetch('/auction/index.html', { cache: 'no-store' }), now = r.ok ? files(await r.text()) : '';
      if (!now || now === mine) return;
      if (view && view.phase === 'live' && view.seat === 'buyer') return location.reload();
      $('fresh').hidden = false;
    } catch (e) { /* offline: try again later */ }
  }
  setInterval(newer, 3e5); document.addEventListener('visibilitychange', newer);
  $('fresh').querySelector('button').addEventListener('click', () => location.reload());

  // ---------------- Laptops only ----------------
  // A phone or tablet: worked by touch alone, or a screen too small for any
  // laptop. It looks at the device and not the window, so making the window
  // narrow on a laptop never locks a bidder out. It is a rule about the
  // screen, not a security check: the database decides who may bid.
  const handheld = matchMedia('(hover:none) and (pointer:coarse)').matches || Math.max(screen.width, screen.height) < 1000;
  const useLaptop = () => plainPage('Open this on a laptop', 'The reverse auction runs only on a laptop or desktop computer, so you can see the price, the ranking and the clock together. Log in there with the same account.',
    `<div class="act"><a class="go" href="mailto:?subject=${encodeURIComponent('land2grid reverse auction')}&body=${encodeURIComponent(location.origin + '/auction/' + location.search)}">Email yourself the link</a><a class="line" href="tel:${PHONE.replace(/ /g, '')}">Call ${PHONE}</a></div>`);

  // ---------------- Start ----------------
  const loginLink = () => `<div class="act"><a class="go" href="/login.html?next=${encodeURIComponent('/auction/' + location.search)}">Log in</a></div>`;
  (async () => {
    // land2grid.com can't send the headers in netlify.toml, so refuse to run
    // inside another site's page here: a hidden frame could steal a click.
    if (window.top !== window.self) return plainPage('Open the reverse auction in its own tab', 'For your security it doesn\'t run inside another page.', '<div class="act"><a class="go" href="/auction/" target="_blank" rel="noopener">Open it</a></div>');
    const A = window.L2G_AUTH;
    client = A && A.getClient();
    if (!client) return plainPage('We couldn\'t load the login', 'Check your connection and refresh the page.');
    let who;
    try { who = await A.getAccess(); } catch (e) { return plainPage('We couldn\'t load your account', 'Check your connection and refresh the page.'); }
    if (!who.signedIn) {
      look('deskp'); app.innerHTML = Front.html('/login.html?next=' + encodeURIComponent('/auction/' + location.search), `mailto:${MAIL}?subject=Reverse%20auction`, handheld);
      if (handheld) return Front.start();
      $('who').innerHTML = `<a class="line" href="/login.html?next=${encodeURIComponent('/auction/' + location.search)}">Log in</a>`;
      return Front.start();
    }
    me0 = who.profile.full_name || '';
    $('who').innerHTML = `<span>${esc(who.profile.full_name || who.profile.email)}</span><button class="txt" id="out">Log out</button>`;
    if (handheld) return useLaptop();
    if (!who.approved) return plainPage('We\'re still checking your account', 'Auctions open here once our team approves it.', contact('Account approval'));
    const q = new URLSearchParams(location.search), want = q.get('a');
    await lobby();
    if (!home) return;
    if (want) { await open(want); if (q.get('as') && view && view.practice && view.seat === 'team') await open(want, q.get('as')); return; }
    if (home.role !== 'team' && home.auctions.length === 1) open(home.auctions[0].id);
  })();
})();
