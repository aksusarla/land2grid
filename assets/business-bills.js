// Buyer dashboard: bill analysis (/business/bills/), and the form that the
// other two pages read from. A buyer or our team can fill it in; only our
// team can mark the figures as checked.
(function () {
  var B = window.L2G_BUSINESS, S = window.L2G_SITES, E = window.L2G_ENGINE, ST = window.L2G_STATES, esc = B.esc, MON = S.MON;
  var root = document.getElementById('portal'), state, meter, dirty = false;
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  var SECTOR = { textile: 'Textile', food: 'Food and beverage', cold: 'Cold storage', pharma: 'Pharma', chemical: 'Chemical', metal: 'Metal and foundry', cement: 'Cement', auto: 'Auto and components', plastic: 'Plastic and rubber', paper: 'Paper and packaging', engineering: 'Engineering', datacentre: 'Data centre', hospital: 'Hospital', hotel: 'Hotel', mall: 'Mall or retail', office: 'Office or IT park', education: 'Education', other: 'Other' };
  var VOLT = { '11': '11 or 22 kV', '33': '33 or 66 kV', '132': '110 kV and above' };
  var METER_ERR = {
    old_excel: 'This is an old Excel file. Save it as .xlsx or CSV and add it again.', not_excel: 'This Excel file wouldn\'t open. Save it as CSV and add it again.',
    big: 'This file is too large. Send up to a year of 15-minute readings.', daily: 'This file has daily or monthly totals. Ask your discom for hourly readings or shorter.',
    no_dates: 'We found no dates and times. Each reading needs both.', no_values: 'We found no load readings. The file needs a kW or kWh column.', short: 'This file has fewer than 3 full days. A month or more works best.'
  };

  S.open('bills', function (s) {
    state = s;
    var q = new URLSearchParams(location.search);
    if (q.get('new') && (s.ctx.staff || s.ctx.companyId)) return form(null);
    if (!s.site) { root.innerHTML = S.noSites(s.ctx) + '<div id="bills"></div>'; S.bills(s.ctx, document.getElementById('bills')); return; }
    if (q.get('edit')) return form(s.site);
    view();
  });

  // ---------- results ----------
  function buttons() {
    var act = document.getElementById('pw-actions'), add = document.createElement('span');
    add.className = 'acts';
    add.innerHTML = '<a class="wbtn" href="?edit=1">Edit figures</a><a class="wbtn" href="?new=1">Add a site</a>';
    act.appendChild(add);
    add.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a) return;
      e.preventDefault(); history.pushState(null, '', a.getAttribute('href'));
      form(/new/.test(a.getAttribute('href')) ? null : state.site);
    });
  }
  window.addEventListener('popstate', function () { location.reload(); });

  function view() {
    var site = state.site, x = state.x, rec = site.record, i = rec.inp;
    document.getElementById('pw-title').textContent = 'Bill analysis';
    document.getElementById('pw-sub').textContent = S.label(state.ctx, site) + '. When you use power, what it costs, and what you could fix.';
    buttons();
    if (x.error) { root.innerHTML = '<div class="surface"><p class="s-empty">We can\'t work out this site from what is saved. Choose "Edit figures" and check the monthly units.</p></div>'; return; }
    var b = x.bill, m = x.m, bm = i.billMonth || 0, load = x.ctx.L.load[bm][0], slot = x.ctx.T.slot[bm], rates = x.ctx.T.rate[bm];
    var wins = b.wins.filter(function (w) { return w.save > 0; }), total = wins.reduce(function (a, w) { return a + w.save; }, 0);
    var h = S.summary([['Yearly bill', S.inr(b.total), i.monthly.filter(function (v) { return v > 0; }).length + ' of 12 months entered'], ['You pay', S.rate(b.perUnit), 'a unit, all charges in'],
      ['Load factor', S.pct(m.loadFactor), 'how evenly you use your connection'], ['Fixes found', String(wins.length), wins.length ? S.inr(total) + ' a year' : x.ask.length ? 'needs more from your bill' : 'nothing obvious to fix']]);

    // Load profile, coloured by what each hour costs.
    var has = function (k) { return slot.indexOf(k) >= 0; }, keys = [];
    if (has('peak')) keys.push(['Peak rate', 'g']); if (has('normal')) keys.push([has('peak') || has('low') ? 'Normal rate' : 'One rate all day', 'q']); if (has('low')) keys.push(['Cheapest rate', 'a']);
    var cls = { peak: 'g', normal: 'q', low: 'a' }, max = Math.max.apply(null, load) * 1.08;
    var profile = S.surface('When you use power', 'A working day in ' + MON[bm] + ', kW', S.key(keys) + S.columns('Load by hour on a working day', load.map(function (v, k) {
      return { title: S.clock(k) + ' to ' + S.clock(k + 1) + ': ' + S.num(v) + ' kW at ' + S.rate(rates[k]) + ' a unit', parts: [[v, cls[slot[k]]]] };
    }), max, S.DAY) + '<p class="foot">' + S.pct(m.solarShare) + ' of your units fall between 9 am and 5 pm, when solar works' + (m.peakShare > 0 ? ', and ' + S.pct(m.peakShare) + ' at peak rates' : '') + '. ' +
      (m.profiled ? 'This is your own load.' : 'This is a typical pattern, not your own load. Add meter data to see the real one.') + '</p>');

    // The engine's energy figure includes duty, so take duty out of it here.
    var tax = x.ctx.c.tax, fuel = x.ctx.c.other * b.units + b.energy * tax / (1 + tax);
    var parts = [['Energy', b.energy - fuel, 'a'], ['Demand charge', b.demand, 'n'], ['Fuel adjustment and duty', fuel, 'g']];
    var pm = Math.max.apply(null, parts.map(function (p) { return p[1]; }));
    var make = S.surface('What the bill is made of', 'A year', parts.map(function (p) { return S.bar(p[0], S.pct(p[1] / b.total) + ' of the bill', [[p[0], p[1], p[2]]], pm, S.inr(p[1])); }).join(''));
    var fixes = S.surface('Fix these first', 'No solar needed', wins.length ? S.list(wins.map(function (w) { return [w.title + ' · ' + S.inr(w.save) + ' a year', S.fix(x, w)]; })) : S.noFix(x), true);

    root.innerHTML = h + '<div class="grid2"><div>' + profile + '<div id="similar"></div></div><div>' + fixes + make + '</div></div>' +
      '<section class="surface nexts"><a href="/business/landed-cost/"><b>Landed cost &rarr;</b><span>What each way of buying power would cost you</span></a><a href="/business/sizing/"><b>Solar and battery &rarr;</b><span>The size that fits this load</span></a></section>' + S.caveats(state, false) + '<div id="bills"></div>';
    similar(site, m);
    S.bills(state.ctx, document.getElementById('bills'), site.company_id);
  }

  // Middle values come from the database, which never sends another site's row.
  function similar(site, m) {
    var el = document.getElementById('similar'), sec = SECTOR[site.record.inp.sector];
    function say(t) { el.innerHTML = S.surface('How you compare', sec ? 'Sector: ' + sec : '', '<p class="s-empty">' + t + '</p>', true); }
    if (!sec) { say('Choose your sector under "Edit figures" to compare with similar sites.'); return; }
    state.ctx.client.rpc('similar_sites', { p_site: site.id }).then(function (r) {
      if (state.site !== site) return;
      if (r.error) { say('We couldn\'t load the comparison. Refresh the page to try again.'); return; }
      var mid = (r.data && r.data.middle) || {};
      var rows = [['perUnit', 'Cost of a unit, all in', S.rate, 1], ['loadFactor', 'Load factor', S.pct, -1], ['eveningShare', 'Units used from 6 to 10 pm', S.pct, 0], ['solarShare', 'Units used from 9 am to 5 pm', S.pct, 0], ['pf', 'Power factor', function (v) { return v.toFixed(2); }, -1]]
        .filter(function (k) { return mid[k[0]] != null && m[k[0]] != null && (m.profiled || !/Share/.test(k[0])); })
        .map(function (k) {
          var v = m[k[0]], o = +mid[k[0]], same = Math.abs(v - o) <= 0.02 * o, better = k[3] && !same ? (v < o) === (k[3] > 0) : null;
          return [k[1], k[2](v), k[2](o), same ? 'About the same' : (v > o ? 'Higher' : 'Lower') + (better === null ? '' : better ? ', which is good' : ', worth a look')];
        });
      if (!rows.length) { say('This opens once we have checked bills from at least five other companies in your sector. No company is ever named.'); return; }
      el.innerHTML = S.surface('How you compare', 'Sector: ' + sec, S.table([['Measure'], ['You', 1], ['Similar sites', 1], ['What it says']], rows) + '<p class="foot in">The middle value from at least five other companies. No company is ever named.</p>', true);
    }, function () { say('We couldn\'t load the comparison. Refresh the page to try again.'); });
  }

  // ---------- form ----------
  function opts(map, sel, first) {
    return (first ? '<option value="">' + first + '</option>' : '') + Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (String(sel) === k ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join('');
  }
  function field(name, label, unit, v, extra) {
    return '<label>' + label + (unit ? ' <small>' + unit + '</small>' : '') + '<input name="' + name + '" type="number" min="0" step="any" inputmode="decimal" value="' + (v == null ? '' : esc(+(+v).toFixed(4))) + '"' + (extra || '') + '></label>';
  }

  function form(site) {
    var ctx = state.ctx, rec = site ? JSON.parse(JSON.stringify(site.record)) : { v: 1, inp: { state: 'AP', category: 'industry', voltage: '33', shape: '247', billMonth: new Date().getMonth(), monthly: Array(12).fill(null), tod: {}, oa: {} }, over: {}, plan: null, fund: 'own' };
    var i = rec.inp, o = rec.over = rec.over || {}, tod = i.tod || {}, shapes = {}, states = {};
    Object.keys(E.SHAPES).forEach(function (k) { shapes[k] = E.SHAPES[k].name; });
    // The analyser can save the site's own shift hours. Keep that choice if it was made there.
    if (i.shape === 'own') shapes.own = 'Own shift hours';
    Object.keys(ST).forEach(function (k) { states[k] = ST[k].name; });
    meter = i.meter || null;
    document.getElementById('pw-title').textContent = site ? 'Edit figures' : 'Add a site';
    document.getElementById('pw-sub').textContent = 'A few answers from one recent bill are enough for a first result. Everything else makes it closer.';
    document.getElementById('pw-actions').innerHTML = '';

    root.innerHTML = '<form class="surface pw-form bform" id="site-form" novalidate>' +
      '<h2 class="full">The site</h2>' +
      (ctx.staff && !site ? '<label class="full">Company <select name="company" required><option value="">Loading companies</option></select></label>' : '') +
      '<label>Site name <input name="name" type="text" maxlength="120" required value="' + esc(site ? site.name : '') + '" placeholder="Unit 1, Guntur"></label>' +
      '<label>Sector <select name="sector">' + opts(SECTOR, i.sector, 'Choose one') + '</select></label>' +
      '<label>State <select name="state">' + opts(states, i.state) + '</select></label>' +
      '<h2 class="full">From one recent bill</h2>' +
      '<label>Bill month <select name="billMonth">' + opts(MON.reduce(function (a, m, k) { a[k] = m; return a; }, {}), i.billMonth || 0) + '</select></label>' +
      field('units', 'Units used that month', '', i.monthly[i.billMonth || 0]) +
      '<label>Which units are these? <select name="unitsIn">' + opts({ kwh: 'kWh', kvah: 'kVAh' }, i.unitsIn || (site || !ST[i.state].kvah ? 'kwh' : 'kvah')) + '</select><small id="units-hint"></small></label>' +
      field('contractDemand', 'Contract demand', 'kVA', i.contractDemand) +
      '<label>Working pattern <select name="shape">' + opts(shapes, i.shape) + '</select></label>' +
      field('roofArea', 'Clear roof or land', 'sq m, 0 if none', i.roofArea) +
      '<details class="full"' + (site ? ' open' : '') + '><summary>Make it more accurate <small>supply, demand, other months, meter data</small></summary><div class="pw-form">' +
      '<label>Tariff type <select name="category">' + opts({ industry: 'Industry', commercial: 'Commercial' }, i.category) + '</select></label>' +
      '<label>Supply voltage <select name="voltage">' + opts(VOLT, i.voltage) + '</select></label>' +
      '<label class="full tickline" id="intensive"><input type="checkbox" name="intensive"' + (i.intensive ? ' checked' : '') + '><span>This is a power-intensive plant. <small>Ferro alloy, aluminium, polysilicon, or PV ingot and cell making. These have their own tariff here.</small></span></label>' +
      field('maxDemand', 'Maximum demand', 'kVA', i.maxDemand) +
      field('powerFactor', 'Power factor', '0.5 to 1', i.powerFactor, ' max="1"') +
      field('billTotal', 'Bill total for that month', '₹, without arrears', i.billTotal) +
      field('workDays', 'Working days a week', '', i.workDays, ' max="7"') +
      '<div class="full"><p class="lab">Units used each month <small>All 12 is best.</small></p><div class="months">' + MON.map(function (m, k) { return field('m' + k, m, '', i.monthly[k]); }).join('') + '</div></div>' +
      '<div class="full"><p class="lab">Meter data <small>optional, CSV or Excel with hourly readings or shorter</small></p><p class="filerow"><button type="button" class="wbtn" id="meter-btn">Choose a file</button><button type="button" class="wbtn" id="meter-no">Remove</button><span id="meter-msg" role="status"></span></p><input type="file" id="meter-file" accept=".csv,.txt,.xlsx" hidden></div></div></details>' +
      '<details class="full"><summary>Rates, peak units and diesel</summary><div class="pw-form">' +
        field('energyRate', 'Energy rate', '₹ a unit', i.energyRate) + field('demandRate', 'Demand rate', '₹ a kVA a month', i.demandRate) +
        field('otherRate', 'Fuel, duty and other', '₹ a unit', i.otherRate) + field('taxPct', 'Duty or tax on energy', '%', i.taxPct) +
        field('todPeak', 'Units at peak rates', 'bill month, same units', tod.peak) + field('todLow', 'Units at the cheapest rate', 'bill month, same units', tod.low) +
        field('dieselKwh', 'Diesel units', 'kWh a month', i.dieselKwh) + field('outagesMonth', 'Power cuts', 'a month', i.outagesMonth) + '</div></details>' +
      (ctx.staff ? '<details class="full"><summary>land2grid team: prices and routes</summary><div class="pw-form">' +
        field('exchange', 'Power exchange price', '₹ a unit, at the state border', i.exchange) + field('green', 'Green tariff premium', '₹ a unit', i.green) +
        field('ppa', 'Off-site solar tariff', '₹ a unit', o.ppa) + field('resco', 'Developer-owned tariff', '₹ a unit', o.resco) +
        field('solarCost', 'Solar price', '₹ a kWp', o.solarCost) + field('bessCost', 'Battery price', '₹ a kWh', o.bessCost) + '</div></details>' +
        '<label class="full tickline"><input type="checkbox" name="checked"' + (site && site.checked_at ? ' checked' : '') + '><span>We have checked these figures against the bill. <small>The buyer sees this, and the site then counts in comparisons.</small></span></label>' : '') +
      '<div class="full pw-actions"><button class="wbtn primary" type="submit">Save and see the results &rarr;</button><button class="wbtn" type="button" id="form-cancel">Cancel</button><span class="pw-msg" id="form-msg" role="status"></span></div></form><div id="bills"></div>';
    S.bills(ctx, document.getElementById('bills'), site ? site.company_id : null);
    monthLink();

    if (ctx.staff && !site) ctx.client.from('companies').select('id,name').order('name').then(function (r) {
      var sel = root.querySelector('[name=company]'); if (!sel) return;
      sel.innerHTML = '<option value="">' + (r.error ? 'Couldn\'t load companies' : 'Choose a company') + '</option>' + (r.data || []).map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('');
    });
    wireMeter();
    wireUnits(!!site);
    dirty = false;
    document.getElementById('site-form').addEventListener('input', function () { dirty = true; });
    document.getElementById('form-cancel').addEventListener('click', function () { location.href = state.sites.length ? '/business/bills/' : '/business/'; });
    document.getElementById('site-form').addEventListener('submit', function (e) { e.preventDefault(); save(site, rec); });
    window.scrollTo(0, 0);
  }

  // Some states bill in kVAh. Reading those as kWh would count the power
  // factor twice, so the form asks, and starts on what the state uses.
  function wireUnits(chosen) {
    var f = document.getElementById('site-form'), st = f.elements.state, u = f.elements.unitsIn, hint = document.getElementById('units-hint');
    function show() {
      var s = ST[st.value];
      document.getElementById('intensive').hidden = !s.intensive;
      if (!chosen) u.value = s.kvah ? 'kvah' : 'kwh';
      hint.textContent = s.kvah ? s.name + ' bills in kVAh. Choose the one you copied, and use it for every month.' : 'Bills in this state are usually in kWh.';
    }
    u.addEventListener('change', function () { chosen = true; });
    st.addEventListener('change', show);
    show();
  }

  // "Units used that month" and the matching box in the year are one figure.
  function monthLink() {
    var f = document.getElementById('site-form'), u = f.elements.units, m = f.elements.billMonth;
    function box() { return f.elements['m' + m.value]; }
    u.addEventListener('input', function () { box().value = u.value; });
    // A new month keeps the figure just typed only if that month is empty.
    var last = m.value;
    m.addEventListener('change', function () {
      if (!box().value && u.value && !site_(last)) { box().value = u.value; f.elements['m' + last].value = ''; }
      u.value = box().value; last = m.value;
    });
    // True when the month left behind was already saved with a figure.
    function site_(k) { var s = state.site && new URLSearchParams(location.search).get('edit') ? state.site.record.inp.monthly[k] : null; return s > 0; }
    MON.forEach(function (_, k) { f.elements['m' + k].addEventListener('input', function () { if (+m.value === k) u.value = this.value; }); });
  }

  function wireMeter() {
    var file = document.getElementById('meter-file'), msg = document.getElementById('meter-msg'), no = document.getElementById('meter-no');
    function show(t) { no.hidden = !meter; msg.textContent = t || (meter ? 'Using ' + S.num(meter.days) + ' days of readings.' : 'None added, so we use the working pattern.'); }
    document.getElementById('meter-btn').addEventListener('click', function () { file.click(); });
    no.addEventListener('click', function () { meter = null; dirty = true; show(); });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      show('Reading the file.');
      window.L2G_METER.readFile(f).then(function (m) { meter = m; dirty = true; show(); }, function (err) { show(METER_ERR[err && err.code] || 'We couldn\'t read this file. Save it as CSV and try again.'); })
        .then(function () { file.value = ''; });
    });
    show();
  }

  function save(site, rec) {
    var f = document.getElementById('site-form'), msg = document.getElementById('form-msg'), btn = f.querySelector('[type=submit]'), i = rec.inp, o = rec.over, ctx = state.ctx;
    function n(name) { var el = f.elements[name], v = el ? el.value.trim() : ''; return v === '' || !isFinite(+v) || +v < 0 ? null : +v; }
    function stop(text, name) { msg.textContent = text; msg.className = 'pw-msg bad'; if (name) { var el = f.elements[name], d = el.closest('details'); if (d) d.open = true; el.focus(); } }
    var name = f.elements.name.value.trim(), company = site ? site.company_id : ctx.staff ? f.elements.company.value : ctx.companyId;
    if (!company) return stop('Choose the company.', 'company');
    if (!name) return stop('Give the site a name.', 'name');

    // A figure we can't use must not be swapped for the state's usual one in silence.
    var odd = [].filter.call(f.querySelectorAll('input[type=number]'), function (el) { return el.validity.badInput || +el.value < 0; })[0];
    if (odd) {
      var fold = odd.closest('details'); if (fold) fold.open = true;
      return stop(odd.validity.badInput ? 'One figure isn\'t a number. Correct it or leave it empty.' : 'Figures can\'t be below zero. Correct this one or leave it empty.', odd.name);
    }

    ['sector', 'state', 'category', 'voltage', 'shape'].forEach(function (k) { i[k] = f.elements[k].value || null; });
    i.unitsIn = f.elements.unitsIn.value;
    if (ST[i.state].intensive && f.elements.intensive.checked) i.intensive = true; else delete i.intensive;
    i.billMonth = +f.elements.billMonth.value;
    i.monthly = MON.map(function (_, k) { return n('m' + k); });
    if (!i.monthly.some(function (v) { return v > 0; })) return stop('Enter the units used that month.', 'units');
    ['roofArea', 'contractDemand', 'maxDemand', 'powerFactor', 'billTotal', 'workDays', 'energyRate', 'demandRate', 'otherRate', 'taxPct', 'dieselKwh', 'outagesMonth'].forEach(function (k) { i[k] = n(k); });
    if (i.powerFactor != null && (i.powerFactor < 0.5 || i.powerFactor > 1)) return stop('Power factor should be between 0.5 and 1.', 'powerFactor');
    if (i.workDays != null && (i.workDays < 1 || i.workDays > 7)) return stop('Working days should be between 1 and 7.', 'workDays');
    // No site can use more than its demand running all month. Allow 10% for rounding.
    var kva = Math.max(i.contractDemand || 0, i.maxDemand || 0);
    for (var k = 0; kva && k < 12; k++) if (i.monthly[k] > kva * 24 * E.DAYS[k] * 1.1) return stop(MON[k] + '\'s units are more than ' + S.num(kva) + ' kVA could deliver. Check the units and the demand.', 'm' + k);
    var peak = n('todPeak'), low = n('todLow'), units = i.monthly[i.billMonth] || 0;
    if (peak != null || low != null) {
      if ((peak || 0) + (low || 0) > units) return stop('Peak and cheapest units add up to more than ' + MON[i.billMonth] + '\'s total.', 'todPeak');
      i.tod = { peak: peak || 0, low: low || 0, normal: units - (peak || 0) - (low || 0) };
    } else i.tod = {};
    i.meter = meter;
    if (ctx.staff) {
      i.exchange = n('exchange'); i.green = n('green');
      ['ppa', 'resco', 'solarCost', 'bessCost'].forEach(function (k) { var v = n(k); if (v == null) delete o[k]; else o[k] = v; });
    }
    rec.v = 1; rec.client = name;

    var row = { name: name, record: rec, measures: S.measures(rec) };
    if (ctx.staff) row.checked_at = f.elements.checked.checked ? new Date().toISOString() : null;
    if (!site) row.company_id = company;
    btn.disabled = true; msg.className = 'pw-msg'; msg.textContent = 'Saving.';
    var t = ctx.client.from('buyer_sites');
    // Saves only if nobody has changed the site since this form opened.
    (site ? t.update(row).eq('id', site.id).eq('updated_at', site.updated_at) : t.insert(row)).select('id').then(function (r) {
      if (r.error && r.error.code === '23514') { btn.disabled = false; stop('One of these figures can\'t be right. Check the units and rates.'); return null; }
      if (r.error) throw r.error;
      var saved = r.data && r.data[0];
      if (!saved) { btn.disabled = false; stop('Someone else changed this site while you had it open, so we didn\'t save over it. Open the page again to see their figures.'); return null; }
      dirty = false;
      history.replaceState(null, '', '/business/bills/');
      return state.reload(saved.id);
    }).catch(function () { btn.disabled = false; stop('We couldn\'t save this. Check your connection and try again.'); });
  }
})();
