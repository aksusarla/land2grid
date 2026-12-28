// Buyer dashboard overview (/business/). Answers three questions in order:
// what should we do, what does it cost and save, and what is the next step.
(function () {
  var B = window.L2G_BUSINESS, S = window.L2G_SITES, esc = B.esc;

  // Where the buyer has got to. They can stop after any step.
  var STEPS = [['Share your bills', 'One is enough to start'], ['Read your results', 'Free'], ['Get offers', 'Only if you want them'], ['Power at your meter', 'We follow it through']];
  function steps(now) {
    return '<ol class="path" aria-label="Where you are">' + STEPS.map(function (s, i) {
      return '<li class="' + (i < now ? 'done' : i === now ? 'now' : '') + '"' + (i === now ? ' aria-current="step"' : '') + '><i>' + (i < now ? '&#10003;' : i + 1) + '</i><span><b>' + esc(s[0]) + '</b><small>' + esc(i < now ? 'Done' : s[1]) + '</small></span></li>';
    }).join('') + '</ol>';
  }

  function way(x, w) {
    var pick = w === x.pick, row = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>'; };
    return '<article class="way' + (pick ? ' is-pick' : '') + '"><header><h3>' + esc(w.name) + '</h3>' + (pick ? '<span class="pw-tag ok">Our pick</span>' : '') + '</header>' +
      '<p>' + (w.id === 'developer' ? 'They build and maintain the plant on your site. You pay for the units it makes.' : 'You buy the plant on your site and look after it. Its power is then yours.') + '</p><dl>' +
      row('You put in', w.e.capital > 0 ? S.inr(w.e.capital) : 'Nothing') + row('You save in year 1', S.inr(w.e.year1)) +
      row('Money back in', w.e.capital > 0 ? S.years(w.e.payback) : 'Nothing to pay back') + row('Ahead after 10 years', S.inr(w.ten)) + '</dl>' +
      '<a class="wbtn" href="/business/sizing/?pay=' + w.id + '">See this plan &rarr;</a></article>';
  }

  S.open('home', function (state) {
    var ctx = state.ctx, el = document.getElementById('portal'), x = state.x;
    if (ctx.company && !ctx.staff) document.getElementById('pw-sub').textContent = ctx.company;
    if (!state.site) {
      el.innerHTML = (ctx.staff ? '' : steps(0)) + S.noSites(ctx) + '<div id="bills"></div>' + (ctx.staff ? '' : '<p class="early">Only your company and the land2grid team can open this dashboard. Developers and other buyers can\'t.</p>');
      S.bills(ctx, document.getElementById('bills'));
      return;
    }
    if (ctx.staff) document.getElementById('pw-sub').textContent = S.label(ctx, state.site);
    if (x.error) { el.innerHTML = '<div class="surface"><p class="s-empty">We can\'t work out ' + esc(state.site.name) + ' from what is saved. <a href="/business/bills/?edit=1">Check its figures</a>.</p></div>'; return; }

    var wins = x.bill.wins.filter(function (w) { return w.save > 0; }), pick = x.pick, h = steps(2);
    if (pick) {
      var held = !!x.alert;
      h += S.hero({ html: '<span class="k">' + (held ? 'Best plan before the new storage rule' : 'Our pick for ' + esc(state.site.name)) + '</span><div class="big">Save ' + esc(S.inr(Math.max(0, pick.low.year1))) + ' to ' + esc(S.inr(pick.e.year1)) + ' a year</div>' +
          '<p>' + esc(S.planText(x, pick.id)) + '. You put in ' + esc(pick.e.capital > 0 ? S.inr(pick.e.capital) : 'nothing') + '. That is ' + S.pct(pick.low.year1 / x.bill.total) + ' to ' + S.pct(pick.e.year1 / x.bill.total) + ' off a ' + esc(S.inr(x.bill.total)) + ' yearly bill.</p>' },
        { html: '<span class="k">Next step</span><h2 id="next-h">' + (held ? 'Ask us to check this plan' : 'See what developers would offer') + '</h2><p id="next-p">' +
          (held ? 'The rule can change the cost, so we confirm the plan with you before asking any developer.' : 'Free. No developer is contacted until you sign a mandate with us.') + '</p><div class="hero-act"><a class="wbtn gold" id="next-a" href="/business/offers/">' + (held ? 'Ask us to check it' : 'Get offers') + ' &rarr;</a></div>' }) + S.alertBox(x);
      if (x.ways.length > 1) h += '<section class="ways" aria-label="Two ways to pay for the same plan">' + x.ways.map(function (w) { return way(x, w); }).join('') + '</section><p class="foot ways-foot">Same plants either way. Our pick is worth the most over 25 years in the cautious case: less sun, dearer equipment and no rise in grid tariffs.' + (x.plan.offKw ? ' Both include your ' + S.inr(x.e.capOff) + ' stake in the off-site plant, which the group captive rules ask for.' : '') + '</p>';
    } else {
      h += S.hero({ k: state.site.name, big: S.inr(x.bill.total) + ' a year', p: 'What you pay for power today. Solar doesn\'t pay on these figures yet.' },
        { k: 'Next step', h: 'Check your figures', p: x.ctx.input.roofArea == null ? 'Adding your roof or land area often changes the answer.' : 'We work this out again whenever they change.', link: ['/business/bills/?edit=1', 'Edit figures'] });
    }
    h += '<div class="grid2"><div>' + S.surface('Save before you buy any solar', wins.length ? S.inr(wins.reduce(function (a, w) { return a + w.save; }, 0)) + ' a year' : '', wins.length ? S.list(wins.map(function (w) { return [w.title + ' · ' + S.inr(w.save) + ' a year', S.fix(x, w)]; })) :
        S.noFix(x), true) + '</div><div>' +
      '<section class="surface nexts stack"><a href="/business/bills/"><b>You pay ' + S.rate(x.bill.perUnit) + ' a unit</b><span>See where it goes &rarr;</span></a>' +
      '<a href="/business/landed-cost/"><b>' + (low(x) ? 'Solar could cost ' + S.rate(low(x)) + ' a unit' : 'Every way to buy power') + '</b><span>Compare each route &rarr;</span></a></section></div></div>';
    el.innerHTML = h + S.caveats(state, true);

    // A request already sent changes what the next step is.
    ctx.client.from('offer_requests').select('status').eq('site_id', state.site.id).neq('status', 'closed').limit(1).then(function (r) {
      var q = r && !r.error && r.data && r.data[0], a = document.getElementById('next-a'); if (!q || !a) return;
      document.getElementById('next-h').textContent = 'Your request is with us';
      document.getElementById('next-p').textContent = 'Follow it, and read our replies, on the Offers page.';
      a.innerHTML = 'See where it is &rarr;';
    }, function () {});
  });
  function low(x) { var r = x.land.filter(function (r) { return !r.none && r.gain > 0; }).sort(function (a, b) { return a.landed - b.landed; })[0]; return r ? r.landed : null; }
})();
