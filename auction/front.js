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
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const rank = (price, w) => FOUR.map((d, i) => {
    const pp = Math.min(100, (LIMIT - price[i]) * 400 / LIMIT) * w / 100, op = d.rest * (100 - w) / 50;
    return { ...d, i, p: price[i], pp, op, score: pp + op };
  }).sort((a, b) => b.score - a.score);

  const rows = (list, low) => list.map((d, k) => ({ k: d.i, price: d.p, cls: k ? '' : 'top1', html: `<b class="pos">${k + 1}</b><span class="n"><strong><i class="chip" style="background:${Chart.color(d.i)}"></i>${d.n}</strong><small>${d.done} projects on time${d.p === low ? ' · <em>cheapest</em>' : ''}</small></span><span class="amt"><b>${rs(d.p)}</b><small>${d.score.toFixed(1)} points</small></span>` }));

  const STEPS = [
    ['Request', 'The buyer says how much power they need, the most they\'d pay, and what matters to them.'],
    ['Apply', 'Developers send their PVSyst report, land and layout. land2grid checks them before anyone can bid.'],
    ['Auction', 'Verified developers lower their price live, against the clock. A late change at the top adds time.'],
    ['Choose', 'The buyer sees every offer side by side and picks one, or none.']
  ];
  const SEES = [
    ['Prices during the auction', 'All of them, by bidder number', 'Only their own', 'All of them'],
    ['Ranking', 'The full ranking', 'Only their own place', 'The full ranking'],
    ['Developer names', 'After it closes', 'Never', 'Yes'],
    ['Delivery records', 'After it closes', 'Never', 'Yes, and only land2grid fills them in']
  ];

  const html = (login, mail) => `<section class="hero1"><div class="in"><div class="pitch"><h1>Developers bid the price down. You choose who builds it.</h1>
    <p>A live reverse auction for solar and wind power, run by land2grid. Offers are ranked on price, plan and delivery record.</p>
    <div class="act"><a class="go" href="${login}">Log in →</a><a class="line" href="${mail}">Ask for an auction</a></div></div>
    <div class="glass" aria-label="A made-up example of a live auction"><div class="top"><span class="onair">Live example</span><b class="clock" id="f-time"></b></div>
    <p class="best"><small>Leading offer, a unit</small><b><span class="cur">₹</span><span id="best"></span></b><span id="f-save" class="fell"></span></p><div class="chart" id="f-chart"></div><ul id="f-list" class="ladder"></ul><small class="foot">Made-up companies and prices</small></div></div></section>
  <section class="in weigh"><div><h2>The cheapest offer doesn't win by default</h2><p id="f-why"></p>
    <label for="f-w"><span class="top">How much should price count?<b id="f-pct"></b></span><input type="range" id="f-w" min="0" max="100" step="10" value="50"></label></div><ul id="f-rank" class="ladder"></ul></section>
  <section class="in"><h2>Four steps, one at a time</h2><ol class="four">${STEPS.map((s, i) => `<li><b>${i + 1}</b><h3>${s[0]}</h3><p>${s[1]}</p></li>`).join('')}</ol></section>
  <section class="in"><h2>Who can see what</h2><div class="sees"><table><thead><tr><td></td><th scope="col">Buyer</th><th scope="col">Developer</th><th scope="col">land2grid</th></tr></thead><tbody>${SEES.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((c, i) => `<td data-l="${['Buyer', 'Developer', 'land2grid'][i]}"${/^(Never|Only)/.test(c) ? ' class="shut"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="q">Opening prices stay hidden from everyone else until the auction starts. Every bid is logged in order, and any later change to the log shows.</p></section>
  <section class="in end"><h2>Auctions are by invitation</h2><p class="q">Tell the land2grid team what power you need, or what you can build.</p><div class="act"><a class="go" href="${mail}">Email the land2grid team →</a><a class="line" href="${login}">Log in</a></div></section>`;

  function start() {
    const $ = id => document.getElementById(id), chart = Chart.make($('f-chart'));
    let price, left, hold, line, t0;
    const cut = (i, t) => { price[i] = Math.max(FOUR[i].floor, price[i] - 2 - Math.floor(Math.random() * 5)); line[i].push([t, price[i]]); };
    const any = () => { const can = FOUR.map((d, i) => i).filter(i => price[i] > FOUR[i].floor); return can[Math.floor(Math.random() * can.length)]; };
    // Starts part-way through, so there is a chart to look at.
    const reset = () => {
      const now = Date.now(); t0 = now - 60000; price = FOUR.map(d => d.open); line = price.map(p => [[t0, p]]); left = 754; hold = 0;
      for (let k = 1; k < 12; k++) cut(any(), t0 + k * 5000 - Math.random() * 3000);
      if (calm.matches) FOUR.forEach((d, i) => { price[i] = d.floor; line[i].push([now - 4000 + i * 900, d.floor]); });
    };
    const show = () => {
      const list = rank(price, 50);
      Chart.rank($('f-list'), 'li', rows(list, Math.min(...price)));
      Chart.roll($('best'), (list[0].p / 100).toFixed(2)); $('f-save').textContent = '▼ ' + ((LIMIT - list[0].p) / 100).toFixed(2) + ' under the limit';
      chart.set({ series: FOUR.map((d, i) => ({ k: i, name: d.n, short: d.n.slice(-1), color: Chart.color(i), pts: line[i] })), lead: list[0].i, cap: LIMIT, t0, t1: Date.now() });
    };
    const time = () => { $('f-time').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); };
    const weigh = () => {
      const w = +$('f-w').value, list = rank(FOUR.map(d => d.floor), w), a = list[0].n;
      Chart.rank($('f-rank'), 'li', rows(list, 484));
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
