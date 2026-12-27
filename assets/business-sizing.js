// Buyer dashboard: solar and battery sizing (/business/sizing/).
(function () {
  var S = window.L2G_SITES, E = window.L2G_ENGINE;

  S.results('sizing', 'The size that fits your load, and what it takes.', function (state) {
    var x = state.x, p = x.plan, e = x.e, low = x.low, b = x.bess, rec = state.site.record, inp = rec.inp, d = e.s.day, h = S.alertBox(x);
    var parts = [];
    if (p.kwp) parts.push(S.kwp(p.kwp) + ' on your site' + (rec.fund === 'resco' ? ', owned by a developer' : ''));
    if (p.offKw) parts.push('a ' + S.kwp(p.offKw) + ' share of an off-site plant');
    if (p.bessKwh) parts.push('a ' + S.kwh(p.bessKwh) + ' battery');
    var years = function (v) { return v == null ? 'not within 25 years' : 'back in ' + v.toFixed(1) + ' years'; };

    if (!parts.length || e.year1 <= 0) {
      h += S.hero({ k: 'At today\'s rates', h: 'Solar doesn\'t pay on these figures yet', p: inp.roofArea ? 'We check again when tariffs or prices change.' : 'You haven\'t entered roof or land area. Adding it often changes the answer.', link: ['/business/bills/?edit=1', 'Check your figures'] });
      if (!parts.length) return h + S.caveats(state, true);
    } else {
      h += S.hero({ k: 'Expected saving in year 1', big: S.inr(e.year1), p: 'From ' + parts.join(' and ') + '. In a cautious case it is ' + S.inr(Math.max(0, low.year1)) + ': less sun, dearer equipment and no rise in grid tariffs.' },
        e.capital > 0 ? { k: 'What it takes', h: S.inr(e.capital) + ' of capital, ' + years(e.payback), p: 'Cautious case: ' + S.inr(low.capital) + ', ' + years(low.payback) + '.', link: ['/business/landed-cost/', 'Compare the routes'] }
          : { k: 'What it takes', h: 'No capital from you', p: 'A developer pays for the plant.', link: ['/business/landed-cost/', 'Compare the routes'] });
    }

    var max = Math.max.apply(null, d.load) * 1.08;
    var cols = d.load.map(function (v, i) {
      var on = d.solar[i] || 0, bs = d.bess[i] || 0, off = d.off[i] || 0, grid = Math.max(0, v - on - bs - off);
      return { title: S.clock(i) + ' to ' + S.clock(i + 1) + ': your site ' + S.num(on) + ' kW, off-site ' + S.num(off) + ' kW' + (p.bessKwh ? ', battery ' + S.num(bs) + ' kW' : '') + ', grid ' + S.num(grid) + ' kW', parts: [[on, 'a'], [off, 'g'], [bs, 's'], [grid, 'q']] };
    });
    var keys = p.kwp ? [['Solar on your site', 'a']] : []; if (p.offKw) keys.push(['Off-site solar', 'g']); if (p.bessKwh) keys.push(['Battery', 's']); keys.push(['Grid', 'q']);
    var day = S.surface('How it meets your load', 'A working day in April, kW', S.key(keys) + S.columns('Load by hour, split into solar and grid power', cols, max, S.DAY) +
      '<p class="foot">Solar would cover ' + S.pct(e.green) + ' of your units over the year.</p>');

    var bh, bt;
    if (b.best > 0) { bh = 'It pays on your load'; bt = 'A ' + S.kwh(b.best) + ' battery earns back its price here. Confirm the size with meter data before you ask for quotes.'; }
    else { bh = 'Not on this tariff yet'; bt = 'It would pay at about ₹' + S.num(Math.round(b.breakeven / 100) * 100) + ' per kWh. We plan with ₹' + S.num(b.price) + ' today.' + (inp.dieselKwh ? ' The diesel it replaces is already counted.' : ' Diesel use can change this, so add your diesel units if you run a set.'); }
    var sizes = [b.third, b.full].filter(function (k, i, a) { return k > 0 && a.indexOf(k) === i; }).map(function (k) {
      var q = E.evaluate(x.ctx, { kwp: p.kwp, bessKwh: k, bessKw: k / 2 });
      return [S.kwh(k), S.inr(q.capBess), S.inr(q.bess1)];
    });
    var bat = S.surface('Should you add a battery?', bh, (sizes.length ? S.table([['Size'], ['Price', 1], ['Earns in year 1', 1]], sizes) : '') + '<p class="foot">' + bt + '</p>');
    h += '<div class="grid2"><div>' + day + '</div><div>' + bat + '</div></div>';
    if (e.year1 > 0) h += '<section class="surface" id="stress"></section>';
    setTimeout(function () { stress(state); });
    return h + S.caveats(state, true);
  });

  // ---------- what if it goes wrong ----------
  // Each test changes the inputs and runs the same plan again.
  function stress(state) {
    var el = document.getElementById('stress'); if (!el) return;
    var x = state.x, rec = state.site.record, p = x.plan, fund = rec.fund || 'own', raw = x.ctx.oa, off = p.offKw > 0 && raw;
    var T = [['sun', 'The plants make 10% less power', 'A poor solar year, or poor upkeep.']];
    if (off && raw.css != null && raw.as != null && raw.css + raw.as > 0) T.push(['fail', 'The project loses captive status for a year', 'Surcharges of ' + S.rate(raw.css + raw.as) + ' then apply to each off-site unit.']);
    if (off) T.push(['bank', 'The state stops banking', 'Units you can\'t use in the same hour are lost.'], ['wheel', 'Wheeling charges rise by ₹0.50 a unit', 'Today they are ' + S.rate(raw.wheeling) + '.']);
    T.push(['cheap', 'Grid energy gets ₹0.50 a unit cheaper', 'Solar then replaces cheaper units.']);

    function run(on) {
      var over = {}, k, q = {};
      for (k in rec.over || {}) over[k] = rec.over[k];
      for (k in p) q[k] = p[k];
      if (on.sun) { over.yieldOn = x.ctx.a.yieldOn * 0.9; over.yieldOff = x.ctx.a.yieldOff * 0.9; }
      var c = E.prepare(rec.inp, over);
      if (on.cheap) c.T.rate = c.T.rate.map(function (m) { return m.map(function (v) { return v - 0.5; }); });
      if (c.oa && on.bank) c.oa.bankCap = 0;
      if (c.oa && on.wheel) c.oa.wheeling += 0.5;
      if (on.fail) q.offModel = 'third';
      return E.evaluate(c, q, fund).year1;
    }
    var base = run({});
    el.innerHTML = '<div class="s-head"><h2>What if it goes wrong?</h2><small>Tick any mix</small></div><div class="s-body"><div class="res" id="st-v" aria-live="polite"></div><p id="st-t"></p>' +
      '<div class="tick">' + T.map(function (t) { return '<label><input type="checkbox" value="' + t[0] + '"><span>' + t[1] + '<small>' + t[2] + '</small></span></label>'; }).join('') + '</div></div>';
    function show() {
      var on = {}, n = 0;
      el.querySelectorAll('input:checked').forEach(function (i) { on[i.value] = 1; n++; });
      var y = run(on);
      document.getElementById('st-v').textContent = S.inr(y) + ' in year 1';
      document.getElementById('st-t').textContent = !n ? 'The expected saving, with nothing gone wrong.' : y > 0 ? 'You would still save ' + S.pct(y / base) + ' of the expected amount.' : 'This mix would cost you money, which is why the contract terms matter.';
    }
    el.addEventListener('change', show);
    show();
  }
})();
