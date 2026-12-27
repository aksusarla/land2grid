// Smart meter and load survey files: rows in, an average day out.
//
// The file only sets the SHAPE of the load. The bill sets the amount, so the
// unit (kW or kWh) and the meter's multiplying factor do not matter here.
//
// 1. Find the readings: one per row, or one day per row with a column per block.
// 2. Turn a running meter reading into use per block.
// 3. Drop days with gaps, then find the weekly off from the data.
// 4. Average each month into a working day and an off day, 24 hours each.
(function (root) {
  var DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], DAY = 1440, NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function fail(code) { var e = new Error(code); e.code = code; throw e; }
  function numOf(v) { if (typeof v === 'number') return isFinite(v) ? v : null; var s = String(v == null ? '' : v).replace(/,/g, '').trim(); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? +s : null; }

  function rowsOf(text) {
    text = text.replace(/^\uFEFF/, '');
    var head = text.slice(0, 4000), sep = [',', ';', '\t', '|'].map(function (s) { return [s, head.split(s).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var out = [], row = [], c = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(c.trim()); c = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(c.trim()); c = ''; out.push(row); row = []; }
      else c += ch;
    }
    if (c || row.length) { row.push(c.trim()); out.push(row); }
    return out.filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }

  // Minutes after midnight, from 13:15, 1:15 PM, 00:00-00:15 or an Excel day fraction.
  function timeOf(v) {
    if (typeof v === 'number') return v >= 0 && v < 1 ? Math.round(v * DAY) : null;
    var m = /^(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?(?:\s*(?:-|to|–)\s*\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:am|pm)?)?(?:\s*(?:hrs?|hours))?$/i.exec(String(v || '').trim());
    if (!m || +m[1] > 24 || +m[2] > 59) return null;
    var h = +m[1]; if (m[3]) h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0);
    return h * 60 + +m[2];
  }
  // [day number, minutes or null]. us = month first.
  function dateOf(v, us) {
    var n = numOf(v), y, mo, d, m, rest;
    if (n != null) return n > 36000 && n < 60000 ? [Math.floor(n + 1e-6) - 25569, n % 1 > 1e-6 && n % 1 < 1 - 1e-6 ? Math.round(n % 1 * DAY) : null] : null;
    var s = String(v || '').trim();
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(.*)$/.exec(s))) { y = +m[1]; mo = m[2] - 1; d = +m[3]; rest = m[4]; }
    else if ((m = /^(\d{1,2})[-\/. ]([a-z]{3})[a-z]*[-\/. ,]+(\d{4}|\d{2})(?!\d)(.*)$/i.exec(s))) { d = +m[1]; mo = MON[m[2].toLowerCase()]; y = +m[3]; rest = m[4]; }
    else if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)(.*)$/.exec(s))) { d = +m[us ? 2 : 1]; mo = m[us ? 1 : 2] - 1; y = +m[3]; rest = m[4]; }
    else return null;
    if (y < 100) y += 2000;
    if (mo == null || mo < 0 || mo > 11 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
    rest = rest.replace(/^[T,\s]+/, '').replace(/(Z|[+-]\d\d:?\d\d)$/, '').trim();
    var t = rest ? timeOf(rest) : null; if (rest && t == null) return null;
    return [Math.round(Date.UTC(y, mo, d) / 864e5), t];
  }
  // Day first unless the file proves otherwise.
  function monthFirst(vals) {
    var a = 0, b = 0; vals.forEach(function (v) { var m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/.exec(String(v)); if (m) { if (+m[1] > 12) a++; if (+m[2] > 12) b++; } });
    return b > 0 && a === 0;
  }
  function score(h) {
    h = String(h || '').toLowerCase(); var s = 0;
    if (/kwh|units|consumption|energy/.test(h)) s = 6; else if (/kw(?!h|a)|active|load|demand|power/.test(h)) s = 5; else if (/kvah/.test(h)) s = 4; else if (/kva(?!r)/.test(h)) s = 3;
    if (/export|reactive|kvar|lead|lag|factor|\bpf\b|volt|current|\bamp|freq|\bmf\b|s\.? ?no|serial|block|slot|meter ?(no|id|number)/.test(h)) s = -1;
    if (/import/.test(h) && s > 0) s += 1;
    return s;
  }

  // One day per row, one column per time block.
  function wide(rows) {
    for (var r = 0; r < Math.min(rows.length, 40); r++) {
      var cols = [], seq = [];
      rows[r].forEach(function (v, i) { var t = timeOf(v); if (t != null && (typeof v !== 'number' || v > 0 || cols.length === 0)) cols.push([i, t]); });
      rows[r].forEach(function (v, i) { var m = /^(?:h|hr|hour|block|b|slot)?[\s_-]*(\d{1,2})$/i.exec(String(v).trim()); if (m && +m[1] === seq.length + 1) seq.push(i); });
      if (cols.length < 23 && [24, 48, 96].indexOf(seq.length) >= 0) cols = seq.map(function (i, k) { return [i, k * DAY / seq.length]; });
      if (cols.length < 23) continue;
      var step = cols[1][1] - cols[0][1]; if (!(step > 0) || step > 60) continue;
      var shift = cols[0][1] === step ? step : 0, first = cols[0][0], body = rows.slice(r + 1), us = monthFirst([].concat.apply([], body.map(function (x) { return x.slice(0, first); }))), seen = {}, pts = [];
      body.forEach(function (x) {
        var d = null, lab = ''; x.slice(0, first).forEach(function (v) { var q = d ? null : dateOf(v, us); if (q) d = q; else lab += ' ' + v; });
        if (!d) return; var s = score(lab); if (seen[d[0]] && seen[d[0]].s >= s) return; if (s < 0) return;
        seen[d[0]] = { s: s, p: cols.map(function (c) { var t = c[1] - shift; return [d[0] * DAY + (t < 0 ? t + DAY : t), numOf(x[c[0]])]; }) };
      });
      Object.keys(seen).forEach(function (k) { pts = pts.concat(seen[k].p); });
      if (pts.length) return { pts: pts, step: step, col: 'one row a day', aligned: true };
    }
    return null;
  }

  // One reading per row.
  function long(rows) {
    var n = 0; rows.forEach(function (r) { n = Math.max(n, r.length); });
    var body = rows.slice(0, 400), us = monthFirst([].concat.apply([], rows)), dc = -1, best = 0, c, i;
    for (c = 0; c < n; c++) { var k = body.filter(function (r) { return dateOf(r[c], us); }).length; if (k > best) { best = k; dc = c; } }
    if (dc < 0 || best < Math.min(20, body.length * 0.5)) return null;
    var start = 0; while (start < rows.length && !dateOf(rows[start][dc], us)) start++;
    var data = rows.slice(start).filter(function (r) { return dateOf(r[dc], us); }), some = data.slice(0, 400), tc = -1;
    if (some.filter(function (r) { return dateOf(r[dc], us)[1] != null; }).length < some.length * 0.5) {
      for (c = 0, best = 0; c < n; c++) if (c !== dc) { k = some.filter(function (r) { return timeOf(r[c]) != null; }).length; if (k > best && k > some.length * 0.8) { best = k; tc = c; } }
      if (tc < 0) fail('daily');
    }
    var pick = null;
    for (c = 0; c < n; c++) {
      if (c === dc || c === tc) continue;
      var vals = some.map(function (r) { return numOf(r[c]); }).filter(function (v) { return v != null; });
      if (vals.length < some.length * 0.6 || Math.max.apply(null, vals) === Math.min.apply(null, vals)) continue;
      var head = rows.slice(Math.max(0, start - 3), start).map(function (r) { return numOf(r[c]) == null && r[c] ? r[c] : ''; }).join(' ').trim(), s = score(head);
      if (s >= 0 && (!pick || s > pick.s)) pick = { c: c, s: s, head: head };
    }
    if (!pick) fail('no_values');
    return { pts: data.map(function (r) { var d = dateOf(r[dc], us), t = tc >= 0 ? timeOf(r[tc]) : (d[1] || 0); return [d[0] * DAY + (t || 0), numOf(r[pick.c])]; }), col: pick.head || 'column ' + (pick.c + 1), aligned: false };
  }

  function parse(rows) {
    var got = wide(rows) || long(rows); if (!got) fail('no_dates');
    var p = got.pts.filter(function (x) { return x[1] != null; }).sort(function (a, b) { return a[0] - b[0]; });
    p = p.filter(function (x, i) { return !i || x[0] !== p[i - 1][0]; });
    if (p.length < 24) fail('short');
    var cnt = {}, step = 0, i; for (i = 1; i < p.length; i++) { var g = p[i][0] - p[i - 1][0]; cnt[g] = (cnt[g] || 0) + 1; if (!step || cnt[g] > cnt[step]) step = g; }
    if (step > 60) fail('daily'); if (step < 1) fail('no_dates');
    // A running meter reading never falls; a real load does within a day.
    var down = 0; for (i = 1; i < p.length; i++) if (p[i][1] < p[i - 1][1]) down++;
    var running = down <= p.length / 1000 && p[p.length - 1][1] > p[0][1] && p.length > 48;
    if (running) {
      var q = []; for (i = 1; i < p.length; i++) if (p[i][0] - p[i - 1][0] === step && p[i][1] >= p[i - 1][1]) q.push([p[i - 1][0], p[i][1] - p[i - 1][1]]); p = q;
    } else if (!got.aligned && p[0][0] % DAY === step % DAY && p[p.length - 1][0] % DAY === 0) p = p.map(function (x) { return [x[0] - step, x[1]]; }); // stamped at the end of each block

    var days = {}; p.forEach(function (x) { var d = Math.floor(x[0] / DAY), h = Math.floor((x[0] - d * DAY) / 60), o = days[d] || (days[d] = { n: 0, s: new Array(24).fill(0), c: new Array(24).fill(0) }); o.n++; o.s[h] += Math.max(0, x[1]); o.c[h]++; });
    var full = [], all = Object.keys(days).map(Number).sort(function (a, b) { return a - b; });
    all.forEach(function (d) { var o = days[d]; if (o.n < 0.9 * DAY / step || o.c.some(function (c) { return !c; })) return; var v = o.s.map(function (s, h) { return s / o.c[h]; }), t = v.reduce(function (a, b) { return a + b; }, 0); full.push({ d: d, v: v, t: t }); });
    var mid = full.map(function (x) { return x.t; }).sort(function (a, b) { return a - b; })[Math.floor(full.length / 2)] || 0;
    full = full.filter(function (x) { return x.t > mid * 0.02; }); // an empty day is a dead meter, not a holiday
    if (full.length < 3) fail('short');

    // Weekly off: a weekday that runs below 75% of the usual weekday.
    var by = [[], [], [], [], [], [], []]; full.forEach(function (x) { by[(x.d + 4) % 7].push(x.t); });
    var mean = by.map(function (a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }), known = mean.filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; }), usual = known[Math.floor(known.length / 2)];
    var off = []; mean.forEach(function (v, i) { if (v != null && v < 0.75 * usual) off.push(i); }); if (off.length > 3) off = [];

    function avg(list) { if (!list.length) return null; var s = new Array(24).fill(0); list.forEach(function (x) { x.v.forEach(function (v, h) { s[h] += v / list.length; }); }); return s; }
    var isOff = function (x) { return off.indexOf((x.d + 4) % 7) >= 0; }, allW = avg(full.filter(function (x) { return !isOff(x); })), allO = avg(full.filter(isOff)) || allW, months = [], level = [], wd = 7 - off.length, scale = 1 / Math.max.apply(null, allW), tidy = function (a) { return a.map(function (v) { return +(v * scale).toFixed(4); }); };
    for (var m = 0; m < 12; m++) {
      var ds = full.filter(function (x) { return new Date(x.d * 864e5).getUTCMonth() === m; }), w = ds.filter(function (x) { return !isOff(x); });
      if (w.length < 3) { months.push(null); level.push(null); continue; }
      var a = avg(w), b = avg(ds.filter(isOff)); if (!b) { var r = a.reduce(function (s, v) { return s + v; }, 0) / allW.reduce(function (s, v) { return s + v; }, 0); b = allO.map(function (v) { return v * r; }); }
      months.push([tidy(a), tidy(b)]);
      var sa = a.reduce(function (s, v) { return s + v; }, 0), sb = b.reduce(function (s, v) { return s + v; }, 0);
      level.push(ds.length >= 20 ? +(DAYS[m] * scale * (sa * wd + sb * (7 - wd)) / 7).toFixed(2) : null);
    }
    return { from: full[0].d, to: full[full.length - 1].d, days: full.length, dropped: all.length - full.length, step: step, col: String(got.col).slice(0, 60), running: running, off: off.map(function (i) { return NAMES[i]; }), workDays: wd, all: [tidy(allW), tidy(allO)], months: months, level: level };
  }

  // ---------- Excel (.xlsx) ----------
  // An .xlsx is a zip of XML. The browser can unzip it without a library.
  async function unzip(buf, want) {
    var v = new DataView(buf), u = new Uint8Array(buf), e = buf.byteLength - 22, out = {}, total = 0; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) fail('not_excel');
    var n = v.getUint16(e + 10, true), at = v.getUint32(e + 16, true);
    for (var i = 0; i < n; i++) {
      var how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), big = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), xl = v.getUint16(at + 30, true), cl = v.getUint16(at + 32, true), lo = v.getUint32(at + 42, true), name = new TextDecoder().decode(u.subarray(at + 46, at + 46 + nl));
      at += 46 + nl + xl + cl; if (!want.test(name)) continue;
      if ((total += big) > 150e6) fail('big');
      var s = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = u.subarray(s, s + size);
      out[name] = how === 0 ? new TextDecoder().decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return out;
  }
  async function sheets(buf) {
    var f = await unzip(buf, /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/), dom = function (x) { return new DOMParser().parseFromString(x, 'application/xml'); };
    var txt = function (el) { return Array.from(el.getElementsByTagName('t')).map(function (t) { return t.textContent; }).join(''); };
    var str = f['xl/sharedStrings.xml'] ? Array.from(dom(f['xl/sharedStrings.xml']).getElementsByTagName('si')).map(txt) : [];
    return Object.keys(f).filter(function (k) { return /sheet\d+/.test(k); }).sort(function (a, b) { return /\d+/.exec(a)[0] - /\d+/.exec(b)[0]; }).map(function (k) {
      return Array.from(dom(f[k]).getElementsByTagName('row')).map(function (r) {
        var out = []; Array.from(r.getElementsByTagName('c')).forEach(function (c) {
          var ref = /^[A-Z]+/.exec(c.getAttribute('r') || ''), i = out.length, t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
          if (ref) { i = 0; for (var q = 0; q < ref[0].length; q++) i = i * 26 + ref[0].charCodeAt(q) - 64; i--; } if (i > 400) return;
          while (out.length < i) out.push('');
          out[i] = t === 's' ? str[+(v && v.textContent)] || '' : t === 'inlineStr' ? txt(c) : !v ? '' : t === 'str' ? v.textContent : +v.textContent;
        }); return out;
      }).filter(function (r) { return r.length; });
    });
  }
  async function readFile(file) {
    if (file.size > 40e6) fail('big');
    var buf = await file.arrayBuffer(), h = new Uint8Array(buf.slice(0, 4));
    if (h[0] === 0xD0 && h[1] === 0xCF) fail('old_excel');
    if (h[0] !== 0x50 || h[1] !== 0x4B) return parse(rowsOf(new TextDecoder(h[0] === 0xFF && h[1] === 0xFE ? 'utf-16le' : 'utf-8').decode(buf)));
    var list = await sheets(buf), err = null;
    for (var i = 0; i < list.length; i++) try { return parse(list[i]); } catch (e) { err = err && err.code !== 'no_dates' ? err : e; }
    throw err || new Error('empty');
  }
  root.L2G_METER = { rowsOf: rowsOf, parse: parse, readFile: readFile };
})(typeof window !== 'undefined' ? window : globalThis);
