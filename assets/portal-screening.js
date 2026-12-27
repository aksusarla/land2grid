// Partner workspace: site screening (/workspace/screening/).
//
// The partner describes a site. As they type, a "first read" is built
// in the browser from that state's published roadmap: who they will
// deal with, the land and grid steps and their time limits, one-time
// fees to budget, and risks to manage. Sending saves the request to
// public.site_screenings (and the admin Enquiries list); the land2grid
// team replies with a status and a note, shown under "Your requests".
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, states = [], requests = [], requestsError = null;

  var LAND = { not_identified: 'Not identified yet', identified: 'Identified', in_talks: 'In talks with owners', under_agreement: 'Under agreement', owned: 'Owned or leased already' };
  var TENURE = { either: 'Buy or lease', buy: 'Buy', lease: 'Lease' };
  var SALE = { undecided: 'Not decided', captive: 'Captive', group_captive: 'Group captive', third_party: 'Third-party sale (open access)', utility: 'Sale to the discom or a utility' };
  var STATUS = { new: ['Received', 'wait'], reviewing: ['Under review', 'wait'], site_visit: ['Site visit planned', 'wait'], feasible: ['Looks feasible', 'ok'], not_feasible: ['Not feasible', ''], closed: ['Closed', ''] };

  P.boot('screening', root).then(function (c) {
    if (!c) return;
    ctx = c;
    // If the list of published states can't be loaded, offer the states
    // we cover, so the request still names the right one.
    var known = P.publishedStates(ctx.client).catch(function () {
      return window.L2G_WORKFLOW.MAPPED.map(function (n) { return { name: n }; });
    });
    Promise.all([known, loadRequests()]).then(function (r) {
      states = r[0];
      render();
    });
  });

  function loadRequests() {
    return ctx.client.from('site_screenings').select('*').order('created_at', { ascending: false }).limit(100)
      .then(function (r) {
        if (r.error) throw r.error;
        requests = r.data || [];
        requestsError = null;
      }).catch(function (e) { requests = null; requestsError = e; });
  }
  function drawRequests() {
    document.getElementById('reqs').innerHTML = requestsHtml();
    wireRequests();
  }

  function opts(map, sel) {
    return Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join('');
  }

  function render() {
    var h = '<div class="pw-docs-grid pw-scr-grid"><section class="pw-panel"><h2 class="pw-h">Your site</h2>' +
      '<form class="pw-form" id="scr" novalidate>' +
      '<label>State <select name="state" required><option value="">Choose a state</option>' +
        states.map(function (s) { return '<option value="' + esc(s.name) + '">' + esc(s.name) + '</option>'; }).join('') +
        '<option value="Other">Another state</option></select></label>' +
      '<label>Capacity <small>MW (AC)</small><input name="capacity_mw" type="number" min="0.1" max="5000" step="0.1" required inputmode="decimal"></label>' +
      '<label>District <input name="district" maxlength="120"></label>' +
      '<label>Village or taluk <input name="village" maxlength="160"></label>' +
      '<label>Latitude <small>optional</small><input name="latitude" type="number" step="any" min="-90" max="90" inputmode="decimal"></label>' +
      '<label>Longitude <small>optional</small><input name="longitude" type="number" step="any" min="-180" max="180" inputmode="decimal"></label>' +
      '<label>Land <select name="land_status">' + opts(LAND, 'not_identified') + '</select></label>' +
      '<label>Land available <small>acres, if known</small><input name="land_acres" type="number" min="0" step="any" inputmode="decimal"></label>' +
      '<label>Buy or lease <select name="tenure">' + opts(TENURE, 'either') + '</select></label>' +
      '<label>How the power is sold <select name="sale_model">' + opts(SALE, 'undecided') + '</select></label>' +
      '<label>Nearest substation <small>name, if known</small><input name="substation" maxlength="160"></label>' +
      '<label>Distance to it <small>km</small><input name="substation_km" type="number" min="0" step="any" inputmode="decimal"></label>' +
      '<label>Substation voltage <small>kV</small><input name="substation_kv" type="number" min="1" step="any" inputmode="decimal"></label>' +
      '<label>Target commissioning <small>month</small><input name="target_cod" type="month"></label>' +
      '<label class="full">Anything else <small>optional</small><textarea name="notes" maxlength="4000" placeholder="Buyer in mind, land owners, constraints, timelines"></textarea></label>' +
      '<div class="full pw-actions"><button class="btn" type="submit">Send to land2grid</button><span class="pw-msg" id="scr-msg" role="status"></span></div>' +
      '</form></section>' +
      '<section class="pw-panel pw-read" id="read" aria-live="polite"><h2 class="pw-h">First read</h2><p class="pw-empty">Pick a state and enter the capacity to see what the roadmap says about this site.</p></section></div>';

    h += '<section class="pw-panel pw-gap-top"><h2 class="pw-h">' + (ctx.staff ? 'Requests from partners' : 'Your requests') + '</h2><div id="reqs">' + requestsHtml() + '</div></section>';
    root.innerHTML = h;
    wire();
  }

  function formData() {
    var f = document.getElementById('scr');
    var o = {};
    new FormData(f).forEach(function (v, k) { o[k] = String(v).trim(); });
    return o;
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }

  // ---------- First read ----------
  function firstRead(d, D) {
    var el = document.getElementById('read');
    var mw = num(d.capacity_mw);
    if (!d.state) { el.innerHTML = '<h2 class="pw-h">First read</h2><p class="pw-empty">Pick a state to see what its roadmap says.</p>'; return; }
    if (d.state === 'Other') { el.innerHTML = '<h2 class="pw-h">First read</h2><p class="pw-empty">We haven\'t published a roadmap for that state yet. Send the request and our team will come back to you.</p>'; return; }
    if (!D) { el.innerHTML = '<h2 class="pw-h">First read</h2><p class="pw-empty">Couldn\'t load the ' + esc(d.state) + ' roadmap. You can still send the request.</p>'; return; }
    var m = P.roadmap(D, null), st = m.state;
    var byLane = {};
    m.steps.forEach(function (s) { (byLane[s.lane] = byLane[s.lane] || []).push(s); });
    var land = byLane[1] || [], grid = byLane[2] || [], oa = byLane[3] || [];
    var h = '<h2 class="pw-h">First read: ' + esc(st.name) + (mw ? ', ' + esc(P.fmtNum(mw, 1)) + ' MW' : '') + '</h2>';

    // Inputs, restated with simple arithmetic only.
    var facts = [];
    facts.push(['Steps from land to first power', m.total]);
    var acres = num(d.land_acres);
    if (acres && mw) facts.push(['Land per MW', P.fmtNum(acres / mw, 1) + ' acres']);
    var km = num(d.substation_km);
    if (km != null && d.substation_km !== '') facts.push(['To the substation', P.fmtNum(km, 1) + ' km' + (num(d.substation_kv) ? ' at ' + P.fmtNum(num(d.substation_kv)) + ' kV' : '')]);
    var unsure = m.steps.filter(function (s) { return C(st, s.id).status && C(st, s.id).status !== 'sourced'; }).length;
    facts.push(['Points still being confirmed', unsure]);
    h += '<div class="pw-mini-kpis">' + facts.map(function (f) { return '<div><span>' + esc(f[0]) + '</span><b>' + esc(f[1]) + '</b></div>'; }).join('') + '</div>';

    h += '<h3 class="pw-sub">Who you deal with</h3><dl class="pw-facts pw-facts-wide">' +
      [['Nodal agency', st.nodal], ['Transmission (STU)', st.stu], ['Distribution (discom)', st.discom], ['Regulator', st.regulator]]
        .filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>';

    function stepList(list, max) {
      return '<ol class="pw-steps">' + list.slice(0, max).map(function (s) {
        return '<li><strong>' + esc(s.title) + '</strong>' + (s.sub ? ' <span>' + esc(s.sub) + '</span>' : '') +
          (s.time ? '<small>' + esc(s.time) + '</small>' : '') + '</li>';
      }).join('') + '</ol>' + (list.length > max ? '<p class="pw-fine">and ' + (list.length - max) + ' more in the full roadmap.</p>' : '');
    }
    if (land.length) h += '<h3 class="pw-sub">Land</h3>' + stepList(land, 8);
    if (grid.length) h += '<h3 class="pw-sub">Grid connection</h3>' + stepList(grid, 8);
    if (oa.length && d.sale_model !== 'utility') h += '<h3 class="pw-sub">Open access and sale</h3>' + stepList(oa, 5);

    // One-time fees and deposits, as published (the Estimator tab prices them).
    var fees = [];
    m.steps.forEach(function (s) {
      (s.fees || []).forEach(function (f) {
        if (/one-time|application|registration|until|returned|refund|before|within|capex/i.test(f.when || '') && !/per kwh|per month|per year|% of energy/i.test(f.per || '')) {
          fees.push({ f: f, s: s });
        }
      });
    });
    if (fees.length) {
      h += '<h3 class="pw-sub">One-time fees and deposits</h3><table class="pw-table pw-table-sm"><tbody>' + fees.slice(0, 10).map(function (x) {
        return '<tr><td>' + esc(x.f.item) + '<small>' + esc(x.s.title) + '</small></td><td class="num">' + esc(x.f.amt) + '<small>' + esc(x.f.per || '') + '</small></td></tr>';
      }).join('') + '</tbody></table>' + (fees.length > 10 ? '<p class="pw-fine">and ' + (fees.length - 10) + ' more.</p>' : '');
    }

    var risks = land.concat(grid).filter(function (s) { return s.risk; }).slice(0, 5);
    if (risks.length) {
      h += '<h3 class="pw-sub">Risks to manage</h3><ul class="pw-risks">' + risks.map(function (s) {
        return '<li><strong>' + esc(s.title) + '</strong> ' + esc(s.risk) + '</li>';
      }).join('') + '</ul>';
    }
    h += '<p class="pw-fine">From the land2grid ' + esc(st.name) + ' roadmap. This is a first read from published rules, not a site assessment; our team checks the site itself after you send it.</p>';
    el.innerHTML = h;
  }
  function C(st, id) { return st.steps[id] || {}; }

  var readTimer = null, readToken = 0;
  function refreshRead() {
    clearTimeout(readTimer);
    readTimer = setTimeout(function () {
      var d = formData(), tok = ++readToken;
      if (!d.state || d.state === 'Other') { firstRead(d, null); return; }
      P.stateData(d.state).then(function (D) { if (tok === readToken) firstRead(d, D); });
    }, 150);
  }

  // ---------- Requests ----------
  function requestsHtml() {
    if (requests === null) return '<p class="pw-empty">' + P.loadError(ctx, requestsError, ctx.staff ? 'the requests' : 'your requests', '20261213c_workspace_screening.sql') + '</p>';
    if (!requests.length) return '<p class="pw-empty">' + (ctx.staff ? 'No requests yet.' : 'You haven\'t sent a site yet.') + '</p>';
    return '<ul class="pw-reqs">' + requests.map(function (r) {
      var s = STATUS[r.status] || [r.status, ''];
      var where = [r.village, r.district, r.state].filter(Boolean).join(', ');
      var h = '<li class="pw-req"><div class="pw-req-head"><div><strong>' + esc(P.fmtNum(r.capacity_mw, 1)) + ' MW &middot; ' + esc(where) + '</strong>' +
        '<small>Sent ' + esc(P.fmtDate(r.created_at)) + (r.requester_name ? ' by ' + esc(r.requester_name) : '') + '</small></div>' +
        '<span class="pw-tag ' + s[1] + '">' + esc(s[0]) + '</span></div>' +
        '<p class="pw-req-meta">' + [
          r.land_status ? 'Land: ' + (LAND[r.land_status] || r.land_status) + (r.land_acres ? ', ' + P.fmtNum(r.land_acres) + ' acres' : '') : '',
          r.substation ? 'Substation: ' + r.substation + (r.substation_km != null ? ', ' + r.substation_km + ' km' : '') : '',
          r.sale_model ? 'Sale: ' + (SALE[r.sale_model] || r.sale_model) : '',
          r.target_cod ? 'Target: ' + r.target_cod : ''
        ].filter(Boolean).map(esc).join(' &middot; ') + '</p>' +
        (r.notes ? '<p class="pw-req-notes">' + esc(r.notes) + '</p>' : '') +
        (r.response ? '<div class="pw-req-reply"><span class="pw-label">land2grid</span>' + esc(r.response) +
          (r.responded_at ? '<small>' + esc(P.fmtDate(r.responded_at)) + '</small>' : '') + '</div>' : '');
      if (ctx.staff) {
        h += '<form class="pw-req-staff" data-id="' + esc(r.id) + '"><select name="status" aria-label="Status">' +
          Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === r.status ? ' selected' : '') + '>' + STATUS[k][0] + '</option>'; }).join('') +
          '</select><input name="response" maxlength="4000" placeholder="Reply to the partner" value="' + esc(r.response || '') + '" aria-label="Reply">' +
          '<button class="btn btn-sm" type="submit">Save</button><span class="pw-msg"></span></form>';
      }
      return h + '</li>';
    }).join('') + '</ul>';
  }

  function wire() {
    var f = document.getElementById('scr');
    f.addEventListener('input', refreshRead);
    f.addEventListener('change', refreshRead);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var d = formData(), msg = document.getElementById('scr-msg');
      var mw = num(d.capacity_mw);
      if (!d.state) { msg.textContent = 'Choose a state.'; msg.className = 'pw-msg bad'; return; }
      if (!mw || mw <= 0 || mw > 5000) { msg.textContent = 'Enter the capacity in MW.'; msg.className = 'pw-msg bad'; return; }
      var lat = num(d.latitude), lng = num(d.longitude);
      if ((lat == null) !== (lng == null)) { msg.textContent = 'Enter both latitude and longitude, or neither.'; msg.className = 'pw-msg bad'; return; }
      // The same limits as the database, so the message can name the field.
      var bad = [
        [lat, -90, 90, 'Latitude must be between -90 and 90.'],
        [lng, -180, 180, 'Longitude must be between -180 and 180.'],
        [num(d.land_acres), 0, 100000, 'Land available must be more than 0 and up to 1,00,000 acres, or left empty.', true],
        [num(d.substation_km), 0, 1000, 'Distance to the substation must be between 0 and 1,000 km.'],
        [num(d.substation_kv), 0, 1200, 'Substation voltage must be more than 0 and up to 1,200 kV, or left empty.', true]
      ].filter(function (x) { return x[0] != null && (x[0] < x[1] || x[0] > x[2] || (x[4] && x[0] === x[1])); })[0];
      if (bad) { msg.textContent = bad[3]; msg.className = 'pw-msg bad'; return; }
      var row = {
        state: d.state === 'Other' ? 'Other' : d.state, capacity_mw: mw,
        district: d.district || null, village: d.village || null, latitude: lat, longitude: lng,
        land_status: d.land_status || null, land_acres: num(d.land_acres), tenure: d.tenure || null,
        substation: d.substation || null, substation_km: num(d.substation_km), substation_kv: num(d.substation_kv),
        sale_model: d.sale_model || null, target_cod: /^\d{4}-\d{2}$/.test(d.target_cod) ? d.target_cod : null,
        notes: d.notes || null, created_by: ctx.session.user.id
      };
      if (d.state === 'Other') row.notes = ('State not listed. ' + (row.notes || '')).trim();
      msg.textContent = 'Sending…'; msg.className = 'pw-msg';
      ctx.client.from('site_screenings').insert(row).then(function (r) {
        if (r.error) throw r.error;
        f.reset();
        msg.textContent = 'Sent. Our team will reply here.';
        refreshRead();
        return loadRequests().then(drawRequests);
      }).catch(function () { msg.textContent = 'Couldn\'t send that. Try again, or write to contact@land2grid.com.'; msg.className = 'pw-msg bad'; });
    });
    wireRequests();
  }

  function wireRequests() {
    P.onRetry(document.getElementById('reqs'), function () { loadRequests().then(drawRequests); });
    root.querySelectorAll('.pw-req-staff').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = form.querySelector('.pw-msg');
        ctx.client.from('site_screenings').update({
          status: form.status.value, response: form.response.value.trim().slice(0, 4000) || null
        }).eq('id', form.getAttribute('data-id')).then(function (r) {
          if (r.error) throw r.error;
          m.textContent = 'Saved.';
          return loadRequests().then(drawRequests);
        }).catch(function () { m.textContent = 'Couldn\'t save.'; m.className = 'pw-msg bad'; });
      });
    });
  }
})();
