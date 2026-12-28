// Buyer dashboard: landed cost by supply route (/business/landed-cost/).
(function () {
  var S = window.L2G_SITES, E = window.L2G_ENGINE, rate = S.rate;
  var NAME = { own: 'On your site, you own it', resco: 'On your site, a developer owns it', captive: 'Off-site, you own the plant', group: 'Off-site, group captive', third: 'Off-site, third party', exchange: 'Power exchange', green: 'Discom green tariff' };
  var HOW = {
    own: 'You buy the plant and use its power on site.', resco: 'A developer builds on your site and you pay for each unit.',
    captive: 'You own a whole plant elsewhere and bring the power in.', group: 'You hold a stake in a shared plant and must use your share.',
    third: 'You only buy the power. The discom adds surcharges.', exchange: 'You buy on the market. The price moves every 15 minutes.', green: 'The discom supplies green power for a premium.'
  };
  // Engine's six parts, grouped into the four a buyer needs to see.
  var GROUP = [['Power, or cost to own', 'a', [0]], ['Losses and unused units', 'g', [1]], ['Wheeling, transmission and fees', 'n', [2, 3, 5]], ['Surcharges', 's', [4]]];

  S.results('landed', 'What each way of buying costs by the time it reaches your meter.', function (state) {
    var x = state.x, ok = x.land.filter(function (r) { return !r.none; }), none = x.land.filter(function (r) { return r.none; });
    var rec = state.site.record, h = S.alertBox(x);
    if (!ok.length) return h + '<div class="surface"><p class="s-empty">We can\'t cost any route yet. Add the roof or land area and the contract demand on the <a href="/business/bills/?edit=1">Bill analysis</a> page.</p></div>';
    var best = ok.slice().sort(function (a, b) { return b.gain - a.gain; })[0];
    // A year's saving once the plant's own cost is counted. Year 1 cash alone
    // would flatter the routes where the buyer pays for the plant up front.
    ok.forEach(function (r) { r.net = r.units ? r.gain * r.units : null; });
    var most = ok.filter(function (r) { return r.net != null; }).sort(function (a, b) { return b.net - a.net; })[0];
    var off = ok.filter(function (r) { return r.place === 'off'; })[0];
    var max = Math.max.apply(null, ok.map(function (r) { return Math.max(r.landed, r.worth); })) * 1.05;

    h += S.hero(
      best.gain > 0 ? { k: 'Lowest cost: ' + NAME[best.id].charAt(0).toLowerCase() + NAME[best.id].slice(1), big: rate(best.landed) + ' a unit', p: 'At your meter, with every cost counted. It replaces grid power worth ' + rate(best.worth) + '.' }
        : { k: 'At today\'s charges', h: 'No route beats the grid', p: 'The closest is ' + NAME[best.id].toLowerCase() + ', at ' + rate(best.landed) + ' against ' + rate(best.worth) + '.' },
      most && most.net > 0 ? { k: 'Biggest saving from one route', h: NAME[most.id] + ', ' + S.inr(most.net) + ' a year', p: 'On ' + S.kwp(most.size) + ', after the cost of the plant. ' + (most.capital > 0 ? 'You would put in ' + S.inr(most.capital) + '.' : 'You would put in no capital.') + ' Your plan can combine routes.', link: ['/business/sizing/', 'See your plan'] } : null);

    h += S.surface('Cost at your meter, by route', '₹ a unit', S.key(GROUP.map(function (g) { return [g[0], g[1]]; }).concat([['Grid power it replaces', 'v']])) +
      ok.map(function (r) {
        return S.bar(NAME[r.id], HOW[r.id], GROUP.map(function (g) {
          var v = g[2].reduce(function (a, k) { return a + r.parts[k][1]; }, 0); return [g[0] + ', ' + rate(v), v, g[1]];
        }), max, rate(r.landed), r.worth);
      }).join('') +
      '<p class="foot">A route saves money when its bar stops short of the line. Solar replaces daytime power, so it is set against the daytime rate and not your average.' +
      (off ? ' Off-site routes are costed on a ' + S.kwp(off.size) + ' plant' + (x.ctx.a.plantOn === 'local' && x.ctx.c.voltage !== '132' ? ' on your own discom\'s network. A plant on the state grid costs more to bring in; see what could move the cost.' : '.') : '') + '</p>' +
      '<details><summary>Show the numbers</summary>' + S.table([['Route']].concat(GROUP.map(function (g) { return [g[0], 1]; }), [['At your meter', 1], ['Replaces', 1]]), ok.map(function (r) {
        return [NAME[r.id]].concat(GROUP.map(function (g) { return rate(g[2].reduce(function (a, k) { return a + r.parts[k][1]; }, 0)); }), [rate(r.landed), rate(r.worth)]);
      })) + '</details>');

    h += S.surface('What each route asks of you', 'After the cost of the plant', S.table([['Route'], ['Size', 1], ['Your capital', 1], ['Saved a unit', 1], ['Saved in a year', 1]], ok.map(function (r) {
      return [NAME[r.id], r.size ? S.kwp(r.size) : 'As needed', r.capital > 0 ? S.inr(r.capital) : 'None', rate(r.gain), r.net != null ? S.inr(r.net) : 'Depends on units'];
    })) + '<p class="foot in">Where you own the plant, its price is spread over ' + x.ctx.a.years + ' years at ' + S.pct(x.ctx.a.discount) + ' a year and taken off the saving.</p>', true);

    var mv = off ? E.movers(rec.inp, rec.over || {}, 'group', off.size) : null, left = '', right = '';
    if (mv && mv.list.length) left = S.surface('What could move the cost', 'Group captive, one change at a time', S.table([['Change'], ['New cost', 1], ['Moves by', 1]], mv.list.map(function (q) {
      return [q.name, rate(q.landed), (q.by > 0 ? '+' : '') + rate(q.by)];
    })), true);
    if (none.length) right = S.surface('Not costed yet', '', S.list(none.map(function (r) {
      return [NAME[r.id], r.id === 'exchange' || r.id === 'green' ? 'We add this when we have a current price.' : r.id === 'own' || r.id === 'resco' ? (rec.inp.roofArea === 0 ? 'No roof or land at this site.' : 'On-site solar doesn\'t pay back on these figures.') : r.none + '.'];
    })), true);
    h += left && right ? '<div class="grid2"><div>' + left + '</div><div>' + right + '</div></div>' : left + right;
    return h + S.caveats(state, true);
  });
})();
