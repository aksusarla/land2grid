// Land bank: reads the land and connectivity workbook (.xlsx) in the
// browser and turns it into rows for public.import_land_bank().
// Loaded by assets/land-bank.js only when an admin picks a file.
//
// Columns are found by their heading, so moving a column is fine but
// renaming one is reported instead of silently loading blanks.
(function () {
  var READER = {
    src: 'https://cdn.jsdelivr.net/npm/read-excel-file@9.3.32/bundle/read-excel-file.min.js',
    integrity: 'sha384-GmSnioUHKlhBBGNHvC8fLZRgn/7RkHezxajtackuxzWioX1Tz0tKG1pcSwFA6UKR'
  };

  function loadReader() {
    if (window.readXlsxFile) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = READER.src;
      s.integrity = READER.integrity;
      s.crossOrigin = 'anonymous';
      s.onload = function () { ok(); };
      s.onerror = function () { fail(new Error('The spreadsheet reader didn\'t load. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
  }

  function text(v) {
    if (v == null) return null;
    if (v instanceof Date) return isNaN(v) ? null : v.toISOString().slice(0, 10);
    v = String(v).trim();
    return v || null;
  }
  function num(v) {
    if (v == null || v === '' || v instanceof Date || typeof v === 'boolean') return null;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim() || NaN);
    return isFinite(n) ? n : null;
  }
  function link(v) { v = text(v); return v && /^https?:\/\//i.test(v) ? v : null; }

  // The rows of one sheet as objects keyed by heading. Rows whose
  // `idCol` is blank are skipped.
  function table(sheets, name, headings, idCol, headRow) {
    var found = sheets.filter(function (s) { return s.sheet === name; })[0];
    if (!found) throw new Error('This workbook has no "' + name + '" tab.');
    var head = (found.data[headRow || 0] || []).map(text);
    var missing = headings.filter(function (h) { return head.indexOf(h) === -1; });
    if (missing.length) throw new Error('The "' + name + '" tab is missing the column "' + missing[0] + '".');
    return found.data.slice((headRow || 0) + 1).map(function (r) {
      var o = {};
      headings.forEach(function (h) { o[h] = r[head.indexOf(h)]; });
      return o;
    }).filter(function (o) { return text(o[idCol]); });
  }

  function convert(sheets) {
    var rank = {};
    table(sheets, 'Shortlist', ['Rank', 'ID'], 'ID', 3).forEach(function (r) {
      if (num(r.Rank) != null) rank[text(r.ID)] = num(r.Rank);
    });
    var officer = {};
    table(sheets, 'Districts', ['District', 'Grid officer (Superintending Engineer)'], 'District', 3).forEach(function (r) {
      var p = text(r['Grid officer (Superintending Engineer)']);
      if (p && /\d{6}/.test(p)) officer[text(r.District)] = p;
    });

    var NEAR = 'Nearest mapped 132 or 220 kV station';
    var KM = 'Straight-line km to nearest mapped 132 or 220 kV station';
    var leads = table(sheets, 'Land', ['ID', 'State', 'District', 'Mandal', 'Village', 'Acres',
      'Asking price (Rs lakh per acre)', 'MW that fits', 'Fits target size?', 'Connection point to ask about',
      'How it was matched', KM, 'Spare capacity confirmed (MW)', 'Score (max 11)', 'Rank it? (Y/N)', 'Stage', 'Listed',
      'Seller', 'Latitude', 'Longitude', 'Watch out for', NEAR, 'How the location was found', 'Will lease? (Y/N)',
      'Lease rent asked (Rs per acre a year)', 'Seller phone', 'Survey numbers', 'Listing address',
      'Prohibited and assigned land check', 'Title report'], 'ID').map(function (r) {
      var id = text(r.ID);
      return {
        id: id, shortlist_rank: rank[id] || null,
        state: text(r.State), district: text(r.District), mandal: text(r.Mandal), village: text(r.Village),
        acres: num(r.Acres), price_lakh_per_acre: num(r['Asking price (Rs lakh per acre)']),
        mw_fit: num(r['MW that fits']), fits_target: text(r['Fits target size?']) === 'Yes',
        score: num(r['Score (max 11)']), ranked: text(r['Rank it? (Y/N)']) !== 'N', stage: text(r.Stage),
        listed: text(r.Listed), seller: text(r.Seller), seller_phone: text(r['Seller phone']),
        will_lease: text(r['Will lease? (Y/N)']), lease_rent: text(r['Lease rent asked (Rs per acre a year)']),
        survey_numbers: text(r['Survey numbers']), land_check: text(r['Prohibited and assigned land check']),
        title_report: text(r['Title report']), watch_out: text(r['Watch out for']), listing_url: link(r['Listing address']),
        connection_point: text(r['Connection point to ask about']), connection_match: text(r['How it was matched']),
        hv_station: text(r[NEAR]), hv_km: num(r[KM]), spare_mw: num(r['Spare capacity confirmed (MW)']),
        grid_officer_phone: officer[text(r.District)] || null,
        latitude: num(r.Latitude), longitude: num(r.Longitude),
        location_basis: text(r['How the location was found']) || 'Not located'
      };
    });
    // Score is a formula. If the file was saved by a tool that doesn't
    // calculate, every score comes through empty.
    if (leads.length && leads.every(function (l) { return l.score == null; })) {
      throw new Error('The formulas in this workbook have no saved results. Open it in Excel or Google Sheets, save it, and try again.');
    }

    var stations = table(sheets, 'High-voltage stations', ['Station', 'State', 'District', 'Highest voltage (kV)', 'Near', 'Type',
      'Latitude', 'Longitude', 'Operator on the map', 'Transformer capacity about 2013 (MVA)',
      'Solar the utility expected there in 2013 (MW)', 'Central grid margin left, solar hours / other hours (MW)',
      'Spare capacity confirmed now (MW)', 'Left out of distances (1 = yes)', 'Date confirmed'], 'Station').map(function (r, i) {
      var op = text(r['Operator on the map']);
      return {
        id: i + 1, name: text(r.Station), state: text(r.State), district: text(r.District),
        voltage_kv: num(r['Highest voltage (kV)']), near: text(r.Near), kind: text(r.Type),
        operator: op === 'Not given' ? null : op,
        mva_2013: num(r['Transformer capacity about 2013 (MVA)']),
        solar_mw_2013: num(r['Solar the utility expected there in 2013 (MW)']),
        central_margin: text(r['Central grid margin left, solar hours / other hours (MW)']),
        spare_mw: num(r['Spare capacity confirmed now (MW)']), spare_confirmed_on: text(r['Date confirmed']),
        left_out: num(r['Left out of distances (1 = yes)']) === 1,
        latitude: num(r.Latitude), longitude: num(r.Longitude)
      };
    });

    var tg = table(sheets, 'TG substations', ['List no.', 'DISCOM', 'Circle (district)', 'Section', 'Substation (33/11 kV)',
      'Transformer capacity (MVA)', 'Spare capacity confirmed (MW)', 'Date confirmed', 'Who confirmed',
      'Latitude (approximate)', 'Longitude (approximate)', 'How the location was found', 'Place it was matched to',
      NEAR, 'Straight-line km', 'Name repeats in district?', 'Notes'], 'Substation (33/11 kV)').map(function (r) {
      return {
        id: 'TG-' + text(r['List no.']), source: 'tg_list', name: text(r['Substation (33/11 kV)']), state: 'Telangana',
        district: text(r['Circle (district)']), utility: text(r.DISCOM), section: text(r.Section), fed_from: null,
        capacity_mva: num(r['Transformer capacity (MVA)']), spare_mw: num(r['Spare capacity confirmed (MW)']),
        spare_confirmed_on: text(r['Date confirmed']), spare_confirmed_by: text(r['Who confirmed']),
        hv_station: text(r[NEAR]), hv_km: num(r['Straight-line km']),
        repeats_in_district: /^yes/i.test(text(r['Name repeats in district?']) || ''), notes: text(r.Notes),
        matched_place: text(r['Place it was matched to']),
        latitude: num(r['Latitude (approximate)']), longitude: num(r['Longitude (approximate)']),
        location_basis: text(r['How the location was found']) || 'Not located'
      };
    });
    var ap = table(sheets, 'AP 33 kV points (2013)', ['District (2013 name)', '132 kV station that fed it', '33 kV point',
      'Latitude (approximate)', 'Longitude (approximate)', 'How the location was found', 'Place it was matched to',
      'Transformer capacity (MVA)', 'Spare capacity confirmed (MW)'], '33 kV point').map(function (r, i) {
      return {
        id: 'AP-' + (i + 1), source: 'ap_2013', name: text(r['33 kV point']), state: 'Andhra Pradesh',
        district: text(r['District (2013 name)']), utility: null, section: null, fed_from: text(r['132 kV station that fed it']),
        capacity_mva: num(r['Transformer capacity (MVA)']), spare_mw: num(r['Spare capacity confirmed (MW)']),
        spare_confirmed_on: null, spare_confirmed_by: null, hv_station: null, hv_km: null,
        repeats_in_district: false, notes: null, matched_place: text(r['Place it was matched to']),
        latitude: num(r['Latitude (approximate)']), longitude: num(r['Longitude (approximate)']),
        location_basis: text(r['How the location was found']) || 'Not located'
      };
    });

    return { leads: leads, stations: stations, substations: tg.concat(ap) };
  }

  window.L2G_LAND_IMPORT = {
    read: function (file) {
      return loadReader().then(function () { return window.readXlsxFile(file); }).then(convert);
    }
  };
})();
