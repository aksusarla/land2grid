// Land bank map (/workspace/land-bank/), for land2grid's own people.
//
// One map with four layers: land leads, 132 kV and larger stations,
// Telangana 33/11 kV substations, and the 2013 list of 33 kV points in
// Andhra Pradesh. The list beside it holds the shortlist and every lead.
//
// Many places are only known roughly, and the drawing says so:
//   solid  = a real point (the listing's own pin, or the open map)
//   hollow = the centre of a village with a matching name
//   dashed = the centre of the mandal, can be 10 km or more off
//
// Access is decided by the database (supabase/migrations/
// 20261226_land_bank.sql); this file only draws what comes back.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, map, layers = {}, focus, markers = {};
  var data = { leads: [], stations: [], substations: [], imported: null };
  var view = { list: 'short', lead: null };
  var f = { q: '', state: '', district: '', acres: '', price: '', place: '', kv: '' };
  var on = { leads: true, stations: true, tg: false, ap: false };

  // How well a place is known. `off` is the radius drawn around a lead.
  var BASIS = {
    'Listing map point': { k: 'exact', label: 'Listing\'s own map point', note: 'The point the seller\'s listing shows. Not checked on the ground.' },
    'Village match': { k: 'village', off: 3500, label: 'Village centre', note: 'Placed at the centre of the named village. The land is usually within a few km.' },
    'Likely village': { k: 'village', off: 3500, label: 'Likely village', note: 'Placed at a village with nearly the same name. It could be the wrong village.' },
    'Mandal centre only': { k: 'mandal', off: 10000, label: 'Mandal centre only', note: 'Placed at the centre of the mandal. The land could be 10 km or more away, so treat distances as a rough guide.' },
    'Not located': { k: 'none', label: 'Not on the map', note: 'The location isn\'t known yet.' }
  };
  function basis(b) { return BASIS[b] || { k: 'village', off: 3500, label: b, note: 'Approximate location.' }; }

  function kvGroup(kv) { return kv >= 380 ? '400' : kv >= 200 ? '220' : '132'; }
  var KV_COLOUR = { '132': '#2F6FB0', '220': '#7A3E9D', '400': '#0F2219' };
  var SUB_COLOUR = { tg: '#0E7C6B', ap: '#A0522D' };

  P.boot('landbank', root).then(function (c) {
    if (!c) return;
    ctx = c;
    view.lead = new URLSearchParams(location.search).get('lead');
    load();
  });

  // Supabase returns at most 1,000 rows a request, so read in pages.
  function all(table) {
    var rows = [];
    function page(from) {
      return ctx.client.from(table).select('*').order('id').range(from, from + 999).then(function (r) {
        if (r.error) throw r.error;
        rows = rows.concat(r.data || []);
        return (r.data || []).length === 1000 ? page(from + 1000) : rows;
      });
    }
    return page(0);
  }

  function load() {
    root.innerHTML = '<div class="surface"><p class="s-empty">Loading the land bank&hellip;</p></div>';
    return Promise.all([
      all('land_bank_leads'), all('land_bank_stations'), all('land_bank_substations'),
      ctx.client.from('land_bank_imports').select('imported_at,file_name').order('id', { ascending: false }).limit(1).maybeSingle()
    ]).then(function (r) {
      data = { leads: r[0], stations: r[1], substations: r[2], imported: r[3] && r[3].data };
      if (!data.leads.length) {
        root.innerHTML = '<div class="surface"><p class="s-empty">The land bank is empty.' +
          (ctx.admin ? ' Choose the workbook below to load it.' : ' An admin needs to load the workbook.') + '</p></div>' + importPanel();
        wireImport();
        return;
      }
      render();
    }).catch(function () {
      root.innerHTML = '<div class="surface"><p class="s-empty">The land bank didn\'t load. Reload the page to try again. ' +
        'If it keeps failing, check that <code>supabase/migrations/20261226_land_bank.sql</code> has been run.</p></div>';
    });
  }

  // ---------------- Text helpers ----------------
  function place(l) {
    var v = l.village && !/^not /i.test(l.village) ? l.village : null;
    return v || (l.mandal ? l.mandal + ' (village not given)' : l.district);
  }
  function price(l) { return l.price_lakh_per_acre == null ? 'Price not given' : 'Rs ' + P.fmtNum(l.price_lakh_per_acre, 2) + ' lakh an acre'; }
  function km(n) { return n == null ? '' : P.fmtNum(n, 1) + ' km'; }
  function listed(s) { return /^\d{4}-\d\d-\d\d$/.test(s || '') ? P.fmtDate(s) : s; }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function gmaps(x) { return 'https://www.google.com/maps?q=' + x.latitude + ',' + x.longitude; }
  function out(href, label) { return '<a class="wlink" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'; }
  function tag(l) { var b = basis(l.location_basis); return '<span class="lb-basis is-' + b.k + '">' + esc(b.label) + '</span>'; }

  // ---------------- Filters ----------------
  function has(q, parts) { return !q || parts.join(' ').toLowerCase().indexOf(q) !== -1; }
  function leadOk(l) {
    var acres = num(f.acres), max = num(f.price), b = basis(l.location_basis).k;
    return (!f.state || l.state === f.state) && (!f.district || l.district === f.district) &&
      (acres == null || (l.acres != null && l.acres >= acres)) &&
      (max == null || (l.price_lakh_per_acre != null && l.price_lakh_per_acre <= max)) &&
      (!f.place || (f.place === 'exact' ? b === 'exact' : b === 'exact' || b === 'village')) &&
      has(f.q, [l.id, l.village, l.mandal, l.district, l.hv_station, l.connection_point]);
  }
  function stationOk(s) {
    return (!f.state || s.state === f.state) && (!f.kv || kvGroup(s.voltage_kv) === f.kv) && has(f.q, [s.name, s.near, s.district, s.operator]);
  }
  function subOk(s) { return (!f.state || s.state === f.state) && has(f.q, [s.name, s.section, s.district, s.matched_place, s.fed_from]); }
  function byRank(a, b) {
    return (a.shortlist_rank || 999) - (b.shortlist_rank || 999) || (b.score || 0) - (a.score || 0) || (a.id < b.id ? -1 : 1);
  }

  // ---------------- Page ----------------
  function options(list, any) {
    return '<option value="">' + any + '</option>' + list.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
  }
  function districts() {
    var seen = {};
    data.leads.forEach(function (l) { if (!f.state || l.state === f.state) seen[l.district] = 1; });
    return Object.keys(seen).sort();
  }
  function toggle(id, label, swatch) {
    return '<label class="lb-layer"><input type="checkbox" data-layer="' + id + '"' + (on[id] ? ' checked' : '') + '>' + swatch +
      '<span>' + label + ' <small data-count="' + id + '"></small></span></label>';
  }
  function dot(c, hollow) { return '<i class="lb-dot' + (hollow ? ' is-hollow' : '') + '" style="--c:' + c + '"></i>'; }

  function render() {
    var states = {};
    data.leads.concat(data.stations).forEach(function (x) { states[x.state] = 1; });
    root.innerHTML =
      caution() +
      '<form class="surface lb-filters" id="lb-filters" role="search">' +
        '<label class="is-wide">Search <input type="search" name="q" placeholder="Place, station or lead"></label>' +
        '<label>State <select name="state">' + options(Object.keys(states).sort(), 'Both states') + '</select></label>' +
        '<label>Land in district <select name="district">' + options(districts(), 'All districts') + '</select></label>' +
        '<label>Min acres <input type="number" name="acres" min="0" step="any" inputmode="decimal"></label>' +
        '<label>Max Rs lakh / acre <input type="number" name="price" min="0" step="any" inputmode="decimal"></label>' +
        '<label>Land location <select name="place"><option value="">Any</option><option value="village">Village or better</option><option value="exact">Listing\'s map point</option></select></label>' +
        '<label>Station voltage <select name="kv"><option value="">All</option><option value="132">132 kV</option><option value="220">220 kV</option><option value="400">400 kV and above</option></select></label>' +
        '<button type="reset" class="wbtn">Clear</button>' +
      '</form>' +
      '<div class="lb-grid">' +
        '<section class="surface lb-mapbox" aria-label="Map">' +
          '<div class="lb-layers">' +
            toggle('leads', 'Land leads', '<i class="lb-dot" style="--c:#FBBF24"></i>') +
            toggle('stations', '132 kV and larger stations', dot(KV_COLOUR['132']) + dot(KV_COLOUR['220']) + dot(KV_COLOUR['400'])) +
            toggle('tg', 'Telangana 33/11 kV', dot(SUB_COLOUR.tg, true)) +
            toggle('ap', 'Andhra Pradesh 33 kV, 2013 list', dot(SUB_COLOUR.ap, true)) +
          '</div>' +
          '<div id="lb-map"></div>' +
          '<div class="lb-legend">' +
            '<span><i class="lb-mark is-exact"></i>Point from the listing</span>' +
            '<span><i class="lb-mark is-village"></i>Village centre, a few km off</span>' +
            '<span><i class="lb-mark is-mandal"></i>Mandal centre, can be 10 km or more off</span>' +
            '<span>' + dot(KV_COLOUR['132']) + '132 kV</span><span>' + dot(KV_COLOUR['220']) + '220 kV</span><span>' + dot(KV_COLOUR['400']) + '400 kV and above</span>' +
            '<span><i class="lb-dot is-faded" style="--c:' + KV_COLOUR['220'] + '"></i>Faded: not used for distances</span>' +
          '</div>' +
        '</section>' +
        '<section class="surface lb-side" id="lb-side" aria-label="Land leads"></section>' +
      '</div>' +
      '<p class="lb-foot">Station locations are from OpenStreetMap contributors, via Overture Maps. Some stations are missing there and many have no name. ' +
        'Distances are straight lines, not cable routes.' +
        (data.imported ? ' Land bank last updated ' + esc(P.fmtDate(data.imported.imported_at)) + '.' : '') + '</p>' + importPanel();

    var form = document.getElementById('lb-filters');
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.addEventListener('input', function (e) {
      var k = e.target.name;
      f[k] = k === 'q' ? e.target.value.trim().toLowerCase() : e.target.value;
      if (k === 'state') {
        f.district = '';
        form.elements.district.innerHTML = options(districts(), 'All districts');
      }
      view.lead = null;
      draw();
      if (k === 'state' || k === 'district') fit();
    });
    form.addEventListener('reset', function () {
      Object.keys(f).forEach(function (k) { f[k] = ''; });
      form.elements.district.innerHTML = options(districts(), 'All districts');
      view.lead = null;
      draw();
      fit();
    });
    root.querySelector('.lb-layers').addEventListener('change', function (e) {
      on[e.target.getAttribute('data-layer')] = e.target.checked;
      draw();
    });
    document.getElementById('lb-side').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-list')) { view.list = b.getAttribute('data-list'); drawSide(); }
      else if (b.hasAttribute('data-lead')) select(b.getAttribute('data-lead'), true);
      else if (b.hasAttribute('data-back')) select(null);
    });
    wireImport();
    buildMap();
    draw();
    var start = view.lead && leadById(view.lead);
    if (start) select(start.id, true); else { view.lead = null; fit(); }
  }

  // What nobody has checked yet, counted from the data so it goes away
  // by itself once the workbook has the answers.
  function caution() {
    var uncalled = data.leads.filter(function (l) { return !l.stage || l.stage === 'New lead'; }).length;
    var spare = data.leads.filter(function (l) { return l.spare_mw != null; }).length;
    if (!uncalled && spare === data.leads.length) return '';
    return '<p class="note lb-note"><b>' + uncalled + ' of ' + data.leads.length + ' leads are still public listings nobody has called.</b> ' +
      (spare ? 'Spare grid capacity is confirmed for ' + spare + '.' : 'Spare grid capacity isn\'t confirmed for any of them.') + '</p>';
  }

  // ---------------- Map ----------------
  function buildMap() {
    map = L.map('lb-map', { preferCanvas: true, zoomControl: true, minZoom: 5, maxZoom: 18 });
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, className: 'lb-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, Overture Maps'
    }).addTo(map);
    map.setView([16.3, 79.3], 6);
    focus = L.layerGroup().addTo(map);
    ['tg', 'ap', 'stations', 'leads'].forEach(function (k) { layers[k] = L.layerGroup(); });
    // The map box changes size with the window and the sidebar.
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(document.getElementById('lb-map'));
  }

  function leadMarker(l) {
    var b = basis(l.location_basis), n = l.shortlist_rank;
    var size = n ? 28 : 18;
    var m = L.marker([l.latitude, l.longitude], {
      icon: L.divIcon({ className: 'lb-pin is-' + b.k + (n ? ' is-short' : '') + (view.lead === l.id ? ' is-on' : ''), html: n ? String(n) : '', iconSize: [size, size] }),
      title: l.id + ', ' + place(l) + ' (' + b.label + ')', alt: 'Land lead ' + l.id + ', ' + place(l), zIndexOffset: n ? 1000 : 500, riseOnHover: true
    });
    m.on('click', function () { select(l.id); });
    return m;
  }

  function kv(rows) {
    return '<dl class="lb-kv">' + rows.filter(function (r) { return r[1] != null && r[1] !== ''; }).map(function (r) {
      return '<dt>' + r[0] + '</dt><dd>' + (r[2] ? r[1] : esc(r[1])) + '</dd>';
    }).join('') + '</dl>';
  }

  function stationPopup(s) {
    return '<div class="lb-pop"><b>' + esc(s.name) + '</b>' + kv([
      ['Voltage', P.fmtNum(s.voltage_kv) + ' kV'], ['District', s.district], ['Type', s.kind], ['Operator', s.operator || 'Not known'],
      ['Capacity, about 2013', s.mva_2013 == null ? null : P.fmtNum(s.mva_2013, 1) + ' MVA'],
      ['Solar expected, 2013', s.solar_mw_2013 == null ? null : P.fmtNum(s.solar_mw_2013, 1) + ' MW'],
      ['Central grid margin', s.central_margin],
      ['Spare capacity', s.spare_mw == null ? 'Not confirmed' : P.fmtNum(s.spare_mw, 1) + ' MW' + (s.spare_confirmed_on ? ', ' + listed(s.spare_confirmed_on) : '')]
    ]) + (s.left_out ? '<p>Not used for distances: it is a private yard, a plant, a railway station or 400 kV and above.</p>' : '') +
      out(gmaps(s), 'Open in Google Maps') + '</div>';
  }
  function subPopup(s) {
    var old = s.source === 'ap_2013';
    return '<div class="lb-pop"><b>' + esc(s.name) + '</b><p class="lb-warn">' +
      (old ? 'From a 2013 list, so it may have changed. ' : '') + 'Pin is at the centre of ' + esc(s.matched_place || 'a village') +
      (s.location_basis === 'Likely village' ? ', a nearly matching name, so it could be the wrong village.' : ', matched by name, not at the substation.') + '</p>' + kv([
        [old ? 'District in 2013' : 'Circle', s.district], ['Section', s.section], ['DISCOM', s.utility], ['Fed from in 2013', s.fed_from],
        ['Nearest 132 or 220 kV', s.hv_station ? s.hv_station + ', about ' + km(s.hv_km) : null],
        ['Capacity', s.capacity_mva == null ? 'Not known' : P.fmtNum(s.capacity_mva, 1) + ' MVA'],
        ['Spare capacity', s.spare_mw == null ? 'Not confirmed' : P.fmtNum(s.spare_mw, 1) + ' MW' + (s.spare_confirmed_on ? ', ' + listed(s.spare_confirmed_on) : '')],
        ['Check', s.repeats_in_district ? 'This name appears more than once in the district' : null], ['Notes', s.notes]
      ]) + out(gmaps(s), 'Open in Google Maps') + '</div>';
  }

  function circle(x, style, popup) {
    return L.circleMarker([x.latitude, x.longitude], style).bindPopup(function () { return popup(x); }, { maxWidth: 300 });
  }

  function draw() {
    var shown = {
      leads: data.leads.filter(leadOk),
      stations: data.stations.filter(stationOk),
      tg: data.substations.filter(function (s) { return s.source === 'tg_list' && subOk(s); }),
      ap: data.substations.filter(function (s) { return s.source === 'ap_2013' && subOk(s); })
    };
    Object.keys(shown).forEach(function (k) {
      var located = shown[k].filter(function (x) { return x.latitude != null && x.longitude != null; });
      var missing = shown[k].length - located.length;
      root.querySelector('[data-count="' + k + '"]').textContent = P.fmtNum(located.length) + (missing ? ', ' + P.fmtNum(missing) + ' not located' : '');
      layers[k].clearLayers();
      if (!on[k]) { layers[k].remove(); return; }
      located.forEach(function (x) {
        if (k === 'leads') { markers[x.id] = leadMarker(x).addTo(layers.leads); return; }
        if (k === 'stations') {
          var g = kvGroup(x.voltage_kv);
          circle(x, { radius: g === '132' ? 5 : 6.5, color: '#fff', weight: 1, fillColor: KV_COLOUR[g], fillOpacity: x.left_out ? 0.45 : 0.95 }, stationPopup).addTo(layers.stations);
          return;
        }
        circle(x, { radius: 4, color: SUB_COLOUR[k], weight: 1.6, fillColor: '#fff', fillOpacity: 0.7 }, subPopup).addTo(layers[k]);
      });
      layers[k].addTo(map);
    });
    drawFocus();
    drawSide();
  }

  function fit() {
    var pts = data.leads.filter(leadOk).concat(f.district ? [] : data.stations.filter(stationOk))
      .filter(function (x) { return x.latitude != null; }).map(function (x) { return [x.latitude, x.longitude]; });
    if (pts.length) map.fitBounds(pts, { padding: [30, 30], maxZoom: 11 });
  }

  function leadById(id) { return data.leads.filter(function (l) { return l.id === id; })[0]; }

  // The station the workbook measured this lead against: the nearest one
  // that isn't left out of distances.
  function nearest(l) {
    var best = null, d = Infinity, p = L.latLng(l.latitude, l.longitude);
    data.stations.forEach(function (s) {
      if (s.left_out) return;
      var x = p.distanceTo([s.latitude, s.longitude]);
      if (x < d) { d = x; best = s; }
    });
    return best;
  }

  // Around the selected lead: how far off the pin may be, and the line to
  // its nearest station.
  function drawFocus() {
    focus.clearLayers();
    var l = view.lead && leadById(view.lead);
    if (!l || l.latitude == null) return;
    var at = [l.latitude, l.longitude], off = basis(l.location_basis).off, s = nearest(l);
    if (off) L.circle(at, { radius: off, color: '#8A5A12', weight: 1.5, dashArray: '5 5', fillColor: '#FBBF24', fillOpacity: 0.1, interactive: false }).addTo(focus);
    if (s) L.polyline([at, [s.latitude, s.longitude]], { color: '#0F2219', weight: 2, dashArray: '2 6', interactive: false }).addTo(focus);
  }

  function select(id, move) {
    var l = id && leadById(id);
    view.lead = l ? l.id : null;
    try { history.replaceState(null, '', location.pathname + (l ? '?lead=' + encodeURIComponent(l.id) : '')); } catch (e) {}
    draw();
    var side = document.getElementById('lb-side');
    side.scrollTop = 0;
    if (!l) return;
    side.querySelector('h2').focus({ preventScroll: true });
    // On a phone the list sits below the map and is longer than the details.
    if (side.getBoundingClientRect().top < 0) side.scrollIntoView();
    if (l.latitude == null) return;
    if (move) {
      var s = nearest(l), pts = [[l.latitude, l.longitude]];
      if (s) pts.push([s.latitude, s.longitude]);
      var box = L.latLngBounds(pts).pad(0.4), off = basis(l.location_basis).off;
      if (off) box.extend(L.latLng(l.latitude, l.longitude).toBounds(off * 2));
      map.fitBounds(box, { maxZoom: 13 });
    }
  }

  // ---------------- List and details ----------------
  function drawSide() {
    var side = document.getElementById('lb-side');
    var l = view.lead && leadById(view.lead);
    if (l) { side.innerHTML = details(l); return; }
    var ok = data.leads.filter(leadOk).sort(byRank);
    var short = ok.filter(function (x) { return x.shortlist_rank; });
    var rows = view.list === 'short' ? short : ok;
    side.innerHTML = '<div class="s-head"><h2>Land leads</h2><div class="seg">' +
      '<button type="button" data-list="short" aria-pressed="' + (view.list === 'short') + '"' + (view.list === 'short' ? ' class="is-active"' : '') + '>Shortlist ' + short.length + '</button>' +
      '<button type="button" data-list="all" aria-pressed="' + (view.list === 'all') + '"' + (view.list === 'all' ? ' class="is-active"' : '') + '>All ' + ok.length + '</button></div></div>' +
      (rows.length ? '<ul class="lb-list">' + rows.map(row).join('') + '</ul>'
        : '<p class="s-empty">' + (ok.length ? 'No shortlisted land matches these filters. ' + ok.length + ' other ' + (ok.length === 1 ? 'lead does.' : 'leads do.') : 'No land matches these filters.') + '</p>');
  }

  function row(l) {
    return '<li><button type="button" data-lead="' + esc(l.id) + '">' +
      '<span class="lb-rank' + (l.shortlist_rank ? '' : ' is-none') + '">' + (l.shortlist_rank || '&middot;') + '</span>' +
      '<span class="lb-row"><b>' + esc(place(l)) + '</b><span>' + esc(l.district) + ', ' + esc(l.state) + '</span>' +
      '<span>' + esc(P.fmtNum(l.acres, 1)) + ' acres, ' + esc(price(l)) + '</span>' +
      (l.hv_km == null ? '' : '<span>' + (basis(l.location_basis).k === 'exact' ? '' : 'About ') + esc(km(l.hv_km)) + ' to a 132 or 220 kV station</span>') +
      tag(l) + '</span></button></li>';
  }

  function details(l) {
    var b = basis(l.location_basis);
    return '<div class="s-head lb-dhead"><button type="button" class="wbtn sm" data-back>&larr; All leads</button><small>' + esc(l.id) + '</small></div><div class="s-body">' +
      '<h2 tabindex="-1">' + esc(place(l)) + '</h2><p class="lb-sub">' + esc([l.mandal, l.district, l.state].filter(Boolean).join(', ')) + '</p>' +
      (l.shortlist_rank ? '<p class="lb-sub">Number ' + l.shortlist_rank + ' on the shortlist' + (l.score == null ? '' : ', score ' + esc(P.fmtNum(l.score, 1)) + ' of 11') + '</p>' : '') +
      '<div class="lb-where">' + tag(l) + '<p>' + esc(b.note) + '</p></div>' +
      (l.watch_out ? '<p class="note"><b>Watch out for:</b> ' + esc(l.watch_out) + '</p>' : '') +
      '<h3>Land</h3>' + kv([
        ['Size', P.fmtNum(l.acres, 2) + ' acres'],
        ['Fits', l.mw_fit == null ? null : 'About ' + P.fmtNum(l.mw_fit, 1) + ' MW' + (l.fits_target ? '' : ', too small on its own')],
        ['Asking price', price(l)], ['Stage', l.stage], ['Listed', listed(l.listed)],
        ['Survey numbers', l.survey_numbers], ['Will lease', l.will_lease], ['Lease rent', l.lease_rent],
        ['Prohibited and assigned land', l.land_check || 'Not checked'], ['Title report', l.title_report || 'None yet']
      ]) +
      '<h3>Grid</h3>' + kv([
        ['Nearest 132 or 220 kV', l.hv_station ? l.hv_station + ', ' + (b.k === 'exact' ? '' : 'about ') + km(l.hv_km) : 'Not known'],
        ['Smaller substations', l.connection_point ? l.connection_point + (l.connection_match && l.connection_match !== 'None found' ? ' (' + l.connection_match.toLowerCase() + ')' : '') : null],
        ['Spare capacity', l.spare_mw == null ? 'Not confirmed' : P.fmtNum(l.spare_mw, 1) + ' MW'],
        ['Grid officer', l.grid_officer_phone ? '<a class="wlink" href="tel:' + esc(l.grid_officer_phone.replace(/[^\d+]/g, '')) + '">' + esc(l.grid_officer_phone) + '</a>' : 'Not found yet', true]
      ]) +
      '<h3>Seller</h3>' + kv([['Who', l.seller], ['Phone', l.seller_phone || 'Not known, ask through the listing']]) +
      '<p class="lb-links">' + (l.listing_url ? out(l.listing_url, 'Open the listing') : '') + (l.latitude != null ? out(gmaps(l), 'Open in Google Maps') : '') + '</p></div>';
  }

  // ---------------- Update from the workbook (admins) ----------------
  function importPanel() {
    if (!ctx.admin) return '';
    return '<section class="surface" id="lb-import"><div class="s-head"><h2>Update from workbook</h2></div><div class="s-body">' +
      '<p class="lb-sub">Choose the land and connectivity workbook (.xlsx). You see what it holds before anything changes, then it replaces the whole land bank.</p>' +
      '<p class="lb-import-act"><label class="wbtn">Choose workbook<input type="file" id="lb-file" accept=".xlsx" class="sr-only"></label><span id="lb-import-msg" role="status"></span></p>' +
      '</div></section>';
  }

  function wireImport() {
    var input = document.getElementById('lb-file');
    if (!input) return;
    var msg = document.getElementById('lb-import-msg');
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      msg.textContent = 'Reading ' + file.name + '\u2026';
      reader().then(function () { return window.L2G_LAND_IMPORT.read(file); }).then(function (d) {
        msg.innerHTML = 'Found ' + count(d) + (data.leads.length ? '. This replaces ' + count(data) : '') + '. <button type="button" class="wbtn primary" id="lb-import-go">' +
          (data.leads.length ? 'Replace land bank' : 'Load land bank') + '</button>';
        document.getElementById('lb-import-go').addEventListener('click', function () {
          this.disabled = true;
          msg.textContent = 'Saving\u2026';
          ctx.client.rpc('import_land_bank', { p_data: d, p_file_name: file.name }).then(function (r) {
            if (r.error) { msg.textContent = 'Not saved, so nothing changed: ' + r.error.message; return; }
            view.lead = null;
            Object.keys(f).forEach(function (k) { f[k] = ''; });
            load().then(function () {
              var m = document.getElementById('lb-import-msg');
              if (m) m.textContent = 'Land bank updated.';
            });
          });
        });
      }).catch(function (e) { msg.textContent = 'Couldn\'t use that file. ' + e.message; });
    });
  }
  function count(d) {
    return P.fmtNum(d.leads.length) + ' land leads, ' + P.fmtNum(d.stations.length) + ' high-voltage stations and ' + P.fmtNum(d.substations.length) + ' local substations';
  }
  function reader() {
    if (window.L2G_LAND_IMPORT) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = '/assets/land-bank-import.js?v=1';
      s.onload = function () { ok(); };
      s.onerror = function () { fail(new Error('Reload the page and try again.')); };
      document.head.appendChild(s);
    });
  }
})();
