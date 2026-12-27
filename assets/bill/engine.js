// Power bill analyser: the arithmetic. No page code, so it runs in Node too.
//
// The year is 12 months x (working day, off day) x 24 hours. Each hour has a
// load, a tariff and a solar output, so savings follow the hour in which
// solar actually displaces grid power, not an average rate.
(function (root) {
  var DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // Share of the year's solar output by month, peninsular India.
  var SOLAR_M = [0.088, 0.088, 0.101, 0.096, 0.094, 0.074, 0.070, 0.073, 0.076, 0.080, 0.078, 0.082];

  var SHAPES = {
    '247':   { name: 'Round the clock', h: function () { return 1; }, days: 7, off: 1 },
    'two':   { name: 'Two shifts, 6 am to 10 pm', h: function (h) { return h >= 6 && h < 22 ? 1 : 0.2; }, days: 6, off: 0.25 },
    'day':   { name: 'One day shift, 9 am to 6 pm', h: function (h) { return h >= 9 && h < 18 ? 1 : 0.12; }, days: 6, off: 0.15 },
    'mall':  { name: 'Mall or retail, 10 am to 10 pm', h: function (h) { return h >= 10 && h < 22 ? 1 : 0.18; }, days: 7, off: 1 },
    'office':{ name: 'Office or IT park', h: function (h) { return h >= 9 && h < 20 ? 1 : 0.3; }, days: 5, off: 0.35 },
    'hosp':  { name: 'Hospital or hotel', h: function (h) { return h >= 8 && h < 21 ? 1 : 0.62; }, days: 7, off: 1 }
  };

  // Wind on the southern and western coasts: most of it comes from June to
  // September, and evenings run stronger than mornings. A planning shape, to be
  // replaced by the plant's own forecast.
  var WIND_M = [0.050, 0.045, 0.050, 0.060, 0.105, 0.150, 0.170, 0.145, 0.090, 0.045, 0.040, 0.050];
  function windDay(m, yearly) {
    var s = []; for (var h = 0; h < 24; h++) s.push((1 + 0.25 * Math.cos((h + 0.5 - 19) * Math.PI / 12)) / 24 * yearly * WIND_M[m] / DAYS[m]); return s;
  }

  function inHours(h, list) { return list.some(function (r) { return h >= r[0] && h < r[1]; }); }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }

  // Hourly output of 1 kWp for month m, kWh, scaled to the yearly yield.
  function solarDay(m, yearly, lat) {
    var dec = 23.45 * Math.sin(2 * Math.PI * (284 + 15 + m * 30.4) / 365) * Math.PI / 180, la = lat * Math.PI / 180, s = [];
    for (var h = 0; h < 24; h++) {
      var x = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos((h + 0.5 - 12.3) * Math.PI / 12);
      s.push(x > 0 ? Math.pow(x, 1.15) : 0);
    }
    var t = sum(s), day = yearly * SOLAR_M[m] / DAYS[m];
    return s.map(function (v) { return v / t * day; });
  }

  // Tariff grid: rate[m][h] and slot[m][h] in peak | low | normal.
  function tariff(st, c) {
    var cat = c.category, rules = st.tod[cat] || st.tod.all || [], base = c.energyRate, tb = c.todBaseRate || base, rate = [], slot = [];
    for (var m = 0; m < 12; m++) {
      rate.push([]); slot.push([]);
      for (var h = 0; h < 24; h++) {
        var d = 0;
        if (c.useTod !== false) rules.forEach(function (r) {
          if ((r.months && r.months.indexOf(m + 1) < 0) || !inHours(h, r.hours)) return;
          var v = r.mul != null ? r.mul * tb : r.add;
          if (r.add > 0 && c.bandPeak != null) v = c.bandPeak;
          var up = r.mul != null ? r.mul > 0 : (r.add > 0 || (r.add === 0 && r === rules[0]));
          if (up && c.peakAdd != null) v = c.peakAdd;
          if (!up && c.lowCut != null) v = -c.lowCut;
          d += v;
        });
        rate[m].push(base + d);
        slot[m].push(d > 0.001 ? 'peak' : d < -0.001 ? 'low' : 'normal');
      }
    }
    return { rate: rate, slot: slot };
  }

  // The working day before any fitting: an edited curve, own shift hours or a
  // preset pattern, in that order.
  function dayShape(c) {
    if (c.curve) { var u = dayShape({ shape: c.shape, shift: c.shift }); u.v = c.curve.slice(); return u; }
    var sh = SHAPES[c.shape] || SHAPES['247'], v = [], h, s = c.shift;
    if (c.shape === 'own') {
      s = s || {}; var a = s.from != null ? s.from : 9, b = s.to != null ? s.to : 18, n = s.night != null ? s.night : 0.15;
      for (h = 0; h < 24; h++) v.push(a === b || (a < b ? h >= a && h < b : h >= a || h < b) ? 1 : n);
      return { v: v, days: 6, off: 0.15 };
    }
    for (h = 0; h < 24; h++) v.push(sh.h(h));
    return { v: v, days: sh.days, off: sh.off };
  }

  // Load in kW: load[m][type][h], type 0 = working day, 1 = off day.
  // The profile gives the shape and the bill gives the units.
  function loads(c, T) {
    if (c.meter) return meterLoads(c);
    var sh = dayShape(c), wd = c.workDays || sh.days, out = [], w = [];
    var offF = wd >= 7 ? 1 : (c.offLoad != null ? c.offLoad : sh.off), baseShape = sh.v;
    // If the bill splits units by time of day, scale each slot to match it.
    var adj = { peak: 1, low: 1, normal: 1 };
    if (!c.curve && c.tod && (c.tod.peak || c.tod.low)) {
      var bm = c.billMonth || 0, cur = { peak: 0, low: 0, normal: 0 };
      baseShape.forEach(function (v, i) { cur[T.slot[bm][i]] += v; });
      var tot = sum(baseShape), tt = (c.tod.peak || 0) + (c.tod.low || 0) + (c.tod.normal || 0);
      if (tt > 0) ['peak', 'low', 'normal'].forEach(function (k) { if (cur[k] > 0) adj[k] = Math.max(0.05, ((c.tod[k] || 0) / tt) / (cur[k] / tot)); });
    }
    for (var m = 0; m < 12; m++) {
      var nW = DAYS[m] * wd / 7, nO = DAYS[m] - nW, day = baseShape.map(function (v, i) { return v * adj[T.slot[m][i]]; });
      var unit = sum(day) * (nW + nO * offF), k = unit ? c.monthly[m] / unit : 0;
      out.push([day.map(function (v) { return v * k; }), day.map(function (v) { return v * k * offF; })]);
      w.push([nW, nO]);
    }
    return { load: out, days: w };
  }

  // Meter data: each month keeps its own curve; months outside the file use
  // the average of the file.
  function meterLoads(c) {
    var out = [], w = [], wd = c.meter.workDays;
    for (var m = 0; m < 12; m++) {
      var x = c.meter.months[m] || c.meter.all, nW = DAYS[m] * wd / 7, nO = DAYS[m] - nW, unit = sum(x[0]) * nW + sum(x[1]) * nO, k = unit ? c.monthly[m] / unit : 0;
      out.push(x.map(function (d) { return d.map(function (v) { return v * k; }); })); w.push([nW, nO]);
    }
    return { load: out, days: w };
  }
  // Months missing from the bill, from the meter's own month-to-month change.
  function meterMonths(ms, meter) {
    var a = 0, b = 0; ms.forEach(function (v, m) { if (v > 0 && meter.level[m]) { a += v; b += meter.level[m]; } });
    return b ? ms.map(function (v, m) { return v > 0 ? v : meter.level[m] ? Math.round(meter.level[m] * a / b) : v; }) : ms;
  }
  // Share of a month's units that falls in each tariff slot.
  function slotShare(ctx, m) {
    var r = { peak: 0, low: 0, normal: 0 }, t, h, all = 0;
    for (t = 0; t < 2; t++) for (h = 0; h < 24; h++) { var u = ctx.L.load[m][t][h] * ctx.L.days[m][t]; r[ctx.T.slot[m][h]] += u; all += u; }
    for (t in r) r[t] = all ? r[t] / all : 0; return r;
  }

  // Group the day's hours into (charge window -> peak block) pairs.
  function blocks(slots) {
    var b = [], h;
    if (slots.indexOf('peak') < 0) return b;
    for (h = 0; h < 24; h++) if (slots[h] === 'peak' && slots[(h + 23) % 24] !== 'peak') {
      var p = [], i = h; while (slots[i % 24] === 'peak' && p.length < 24) { p.push(i % 24); i++; }
      b.push({ peak: p });
    }
    b.forEach(function (x) {
      var i = (x.peak[0] + 23) % 24, c = []; while (slots[i] !== 'peak' && c.length < 24) { c.push(i); i = (i + 23) % 24; }
      x.charge = c;
    });
    return b;
  }

  // Run one plan through the year.
  // plan: { kwp, bessKwh, bessKw, offKw, offModel }
  function simulate(ctx, plan) {
    var c = ctx.c, a = ctx.a, st = ctx.st, tax = 1 + c.tax;
    var r = { load: 0, gridKwh: 0, base: 0, solarGen: 0, solarUsed: 0, solarSave: 0, spill: 0, bessSave: 0, bessKwh: 0, bessCycles: 0,
      offGen: 0, offDelivered: 0, offUsed: 0, offAvoid: 0, months: [], day: null };
    var eff = a.rte, E = (plan.bessKwh || 0) * a.dod, P = plan.bessKw || 0, L = ctx.L;
    var oa = ctx.oa;
    for (var m = 0; m < 12; m++) {
      var s1 = ctx.sun[m], rate = ctx.T.rate[m], bl = E > 0 ? ctx.blocks[m] : [], fromGrid = 0, mo = { load: 0, solar: 0, bess: 0, off: 0, grid: 0 };
      var offSurplus = 0, room = 0, roomVal = 0, offSun = ctx.sunOff[m];
      for (var t = 0; t < 2; t++) {
        var n = L.days[m][t]; if (!n) continue;
        var ld = L.load[m][t], res = [], spill = [], h;
        for (h = 0; h < 24; h++) {
          var g = (plan.kwp || 0) * s1[h], u = Math.min(g, ld[h]);
          res.push(ld[h] - u); spill.push(g - u);
          r.solarGen += g * n; r.solarUsed += u * n; r.spill += (g - u) * n; mo.solar += u * n; mo.load += ld[h] * n;
          r.base += ld[h] * n * (rate[h] / c.pfDiv + c.other) * tax;
          r.solarSave += u * n * (rate[h] + c.other) * tax + (g - u) * n * a.exportRate;
        }
        var dayB = 0, chg = new Array(24).fill(0), dis = new Array(24).fill(0);
        bl.forEach(function (b) {
          var need = 0; b.peak.forEach(function (h) { need += Math.min(P, res[h]); });
          var out = Math.min(E, need); if (out <= 0) return;
          var want = out / eff, cost = 0, val = 0, got = 0;
          var src = [];
          b.charge.forEach(function (h) {
            if (spill[h] > 0) src.push({ h: h, k: Math.min(P, spill[h]), p: a.exportRate, s: 1 });
            src.push({ h: h, k: Math.max(0, P - spill[h]), p: (rate[h] + c.other) * tax, s: 0 });
          });
          src.sort(function (x, y) { return x.p - y.p; });
          var peakRate = sum(b.peak.map(function (h) { return rate[h]; })) / b.peak.length, take = [];
          for (var i = 0; i < src.length && got < want; i++) {
            var q = Math.min(src[i].k, want - got);
            if (q <= 0 || src[i].p / eff > (peakRate + c.other) * tax) continue;
            got += q; cost += q * src[i].p; take.push([src[i], q]);
          }
          out = got * eff; if (out <= 0) return;
          take.forEach(function (x) { chg[x[0].h] += x[1]; if (x[0].s) { spill[x[0].h] -= x[1]; } else { res[x[0].h] += x[1]; fromGrid += x[1] * n; } });
          var f = out / need;
          b.peak.forEach(function (h) { var q = Math.min(P, res[h]) * f; res[h] -= q; dis[h] += q; val += q * (rate[h] + c.other) * tax; });
          dayB += val - cost; r.bessKwh += out * n; r.bessCycles += out / E * n; mo.bess += out * n;
        });
        r.bessSave += dayB * n;
        // Off-site solar: matched hour by hour, then banked within the month
        // and only against load in solar hours.
        for (h = 0; h < 24; h++) {
          var d = (plan.offKw || 0) * offSun[h] * (1 - (oa ? oa.loss : 0)), uo = Math.min(d, res[h]);
          r.offGen += (plan.offKw || 0) * offSun[h] * n; r.offDelivered += d * n;
          r.offUsed += uo * n; mo.off += uo * n; offSurplus += (d - uo) * n;
          r.offAvoid += uo * n * (rate[h] + c.fuel);
          if (h >= 9 && h < 17) { room += (res[h] - uo) * n; roomVal += (res[h] - uo) * n * (rate[h] + c.fuel); }
          if (m === 3 && t === 0) { r.day = r.day || { load: ld.slice(), solar: [], bess: dis, charge: chg, off: [], rate: rate.slice() }; r.day.solar[h] = Math.min((plan.kwp || 0) * s1[h], ld[h]); r.day.off[h] = uo; }
        }
      }
      if (oa && offSurplus > 0 && room > 0) {
        var bk = Math.min(offSurplus * (1 - oa.bank), room, oa.bankCap * mo.load);
        r.offUsed += bk; mo.off += bk; r.offAvoid += bk * roomVal / room - bk * (oa.bankFee || 0);
      }
      // Units bought to charge the battery are grid units too.
      mo.grid = Math.max(0, mo.load + fromGrid - mo.solar - mo.bess - mo.off);
      r.load += mo.load; r.gridKwh += mo.grid; r.months.push(mo);
    }
    return r;
  }

  function demandRate(st, c, kva) {
    if (c.demandRate != null || !st.demandSlabs) return (c.demandRate != null ? c.demandRate : st.demand[c.category]) * kva;
    var t = 0, prev = 0; st.demandSlabs.forEach(function (s) { if (kva > prev) t += (Math.min(kva, s[0]) - prev) * s[1]; prev = s[0]; }); return t;
  }

  function irr(cf) {
    var lo = -0.9, hi = 3, f = function (r) { var v = 0; for (var i = 0; i < cf.length; i++) v += cf[i] / Math.pow(1 + r, i); return v; };
    if (cf[0] >= 0 || f(lo) < 0 || f(hi) > 0) return null;
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; } return (lo + hi) / 2;
  }
  function npv(cf, r) { return cf.reduce(function (s, v, i) { return s + v / Math.pow(1 + r, i); }, 0); }
  function payback(cf) { var s = cf[0]; if (s >= 0) return 0; for (var i = 1; i < cf.length; i++) { if (s + cf[i] >= 0) return i - 1 + (-s) / cf[i]; s += cf[i]; } return null; }

  // Price per kWp and per kWh of storage falls with size.
  function solarCost(kwp, a) { return a.solarCost != null ? a.solarCost : kwp < 100 ? 50000 : kwp < 500 ? 45000 : kwp < 2000 ? 42000 : 40000; }
  // A 1-hour battery needs twice the power equipment, so it costs more per kWh.
  function bessCost(kwh, a, kw) { return (kw && kwh / kw < 1.5 ? 1 + a.fastExtra : 1) * (a.bessCost != null ? a.bessCost : kwh < 500 ? 32000 : kwh < 2000 ? 25000 : kwh < 10000 ? 22000 : 18000); }

  var DEFAULTS = {
    yieldOn: null, yieldOff: null, sqmPerKwp: 9, exportRate: 0, rte: 0.88, dod: 0.9, bessLife: 12, bessFade: 0.025, cycleLife: 6000,
    solarGst: 0.089, bessGst: 0.18, solarCost: null, bessCost: null, fastExtra: 0.2, omKwp: 700, omEsc: 0.05, bessOm: 0.015, degr: 0.006,
    tariffEsc: 0.02, discount: 0.11, years: 25, resco: 4.25, ppa: 3.75, offCapexKwp: 40000, dcac: 1.35, windShare: 0, windYield: 2800, windCapexKw: 80000, equityShare: 0.3, groupShare: 0.26, oaFees: 0.05,
    dieselRate: 28, taxRate: 0.2517, accDep: false, co2: 0.675, plantOn: 'local'
  };

  function blend(x, y, w) { return x.map(function (v, i) { return v * (1 - w) + y[i] * w; }); }

  // Turn page inputs into a complete case. Anything missing falls back to
  // the state preset and is listed in `assumed`.
  function prepare(input, over) {
    var st = root.L2G_STATES[input.state] || root.L2G_STATES.XX, a = {}, k, assumed = [];
    for (k in DEFAULTS) a[k] = over && over[k] != null ? over[k] : DEFAULTS[k];
    a.yieldOn = a.yieldOn || st.yield; a.yieldOff = a.yieldOff || Math.round(st.yield * 1.08);
    var v = input.voltage || '11', cat = input.category || 'industry';
    // Ferro alloy, aluminium and similar plants have their own category in some
    // states, with other energy rates, surcharges and no time-of-day rates.
    if (input.intensive && st.intensive && cat === 'industry') st = Object.assign({}, st, { industry: st.intensive.energy, tod: { all: st.intensive.tod }, todText: { all: 'No time-of-day rates for this category.' }, oa: Object.assign({}, st.oa, { css: { industry: st.intensive.css } }) });
    var c = {
      category: cat, voltage: v, shape: input.shape || '247', shift: input.shift, curve: input.curve || null, meter: input.meter || null, workDays: input.workDays, offLoad: input.offLoad,
      cd: input.contractDemand, pf: input.powerFactor || 0.97, tod: input.tod, billMonth: input.billMonth, peakAdd: input.peakAdd, lowCut: input.lowCut, useTod: input.useTod
    };
    c.energyRate = input.energyRate != null ? input.energyRate : (assumed.push('energy rate'), st[cat][v]);
    if (st.todBase && st.todBase[cat] && input.energyRate == null) c.todBaseRate = st.todBase[cat];
    c.demandRate = input.demandRate != null ? input.demandRate : (assumed.push('demand rate'), st.demandSlabs ? null : st.demand[cat]);
    c.other = input.otherRate != null ? input.otherRate : (assumed.push('fuel adjustment and duty'), st.other);
    c.tax = input.taxPct != null ? input.taxPct / 100 : (st.tax && assumed.push('electricity tax'), st.tax);
    if (!input.powerFactor) assumed.push('power factor');
    c.fuel = Math.min(c.other, input.otherRate != null ? c.other : st.other);
    c.pfDiv = st.kvah ? c.pf : 1;
    var ms = (input.monthly || []).slice(0, 12), have = ms.filter(function (x) { return x > 0; });
    if (!have.length) return { error: 'Enter the monthly units to start.' };
    // Some bills print only kVAh. The model works in kWh, so convert once here.
    if (input.unitsIn === 'kvah') { ms = ms.map(function (x) { return x > 0 ? x * c.pf : x; }); have = ms.filter(function (x) { return x > 0; }); }
    var avg;
    if (c.meter) { var got = have.length; while (ms.length < 12) ms.push(null); ms = meterMonths(ms, c.meter); have = ms.filter(function (x) { return x > 0; }); if (have.length > got) assumed.push((have.length - got) + (have.length - got === 1 ? ' month' : ' months') + ' of units (from the meter data)'); }
    avg = sum(have) / have.length; c.monthly = []; for (var m = 0; m < 12; m++) c.monthly.push(ms[m] > 0 ? ms[m] : avg);
    if (have.length < 12) assumed.push(have.length === 1 ? '11 months of units' : (12 - have.length) + (have.length === 11 ? ' month of units' : ' months of units'));
    var T = tariff(st, c), L = loads(c, T), peakKw = 0;
    L.load.forEach(function (x) { x[0].forEach(function (y) { peakKw = Math.max(peakKw, y); }); });
    c.md = input.maxDemand || (assumed.push('maximum demand'), Math.round(peakKw / c.pf * 1.1));
    if (!c.cd) { assumed.push('contract demand'); c.cd = Math.round(c.md / 0.9); }
    // Some states set the energy rate by billing demand, known only now. The
    // hours of each slot do not change, so the load above still stands.
    if (st.bands) {
      var kva = Math.max(c.md, st.minDemand * c.cd), band = st.bands.filter(function (b) { return kva <= b.upTo; })[0];
      if (input.energyRate == null) c.energyRate = band.rate * st.voltageFactor[v];
      c.bandPeak = band.peakAdd; T = tariff(st, c);
    }
    var pick = function (o) { return o == null ? null : typeof o === 'object' ? o[v] : o; }, o = st.oa, oi = input.oa || {}, local = a.plantOn === 'local' && v !== '132', oa = {
      wheeling: oi.wheeling != null ? oi.wheeling : pick(o.wheeling), loss: oi.loss != null ? oi.loss / 100 : pick(local ? o.lossLocal : o.lossGrid),
      css: oi.css != null ? oi.css : (o.css ? pick(o.css[cat]) : null), as: oi.as != null ? oi.as : o.as, bank: o.bank, bankCap: o.bankCap, bankFee: o.bankFee || 0
    };
    // An off-site plant can be part wind. A kW of wind uses a full kW of grid
    // capacity, while solar panels are oversized against theirs.
    a.windShare = Math.max(0, Math.min(1, a.windShare)); a.offYield = (1 - a.windShare) * a.yieldOff + a.windShare * a.windYield; a.acPerKw = (1 - a.windShare) / a.dcac + a.windShare;
    a.offCapexKwp = (1 - a.windShare) * a.offCapexKwp + a.windShare * a.windCapexKw;
    // Transmission is charged on plant capacity, so spread it over the plant's output.
    var perKwAc = a.offYield / a.acPerKw;
    oa.tx = local ? 0 : oi.tx != null ? oi.tx : o.txUnit != null ? o.txUnit : o.txKw != null ? o.txKw * 12 / perKwAc : null;
    oa.ready = oa.wheeling != null && oa.loss != null && oa.tx != null;
    var sun = [], sunOff = []; for (m = 0; m < 12; m++) { sun.push(solarDay(m, a.yieldOn, st.lat)); sunOff.push(blend(solarDay(m, a.yieldOff, st.lat), windDay(m, a.windYield), a.windShare)); }
    return { st: st, c: c, a: a, T: T, L: L, oa: oa.ready ? oa : null, oaRaw: oa, sun: sun, sunOff: sunOff, blocks: T.slot.map(blocks), peakKw: peakKw, assumed: assumed, input: input };
  }

  // What the bill says today, before any solar.
  function bill(ctx) {
    var c = ctx.c, st = ctx.st, base = simulate(ctx, {}), units = base.load, floor = st.minDemand * c.cd, billed = Math.max(c.md, floor);
    var within = Math.min(billed, c.cd), over = Math.max(0, c.md - c.cd);
    var dem = 12 * (demandRate(st, c, within) + over * st.excess * (c.demandRate != null ? c.demandRate : st.demand[c.category]));
    // Far above contract, part or all of the energy is billed at a penal rate.
    var ratio = c.md / Math.max(1, c.cd), step = (st.overEnergy || { steps: [] }).steps.filter(function (s) { return ratio > s[0]; }).pop();
    var penal = step ? units * (st.overEnergy.all ? 1 : over / c.md) * c.energyRate / c.pfDiv * (step[1] - 1) * (1 + c.tax) : 0; dem += penal;
    var total = base.base + dem, m0 = ctx.input.billMonth || 0, mE = 0;
    for (var t = 0; t < 2; t++) for (var h = 0; h < 24; h++) mE += ctx.L.load[m0][t][h] * ctx.L.days[m0][t] * (ctx.T.rate[m0][h] / c.pfDiv + c.other) * (1 + c.tax);
    var modelMonth = mE + dem / 12;
    var idle = Math.max(0, floor - c.md), dRate = c.demandRate != null ? c.demandRate : st.demand[c.category];
    var low = 0, day = 0, dayV = 0; ctx.T.rate.forEach(function (r, m) { ctx.sun[m].forEach(function (g, h) { day += g; dayV += g * r[h]; }); });
    var out = { units: units, energy: base.base, demand: dem, total: total, perUnit: total / units, loadFactor: units / (8760 * Math.max(c.md, 1) * c.pf), modelMonth: modelMonth,
      billTotal: ctx.input.billTotal || null, gap: ctx.input.billTotal ? modelMonth / ctx.input.billTotal - 1 : null, solarHourRate: dayV / day, billedKva: billed, floorKva: floor, penal: penal, wins: [] };
    var target = Math.max(100, Math.ceil(c.md * 1.05 / 10) * 10);
    if (idle > 0 && target < c.cd) {
      var sv = 12 * (demandRate(st, c, within) - demandRate(st, c, Math.max(c.md, st.minDemand * target)));
      if (sv > 0) out.wins.push({ k: 'cd', title: 'Contract demand is higher than you use', save: sv, text: 'You are billed for ' + Math.round(billed) + ' kVA but peak at ' + Math.round(c.md) + ' kVA. Bringing the contract down to about ' + target + ' kVA saves this without any equipment.' });
    }
    if (over > 0) out.wins.push({ k: 'over', title: 'Demand goes over the contract', save: 12 * over * (st.excess - 1) * dRate + penal, text: 'You peak ' + Math.round(over) + ' kVA above contract and pay a penalty rate on it' + (penal ? ', and on ' + (st.overEnergy.all ? 'all your' : 'part of your') + ' energy because the peak is over 120% of the contract' : '') + '. Raising the contract or shaving the peak removes it.' });
    if (st.kvah && c.pf < 0.98) out.wins.push({ k: 'pf', title: 'Power factor can improve', save: units * c.energyRate * (1 / c.pf - 1 / 0.99), text: 'Your state bills in kVAh, so a power factor of ' + c.pf.toFixed(2) + ' adds units you never used. Correcting to 0.99 needs a capacitor or SVG panel.' });
    if (!st.kvah && c.pf < 0.9) out.wins.push({ k: 'pf', title: 'Power factor is below 0.90', save: 0, text: 'Most states add a penalty below 0.90. Check the penalty line on the bill.' });
    return out;
  }

  function flows(ctx, plan, esc) {
    var a = ctx.a, s = simulate(ctx, plan), y, life = lifeOf(a, s, plan), cf = { onsite: [], bess: [], off: [] };
    var fixed = (plan.kwp || 0) / 1.2 * ctx.st.onsiteFixed * 12, capS = (plan.kwp || 0) * solarCost(plan.kwp || 1, a) * (1 + a.solarGst);
    var capB = (plan.bessKwh || 0) * bessCost(plan.bessKwh || 1, a, plan.bessKw) * (1 + a.bessGst);
    var g = offsite(ctx, plan, s), fuelCut = plan.bessKwh ? dieselSave(ctx, plan) : 0, dg = plan.bessKwh ? fuelCut + demandSave(ctx, plan) : 0;
    esc = esc == null ? a.tariffEsc : esc;
    cf.onsite.push(-capS); cf.bess.push(-capB); cf.off.push(-g.equity);
    for (y = 1; y <= a.years; y++) {
      var e = Math.pow(1 + esc, y - 1), d = Math.pow(1 - a.degr, y - 1), om = Math.pow(1 + a.omEsc, y - 1);
      var tb = a.accDep ? 1 : 0, dep = tb * capS * 0.4 * Math.pow(0.6, y - 1) * a.taxRate;
      var on = s.solarSave * d * e - (plan.kwp || 0) * a.omKwp * om - fixed;
      cf.onsite.push(on * (1 - tb * a.taxRate) + dep);
      var bs = y <= life ? (s.bessSave + dg) * Math.pow(1 - a.bessFade, y - 1) * e - capB * a.bessOm * om : 0;
      cf.bess.push(bs * (1 - tb * a.taxRate) + (tb ? capB * 0.4 * Math.pow(0.6, y - 1) * a.taxRate : 0));
      cf.off.push(d * (s.offAvoid * e - g.ppaCost - g.charges * e) - g.om * om);
    }
    return { s: s, cf: cf, capS: capS, capB: capB, off: g, life: life, onNet: cf.onsite[1] - 0, bessNet: cf.bess[1], offNet: cf.off[1], diesel: dg, streams: { shift: s.bessSave, demand: dg - fuelCut, diesel: fuelCut } };
  }
  function lifeOf(a, s, plan) { return plan.bessKwh && s.bessCycles ? Math.max(5, Math.min(a.bessLife, Math.floor(a.cycleLife / s.bessCycles))) : a.bessLife; }

  // A battery can trim the short spikes that sit above the normal load, but
  // only down to the state's billing floor. Counted at 60% of its power.
  function demandSave(ctx, plan) {
    var c = ctx.c, kva = Math.min(0.6 * plan.bessKw / c.pf, c.md - ctx.peakKw / c.pf, c.md - ctx.st.minDemand * c.cd);
    return kva > 0 ? 12 * (demandRate(ctx.st, c, c.md) - demandRate(ctx.st, c, c.md - kva)) : 0;
  }

  // Diesel units a battery can carry, against what it costs to recharge.
  function dieselSave(ctx, plan) {
    var d = ctx.input.dieselKwh || 0; if (!d) return 0;
    var hrs = Math.max(1, ctx.input.outagesMonth || 8), can = Math.min(d, plan.bessKwh * ctx.a.dod * hrs) * 12;
    return can * (ctx.a.dieselRate - (ctx.c.energyRate + ctx.c.other) / ctx.a.rte);
  }

  function offsite(ctx, plan, s) {
    var a = ctx.a, o = ctx.oa, k = plan.offKw || 0, z = { ppaCost: 0, om: 0, charges: 0, equity: 0, landed: null, parts: null };
    if (!k || !o) return z;
    // captive: the client owns the whole plant. group: 26% of the equity and a
    // solar tariff. third: no stake, but surcharges apply.
    var third = plan.offModel === 'third', own = plan.offModel === 'captive', css = third ? (o.css || 0) : 0, as = third ? (o.as || 0) : 0;
    z.ppaCost = own ? 0 : s.offGen * a.ppa; z.om = own ? k * a.omKwp : 0;
    z.charges = s.offGen * o.tx + s.offDelivered * o.wheeling + s.offUsed * (css + as + a.oaFees);
    z.equity = third ? 0 : k * a.offCapexKwp * (1 + a.solarGst) * (own ? 1 : a.equityShare * a.groupShare);
    // Owning the plant has no tariff, so use its cost spread over its life.
    var gen = own ? levelised(z.equity, z.om, s.offGen, a) : a.ppa;
    z.landed = (s.offGen * gen + z.charges) / Math.max(1, s.offUsed);
    var u = Math.max(1, s.offUsed);
    z.parts = [['Power', gen], ['Losses and unused units', (s.offGen - s.offUsed) * gen / u], ['Transmission', s.offGen * o.tx / u], ['Wheeling', s.offDelivered * o.wheeling / u], ['Surcharges', css + as], ['Other fees', a.oaFees]];
    return z;
  }

  function levelised(capex, om, units, a) {
    var c = capex, e = 0; for (var y = 1; y <= a.years; y++) { var d = Math.pow(1 + a.discount, y); c += om * Math.pow(1 + a.omEsc, y - 1) / d; e += units * Math.pow(1 - a.degr, y - 1) / d; } return e ? c / e : 0;
  }

  function areaCap(ctx) { var r = ctx.input.roofArea; return r != null && r >= 0 ? r / ctx.a.sqmPerKwp : Infinity; }

  function bestOnsite(ctx) {
    var cap = Math.min(areaCap(ctx), ctx.c.cd), best = { kwp: 0, npv: 0 }, i, n = 40;
    for (i = 1; i <= n; i++) {
      var k = cap * i / n; if (k < 5) continue;
      var f = flows(ctx, { kwp: k }), v = npv(f.cf.onsite, ctx.a.discount);
      if (f.s.solarUsed / f.s.solarGen < 0.85 && !ctx.a.exportRate) break;
      if (v > best.npv) best = { kwp: k, npv: v };
    }
    return round(best.kwp);
  }
  function round(k) { return k <= 0 ? 0 : k < 100 ? Math.floor(k / 5) * 5 : k < 1000 ? Math.floor(k / 10) * 10 : Math.floor(k / 50) * 50; }

  function bestOffsite(ctx, base, model) {
    if (!ctx.oa || ctx.c.cd < 100 || (model === 'third' && (ctx.oa.css == null || ctx.oa.as == null))) return 0;
    var cap = Math.max(0, ctx.c.cd - (base.kwp || 0) / 1.2) / ctx.a.acPerKw, best = { k: 0, v: 0 }, i;
    for (i = 1; i <= 40; i++) {
      var k = cap * i / 40, f = flows(ctx, { kwp: base.kwp, bessKwh: base.bessKwh, bessKw: base.bessKw, offKw: k, offModel: model });
      var v = npv(f.cf.off, ctx.a.discount); if (v > best.v && f.offNet > 0) best = { k: k, v: v };
    }
    return best.k < 500 ? 0 : round(best.k); // smaller stakes are not worth a separate contract
  }

  // Battery that covers the evening peak, and the one with the best NPV.
  function bessSizes(ctx, base) {
    var ev = 0, hrs = 0;
    for (var m = 0; m < 12; m++) { var e = 0, n = 0, l = ctx.L.load[m][0]; for (var h = 16; h < 24; h++) if (ctx.T.slot[m][h] === 'peak') { e += l[h]; n++; } if (n > 0 && e > ev) { ev = e; hrs = n; } }
    if (!hrs) { var x = ctx.L.load[0][0]; for (h = 18; h < 22; h++) ev += x[h]; hrs = 4; }
    var full = ev / ctx.a.dod, best = { kwh: 0, v: 0, hours: 2 }, one = null;
    [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1].forEach(function (s) {
      // 2 hours suits the evening peak; 1 hour suits short demand spikes.
      [2, 1].forEach(function (hours) {
        var k = full * s, p = { kwp: base.kwp, bessKwh: k, bessKw: k / hours }, f = flows(ctx, p), v = npv(f.cf.bess, ctx.a.discount);
        if (v > best.v) best = { kwh: k, v: v, hours: hours };
        if (s === 0.3 && hours === 2) one = { f: f, k: k };
      });
    });
    // Installed price at which the battery would break even.
    var fl = one.f, ann = 0; for (var y = 1; y <= fl.life; y++) ann += ((fl.s.bessSave + fl.diesel) * Math.pow(1 - ctx.a.bessFade, y - 1) * Math.pow(1 + ctx.a.tariffEsc, y - 1)) / Math.pow(1 + ctx.a.discount, y);
    var omPv = 0; for (y = 1; y <= fl.life; y++) omPv += ctx.a.bessOm * Math.pow(1 + ctx.a.omEsc, y - 1) / Math.pow(1 + ctx.a.discount, y);
    return { full: rb(full), third: rb(one.k), best: rb(best.kwh), bestHours: best.hours, hours: Math.min(hrs, 4), breakeven: Math.max(0, ann / one.k / (1 + omPv) / (1 + ctx.a.bessGst)), price: bessCost(one.k, ctx.a) };
  }
  function rb(k) { return k <= 0 ? 0 : k < 200 ? Math.max(10, Math.round(k / 10) * 10) : k < 2000 ? Math.round(k / 50) * 50 : Math.round(k / 100) * 100; }

  function recommend(ctx) {
    var kwp = bestOnsite(ctx), b = bessSizes(ctx, { kwp: kwp }), p = { kwp: kwp, bessKwh: b.best, bessKw: Math.round(b.best / b.bestHours) };
    p.offModel = 'group'; p.offKw = bestOffsite(ctx, p, 'group');
    return { plan: p, bess: b };
  }

  // Everything the page shows for a plan.
  function evaluate(ctx, plan, fund, esc) {
    var a = ctx.a, f = flows(ctx, plan, esc), B = bill(ctx), n = a.years, i, on = f.cf.onsite.slice(), resco = fund === 'resco' && plan.kwp;
    if (resco) {
      // Developer owns the plant: no capital, a flat tariff on units used.
      on = [0]; var fixed = plan.kwp / 1.2 * ctx.st.onsiteFixed * 12;
      for (i = 1; i <= n; i++) on.push(Math.pow(1 - a.degr, i - 1) * (f.s.solarSave * Math.pow(1 + (esc == null ? a.tariffEsc : esc), i - 1) - f.s.solarUsed * a.resco) - fixed);
    }
    var tot = on.map(function (v, i) { return v + f.cf.bess[i] + f.cf.off[i]; }), capital = -tot[0];
    var year1 = tot[1], green = f.s.solarUsed + f.s.offUsed, dgKwh = 0;
    return { bill: B, s: f.s, plan: plan, capital: capital, capSolar: resco ? 0 : f.capS, capBess: f.capB, capOff: f.off.equity, year1: year1, on1: on[1], bess1: f.cf.bess[1], off1: f.cf.off[1],
      pct: year1 / B.total, newBill: B.total - year1, payback: capital > 0 ? payback(tot) : 0, irr: capital > 0 ? irr(tot) : null, npv: npv(tot, a.discount), life: sum(tot), cash: tot, offsite: f.off, bessLife: f.life,
      green: green / f.s.load, co2: green * a.co2 / 1000, area: plan.kwp * a.sqmPerKwp, diesel: f.diesel, streams: f.streams, lcoe: plan.kwp ? lcoe(f, plan, a) : null };
  }
  function lcoe(f, plan, a) { return levelised(f.capS, plan.kwp * a.omKwp, f.s.solarUsed, a); }

  // A cautious case beside the expected one: less sun, dearer kit, flat tariffs.
  function cautious(input, over, plan, fund) {
    var o = {}, k; for (k in over || {}) o[k] = over[k];
    var x = prepare(input, o); if (x.error) return null;
    o.yieldOn = x.a.yieldOn * 0.93; o.yieldOff = x.a.yieldOff * 0.93; o.windYield = x.a.windYield * 0.93; o.tariffEsc = 0;
    o.solarCost = solarCost(plan.kwp || 1, x.a) * 1.1; o.bessCost = bessCost(plan.bessKwh || 1, x.a) * 1.1; o.ppa = x.a.ppa + 0.25; o.resco = x.a.resco + 0.25;
    return evaluate(prepare(input, o), plan, fund);
  }

  // The routes side by side, each sized on its own.
  function routes(ctx, plan) {
    var kwp = plan.kwp || bestOnsite(ctx), g = bestOffsite(ctx, {}, 'group'), t = bestOffsite(ctx, {}, 'third');
    var r = [
      { id: 'own', name: 'On-site solar, you own it', p: { kwp: kwp } },
      { id: 'resco', name: 'On-site solar, developer owns it', p: { kwp: kwp }, fund: 'resco' },
      { id: 'group', name: 'Off-site solar, group captive', p: { offKw: g, offModel: 'group' } },
      { id: 'third', name: 'Off-site solar, third-party purchase', p: { offKw: t, offModel: 'third' } }];
    return r.map(function (x) {
      var size = x.p.kwp || x.p.offKw || 0;
      if (!size) { x.none = /^(group|third)$/.test(x.id) ? (ctx.c.cd < 100 ? 'Needs 100 kW or more of contract demand' : !ctx.oa || (x.id === 'third' && (ctx.oa.css == null || ctx.oa.as == null)) ? 'Open access charges not confirmed for this supply' : 'Does not save at these charges') : 'Does not save at this tariff'; return x; }
      x.size = size; x.e = evaluate(ctx, x.p, x.fund); return x;
    });
  }

  // What each supply route costs at the client's meter, per unit used, split
  // into the same components. On-site routes share one size and off-site routes
  // share another, so the differences come from the route and not the size.
  // opt: { kwp, offKw, exchange, green } where exchange is a delivered price at
  // the state border and green is the discom's premium.
  var PARTS = ['Power', 'Losses and unused units', 'Transmission', 'Wheeling', 'Surcharges', 'Other fees'];
  function landed(ctx, opt) {
    opt = opt || {};
    var a = ctx.a, c = ctx.c, o = ctx.oa, kwp = opt.kwp || bestOnsite(ctx) || round(Math.min(areaCap(ctx), c.cd * 0.5)), off = opt.offKw || bestOffsite(ctx, {}, 'group') || Math.max(500, round(c.cd * 0.4 / a.acPerKw)), out = [];
    var add = function (id, name, r) { r.id = id; r.name = name; out.push(r); return r; };
    var fromParts = function (p) { return p.reduce(function (s, x) { return s + x[1]; }, 0); };
    if (kwp > 0) {
      var e = evaluate(ctx, { kwp: kwp }), used = Math.max(1, e.s.solarUsed), f = e.s.solarUsed / e.s.solarGen, fix = kwp / 1.2 * ctx.st.onsiteFixed * 12 / used, worth = e.s.solarSave / used;
      var on = function (cost) { return [['Power', cost * f], ['Losses and unused units', cost * (1 - f)], ['Transmission', 0], ['Wheeling', 0], ['Surcharges', 0], ['Other fees', fix]]; };
      add('own', 'On-site, client owns it', { place: 'on', size: kwp, parts: on(e.lcoe), worth: worth, units: used, capital: e.capital, year1: e.year1 });
      // The developer is paid for units used, so nothing is lost to the client.
      var d = evaluate(ctx, { kwp: kwp }, 'resco'), pr = on(a.resco); pr[0][1] = a.resco; pr[1][1] = 0;
      add('resco', 'On-site, developer owns it', { place: 'on', size: kwp, parts: pr, worth: worth, units: used, capital: 0, year1: d.year1 });
    } else { add('own', 'On-site, client owns it', { none: 'No roof or land entered' }); add('resco', 'On-site, developer owns it', { none: 'No roof or land entered' }); }
    [['captive', 'Off-site captive'], ['group', 'Group captive'], ['third', 'Third-party open access']].forEach(function (x) {
      var none = c.cd < 100 ? 'Needs 100 kW or more of contract demand' : !o ? 'Open access charges missing for this supply' : x[0] === 'third' && (o.css == null || o.as == null) ? 'Surcharges missing for this supply' : null;
      if (none) return add(x[0], x[1], { none: none });
      var e = evaluate(ctx, { offKw: off, offModel: x[0] });
      add(x[0], x[1], { place: 'off', size: off, parts: e.offsite.parts, worth: e.s.offAvoid / Math.max(1, e.s.offUsed), units: e.s.offUsed, capital: e.capital, year1: e.year1 });
    });
    // Round-the-clock purchases are set against the average grid unit.
    var sh = 0, n = 0; ctx.L.load.forEach(function (m, i) { m.forEach(function (d, t) { d.forEach(function (v, h) { sh += v * ctx.L.days[i][t] * (ctx.T.rate[i][h] + c.fuel); n += v * ctx.L.days[i][t]; }); }); });
    var avg = sh / n, raw = ctx.oaRaw;
    if (opt.exchange == null) add('exchange', 'Power exchange', { none: 'Enter the exchange price to compare' });
    else if (!o || o.css == null || o.as == null || c.cd < 100) add('exchange', 'Power exchange', { none: c.cd < 100 ? 'Needs 100 kW or more of contract demand' : 'Open access charges missing for this supply' });
    else {
      // Transmission per kW is spread over a steady purchase, not over solar hours.
      var st = ctx.st.oa, tx = ctx.input.oa && ctx.input.oa.tx != null ? ctx.input.oa.tx : st.txUnit != null ? st.txUnit : st.txKw != null ? st.txKw * 12 / 8760 : null, gl = typeof st.lossGrid === 'object' && st.lossGrid ? st.lossGrid[c.voltage] : st.lossGrid;
      if (ctx.input.oa && ctx.input.oa.loss != null) gl = ctx.input.oa.loss / 100;
      if (tx == null || gl == null) add('exchange', 'Power exchange', { none: 'Open access charges missing for this supply' });
      else add('exchange', 'Power exchange', { place: 'grid', parts: [['Power', opt.exchange], ['Losses and unused units', opt.exchange * (1 / (1 - gl) - 1)], ['Transmission', tx], ['Wheeling', o.wheeling], ['Surcharges', o.css + o.as], ['Other fees', a.oaFees]], worth: avg, capital: 0 });
    }
    if (opt.green == null) add('green', 'Discom green tariff', { none: 'Enter the discom premium to compare' });
    else add('green', 'Discom green tariff', { place: 'grid', parts: [['Power', avg], ['Losses and unused units', 0], ['Transmission', 0], ['Wheeling', 0], ['Surcharges', 0], ['Other fees', opt.green]], worth: avg, capital: 0 });
    out.forEach(function (r) { if (!r.none) { r.landed = fromParts(r.parts); r.gain = r.worth - r.landed; } });
    return out;
  }

  // The site run four ways: today's supply, then each part of the plan added.
  // cost is the present value of 25 years of power, and unit spreads it over
  // the units used, so the rows compare like with like.
  function scenarios(ctx, plan, fund) {
    var a = ctx.a, B = bill(ctx), today = B.total + (ctx.input.dieselKwh || 0) * 12 * a.dieselRate, pv = 0, u = 0, out = [];
    for (var y = 1; y <= a.years; y++) { pv += today * Math.pow(1 + a.tariffEsc, y - 1) / Math.pow(1 + a.discount, y); u += (B.units + (ctx.input.dieselKwh || 0) * 12) / Math.pow(1 + a.discount, y); }
    out.push({ id: 'grid', name: ctx.input.dieselKwh ? 'Grid and diesel' : 'Grid only', capital: 0, year1: today, cost: pv, unit: pv / u, green: 0 });
    var add = function (id, name, p) { var e = evaluate(ctx, p, fund); out.push({ id: id, name: name, capital: e.capital, year1: today - e.year1, cost: pv - e.npv, unit: (pv - e.npv) / u, green: e.green }); };
    if (plan.kwp) add('solar', 'With on-site solar', { kwp: plan.kwp });
    if (plan.bessKwh) add('bess', plan.kwp ? 'With on-site solar and battery' : 'With battery', { kwp: plan.kwp, bessKwh: plan.bessKwh, bessKw: plan.bessKw });
    if (plan.offKw) add('off', 'With off-site power too', plan);
    return out;
  }

  // What the energy costs in each tariff slot over the year.
  function slotCost(ctx) {
    var c = ctx.c, r = { peak: [0, 0], normal: [0, 0], low: [0, 0] };
    ctx.L.load.forEach(function (mo, m) { mo.forEach(function (d, t) { d.forEach(function (v, h) { var q = r[ctx.T.slot[m][h]], u = v * ctx.L.days[m][t]; q[0] += u; q[1] += u * (ctx.T.rate[m][h] / c.pfDiv + c.other) * (1 + c.tax); }); }); });
    return ['peak', 'normal', 'low'].filter(function (k) { return r[k][0] > 0; }).map(function (k) { return { slot: k, units: r[k][0], cost: r[k][1], rate: r[k][1] / r[k][0] }; });
  }

  // The same load placed in each state at that state's preset rates.
  function acrossStates(input, over, offKw) {
    var skip = { energyRate: 1, demandRate: 1, otherRate: 1, taxPct: 1, peakAdd: 1, lowCut: 1, tod: 1, oa: 1, billTotal: 1 };
    return Object.keys(root.L2G_STATES).filter(function (k) { return k !== 'XX'; }).map(function (k) {
      var i = {}, f, o = {}; for (f in input) if (!skip[f]) i[f] = input[f]; i.state = k; for (f in over || {}) if (f !== 'yieldOn' && f !== 'yieldOff') o[f] = over[f];
      var x = prepare(i, o); if (x.error) return null; var B = bill(x), r = { state: k, name: x.st.name, perUnit: B.perUnit, src: x.st.src };
      ['group', 'third'].forEach(function (m) { if (!x.oa || x.c.cd < 100 || (m === 'third' && (x.oa.css == null || x.oa.as == null))) { r[m] = null; return; } var e = evaluate(x, { offKw: offKw, offModel: m }); r[m] = { landed: e.offsite.landed, gain: e.s.offAvoid / Math.max(1, e.s.offUsed) - e.offsite.landed }; });
      return r;
    }).filter(Boolean);
  }

  // How far one change moves an off-site route's landed cost.
  function movers(input, over, model, offKw) {
    var run = function (o, tweak, mod) {
      var b = {}, k; for (k in over || {}) b[k] = over[k]; for (k in o || {}) b[k] = o[k];
      var x = prepare(input, b); if (x.error || !x.oa) return null; if (tweak) tweak(x);
      if ((mod || model) === 'third' && (x.oa.css == null || x.oa.as == null)) return null;
      var e = evaluate(x, { offKw: offKw, offModel: mod || model }); return { landed: e.offsite.landed, year1: e.year1 };
    };
    var base = run(), a = prepare(input, over).a, list = []; if (!base) return null;
    var add = function (name, r) { if (r) list.push({ name: name, landed: r.landed, by: r.landed - base.landed, year1: r.year1 }); };
    if (a.windShare < 0.5) add('Plant is half wind, half solar at the same tariff', model === 'captive' ? null : run({ windShare: 0.5 }));
    if (model !== 'captive') add('Plant tariff ₹0.25 higher', run({ ppa: a.ppa + 0.25 })); else add('Plant costs 10% more', run({ offCapexKwp: ((over || {}).offCapexKwp || DEFAULTS.offCapexKwp) * 1.1, windCapexKw: a.windCapexKw * 1.1 }));
    if (input.voltage !== '132') add(a.plantOn === 'local' ? 'Plant connects to the state grid instead' : 'Plant connects to the same discom network instead', run({ plantOn: a.plantOn === 'local' ? 'grid' : 'local' }));
    add('No banking of spare units', run(null, function (x) { x.oa.bankCap = 0; }));
    add('Losses 2 points higher', run(null, function (x) { x.oa.loss += 0.02; }));
    add('Wheeling 20% higher', run(null, function (x) { x.oa.wheeling *= 1.2; }));
    var o0 = prepare(input, over).oa;
    if (model !== 'third' && o0.css != null && o0.as != null) add('Captive status is lost, so surcharges apply', { landed: base.landed + o0.css + o0.as, year1: null });
    return { base: base, list: list.filter(function (x) { return Math.abs(x.by) > 0.004; }).sort(function (x, y) { return Math.abs(y.by) - Math.abs(x.by); }) };
  }

  // The figures that describe a load, used to compare one site with another.
  function measures(ctx) {
    var c = ctx.c, B = bill(ctx), all = 0, peak = 0, sun = 0, night = 0, ev = 0, W = 0, O = 0, i = ctx.input, w = ctx.L.load, lo = 0, hi = 0;
    w.forEach(function (m, k) { m.forEach(function (d, t) { var n = ctx.L.days[k][t]; d.forEach(function (v, h) { var u = v * n; all += u; if (ctx.T.slot[k][h] === 'peak') peak += u; if (h >= 9 && h < 17) sun += u; if (h >= 18 && h < 22) ev += u; if (h >= 22 || h < 6) night += u; }); }); W += sum(m[0]); O += sum(m[1]); lo += Math.min.apply(null, m[0]); hi += Math.max.apply(null, m[0]); });
    return { units: B.units / 12, perUnit: B.perUnit, loadFactor: B.loadFactor, demandUse: c.md / c.cd, pf: i.powerFactor || null, peakShare: peak / all, solarShare: sun / all, eveningShare: ev / all, nightShare: night / all, baseLoad: hi ? lo / hi : 0, offDay: ctx.L.days[0][1] > 0 && W ? O / W : null,
      // Output is a monthly figure; floor area, beds and rooms are sizes, so use the year.
      intensity: i.output > 0 ? B.units / (/^(sq m|bed|room)$/.test(i.outputUnit) ? 1 : 12) / i.output : null, profiled: !!(i.meter || i.curve || (i.tod && (i.tod.peak || i.tod.low))) };
  }

  root.L2G_ENGINE = { PARTS: PARTS, landed: landed, movers: movers, scenarios: scenarios, slotCost: slotCost, acrossStates: acrossStates, measures: measures, SHAPES: SHAPES, DEFAULTS: DEFAULTS, DAYS: DAYS, dayShape: dayShape, slotShare: slotShare, prepare: prepare, bill: bill, recommend: recommend, evaluate: evaluate, cautious: cautious, routes: routes, bestOffsite: bestOffsite, bestOnsite: bestOnsite, bessSizes: bessSizes, simulate: simulate, solarCost: solarCost, bessCost: bessCost, irr: irr, npv: npv, payback: payback };
})(typeof window !== 'undefined' ? window : globalThis);
