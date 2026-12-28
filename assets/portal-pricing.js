// Prices the fees in a state roadmap for one project.
//
// Each roadmap step lists fees as text, exactly as the source states
// them: { item, amt: "Rs 10,000", per: "per MW, capped at Rs 2,00,000
// per project", when: "One-time", cat, to, ref }. This file reads the
// amount and the unit, and multiplies by the project's inputs where the
// unit is one it understands. Anything it can't price safely (formulas,
// "actual cost", a percentage of a value the user didn't give) is
// returned unpriced with the reason, never guessed.
//
// L2G_PRICING.parseAmount(text) -> { value, kind: 'rs'|'pct'|'nil'|null, options }
// L2G_PRICING.price(fee, inputs) -> { amount, basis, recurring, refundable, loss, reason }
// L2G_PRICING.estimate(roadmap steps, inputs) -> totals and lines
(function (root) {
  var ACRE_SQM = 4046.86;

  function num(s) { return parseFloat(String(s).replace(/,/g, '')); }

  // Rupee amounts are written "Rs 2,00,000", "₹2,00,000" or "Rs 2 lakh".
  function rupees(s) { return String(s == null ? '' : s).replace(/₹\s*/g, 'Rs '); }
  function scale(v, unit) {
    unit = String(unit || '').toLowerCase();
    if (unit === 'lakh' || unit === 'lac') return v * 1e5;
    if (unit === 'crore' || unit === 'cr') return v * 1e7;
    return v;
  }

  function parseAmount(text) {
    var t = rupees(text).trim();
    var options = /\s\/\s|\bor\b|;/.test(t) && (t.match(/(Rs\s*[\d,.]+|[\d.]+\s*paise|[\d.]+%)/gi) || []).length > 1;
    if (!t || /^(-|n\/a)$/i.test(t)) return { value: null, kind: null, options: false };
    if (/^(nil|exempt|waived|free|none)\b/i.test(t)) return { value: 0, kind: 'nil', options: false };
    // Only read an amount the text starts with: "Not levied until ...
    // later set at Rs 0.40" is a note, not a price.
    if (!/^(about\s+|approx\.?\s+|up to\s+)?(rs\.?\s*[\d,.]|[\d.]+\s*(paise|%|p\b))/i.test(t)) return { value: null, kind: null, options: false };
    var m = /Rs\.?\s*([\d,]+(?:\.\d+)?)\s*(lakh|lac|crore|cr)?\b/i.exec(t);
    if (m) {
      var v = scale(num(m[1]), m[2]);
      // "Rs 1,85,926 (about Rs 46,482 for solar)": prefer the solar figure.
      var solar = /about\s+Rs\.?\s*([\d,]+(?:\.\d+)?)\s+for solar/i.exec(t);
      if (solar) v = num(solar[1]);
      return { value: v, kind: 'rs', options: options };
    }
    m = /([\d.]+)\s*paise/i.exec(t);
    if (m) return { value: num(m[1]) / 100, kind: 'rs', options: options };
    m = /^(?:about\s+)?([\d.]+)\s*%/i.exec(t);
    if (m) return { value: num(m[1]), kind: 'pct', options: options };
    return { value: null, kind: null, options: false };
  }

  // "Rs 1,00,000 (below 10 MW) / Rs 50,000 (10 MW+)": the part whose size
  // band holds this project. Null unless every part names a band in MW, so
  // nothing is guessed.
  function band(text, mw) {
    var parts = String(text || '').split(/\s+\/\s+|;\s*/), hit = null;
    if (parts.length < 2 || !mw) return null;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], n = '([\\d.]+)', ok, m;
      if ((m = new RegExp(n + '\\s*(?:MW)?\\s*(?:to|-|–)\\s*' + n + '\\s*MW', 'i').exec(p))) ok = mw >= +m[1] && mw <= +m[2];
      else if ((m = new RegExp('(?:below|under|less than|<)\\s*' + n + '\\s*MW', 'i').exec(p))) ok = mw < +m[1];
      else if ((m = new RegExp('up ?to\\s*' + n + '\\s*MW', 'i').exec(p))) ok = mw <= +m[1];
      else if ((m = new RegExp('(?:above|over|more than|>)\\s*' + n + '\\s*MW', 'i').exec(p))) ok = mw > +m[1];
      else if ((m = new RegExp(n + '\\s*MW\\s*(?:\\+|and above|or more)', 'i').exec(p))) ok = mw >= +m[1];
      else return null;
      if (ok && hit == null) hit = p;
    }
    return hit;
  }

  // inputs: { mw, kwh (yearly energy sold, kWh), acres, landValue (Rs), lineKm }
  function price(fee, inputs) {
    var fit = band(fee.amt, inputs.mw), a = parseAmount(fit || fee.amt);
    if (fit) a.options = false;
    var per = String(fee.per || '').toLowerCase();
    var when = String(fee.when || '').toLowerCase();
    var item = String(fee.item || '').toLowerCase();
    var cat = String(fee.cat || '').toLowerCase();
    var out = { amount: null, basis: '', recurring: false, refundable: false, loss: null, reason: '', options: a.options, band: fit };

    out.refundable = (/until|returned|refund|kept for|released/.test(when) || /returned on|refunded on/.test(per) ||
      /guarantee|deposit|security|\bbg\b|\blc\b/.test(item)) && !/fee|charge|duty/.test(item);
    out.recurring = /per kwh|paise per kwh|per month|per year|monthly|yearly|weekly|daily/.test(per + ' ' + when) && !out.refundable;

    if (a.kind === null) { out.reason = 'Set case by case: ' + (fee.amt || 'no amount given'); return out; }
    if (a.kind === 'nil') { out.amount = 0; out.basis = 'Nil'; return out; }

    if (a.kind === 'pct') {
      if (/energy/.test(per)) { out.loss = a.value; out.basis = a.value + '% of energy, in kind'; out.recurring = true; return out; }
      if (/rent/.test(per)) { out.reason = 'Needs the yearly rent'; return out; }
      // Only land-transfer charges are a percentage of the land deal.
      var landCat = /stamp duty|registration|conversion|mutation/.test(cat + ' ' + item);
      if (/^of advance/.test(per)) { out.reason = 'A percentage of the advance paid'; return out; }
      if (/value|price|consideration/.test(per) && !landCat) { out.reason = 'A percentage of a value set case by case'; return out; }
      if (/value|price|consideration/.test(per)) {
        if (!inputs.landValue) { out.reason = 'Needs the land deal value'; return out; }
        out.amount = inputs.landValue * a.value / 100;
        out.basis = a.value + '% of the land value';
        return out;
      }
      out.reason = 'A percentage of ' + (fee.per || 'an amount not given');
      return out;
    }

    var v = a.value, mw = inputs.mw || 0;
    var cap = /capped at\s+rs\.?\s*([\d,]+(?:\.\d+)?)\s*(lakh|lac|crore|cr)?\b/i.exec(rupees(fee.per));
    function capped(x) { return cap ? Math.min(x, scale(num(cap[1]), cap[2])) : x; }

    if (/per kwh|paise per kwh/.test(per) || /per kwh/.test(item)) {
      if (/deviation|outage|banked/.test(per)) { out.reason = 'Depends on deviation, outages or banking'; out.recurring = true; return out; }
      if (!inputs.kwh) { out.reason = 'Needs the yearly energy'; out.recurring = true; return out; }
      out.amount = v * inputs.kwh; out.basis = 'Rs ' + v + ' × ' + Math.round(inputs.kwh).toLocaleString('en-IN') + ' kWh a year';
      out.recurring = true; return out;
    }
    if (/per kva/.test(per)) { out.reason = 'Priced per kVA'; out.recurring = /month|year/.test(per); return out; }
    if (/per mw.*per month|per mw of .*per month/.test(per)) {
      if (/stoa|paise/.test(per)) { /* first figure is the long-term one */ }
      out.amount = v * mw * 12; out.basis = 'per MW a month × ' + mw + ' MW × 12'; out.recurring = true; return out;
    }
    if (/per mw.*per year/.test(per)) { out.amount = v * mw; out.basis = 'per MW a year × ' + mw + ' MW'; out.recurring = true; return out; }
    if (/per mwp?\b/.test(per)) { out.amount = capped(v * mw); out.basis = 'per MW × ' + mw + ' MW' + (cap ? ', capped' : ''); return out; }
    if (/per acre per year/.test(per)) {
      if (!inputs.acres) { out.reason = 'Needs the acres'; out.recurring = true; return out; }
      out.amount = v * inputs.acres; out.basis = 'per acre a year × ' + inputs.acres + ' acres'; out.recurring = true; return out;
    }
    if (/per acre/.test(per)) {
      if (!inputs.acres) { out.reason = 'Needs the acres'; return out; }
      out.amount = v * inputs.acres; out.basis = 'per acre × ' + inputs.acres + ' acres'; return out;
    }
    if (/per sq\.? ?m/.test(per)) {
      if (!inputs.acres) { out.reason = 'Needs the acres'; return out; }
      out.amount = v * inputs.acres * ACRE_SQM; out.basis = 'per sq m × ' + inputs.acres + ' acres'; return out;
    }
    if (/per decimal/.test(per)) {
      if (!inputs.acres) { out.reason = 'Needs the acres'; return out; }
      out.amount = v * inputs.acres * 100; out.basis = 'per decimal × ' + inputs.acres * 100 + ' decimals'; return out;
    }
    if (/per km/.test(per)) {
      if (!inputs.lineKm) { out.reason = 'Needs the line length'; return out; }
      out.amount = v * inputs.lineKm; out.basis = 'per km × ' + inputs.lineKm + ' km'; return out;
    }
    if (/per month/.test(per)) { out.amount = v * 12; out.basis = 'per month × 12'; out.recurring = true; return out; }
    if (/per (application|approval|project|bay|meter set|captive user|registered customer|transaction|page)|flat|any mw/.test(per) || !per) {
      out.amount = v; out.basis = fee.per || 'flat'; return out;
    }
    out.reason = 'Priced ' + fee.per;
    return out;
  }

  // Lines that only apply to one sale model, from their wording.
  function appliesTo(fee, sale) {
    var t = (String(fee.item || '') + ' ' + String(fee.per || '')).toLowerCase();
    var captive = sale === 'captive' || sale === 'group_captive';
    // Captive and group captive users don't pay cross-subsidy or
    // additional surcharge (Electricity Act 2003, s.42(2) and (4)).
    if (captive && /cross-subsidy surcharge|additional surcharge/.test(String(fee.cat || '').toLowerCase())) return false;
    if (/\(if |, if |\bif (you|buying|used|any)\b/.test(t)) return false; // conditional lines start off
    if (/third.party/.test(t) && captive && !/captive/.test(t.replace(/third.party/g, ''))) return false;
    if (/\b(group )?captive\b/.test(t) && sale === 'third_party' && !/third.party/.test(t)) return false;
    if (/\bstoa\b|short.term/.test(t)) return false; // long-term open access by default
    if (/\bmtoa\b|medium.term/.test(t) && !/long/.test(t)) return false;
    if (/\b11 kv\b/.test(t) && !/33 kv/.test(t)) return false; // 33 kV and above by default
    return true;
  }

  function kindOf(item) {
    return String(item || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ')
      .trim().split(/\s+/).slice(0, 2).join(' ');
  }

  // steps: roadmap steps from L2G_PORTAL.roadmap(D).steps
  function estimate(steps, inputs) {
    var lines = [], seen = {}, kinds = {};
    steps.forEach(function (s) {
      (s.fees || []).forEach(function (f, i) {
        // The same charge is often repeated on several steps.
        var sig = [f.item, f.amt, f.per].join('|').toLowerCase();
        if (seen[sig]) return;
        seen[sig] = 1;
        var p = price(f, inputs);
        var on = appliesTo(f, inputs.sale);
        // Lines of the same kind in a category are usually alternatives
        // (a size band, a voltage, sale or lease, one network or
        // another), so only the first of each kind starts selected.
        // "Stamp duty, sale" and "Registration fee, sale" are different
        // kinds; "Bay extension, 110 kV" and "Bay extension, 230 kV" are
        // the same kind.
        if (on) {
          var k = String(f.cat || '') + '|' + (/grid works/i.test(f.cat || '') ? kindOf(f.per) : kindOf(f.item));
          if (kinds[k]) on = false; else kinds[k] = 1;
        }
        lines.push({ key: s.id + '#' + i, step: s, fee: f, p: p, on: on });
      });
    });
    return lines;
  }

  function totals(lines) {
    var t = { oneTime: 0, deposits: 0, yearly: 0, losses: [], unpriced: 0, priced: 0 };
    lines.forEach(function (l) {
      if (!l.on) return;
      if (l.p.loss != null) { t.losses.push(l); return; }
      if (l.p.amount == null) { t.unpriced++; return; }
      t.priced++;
      if (l.p.refundable) t.deposits += l.p.amount;
      else if (l.p.recurring) t.yearly += l.p.amount;
      else t.oneTime += l.p.amount;
    });
    return t;
  }

  function inr(v) {
    if (v == null || isNaN(v)) return '';
    var a = Math.abs(v);
    if (a >= 1e7) return '₹' + (v / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' crore';
    if (a >= 1e5) return '₹' + (v / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' lakh';
    return '₹' + Math.round(v).toLocaleString('en-IN');
  }

  root.L2G_PRICING = { parseAmount: parseAmount, band: band, price: price, appliesTo: appliesTo, estimate: estimate, totals: totals, inr: inr };
})(typeof window !== 'undefined' ? window : globalThis);
