// Partner workspace: landed cost (/workspace/landed-cost/).
//
// Two people use this. A seller starts from a busbar tariff and wants
// to know what they can pitch; a buyer starts from their bill and wants
// the busbar tariff that works for them.
//
// This file is the form and the display only. The charges and the
// calculation run in the landed-cost Edge Function, for signed-in
// accounts, and are not in this (public) repository.
(function () {
  var P = window.L2G_PORTAL, esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, meta, saved = [], side = 'sell', upload = null, last = null, seq = 0, timer = null;
  var SALE = { group_captive: 'Group captive', captive: 'Captive', third_party: 'Third-party sale' };
  var STATUS = { confirmed: ['ok', 'Confirmed'], check: ['you', 'To check'], input: ['idle', 'Your input'] };

  function rs(v, dp) { return (v < 0 ? '-' : '') + '₹' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: dp == null ? 2 : dp, maximumFractionDigits: dp == null ? 2 : dp }); }
  function big(v) {
    var a = Math.abs(v);
    return a >= 1e7 ? rs(v / 1e7) + ' crore' : a >= 1e5 ? rs(v / 1e5, 1) + ' lakh' : rs(v, 0);
  }
  function units(v) { return v >= 1e5 ? P.fmtNum(v / 1e5, 1) + ' lakh' : P.fmtNum(v); }

  function call(body) {
    return ctx.client.functions.invoke('landed-cost', { body: body }).then(function (r) {
      if (!r.error) return r.data;
      var c = r.error.context;
      return (c && c.json ? c.json().catch(function () { return {}; }) : Promise.resolve({})).then(function (j) {
        throw new Error(j.error || 'The calculator isn\'t available right now. Try again in a minute.');
      });
    });
  }

  P.boot('landed', root).then(function (c) {
    if (!c) return;
    ctx = c;
    return Promise.all([call({ action: 'meta' }), loadSaved()]).then(function (r) { meta = r[0]; render(); });
  }).catch(function (e) {
    root.innerHTML = '<div class="pw-panel"><p class="pw-empty">' + esc(e.message) + '</p></div>';
  });

  function loadSaved() {
    return ctx.client.from('load_profiles').select('id,name,months').order('created_at', { ascending: false }).limit(50)
      .then(function (r) { saved = (r && r.data) || []; }, function () { saved = []; });
  }

  // ---------------- form ----------------
  function opts(list) { return list.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.label) + '</option>'; }).join(''); }
  function profileOptions() {
    return '<optgroup label="Typical shapes">' + opts(meta.profiles) + '</optgroup>' +
      (saved.length ? '<optgroup label="Saved profiles">' + saved.map(function (s) { return '<option value="saved:' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') + '</optgroup>' : '') +
      (upload ? '<option value="upload">' + esc(upload.name) + ' (not saved)</option>' : '') +
      '<option value="add">Add a load profile</option>';
  }
  function n(name, label, small, attrs) {
    return '<label>' + label + (small ? ' <small>' + small + '</small>' : '') + '<input name="' + name + '" type="number" inputmode="decimal" step="any" min="0" ' + (attrs || '') + '></label>';
  }

  function render() {
    root.innerHTML = '<div class="lc-side seg" role="group" aria-label="Which side of the deal"><button type="button" data-side="sell">I\'m selling power</button><button type="button" data-side="buy">I\'m buying power</button></div>' +
      '<div class="pw-est-grid"><section class="pw-panel" id="lc-form"><form class="pw-form" id="lc" novalidate>' +
      '<h3 class="lc-h3">The buyer</h3>' +
      '<label>State <select name="state">' + meta.states.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.state) + '</option>'; }).join('') + '</select></label>' +
      '<label>DISCOM <select name="discom"></select></label><label>Consumer category <select name="category"></select></label>' +
      '<label>How the power travels <select name="route"></select></label>' +
      n('grid_energy', 'Grid energy charge', '₹ a unit, from the bill') + '<p class="lc-note" id="lc-note"></p>' +
      '<h3 class="lc-h3">How they use power</h3>' +
      '<label class="full">Load profile <select name="profile">' + profileOptions() + '</select></label><div class="lc-upload" id="lc-upload" hidden></div>' +
      n('monthly_units', 'Units used a month', 'kWh', 'value="1000000"') +
      '<h3 class="lc-h3">The solar deal</h3>' +
      '<label>How it\'s sold <select name="sale">' + Object.keys(SALE).map(function (k) { return '<option value="' + k + '">' + SALE[k] + '</option>'; }).join('') + '</select></label>' +
      n('mw', 'Plant size', 'MW (AC)', 'value="3"') + n('cuf', 'Capacity utilisation factor', '% a year') +
      n('tariff', '<span id="lc-tl"></span>', '₹ a unit', 'value="3.75"') + n('target_saving', 'Saving the buyer wants', '%', 'value="10"') +
      '<label id="lc-floor">Your lowest tariff <small>₹ a unit, stays on this screen</small><input name="floor" type="number" inputmode="decimal" step="any" min="0"></label>' +
      n('other_charge', 'Other charges', '₹ a unit, optional') +
      '</form></section><div id="lc-out" aria-live="polite"></div></div>';
    var f = form();
    root.querySelectorAll('[data-side]').forEach(function (b) { b.addEventListener('click', function () { setSide(b.getAttribute('data-side')); }); });
    f.addEventListener('submit', function (e) { e.preventDefault(); });
    f.addEventListener('input', function (e) { if (e.target.name === 'floor') return draw(); if (e.target.form === f && e.target.name) later(); });
    f.addEventListener('change', function (e) {
      if (e.target.name === 'state') fillState();
      if (e.target.name === 'category' || e.target.name === 'route') fillGrid();
      if (e.target.name === 'profile') pickProfile();
      if (e.target.name) later();
    });
    fillState();
    setSide(side);
    run();
  }
  function form() { return document.getElementById('lc'); }
  function st() { return meta.states.filter(function (s) { return s.id === form().state.value; })[0]; }
  function fillState() {
    var f = form(), s = st();
    f.discom.innerHTML = opts(s.discoms); f.category.innerHTML = opts(s.categories); f.route.innerHTML = opts(s.routes);
    f.cuf.value = s.default_cuf;
    fillGrid();
  }
  function fillGrid() {
    var f = form(), c = st().categories.filter(function (x) { return x.id === f.category.value; })[0];
    f.grid_energy.value = c.energy[f.route.value] != null ? c.energy[f.route.value] : c.energy.all;
    document.getElementById('lc-note').textContent = c.note || '';
  }
  function setSide(s) {
    side = s;
    root.querySelectorAll('[data-side]').forEach(function (b) {
      var on = b.getAttribute('data-side') === s;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.getElementById('lc-tl').textContent = s === 'sell' ? 'Busbar tariff you\'d quote' : 'Busbar tariff you\'ve been offered';
    document.getElementById('lc-floor').hidden = s !== 'sell';
    draw();
  }

  // ---------------- load profiles ----------------
  function pickProfile() {
    var f = form(), v = f.profile.value, box = document.getElementById('lc-upload');
    box.hidden = v !== 'add' && v !== 'upload';
    if (v === 'add') uploadForm();
    if (v === 'add' || v === 'upload' || v.indexOf('saved:') === 0) f.monthly_units.value = '';
    else if (!f.monthly_units.value) f.monthly_units.value = 1000000;
  }
  function uploadForm(err) {
    var box = document.getElementById('lc-upload');
    box.innerHTML = '<p>Upload meter data as a CSV: a date and time column and a kW column at any interval, or 24 hourly kW values for a typical day.</p>' +
      '<p><input type="file" id="lc-file" accept=".csv,text/csv,text/plain" aria-label="Load profile CSV"></p>' + (err ? '<p class="lc-err" role="alert">' + esc(err) + '</p>' : '');
    document.getElementById('lc-file').addEventListener('change', function (e) {
      var file = e.target.files[0];
      e.stopPropagation();
      if (!file) return;
      if (file.size > 8e6) return uploadForm('That file is over 8 MB. Export hourly data for one year.');
      file.text().then(function (t) {
        var r;
        try { r = parseLoad(t); } catch (x) { return uploadForm(x.message); }
        upload = { name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), months: r.months };
        var f = form();
        f.profile.innerHTML = profileOptions(); f.profile.value = 'upload'; f.monthly_units.value = '';
        box.innerHTML = '<p>' + esc(r.note) + '</p><div class="lc-row"><input type="text" id="lc-name" maxlength="80" aria-label="Profile name" value="' + esc(upload.name) + '"><button type="button" class="wbtn sm" id="lc-save">Save profile</button></div><p id="lc-msg" role="status"></p>';
        document.getElementById('lc-save').addEventListener('click', save);
        run();
      });
    });
  }
  function save() {
    var name = document.getElementById('lc-name').value.trim(), msg = document.getElementById('lc-msg');
    if (!name) { msg.textContent = 'Give the profile a name.'; return; }
    ctx.client.from('load_profiles').insert({ name: name, months: upload.months }).select('id').single().then(function (r) {
      if (r.error) { msg.textContent = 'Couldn\'t save the profile. Try again.'; return; }
      return loadSaved().then(function () {
        upload = null;
        var f = form(); f.profile.innerHTML = profileOptions(); f.profile.value = 'saved:' + r.data.id;
        document.getElementById('lc-upload').hidden = true;
      });
    });
  }

  // CSV -> 12 months of { wd: 24 kW, off: 24 kW }, off being Sundays.
  function parseLoad(text) {
    var rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) {
      return l.split(/[,;\t]/).map(function (x) { return x.trim().replace(/^"|"$/g, ''); });
    });
    function isNum(x) { return x !== '' && x != null && isFinite(Number(x)); }
    var stamp = /^(\d{1,4})[-\/.](\d{1,2})[-\/.](\d{1,4})[ T]+(\d{1,2}):(\d{2})/;
    var timed = rows.map(function (r) { return { m: stamp.exec(r[0]), v: r[r.length - 1] }; }).filter(function (x) { return x.m && isNum(x.v); });
    if (timed.length >= 24) {
      var acc = [], i;
      for (i = 0; i < 12; i++) acc.push({ wd: blank(), off: blank() });
      timed.forEach(function (x) {
        var a = +x.m[1], b = +x.m[2], c = +x.m[3], y = x.m[1].length === 4 ? a : c, d = x.m[1].length === 4 ? c : a, h = +x.m[4], v = Number(x.v);
        if (y < 100) y += 2000;
        if (b < 1 || b > 12 || d > 31) throw new Error('Dates should be day/month/year or year-month-day.');
        if (h > 23) throw new Error('Hours should run from 00:00 to 23:59.');
        if (v < 0) throw new Error('The file has negative loads. Export import units only.');
        var cell = acc[b - 1][new Date(y, b - 1, d).getDay() === 0 ? 'off' : 'wd'][h]; cell.s += v; cell.n++;
      });
      var got = acc.map(function (m) { return filled(m.wd) ? { wd: avg(m.wd), off: filled(m.off) ? avg(m.off) : avg(m.wd) } : null; });
      var have = got.filter(Boolean);
      if (!have.length) throw new Error('No month in the file covers all 24 hours.');
      var mean = { wd: meanOf(have, 'wd'), off: meanOf(have, 'off') };
      return { months: got.map(function (m) { return m || mean; }), note: 'Read ' + P.fmtNum(timed.length) + ' readings as average kW. ' + (have.length === 12 ? 'All 12 months are covered.' : have.length + ' of 12 months are covered, so the rest use their average.') };
    }
    var vals = rows.map(function (r) { return r[r.length - 1]; }).filter(isNum).map(Number);
    if (rows.length <= 2 && rows[rows.length - 1].length >= 24) vals = rows[rows.length - 1].filter(isNum).map(Number).slice(-24);
    if (vals.length !== 24) throw new Error('Couldn\'t find dated readings or 24 hourly values in that file.');
    if (vals.some(function (v) { return v < 0; })) throw new Error('Loads can\'t be negative.');
    var months = [];
    for (var k = 0; k < 12; k++) months.push({ wd: vals, off: vals });
    return { months: months, note: 'Read 24 hourly values. The same day is used all year, Sundays included.' };
  }
  function blank() { var a = []; for (var i = 0; i < 24; i++) a.push({ s: 0, n: 0 }); return a; }
  function filled(a) { return a.every(function (c) { return c.n; }); }
  function avg(a) { return a.map(function (c) { return c.s / c.n; }); }
  function meanOf(list, k) { return list[0][k].map(function (_, h) { return list.reduce(function (t, m) { return t + m[k][h]; }, 0) / list.length; }); }

  // ---------------- run ----------------
  function later() { clearTimeout(timer); timer = setTimeout(run, 350); }
  function run() {
    var f = form(), v = f.profile.value, id = ++seq, out = document.getElementById('lc-out');
    if (v === 'add') return;
    var body = { action: 'compute' };
    ['state', 'discom', 'category', 'route', 'sale', 'grid_energy', 'monthly_units', 'mw', 'cuf', 'tariff', 'target_saving', 'other_charge'].forEach(function (k) { body[k] = f[k].value; });
    if (v === 'upload') body.custom = upload.months;
    else if (v.indexOf('saved:') === 0) body.custom = saved.filter(function (s) { return 'saved:' + s.id === v; })[0].months;
    else body.profile = v;
    out.classList.add('is-busy');
    call(body).then(function (r) { if (id === seq) { last = r; draw(); } }, function (e) {
      if (id !== seq) return;
      last = null;
      out.innerHTML = '<div class="pw-panel"><p class="pw-empty" role="alert">' + esc(e.message) + '</p></div>';
    }).then(function () { if (id === seq) out.classList.remove('is-busy'); });
  }

  // ---------------- results ----------------
  function draw() {
    var out = document.getElementById('lc-out');
    if (!last || !out) return;
    var r = last, q = r.quote, shown = q || r.at_ceiling;
    out.innerHTML = '<div class="lc-print-head"><h2>Landed cost estimate</h2>' + esc([r.discom + ', ' + r.state, r.category, P.fmtNum(r.mw, 1) + ' MW solar', SALE[r.sale], r.fy].join(' · ')) + '<br>Prepared by land2grid on ' + esc(P.fmtDate(new Date())) + '</div>' +
      answer(r, q) + breakdown(r, shown) + usage(r) + basis(r);
    var b = document.getElementById('lc-print');
    if (b) b.addEventListener('click', function () { window.print(); });
  }
  function fact(k, v) { return '<div><span>' + k + '</span><b>' + v + '</b></div>'; }

  function answer(r, q) {
    var floor = parseFloat(form().floor.value), works = r.ceiling > 0, h = '';
    var cap = '<b>' + rs(r.ceiling) + '</b>', pct = P.fmtNum(r.target_saving, 1) + '%';
    if (side === 'sell') {
      var room = r.ceiling - floor;
      h = '<div class="pw-panel lc-answer lc-private"><p class="k">Highest busbar tariff that still saves the buyer ' + pct + '</p>' +
        '<p class="big">' + (works ? rs(r.ceiling) + '<small>a unit</small>' : 'No tariff works') + '</p><p class="say">' +
        (!works ? 'The charges alone cost more than the saving allows. Try another sale model or a lower saving.' :
          !isNaN(floor) ? (room >= 0 ? 'You have ' + rs(room) + ' a unit of room above your lowest tariff.' : 'That\'s ' + rs(-room) + ' a unit below your lowest tariff, so the deal doesn\'t work at this saving.') :
          'Enter your lowest tariff to see how much room you have.') + '</p><div class="lc-facts">' +
        fact('Buyer breaks even at', r.breakeven > 0 ? rs(r.breakeven) : 'Never') + fact('Grid cost replaced', rs(r.grid_avoided)) + fact('Charges and surcharges', rs(r.charges_per_unit)) + '</div></div>';
    } else {
      h = '<div class="pw-panel lc-answer lc-private"><p class="k">Highest busbar tariff to accept for a ' + pct + ' saving</p>' +
        '<p class="big">' + (works ? rs(r.ceiling) + '<small>a unit</small>' : 'No tariff works') + '</p><p class="say">' +
        (!works ? 'The charges alone cost more than the saving allows. Ask about group captive, which avoids the surcharges.' :
          q ? (q.tariff <= r.ceiling + 0.005 ? 'The ' + rs(q.tariff) + ' you\'ve been offered meets your target.' : 'The ' + rs(q.tariff) + ' you\'ve been offered is ' + rs(q.tariff - r.ceiling) + ' too high for your target.') :
          'Enter the tariff you\'ve been offered to compare it.') + '</p></div>';
    }
    if (q) {
      h += '<div class="pw-panel lc-answer"><p class="k">Landed cost at a ' + rs(q.tariff) + ' busbar tariff</p><p class="big">' + rs(q.landed) + '<small>a unit used</small></p><div class="lc-facts">' +
        fact(q.saving >= 0 ? 'Saving against the grid' : 'Extra cost over the grid', rs(Math.abs(q.saving)) + ' (' + P.fmtNum(Math.abs(q.saving_pct), 1) + '%)') +
        fact(q.saving >= 0 ? 'Saving in a year' : 'Extra cost in a year', big(Math.abs(q.saving_year))) + fact('Units replaced', P.fmtNum(r.energy.replaced_pct, 1) + '%') +
        '</div><p class="lc-private" style="margin:1rem 0 0"><button type="button" class="wbtn" id="lc-print">Print customer copy</button></p></div>';
    }
    return h;
  }

  function breakdown(r, q) {
    var rows = [['Busbar tariff', q.tariff_part], ['Losses, banking and lapsed units', q.loss_part]].concat(r.lines.filter(function (l) { return l.per_unit > 0.00005; }).map(function (l) { return [l.label, l.per_unit]; }));
    var max = Math.max(q.landed, r.grid_avoided), at = 0;
    function bar(cls, label, from, v) {
      return '<li class="' + cls + '"><span>' + esc(label) + '</span><span class="t"><i style="left:' + (Math.max(0, from) / max * 100).toFixed(2) + '%;width:' + (Math.max(0, v) / max * 100).toFixed(2) + '%"></i></span><span class="n">' + rs(v) + '</span></li>';
    }
    return '<div class="pw-panel' + (r.quote ? '' : ' lc-private') + '"><h2 class="pw-h">From the busbar to the meter</h2><p class="pw-fine pw-tight">₹ for each unit the buyer uses, at a ' + rs(q.tariff) + ' busbar tariff.</p><ul class="lc-bars">' +
      rows.map(function (x) { var b = bar('', x[0], at, x[1]); at += x[1]; return b; }).join('') + bar('tot', 'Landed cost', 0, q.landed) + bar('grid', 'Grid units replaced', 0, r.grid_avoided) + '</ul></div>';
  }

  function usage(r) {
    var W = 720, H = 200, L = 44, B = 24, T = 10, e = r.energy, max = Math.max.apply(null, r.day.load.concat(r.day.solar)) * 1.05;
    function x(h) { return L + (W - L - 8) * h / 24; }
    function y(v) { return T + (H - T - B) * (1 - v / max); }
    var solar = r.day.solar.map(function (v, h) { return x(h + 0.5) + ',' + y(v); }).join(' ');
    var load = r.day.load.map(function (v, h) { return (h ? 'H' + x(h) + 'V' + y(v) : 'M' + x(0) + ' ' + y(v)); }).join('') + 'H' + x(24);
    var ticks = [0, 6, 12, 18, 24].map(function (h) { return '<text x="' + x(h) + '" y="' + (H - 6) + '" text-anchor="' + (h === 24 ? 'end' : h ? 'middle' : 'start') + '">' + ['12 am', '6 am', '12 pm', '6 pm', '12 am'][h / 6] + '</text>'; }).join('');
    var top = max / 1.05;
    return '<div class="pw-panel"><h2 class="pw-h">Solar against the load</h2><p class="pw-fine pw-tight">An average working day over the year, in kW at the buyer\'s meter.</p>' +
      '<svg class="lc-day" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Average day: solar delivered against the buyer\'s load">' +
      '<line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="#DADFD9"/><line x1="' + L + '" x2="' + (W - 8) + '" y1="' + y(top) + '" y2="' + y(top) + '" stroke="#E9EBE6"/>' +
      '<text x="' + (L - 6) + '" y="' + (y(top) + 4) + '" text-anchor="end">' + P.fmtNum(top) + '</text><text x="' + (L - 6) + '" y="' + (y(0) + 4) + '" text-anchor="end">0</text>' +
      '<polygon points="' + x(0) + ',' + y(0) + ' ' + solar + ' ' + x(24) + ',' + y(0) + '" fill="#F3D98B"/><path d="' + load + '" fill="none" stroke="#16332A" stroke-width="2"/>' + ticks + '</svg>' +
      '<p class="lc-key"><span><i></i>Solar delivered</span><span><i class="l"></i>Load</span></p>' +
      '<div class="lc-facts">' + fact('Solar units used', P.fmtNum(e.used_pct, 1) + '%') + fact('Units lapsed in a year', units(e.lapsed)) + fact('Largest plant with 2% or less wasted', P.fmtNum(e.suggested_mw, 1) + ' MW') + '</div></div>';
  }

  function basis(r) {
    function row(label, val, x) {
      var s = STATUS[x.status] || STATUS.check;
      return '<tr><td><strong>' + esc(label) + '</strong><small>' + esc(x.source) + (x.ref ? '<span class="lc-private"> &middot; ' + esc(x.ref) + '</span>' : '') + '</small></td><td class="num">' + val + '</td><td><span class="st ' + s[0] + '">' + s[1] + '</span></td></tr>';
    }
    return '<div class="pw-panel"><h2 class="pw-h">What this is based on</h2><p class="pw-fine pw-tight">' + esc(r.fy) + ' charges, last checked ' + esc(P.fmtDate(r.checked)) + '. An estimate, not a quote. Confirm every charge before signing.</p>' +
      '<table class="pw-table"><thead><tr><th>Charge</th><th class="num">₹ a unit used</th><th>Status</th></tr></thead><tbody>' +
      r.losses.map(function (l) { return row(l.label, P.fmtNum(l.pct, 2) + '%', l); }).join('') +
      r.lines.map(function (l) { return row(l.label, l.per_unit && l.per_unit < 0.01 ? 'Under ₹0.01' : rs(l.per_unit), l); }).join('') + '</tbody></table>' +
      '<h3 class="pw-sub">Assumptions</h3><ul class="lc-list">' + r.assumptions.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' +
      '<h3 class="pw-sub">Still open</h3><ul class="lc-list">' + r.open_points.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
  }
})();
