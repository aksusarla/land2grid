// Buyer dashboard: the sites behind Bill analysis, Landed cost and Solar and
// battery. All three pages read one saved record for each site, so a buyer
// enters a bill once.
//
// L2G_SITES.open(page, draw) - boots the page, loads the sites this person
//   may see, and calls draw(state) for the chosen one. state.x holds the
//   engine's results. Pages call state.reload(id) after a change.
//
// The sums are in assets/bill/engine.js. Row-level security on
// public.buyer_sites decides which sites come back.
(function () {
  var B = window.L2G_BUSINESS, E = window.L2G_ENGINE, esc = B.esc;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var KEY = 'l2g-buyer-site';

  function $(id) { return document.getElementById(id); }

  // ---------- numbers ----------
  function num(v, d) { return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function inr(v) {
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 9.95e6) return s + '₹' + num(a / 1e7, 2) + ' crore';
    if (a >= 99500) return s + '₹' + num(a / 1e5, 1) + ' lakh';
    return s + '₹' + num(a);
  }
  function rate(v) { return (v < 0 ? '-' : '') + '₹' + Math.abs(v).toFixed(2); }
  function pct(v) { return Math.round(v * 100) + '%'; }
  function kwp(v) { return v >= 1000 ? num(v / 1000, 1) + ' MWp' : num(v) + ' kWp'; }
  function kwh(v) { return num(v) + ' kWh'; }
  function clock(h) { h = h % 24; return h === 0 ? '12 am' : h < 12 ? h + ' am' : h === 12 ? '12 pm' : (h - 12) + ' pm'; }

  // ---------- pieces of a page ----------
  function surface(title, note, body, flush) {
    return '<section class="surface"><div class="s-head"><h2>' + esc(title) + '</h2>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>' +
      (flush ? body : '<div class="s-body">' + body + '</div>') + '</section>';
  }
  function hero(a, b) {
    function side(x) {
      return '<div><span class="k">' + esc(x.k) + '</span>' + (x.big ? '<div class="big">' + esc(x.big) + '</div>' : '<h2>' + esc(x.h) + '</h2>') +
        '<p>' + esc(x.p) + '</p>' + (x.link ? '<div class="hero-act"><a class="wbtn gold" href="' + esc(x.link[0]) + '">' + esc(x.link[1]) + ' &rarr;</a></div>' : '') + '</div>';
    }
    return '<section class="hero">' + side(a) + (b ? side(b) : '') + '</section>';
  }
  function summary(rows) {
    return '<section class="surface summary">' + rows.map(function (r) {
      return '<div><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div><div class="d">' + esc(r[2]) + '</div></div>';
    }).join('') + '</section>';
  }
  // Horizontal bar. parts: [[name, value, colour class]]; mark: a reference value.
  function bar(label, sub, parts, max, text, mark) {
    var at = 0;
    return '<div class="hb"><span>' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><span class="t">' +
      parts.filter(function (p) { return p[1] > 0.0001; }).map(function (p) {
        var h = '<i class="' + p[2] + '" title="' + esc(p[0]) + '" style="left:' + at / max * 100 + '%;width:calc(' + p[1] / max * 100 + '% - 2px)"></i>';
        at += p[1]; return h;
      }).join('') + (mark != null ? '<u style="left:' + Math.min(100, mark / max * 100) + '%"></u>' : '') + '</span><b>' + esc(text) + '</b></div>';
  }
  function key(items) {
    return '<div class="key">' + items.map(function (k) { return '<span><i class="' + k[1] + '"></i>' + esc(k[0]) + '</span>'; }).join('') + '</div>';
  }
  // Columns. cols: [{ title, parts: [[value, class]] from the bottom up }].
  function columns(label, cols, max, axis) {
    return '<div class="cols" role="img" aria-label="' + esc(label) + '">' + cols.map(function (c) {
      return '<div title="' + esc(c.title) + '">' + c.parts.filter(function (p) { return p[0] / max > 0.002; }).reverse().map(function (p) {
        return '<i class="' + p[1] + '" style="height:' + p[0] / max * 100 + '%"></i>';
      }).join('') + '</div>';
    }).join('') + '</div><div class="cx">' + axis.map(function (a) { return '<span>' + esc(a) + '</span>'; }).join('') + '</div>';
  }
  var DAY = ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'];
  // head: [[name, isNumber]]
  function table(head, rows) {
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + head.map(function (h) { return '<th' + (h[1] ? ' class="num"' : '') + '>' + esc(h[0]) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r) {
        return '<tr>' + r.map(function (c, i) { return '<td' + (head[i][1] ? ' class="num"' : '') + '>' + esc(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function list(rows) {
    return '<ul class="why">' + rows.map(function (r) { return '<li><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></li>'; }).join('') + '</ul>';
  }

  // ---------- one site, worked out ----------
  function work(rec) {
    var x = E.prepare(rec.inp, rec.over || {});
    if (x.error) return { error: x.error };
    var best = E.recommend(x), plan = {}, k;
    for (k in best.plan) plan[k] = best.plan[k];
    // Sizes our team set by hand win over the engine's.
    for (k in rec.plan || {}) if (rec.plan[k] != null) plan[k] = rec.plan[k];
    plan.bessKw = Math.round(plan.bessKwh / best.bess.bestHours);
    plan.offModel = 'group';
    if (!x.oa) plan.offKw = 0;
    var fund = rec.fund || 'own';
    // A premium we entered wins; otherwise the state's, if it is from an official order.
    var g = x.st.green, green = rec.inp.green != null ? rec.inp.green : g && g[1] === 'order' ? g[0] : null;
    return {
      ctx: x, bess: best.bess, plan: plan, bill: E.bill(x), m: E.measures(x),
      e: E.evaluate(x, plan, fund), low: E.cautious(rec.inp, rec.over || {}, plan, fund),
      land: E.landed(x, { kwp: plan.kwp, exchange: rec.inp.exchange, green: green }),
      alert: x.st.alert || null
    };
  }
  // The few figures saved beside the record, for comparing sites.
  function measures(rec) {
    var x = E.prepare(rec.inp, rec.over || {}), out = {};
    if (x.error) return out;
    var m = E.measures(x);
    ['units', 'perUnit', 'loadFactor', 'solarShare', 'eveningShare', 'pf'].forEach(function (k) { if (typeof m[k] === 'number' && isFinite(m[k])) out[k] = +m[k].toFixed(4); });
    out.profiled = !!m.profiled;
    return out;
  }

  // What a reader should know before trusting the figures.
  function caveats(state, money) {
    var x = state.x, rec = state.site.record, out = [], i = rec.inp;
    out.push(state.site.checked_at ? 'The land2grid team has checked these figures against the bill.' : 'These are first estimates. The land2grid team has not checked them yet.');
    if (!x.m.profiled) out.push('The hours come from a typical working pattern. Meter data would show the real ones.');
    if (x.ctx.assumed.length) out.push('Filled in from your state\'s usual figures: ' + x.ctx.assumed.join(', ') + '.');
    if (x.ctx.st.notes) out.push('About the ' + x.ctx.st.name + ' rates: ' + x.ctx.st.notes);
    if (money) out.push('Solar, battery and developer prices are planning estimates, not quotes.');
    if (money && i.roofArea == null && x.plan.kwp) out.push('You gave no roof or land area, so we assumed there is room for ' + kwp(x.plan.kwp) + ' on your site. That needs about ' + num(x.e.area) + ' sq m.');
    if (x.m.loadFactor > 1) out.push('The units are more than the demand you entered could deliver, so one of them is wrong.');
    if (money && !x.ctx.oa) out.push('Off-site routes are left out, because we don\'t have all the open access charges for ' + x.ctx.st.name + ' at this voltage.');
    if (x.bill.gap != null && Math.abs(x.bill.gap) > 0.07) out.push('Our figure for ' + MON[i.billMonth || 0] + ' is ' + pct(Math.abs(x.bill.gap)) + (x.bill.gap > 0 ? ' above' : ' below') + ' the bill total you gave, so a rate needs checking.');
    return '<section class="surface"><div class="s-head"><h2>How sure these numbers are</h2></div><ul class="plain">' + out.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>';
  }
  function alertBox(x) {
    if (!x.alert) return '';
    var link = /^https:\/\//.test(x.alert[2] || '') ? ' <a href="' + esc(x.alert[2]) + '" target="_blank" rel="noopener">' + esc(x.alert[1]) + '</a>' : '';
    return '<p class="early"><b>Rule change to check.</b> ' + esc(x.alert[0]) + link + '</p>';
  }

  // ---------- loading ----------
  function load(ctx) {
    // In pages, because the database sends at most 1,000 rows at a time.
    var all = [], step = 500;
    function next() {
      return ctx.client.from('buyer_sites').select('id,company_id,name,record,checked_at,updated_at,companies(name)')
        .order('updated_at', { ascending: false }).order('id').range(all.length, all.length + step - 1)
        .then(function (r) {
          if (r.error) throw r.error;
          all = all.concat(r.data || []);
          return (r.data || []).length === step ? next() : all;
        });
    }
    return next();
  }
  function remembered() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function remember(id) { try { localStorage.setItem(KEY, id); } catch (e) { /* private window */ } }
  function label(ctx, s) { return (ctx.staff && s.companies ? s.companies.name + ' · ' : '') + s.name; }

  function noSites(ctx) {
    var full = ctx.staff || ctx.companyId;
    return '<section class="hero"><div><span class="k">Start here</span><h2>' + (ctx.staff ? 'Add a buyer\'s first site' : 'Add your first power bill') + '</h2><p>' +
      (full ? 'It takes about five minutes with a recent bill in hand. Bill analysis, landed cost and solar and battery sizing all read from it.' : 'We are linking your account to your company. Until then, email us your bills and we\'ll enter them for you.') + '</p><div class="hero-act">' +
      (full ? '<a class="wbtn gold" href="/business/bills/?new=1">Enter a bill &rarr;</a>' : '') +
      '<a class="wbtn ' + (full ? 'ghost' : 'gold') + '" href="' + esc(B.mailto('Power bills' + (ctx.company ? ' for ' + ctx.company : ''))) + '">Email your bills &rarr;</a></div></div></section>';
  }

  function open(page, draw) {
    return B.boot(page).then(function (ctx) {
      if (!ctx) return null;
      var state = { ctx: ctx, sites: [], site: null, x: null };
      state.reload = function (id) {
        return load(ctx).then(function (sites) {
          state.sites = sites;
          var want = id || new URLSearchParams(location.search).get('site') || remembered();
          state.site = sites.filter(function (s) { return s.id === want; })[0] || sites[0] || null;
          show();
        });
      };
      function show() {
        var act = $('pw-actions');
        act.innerHTML = state.sites.length > 1 ? '<label class="pick"><span class="sr-only">Site</span><select id="site-pick">' + state.sites.map(function (s) {
          return '<option value="' + esc(s.id) + '"' + (s === state.site ? ' selected' : '') + '>' + esc(label(ctx, s)) + '</option>';
        }).join('') + '</select></label>' : '';
        if (state.sites.length > 1) $('site-pick').addEventListener('change', function () {
          var id = this.value;
          state.site = state.sites.filter(function (s) { return s.id === id; })[0];
          remember(id);
          if (location.search) history.replaceState(null, '', location.pathname);
          show();
        });
        if (state.site) {
          remember(state.site.id);
          // A record the engine can't read shouldn't take the whole page down.
          try { state.x = work(state.site.record); } catch (e) { state.x = { error: 'unreadable' }; }
        } else state.x = null;
        draw(state);
      }
      return state.reload().then(function () { return state; });
    }).catch(function () {
      $('portal').innerHTML = '<div class="surface"><p class="s-empty">We couldn\'t load your sites. Refresh the page to try again.</p></div>';
      return null;
    });
  }

  // Draws a results page, or says why it can't.
  function results(page, sub, html) {
    return open(page, function (state) {
      var el = $('portal');
      if (!state.site) { el.innerHTML = noSites(state.ctx); return; }
      $('pw-sub').textContent = label(state.ctx, state.site) + '. ' + sub;
      if (state.x.error) { el.innerHTML = '<div class="surface"><p class="s-empty">We can\'t work out this site from what is saved. <a href="/business/bills/?edit=1">Check its figures</a>, starting with the monthly units.</p></div>'; return; }
      el.innerHTML = html(state);
    });
  }

  window.L2G_SITES = {
    open: open, results: results, work: work, measures: measures, load: load, label: label, noSites: noSites, caveats: caveats, alertBox: alertBox,
    MON: MON, DAY: DAY, num: num, inr: inr, rate: rate, pct: pct, kwp: kwp, kwh: kwh, clock: clock,
    surface: surface, hero: hero, summary: summary, bar: bar, key: key, columns: columns, table: table, list: list
  };
})();
