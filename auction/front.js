// The front page of /auction/ for someone who isn't logged in: what the
// auction is, a made-up example that plays by itself, and who sees what.
//
// The example uses the same scoring as the database (auction.ranking in
// supabase/migrations/20261230_reverse_auction.sql): 4 points for each 1%
// under the buyer's limit, times the weight on price, plus points for the
// technical plan, track record, land and grid, and finances.
const Front = (() => {
  const LIMIT = 600;
  // rest: points out of 50 for everything except price, at the usual weights.
  const FOUR = [
    { n: 'Developer A', open: 542, floor: 504, rest: 45.5, done: '9 of 10' },
    { n: 'Developer B', open: 536, floor: 512, rest: 38, done: '8 of 10' },
    { n: 'Developer C', open: 518, floor: 484, rest: 24.8, done: '2 of 5' },
    { n: 'Developer D', open: 542, floor: 508, rest: 38.7, done: '7 of 10' }
  ];
  const rs = p => '₹' + (p / 100).toFixed(2);
  const clock = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' });
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const rank = (price, w) => FOUR.map((d, i) => {
    const pp = Math.min(100, (LIMIT - price[i]) * 400 / LIMIT) * w / 100, op = d.rest * (100 - w) / 50;
    return { ...d, i, p: price[i], pp, op, score: pp + op };
  }).sort((a, b) => b.score - a.score);

  const chip = i => `<i class="chip" style="background:${Chart.color(i)}"></i>`;
  const rows = (list, open) => list.map((d, k) => ({ k: d.i, price: open ? d.p : null, cls: k ? '' : 'first', html: `<td>${k + 1}</td><td>${chip(d.i)}${d.n}</td><td class="num px">${(d.p / 100).toFixed(2)}</td><td class="num">${d.done}</td><td class="num"><span class="bar"><i style="width:${d.pp}%"></i><i style="width:${d.op}%"></i></span><b>${d.score.toFixed(1)}</b></td>` }));
  const table = id => `<table><thead><tr><th>#</th><th>Developer</th><th class="num">Tariff</th><th class="num">On time</th><th class="num">Score</th></tr></thead><tbody id="${id}"></tbody></table>`;

  const STEPS = [
    ['Request', 'The buyer says how much power they need, the most they\'d pay and what matters to them.'],
    ['Apply', 'Developers send their PVSyst report, land papers and layout. land2grid checks them before anyone can bid.'],
    ['Auction', 'Verified developers lower their price against the clock. If the lead changes near the end, everyone gets more time.'],
    ['Choose', 'The buyer picks one offer, or none.']
  ];
  const SEES = [
    ['Prices during the auction', 'All of them, by bidder number', 'Only their own', 'All of them'],
    ['Ranking', 'The full ranking', 'Only their own place', 'The full ranking'],
    ['Developer names', 'After it closes', 'Never', 'Yes'],
    ['Delivery records', 'After it closes', 'Never', 'Yes, and only land2grid fills them in']
  ];

  const html = (login, mail, handheld) => `<div class="landing"><div class="intro"><h1>Reverse auctions for solar and wind power</h1>
    <p>land2grid checks the developers. They bid their price down live. The buyer sees every offer ranked on price, plan and delivery record, and picks one.</p>
    <div class="act">${handheld ? '' : `<a class="go" href="${login}">Log in</a>`}<a class="line" href="${mail}">Ask for an auction</a></div>
    ${handheld ? '<p><b>To log in and take part, open this page on a laptop.</b></p>' : ''}<small>By invitation. Real auctions run only between companies land2grid has approved.</small></div>
    <div class="demo" aria-label="A made-up example of a live auction"><div class="quote"><div class="name"><b>Example auction</b><small>Made-up companies and prices</small></div><dl><div><dt>Leading</dt><dd>₹<span id="best"></span><span id="f-save"></span></dd></div><div><dt>Buyer's limit</dt><dd>${rs(LIMIT)}</dd></div><div><dt>Time left</dt><dd id="f-time"></dd></div></dl></div>
    <div class="floor"><section><div class="bartop"><h2>Tariff, ₹ a unit</h2><div class="legend">${FOUR.map((d, i) => `<span>${chip(i)}${d.n.slice(-1)}</span>`).join('')}</div></div><div class="chart" id="f-chart"></div></section>
    <section><div class="bartop"><h2>Ranking</h2><small>Best score first</small></div>${table('f-list')}<div class="note"><p class="key"><span>Points for price</span><span>Points for plan and record</span></p></div><div class="bartop" style="border-top:1px solid var(--line)"><h2>Bids</h2></div><div class="scroll"><table><tbody id="f-log"></tbody></table></div></section></div></div></div>
  <div class="lower"><section><div><h2>The cheapest offer doesn't win by default</h2><p id="f-why"></p><label class="slide" for="f-w"><span class="top">How much should price count?<b id="f-pct"></b></span><input type="range" id="f-w" min="0" max="100" step="10" value="50"></label></div><div>${table('f-rank')}</div></section>
  <section><h2>How an auction runs</h2><ol class="how">${STEPS.map(s => `<li><b>${s[0]}</b><span class="q">${s[1]}</span></li>`).join('')}</ol></section>
  <section><div><h2>Who can see what</h2><p>Opening prices stay hidden from everyone else until the start. Every bid is logged in order, and any later change to the log shows.</p></div><table class="sees"><thead><tr><th></th><th scope="col">Buyer</th><th scope="col">Developer</th><th scope="col">land2grid</th></tr></thead><tbody>${SEES.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((c, i) => `<td data-l="${['Buyer', 'Developer', 'land2grid'][i]}"${/^(Never|Only)/.test(c) ? ' class="shut"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></section></div>`;

  function start() {
    const $ = id => document.getElementById(id), chart = Chart.make($('f-chart'));
    let price, left, hold, line, t0;
    const cut = (i, t) => { price[i] = Math.max(FOUR[i].floor, price[i] - 2 - Math.floor(Math.random() * 5)); line[i].push([t, price[i]]); };
    const any = () => { const can = FOUR.map((d, i) => i).filter(i => price[i] > FOUR[i].floor); return can[Math.floor(Math.random() * can.length)]; };
    // Starts part-way through, so there is a chart to look at.
    const reset = () => {
      const now = Date.now(); t0 = now - 60000; price = FOUR.map(d => d.open); line = price.map(p => [[t0, p]]); left = 754; hold = 0;
      for (let k = 1; k < 12; k++) cut(any(), Math.round(t0 + k * 5000 - Math.random() * 3000));
      if (calm.matches) FOUR.forEach((d, i) => { price[i] = d.floor; line[i].push([now - 4000 + i * 900, d.floor]); });
    };
    const show = () => {
      const list = rank(price, 50);
      Chart.rank($('f-list'), 'tr', rows(list, true));
      Chart.rank($('f-log'), 'tr', line.flatMap((l, i) => l.slice(1).map((p, k) => ({ i, at: p[0], p: p[1], fell: l[k][1] - p[1] }))).sort((a, b) => b.at - a.at).slice(0, 12).map(b => ({ k: b.i + '-' + b.at, html: `<td class="q">${clock(b.at)}</td><td>${chip(b.i)}${FOUR[b.i].n}</td><td class="num px">${(b.p / 100).toFixed(2)}</td><td class="num fell">▼ ${(b.fell / 100).toFixed(2)}</td>` })));
      Chart.roll($('best'), (list[0].p / 100).toFixed(2)); $('f-save').innerHTML = `<span class="fell">▼ ${((FOUR[list[0].i].open - list[0].p) / 100).toFixed(2)}</span>`;
      chart.set({ series: FOUR.map((d, i) => ({ k: i, name: d.n, short: d.n.slice(-1), color: Chart.color(i), pts: line[i] })), lead: list[0].i, cap: LIMIT, t0, t1: Date.now() });
    };
    const time = () => { $('f-time').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); };
    const weigh = () => {
      const w = +$('f-w').value, list = rank(FOUR.map(d => d.floor), w), a = list[0].n;
      Chart.rank($('f-rank'), 'tr', rows(list));
      $('f-pct').textContent = w + '%';
      $('f-why').textContent = a === 'Developer C' ? 'Now Developer C is first on price, though only 2 of its 5 past projects were on time.' : `Developer C is cheapest, but only 2 of its 5 past projects were on time. ${a} comes first.`;
    };
    reset(); show(); time(); weigh();
    $('f-w').addEventListener('input', weigh);
    if (calm.matches) return;
    let beat = 0;
    const run = setInterval(() => {
      if (!$('f-list')) return clearInterval(run);
      if (document.hidden) return;
      left--; time();
      if (++beat % 2 === 0) { const i = any(); if (i === undefined) { if (++hold > 4) reset(); } else cut(i, Date.now()); }
      show();
    }, 1000);
  }
  return { html, start };
})();
