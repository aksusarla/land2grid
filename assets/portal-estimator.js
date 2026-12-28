// Partner workspace: cost and time estimator (/workspace/estimator/).
//
// Prices every fee on a state's roadmap for the partner's MW, energy,
// land and line length (assets/portal-pricing.js does the arithmetic),
// line by line, with the source on each line. Lines that are
// alternatives start unticked; the partner ticks what applies. A
// compare view runs the same inputs across every published state.
(function () {
  var P = window.L2G_PORTAL, X = window.L2G_PRICING;
  var esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, states = [], cache = {}, view = null, toggles = {};

  var SALE = { group_captive: 'Group captive', captive: 'Captive', third_party: 'Third-party sale (open access)' };

  P.boot('estimator', root).then(function (c) {
    if (!c) return;
    ctx = c;
    P.publishedStates(ctx.client).then(function (s) {
      states = s;
      render();
    }, function () {
      root.innerHTML = '<div class="pw-panel"><p class="pw-empty">' +
        P.retryHtml('We couldn\'t load the state roadmaps. Check your connection and try again.') + '</p></div>';
      P.onRetry(root, function () { location.reload(); });
    });
  });

  function form() {
    var first = ctx.projects[0];
    return '<section class="pw-panel"><h2 class="pw-h">Your project</h2><form class="pw-form" id="est" novalidate>' +
      (ctx.projects.length ? '<label class="full">Start from a project <small>optional</small><select name="project"><option value="">None</option>' +
        ctx.projects.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.state) + ', ' + esc(p.capacity) + ' MW)</option>'; }).join('') +
        '</select></label>' : '') +
      '<label>State <select name="state"><option value="__all">Compare all states</option>' + states.map(function (s) {
        return '<option value="' + esc(s.name) + '"' + (first && first.state === s.name ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Capacity <small>MW (AC)</small><input name="mw" type="number" min="0.1" step="0.1" inputmode="decimal" value="' + esc(first ? first.capacity : '') + '"></label>' +
      '<label>Capacity utilisation factor <small>% a year, for per-kWh charges</small><input name="cuf" type="number" min="1" max="60" step="0.1" inputmode="decimal"></label>' +
      '<label>How the power is sold <select name="sale">' + Object.keys(SALE).map(function (k) { return '<option value="' + k + '">' + SALE[k] + '</option>'; }).join('') + '</select></label>' +
      '<label>Land <small>acres</small><input name="acres" type="number" min="0" step="any" inputmode="decimal"></label>' +
      '<label>Land deal value <small>₹ lakh, for stamp duty and registration</small><input name="landLakh" type="number" min="0" step="any" inputmode="decimal"></label>' +
      '<label>Line to the substation <small>km</small><input name="km" type="number" min="0" step="any" inputmode="decimal"></label>' +
      '</form><p class="pw-fine">Amounts are as published in each step\'s sources (tariff orders, regulations, policies), before GST and any later revision. Where a fee depends on size, we use the band your MW falls in.</p></section>';
  }

  function render() {
    if (!states.length) {
      root.innerHTML = '<div class="pw-panel"><p class="pw-empty">No state roadmaps are published yet.</p></div>';
      return;
    }
    root.innerHTML = '<div class="pw-est-grid">' + form() + '<div id="est-out" aria-live="polite"></div></div>';
    var f = document.getElementById('est');
    f.addEventListener('input', run);
    f.addEventListener('change', function (e) {
      if (e.target.name === 'project' && e.target.value) {
        var p = ctx.projects.filter(function (x) { return x.id === e.target.value; })[0];
        if (p) {
          if (states.some(function (s) { return s.name === p.state; })) f.state.value = p.state;
          f.mw.value = p.capacity;
        }
      }
      if (e.target.name === 'state' || e.target.name === 'sale') toggles = {};
      run();
    });
    run();
  }

  function inputs() {
    var f = document.getElementById('est');
    function n(v) { var x = parseFloat(v); return isFinite(x) && x > 0 ? x : null; }
    var mw = n(f.mw.value), cuf = n(f.cuf.value);
    return {
      state: f.state.value, mw: mw || 0, cuf: cuf,
      kwh: mw && cuf ? mw * 1000 * 8760 * cuf / 100 : null,
      acres: n(f.acres.value), landValue: n(f.landLakh.value) ? n(f.landLakh.value) * 1e5 : null,
      lineKm: n(f.km.value), sale: f.sale.value
    };
  }

  function data(state) {
    if (!cache[state]) cache[state] = P.stateData(state).then(function (D) {
      if (!D) delete cache[state]; // ask again next time
      return D;
    });
    return cache[state];
  }

  var token = 0;
  function run() {
    var inp = inputs(), tok = ++token, out = document.getElementById('est-out');
    if (!inp.mw) { out.innerHTML = '<div class="pw-panel"><p class="pw-empty">Enter the capacity in MW to see the estimate.</p></div>'; return; }
    if (inp.state === '__all') {
      Promise.all(states.map(function (s) { return data(s.name); })).then(function (Ds) {
        if (tok !== token) return;
        compare(out, inp, Ds);
      });
      return;
    }
    data(inp.state).then(function (D) {
      if (tok !== token) return;
      if (!D) {
        out.innerHTML = '<div class="pw-panel"><p class="pw-empty">' + P.retryHtml('We couldn\'t load the ' + inp.state + ' roadmap.') + '</p></div>';
        P.onRetry(out, run);
        return;
      }
      single(out, inp, D);
    });
  }

  function linesFor(D, inp) {
    var m = P.roadmap(D, null);
    var lines = X.estimate(m.steps, inp);
    lines.forEach(function (l) { if (toggles[l.key] != null) l.on = toggles[l.key]; });
    return { m: m, lines: lines };
  }

  function tiles(t, inp, lines) {
    // What the totals leave out, named, because it is usually the big part.
    var out = lines.filter(function (l) { return l.on && l.p.loss == null && l.p.amount == null; });
    var perKwh = inp.kwh && t.yearly ? ' (₹' + (t.yearly / inp.kwh).toFixed(2) + ' a kWh)' : '';
    return '<div class="pw-kpis pw-kpis-3">' +
      tile('Published one-time fees', X.inr(t.oneTime), 'not the cost of the works') +
      tile('Deposits and guarantees', X.inr(t.deposits), 'returned later') +
      (inp.kwh || t.yearly ? tile('Running charges', X.inr(t.yearly), 'a year' + perKwh) : tile('Running charges', 'Add a CUF', 'to price per-kWh charges')) +
      '</div>' +
      (out.length ? '<div class="left-out"><b>Not in these totals</b><p>These are set case by case, and the line and bay usually cost far more than the fees above.</p><ul>' + out.slice(0, 8).map(function (l) { return '<li>' + esc(l.fee.item) + '</li>'; }).join('') +
        (out.length > 8 ? '<li>and ' + (out.length - 8) + ' more, listed below</li>' : '') + '</ul></div>' : '') +
      '<p class="pw-est-note">' + (t.losses.length ? 'Plus energy deducted in kind: ' + t.losses.map(function (l) { return esc(l.fee.item) + ' ' + esc(l.p.loss) + '%'; }).join(', ') + '. ' : '') +
      '</p>';
  }
  function tile(label, v, unit) {
    return '<div class="pw-kpi"><span class="pw-kpi-label">' + esc(label) + '</span><b class="pw-kpi-sm">' + esc(v) + '</b><span class="pw-kpi-unit">' + esc(unit) + '</span></div>';
  }

  function single(out, inp, D) {
    var r = linesFor(D, inp), lines = r.lines, st = r.m.state;
    var t = X.totals(lines);
    var cats = (D.lib && D.lib.cats) || [];
    var byCat = {};
    lines.forEach(function (l) { var c = l.fee.cat || 'Other fees'; (byCat[c] = byCat[c] || []).push(l); });
    var order = cats.filter(function (c) { return byCat[c]; }).concat(Object.keys(byCat).filter(function (c) { return cats.indexOf(c) === -1; }));

    var h = '<div class="pw-panel"><div class="pw-est-head"><h2 class="pw-h">' + esc(st.name) + ', ' + esc(P.fmtNum(inp.mw, 1)) + ' MW, ' + esc(SALE[inp.sale]) + '</h2></div>' + tiles(t, inp, lines) + '</div>';

    h += '<div class="pw-panel"><h2 class="pw-h">Line by line</h2><p class="pw-fine pw-tight">Lines that are alternatives (size bands, voltages, sale or lease) start unticked. Tick what applies to your project.</p>';
    order.forEach(function (c) {
      h += '<h3 class="pw-sub">' + esc(c) + '</h3><table class="pw-table pw-est-table"><tbody>';
      byCat[c].forEach(function (l) {
        var amt = l.p.amount != null ? X.inr(l.p.amount) + (l.p.recurring && !l.p.refundable ? '<small>a year</small>' : '') + (l.p.refundable ? '<small>returned later</small>' : '')
          : l.p.loss != null ? esc(l.p.loss) + '%<small>of energy</small>' : '<span class="pw-muted">' + esc(l.p.reason) + '</span>';
        h += '<tr class="' + (l.on ? '' : 'is-off') + '"><td class="pw-chk"><input type="checkbox" data-key="' + esc(l.key) + '"' + (l.on ? ' checked' : '') + ' aria-label="Include ' + esc(l.fee.item) + '"></td>' +
          '<td><strong>' + esc(l.fee.item) + '</strong><small>' + esc(l.step.title) + (l.fee.to ? ' &middot; paid to ' + esc(l.fee.to) : '') + (l.fee.ref ? ' &middot; ' + esc(l.fee.ref) : '') + '</small></td>' +
          '<td>' + esc(l.fee.amt) + '<small>' + esc(l.fee.per || '') + (l.fee.when ? ' &middot; ' + esc(l.fee.when) : '') + '</small>' +
          (l.p.band ? '<small>Using ' + esc(l.p.band) + '</small>' : l.p.options ? '<small class="pw-warn">Has alternatives: first figure used</small>' : '') + '</td>' +
          '<td class="num">' + amt + '</td></tr>';
      });
      h += '</tbody></table>';
    });
    h += '</div>';

    // Time limits, as published; they can't be added up honestly.
    var timed = r.m.steps.filter(function (s) { return s.time; });
    h += '<div class="pw-panel"><h2 class="pw-h">Time limits along the way</h2><p class="pw-fine pw-tight">Statutory limits and typical times from the roadmap, step by step. Many steps run in parallel, so these don\'t add up to a total.</p>' +
      '<table class="pw-table"><thead><tr><th>Step</th><th>Lane</th><th>Time</th></tr></thead><tbody>' + timed.map(function (s) {
        return '<tr><td><strong>' + s.num + '. ' + esc(s.title) + '</strong></td><td>' + esc(s.laneName) + '</td><td>' + esc(s.time) + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    out.innerHTML = h;
    out.querySelectorAll('input[type=checkbox]').forEach(function (cb) {
      cb.addEventListener('change', function () { toggles[cb.getAttribute('data-key')] = cb.checked; run(); });
    });
  }

  function compare(out, inp, Ds) {
    var rows = [], missing = [];
    Ds.forEach(function (D, i) {
      if (!D) { missing.push(states[i].name); return; }
      var r = linesFor(D, inp), t = X.totals(r.lines);
      rows.push({ name: states[i].name, t: t, steps: r.m.total });
    });
    var h = '<div class="pw-panel"><h2 class="pw-h">Every state, ' + esc(P.fmtNum(inp.mw, 1)) + ' MW, ' + esc(SALE[inp.sale]) + '</h2>' +
      '<p class="pw-fine pw-tight">Each state with its starting selection of lines. Open a state to tick what applies.' + (!inp.kwh ? ' Add a capacity utilisation factor to include per-kWh charges.' : '') + '</p>' +
      '<table class="pw-table"><thead><tr><th>State</th><th class="num">Published one-time fees</th><th class="num">Deposits</th><th class="num">Running, a year</th><th class="num">Set case by case</th><th class="num">Steps</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><a href="#" class="pw-open" data-state="' + esc(r.name) + '">' + esc(r.name) + '</a></td>' +
          '<td class="num">' + X.inr(r.t.oneTime) + '</td><td class="num">' + X.inr(r.t.deposits) + '</td><td class="num">' + X.inr(r.t.yearly) + '</td>' +
          '<td class="num">' + r.t.unpriced + '</td><td class="num">' + r.steps + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (missing.length ? '<p class="pw-empty" id="est-missing">' + P.retryHtml('We couldn\'t load ' + missing.join(', ') + ', so ' + (missing.length === 1 ? 'it isn\'t' : 'they aren\'t') + ' in this table.') + '</p>' : '') + '</div>';
    out.innerHTML = h;
    P.onRetry(document.getElementById('est-missing'), run);
    out.querySelectorAll('.pw-open').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        document.getElementById('est').state.value = a.getAttribute('data-state');
        toggles = {};
        run();
      });
    });
  }
})();
