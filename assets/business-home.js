// Buyer dashboard overview (/business/). Before a company has a site it says
// how to start. After that it leads with the saving and where to look next.
(function () {
  var B = window.L2G_BUSINESS, S = window.L2G_SITES, esc = B.esc;

  // One line per step. A buyer can stop after any of them.
  var STEPS = [
    ['Share your bills', 'Enter one, or email the last 12 months. PDFs or photos are fine.', 'With you'],
    ['Read your results', 'When you use power, what each route would cost, and what size fits.', 'Free'],
    ['Decide if you want offers', 'If it is worth going further, you sign a mandate and developers compete for your business.', 'You choose'],
    ['Power at your meter', 'We follow the approvals and the build until it shows on your bill.', 'land2grid']
  ];
  function steps(now) {
    return '<section class="surface"><div class="s-head"><h2>What happens next</h2><small>You can stop after any step</small></div><ol class="bsteps">' +
      STEPS.map(function (s, i) {
        return '<li class="' + (i === now ? 'now' : i < now ? 'done' : '') + '"><span><b>' + esc(s[0]) + '</b><small>' + esc(s[1]) + '</small></span><em>' + esc(i < now ? 'Done' : s[2]) + '</em></li>';
      }).join('') + '</ol></section>';
  }

  S.open('home', function (state) {
    var ctx = state.ctx, el = document.getElementById('portal'), x = state.x;
    if (ctx.company && !ctx.staff) document.getElementById('pw-sub').textContent = ctx.company;
    if (!state.site) {
      el.innerHTML = S.noSites(ctx) + (ctx.staff ? '' : steps(0) + '<p class="early">Only your company and the land2grid team can open this dashboard. Developers and other buyers can\'t.</p>');
      return;
    }
    if (ctx.staff) document.getElementById('pw-sub').textContent = S.label(ctx, state.site);
    if (x.error) { el.innerHTML = '<div class="surface"><p class="s-empty">We can\'t work out ' + esc(state.site.name) + ' from what is saved. <a href="/business/bills/?edit=1">Check its figures</a>.</p></div>'; return; }

    var wins = x.bill.wins.filter(function (w) { return w.save > 0; }), free = wins.reduce(function (a, w) { return a + w.save; }, 0);
    var saves = x.e.year1 > 0, low = Math.max(0, x.low.year1), route = x.land.filter(function (r) { return !r.none && r.gain > 0; }).sort(function (a, b) { return a.landed - b.landed; })[0];
    el.innerHTML = S.hero(
      saves ? { k: 'What ' + state.site.name + ' could save each year', big: S.inr(low) + ' to ' + S.inr(x.e.year1), p: S.pct(low / x.bill.total) + ' to ' + S.pct(x.e.year1 / x.bill.total) + ' of a ' + S.inr(x.bill.total) + ' yearly bill, from the solar plan that fits this load.' }
        : { k: state.site.name, big: S.inr(x.bill.total) + ' a year', p: 'What you pay for power today. Solar doesn\'t pay on these figures yet.' },
      free > 0 ? { k: 'Start here', h: S.inr(free) + ' a year can be saved before you buy any solar', p: wins.length === 1 ? 'One fix on your current connection.' : wins.length + ' fixes on your current connection.', link: ['/business/bills/', 'See the fixes'] }
        : { k: 'Start here', h: 'See when you use power', p: 'And what each hour costs you.', link: ['/business/bills/', 'Open bill analysis'] }) +
      '<section class="surface nexts"><a href="/business/bills/"><b>Bill analysis &rarr;</b><span>You pay ' + S.rate(x.bill.perUnit) + ' a unit</span></a>' +
      '<a href="/business/landed-cost/"><b>Landed cost &rarr;</b><span>' + (route ? 'As low as ' + S.rate(route.landed) + ' at your meter' : 'What each route would cost') + '</span></a>' +
      '<a href="/business/sizing/"><b>Solar and battery &rarr;</b><span>' + (x.plan.kwp + x.plan.offKw > 0 ? S.kwp(x.plan.kwp + x.plan.offKw) + ' of solar fits' : 'What size would fit') + '</span></a></section>' +
      steps(2) + S.caveats(state, true);
  });
})();
