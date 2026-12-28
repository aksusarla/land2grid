// A developer's application: the form, the files we ask for, and the checks
// that compare one with the other. Used on the developer's screen and again
// by the land2grid reviewer, who reads the stored files afresh.
const Plan = (() => {
  // Points for module type are a starting proposal for an engineer to confirm.
  const TYPES = { topcon: [20, 'TOPCon'], hjt: [20, 'HJT'], perc: [14, 'Mono PERC'], thin: [12, 'Thin film'], poly: [6, 'Polycrystalline'] };
  const LAND = { reg: 'Land registered', lease: 'Land leased', none: 'No land yet' };
  const GRID = { yes: 'Grid approved', app: 'Grid applied for', none: 'No grid application' };
  const YESNO = { yes: 'Yes', no: 'No' };
  const DOCS = [
    ['rep', 'PVSyst report', 'PDF', '.pdf'],
    ['land', 'Land boundary', 'KML or KMZ', '.kml,.kmz'],
    ['lay', 'Plant layout', 'PDF, DWG or image', '.pdf,.dwg,.dxf,.png,.jpg,.jpeg'],
    ['title', 'Land papers', 'PDF', '.pdf'],
    ['gridp', 'Grid application or approval', 'PDF', '.pdf']
  ];
  const FIELDS = [
    ['type', 'Module type', Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v[1]]))],
    ['module', 'Module model'], ['count', 'Number of modules', 'n'],
    ['inverter', 'Inverter model'], ['inverters', 'Number of inverters', 'n'],
    ['almm', 'On the ALMM list?', YESNO], ['land', 'Land status', LAND],
    ['pct', 'Share of land in hand, %', 'n'], ['grid', 'Grid status', GRID]
  ];

  const fmt = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 });
  const size = kwp => kwp >= 1000 ? fmt(kwp / 1000) + ' MWp' : fmt(kwp) + ' kWp';
  const energy = kwh => kwh >= 1e5 ? fmt(kwh / 1000) + ' MWh' : fmt(kwh) + ' kWh';
  const plain = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const same = (a, b) => { a = plain(a); b = plain(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
  const blank = () => ({ files: {}, rep: null, land: null, lay: null, note: '', f: Object.fromEntries(FIELDS.map(x => [x[0], ''])) });

  // Each check is [state, text]: true matches, false doesn't, null waits.
  // units is the buyer's monthly need in lakh.
  function checks(x, units) {
    const { rep: p, land: l, lay, f } = x, out = [];
    const add = (ready, ok, yes, no, wait) => out.push(ready ? [!!ok, ok ? yes : no] : [null, wait]);
    const plant = p && p.kwp ? size(p.kwp) : '';

    const far = p && l && p.lat != null && p.lon != null ? Read.km(p.lat, p.lon, l.lat, l.lon) : null;
    const farText = far != null ? `PVSyst site is ${fmt(far)} km from the land` : '';
    add(far != null, far <= 10, farText, farText, 'PVSyst location matches the land');

    // 2.9 acres a MWp is a published US median for fixed-tilt plants, used as
    // a rough lower guide. An engineer should set an Indian figure.
    const per = plant && l && l.acres ? l.acres / (p.kwp / 1000) : null;
    add(per != null, per >= 2.9, `${l && l.acres ? fmt(l.acres) : ''} acres fits ${plant}`, `${l && l.acres ? fmt(l.acres) : ''} acres looks tight for ${plant}`, 'Land is big enough for the plant');

    const sum = p && p.wp && +f.count ? p.wp * f.count / 1000 : null;
    add(sum != null && plant, sum && Math.abs(sum / p.kwp - 1) <= .02, 'Module count adds up to the plant size', `${fmt(f.count)} modules make ${sum ? size(sum) : ''}, PVSyst says ${plant}`, 'Module count adds up to the plant size');

    add(p && p.module && f.module, p && same(f.module, p.module), 'Module matches PVSyst', `PVSyst uses ${p ? p.module : ''}`, 'Module matches PVSyst');
    add(p && p.inverter && f.inverter, p && same(f.inverter, p.inverter) && (p.inverters == null || +f.inverters === p.inverters),
      'Inverters match PVSyst', `PVSyst uses ${p ? (p.inverters != null ? fmt(p.inverters) + ' × ' : '') + p.inverter : ''}`, 'Inverters match PVSyst');

    add(plant && lay && lay.kwp, lay && p && Math.abs(lay.kwp / p.kwp - 1) <= .02, 'Layout and PVSyst show the same size',
      `Layout shows ${lay && lay.kwp ? size(lay.kwp) : ''}, PVSyst says ${plant}`, lay ? 'We couldn\'t read a size from the layout. Our team will check it' : 'Layout and PVSyst show the same size');

    const cover = p && p.energy ? p.energy / (Number(units) * 12e5) : null, share = cover ? Math.round(cover * 100) : '';
    add(cover != null, cover >= 1, `Makes ${share}% of the power the buyer needs`, `Makes only ${share}% of the power the buyer needs`, 'Makes enough power for the buyer');
    return out;
  }

  const done = x => Math.round((DOCS.filter(d => x.files[d[0]]).length + FIELDS.filter(f => String(x.f[f[0]]).trim()).length) / (DOCS.length + FIELDS.length) * 100);

  // Suggested technical score: files agree 40, module type 20, ALMM 20,
  // enough power for the buyer 20. The reviewer can change it.
  function suggest(x, units) {
    const c = checks(x, units);
    return Math.round(c.filter(k => k[0]).length / c.length * 40 + (TYPES[x.f.type] || [0])[0] + (x.f.almm === 'yes' ? 20 : 0) + (c[c.length - 1][0] ? 20 : 0));
  }

  const WHY = {
    scan: 'This PDF is a scan, so there is no text to read. Export it from PVSyst again, or fill in the details yourself.',
    other: 'This doesn\'t look like a PVSyst report. Check the file.',
    load: 'We couldn\'t open the reader. Check your connection and try again.'
  };

  // Reads one file into x. Returns what to tell the person; throws an Error
  // whose message can be shown as it is.
  async function read(x, kind, name, buf) {
    try {
      if (kind === 'rep') {
        const p = await Read.readReport(buf), f = x.f;
        x.rep = p;
        f.module = p.module || f.module; f.inverter = p.inverter || f.inverter;
        f.count = String(p.count ?? f.count); f.inverters = String(p.inverters ?? f.inverters);
        f.type = /topcon/i.test(p.module) ? 'topcon' : /hjt|heterojunction/i.test(p.module) ? 'hjt' : /perc/i.test(p.module) ? 'perc' : f.type;
        const got = [p.kwp && size(p.kwp), p.count && fmt(p.count) + ' modules', p.inverters && fmt(p.inverters) + ' inverters'].filter(Boolean);
        return 'Read your PVSyst report: ' + (got.join(', ') || 'only part of it') + '. We filled in what we could.';
      }
      if (kind === 'land') {
        x.land = await Read.readLand(buf);
        return x.land.acres ? `Read your boundary: ${fmt(x.land.acres)} acres.` : 'We found a location but no boundary. Draw the edge of the land as a polygon.';
      }
      if (kind === 'lay') x.lay = await Read.readLayout(buf, name).catch(() => ({ kwp: null }));
      return 'Added.';
    } catch (e) {
      throw Error(WHY[e.message] || (kind === 'land' ? 'We couldn\'t find a boundary in this file. Save it from Google Earth as KML or KMZ.' : 'We couldn\'t read this file. Try another copy.'));
    }
  }

  return { TYPES, LAND, GRID, DOCS, FIELDS, fmt, size, energy, blank, checks, done, suggest, read };
})();
