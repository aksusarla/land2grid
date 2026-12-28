// Reads a developer's files in the browser: once when they apply, and again
// on the land2grid reviewer's own screen, straight from the stored files.
// readReport: PVSyst PDF. readLand: KML or KMZ. readLayout: layout PDF.
const Read = (() => {
  const load = {}, script = src => load[src] || (load[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete load[src]; no(Error('load')) }; document.head.append(s) }));
  const pdfLib = () => script('/auction/vendor/pdf.min.js').then(() => script('/auction/vendor/pdf.worker.min.js')).then(() => window.pdfjsLib);
  const number = t => { const m = /-?\d[\d,' ]*(\.\d+)?/.exec(t || ''); return m ? Number(m[0].replace(/[,' ]/g, '')) : NaN };
  // Returns lines of cells: text pieces on one row, split where the gap is wide.
  async function pdfLines(buf, pages) {
    const doc = await (await pdfLib()).getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise, out = [];
    for (let n = 1; n <= Math.min(doc.numPages, pages); n++) {
      const rows = {}, items = (await (await doc.getPage(n)).getTextContent()).items;
      for (const i of items) if (i.str.trim()) { const y = Math.round(i.transform[5] / 3); (rows[y] = rows[y] || []).push(i) }
      for (const y of Object.keys(rows).map(Number).sort((a, b) => b - a)) {
        const cells = []; let end = 0;
        for (const i of rows[y].sort((a, b) => a.transform[4] - b.transform[4])) {
          const x = i.transform[4], last = cells[cells.length - 1];
          if (last && x - end <= 12) last.t += (x - end > 1 ? ' ' : '') + i.str; else cells.push({ t: i.str, x });
          end = x + i.width;
        }
        out.push(cells.map(c => ({ t: c.t.trim(), x: c.x })));
      }
    }
    return out;
  }
  // Value for a label: the rest of the same cell, or the next cell on the row.
  const value = (lines, label, from = -1, to = 1e9) => {
    for (const row of lines) for (let i = 0; i < row.length; i++) {
      const c = row[i];
      if (c.x < from || c.x >= to || !c.t.toLowerCase().startsWith(label.toLowerCase())) continue;
      const rest = c.t.slice(label.length).replace(/^[\s:]+/, '');
      if (rest) return rest;
      if (row[i + 1] && row[i + 1].x < to) return row[i + 1].t;
    }
    return '';
  };
  const watts = t => { const n = number(t); return n * (/MW/.test(t) ? 1e6 : /GW/.test(t) ? 1e9 : /kW/.test(t) ? 1e3 : 1) };
  const kwh = t => { const n = number(t); return n * (/GWh/.test(t) ? 1e6 : /MWh/.test(t) ? 1e3 : 1) };
  const degree = t => { const m = /(-?[\d.]+)\s*°?\s*([NSEW])?/.exec(t || ''); if (!m) return NaN; const n = Math.abs(+m[1]); return m[2] ? (/[SW]/.test(m[2]) ? -n : n) : +m[1] };

  async function readReport(buf) {
    const lines = await pdfLines(buf, 6), all = lines.map(l => l.map(c => c.t).join(' ')).join('\n');
    if (all.length < 40) throw Error('scan');
    if (!/pvsyst/i.test(all)) throw Error('other');
    const at = lines.findIndex(l => l.some(c => /^PV module$/i.test(c.t)) && l.some(c => /^Inverter/i.test(c.t)));
    const inv = at < 0 ? 1e9 : lines[at].find(c => /^Inverter/i.test(c.t)).x - 4, part = at < 0 ? [] : lines.slice(at, at + 14);
    const sum = lines.findIndex(l => l.some(c => /^System information/i.test(c.t))), info = sum < 0 ? [] : lines.slice(sum, sum + 6);
    const infoInv = (info.flat().find(c => /^Inverters?$/i.test(c.t)) || { x: 1e9 }).x - 4;
    const maker = [value(part, 'Manufacturer', -1, inv), value(part, 'Manufacturer', inv)];
    const model = [value(part, 'Model', -1, inv), value(part, 'Model', inv)];
    const name = i => (/^generic$/i.test(maker[i]) || model[i].toLowerCase().startsWith(maker[i].toLowerCase()) ? '' : maker[i] + ' ') + model[i];
    const r = {
      version: (/PVsyst\s*V([\d.]+)/i.exec(all) || [])[1] || '',
      lat: degree(value(lines, 'Latitude')), lon: degree(value(lines, 'Longitude')),
      kwp: watts(value(info, 'Pnom total', -1, infoInv) || value(lines, 'System power') || value(part, 'Nominal (STC)', -1, inv)) / 1e3,
      module: name(0).trim(), wp: watts(value(part, 'Unit Nom. Power', -1, inv)),
      count: number(value(info, 'Nb. of modules', -1, infoInv) || value(part, 'Number of PV modules', -1, inv)),
      inverter: name(1).trim(), inverters: number(value(info, 'Nb. of units', infoInv) || value(part, 'Number of inverters', inv)),
      kwac: watts(value(info, 'Pnom total', infoInv) || value(part, 'Total power', inv)) / 1e3,
      energy: kwh(value(lines, 'Produced Energy')), pr: number(value(lines, 'Perf. Ratio PR') || (/Perf(?:\.|ormance) Ratio PR\s*([\d.]+)/i.exec(all) || [])[1])
    };
    if (!(r.kwp > 0) && !r.module) throw Error('empty');
    for (const k in r) if (typeof r[k] === 'number' && !Number.isFinite(r[k])) r[k] = null;
    return r;
  }

  async function readLand(buf) {
    const b = new Uint8Array(buf); let text;
    if (b[0] === 0x50 && b[1] === 0x4b) {
      await script('/auction/vendor/jszip.min.js');
      const zip = await window.JSZip.loadAsync(buf), f = Object.values(zip.files).find(x => /\.kml$/i.test(x.name));
      if (!f) throw Error('empty');
      text = await f.async('string');
    } else text = new TextDecoder().decode(b);
    const xml = new DOMParser().parseFromString(text, 'text/xml'), tags = (n, t) => [...n.getElementsByTagNameNS('*', t)];
    if (tags(xml, 'parsererror').length || !tags(xml, 'coordinates').length) throw Error('empty');
    const points = n => n.textContent.trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    let rings = tags(xml, 'Polygon').map(p => ({ out: points(tags(tags(p, 'outerBoundaryIs')[0] || p, 'coordinates')[0]), holes: tags(p, 'innerBoundaryIs').map(h => points(tags(h, 'coordinates')[0])) }));
    // Some people draw the boundary as a closed line instead of a polygon.
    if (!rings.length) rings = tags(xml, 'LineString').map(l => points(tags(l, 'coordinates')[0])).filter(p => p.length > 3 && km(p[0][1], p[0][0], p[p.length - 1][1], p[p.length - 1][0]) < .05).map(out => ({ out, holes: [] }));
    rings = rings.filter(r => r.out.length > 2);
    const pts = rings.length ? rings.flatMap(r => r.out) : tags(xml, 'coordinates').flatMap(points);
    if (!pts.length) throw Error('empty');
    const mid = k => (Math.min(...pts.map(p => p[k])) + Math.max(...pts.map(p => p[k]))) / 2, lat = mid(1), lon = mid(0);
    const area = p => { let a = 0; const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110574; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += (p[i][0] - lon) * kx * (q[1] - lat) * ky - (q[0] - lon) * kx * (p[i][1] - lat) * ky } return Math.abs(a / 2) };
    const m2 = rings.reduce((t, r) => t + area(r.out) - r.holes.reduce((h, x) => h + area(x), 0), 0);
    return { lat, lon, acres: m2 ? m2 / 4046.86 : null, shape: rings.map(r => thin(r.out)), parts: rings.length };
  }
  const thin = p => { const s = Math.ceil(p.length / 200); return p.filter((_, i) => i % s === 0) };
  const km = (a, b, c, d) => { const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) };

  async function readLayout(buf, name) {
    if (!/\.pdf$/i.test(name)) return { kwp: null };
    const all = (await pdfLines(buf, 3)).map(l => l.map(c => c.t).join(' ')).join('\n'), m = /([\d.,]+)\s*(MWp|kWp)/i.exec(all);
    return { kwp: m ? number(m[1]) * (/^M/i.test(m[2]) ? 1000 : 1) : null };
  }
  return { readReport, readLand, readLayout, km };
})();
