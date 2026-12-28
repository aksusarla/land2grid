// Buyer dashboard: the sites behind Bill analysis, Landed cost and Solar and
// battery. All three pages read one saved record for each site, so a buyer
// enters a bill once.
//
// L2G_SITES.open(page, draw) - boots the page, loads the sites this person
//   may see, and calls draw(state) for the chosen one. state.x holds the
//   engine's results. Pages call state.reload(id) after a change.
//
// The sums are in assets/bill/engine.js. Row-level security on
// public.buyer_sites decides which sites come back.
(function () {
  var B = window.L2G_BUSINESS, E = window.L2G_ENGINE, esc = B.esc;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var KEY = 'l2g-buyer-site';

  function $(id) { return document.getElementById(id); }

  // ---------- numbers ----------
  function num(v, d) { return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function inr(v) {
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 9.95e6) return s + '₹' + num(a / 1e7, 2) + ' crore';
    if (a >= 99500) return s + '₹' + num(a / 1e5, 1) + ' lakh';
    return s + '₹' + num(a);
  }
  function rate(v) { return (v < 0 ? '-' : '') + '₹' + Math.abs(v).toFixed(2); }
  function pct(v) { return Math.round(v * 100) + '%'; }
  function kwp(v) { return v >= 1000 ? num(v / 1000, 1) + ' MWp' : num(v) + ' kWp'; }
  function kwh(v) { return num(v) + ' kWh'; }
  function clock(h) { h = h % 24; return h === 0 ? '12 am' : h < 12 ? h + ' am' : h === 12 ? '12 pm' : (h - 12) + ' pm'; }

  // ---------- pieces of a page ----------
  function surface(title, note, body, flush) {
    return '<section class="surface"><div class="s-head"><h2>' + esc(title) + '</h2>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>' +
      (flush ? body : '<div class="s-body">' + body + '</div>') + '</section>';
  }
  function hero(a, b) {
    function side(x) {
      if (x.html) return '<div>' + x.html + '</div>';
      return '<div><span class="k">' + esc(x.k) + '</span>' + (x.big ? '<div class="big">' + esc(x.big) + '</div>' : '<h2>' + esc(x.h) + '</h2>') +
        '<p>' + esc(x.p) + '</p>' + (x.link ? '<div class="hero-act"><a class="wbtn gold" href="' + esc(x.link[0]) + '">' + esc(x.link[1]) + ' &rarr;</a></div>' : '') + '</div>';
    }
    return '<section class="hero">' + side(a) + (b ? side(b) : '') + '</section>';
  }
  function summary(rows) {
    return '<section class="surface summary">' + rows.map(function (r) {
      return '<div><div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div><div class="d">' + esc(r[2]) + '</div></div>';
    }).join('') + '</section>';
  }
  // Horizontal bar. parts: [[name, value, colour class]]; mark: a reference value.
  function bar(label, sub, parts, max, text, mark) {
    var at = 0;
    return '<div class="hb"><span>' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><span class="t">' +
      parts.filter(function (p) { return p[1] > 0.0001; }).map(function (p) {
        var h = '<i class="' + p[2] + '" title="' + esc(p[0]) + '" style="left:' + at / max * 100 + '%;width:calc(' + p[1] / max * 100 + '% - 2px)"></i>';
        at += p[1]; return h;
      }).join('') + (mark != null ? '<u style="left:' + Math.min(100, mark / max * 100) + '%"></u>' : '') + '</span><b>' + esc(text) + '</b></div>';
  }
  function key(items) {
    return '<div class="key">' + items.map(function (k) { return '<span><i class="' + k[1] + '"></i>' + esc(k[0]) + '</span>'; }).join('') + '</div>';
  }
  // Columns. cols: [{ title, parts: [[value, class]] from the bottom up }].
  function columns(label, cols, max, axis) {
    return '<div class="cols" role="img" aria-label="' + esc(label) + '">' + cols.map(function (c) {
      return '<div title="' + esc(c.title) + '">' + c.parts.filter(function (p) { return p[0] / max > 0.002; }).reverse().map(function (p) {
        return '<i class="' + p[1] + '" style="height:' + p[0] / max * 100 + '%"></i>';
      }).join('') + '</div>';
    }).join('') + '</div><div class="cx">' + axis.map(function (a) { return '<span>' + esc(a) + '</span>'; }).join('') + '</div>';
  }
  var DAY = ['Midnight', '6 am', 'Noon', '6 pm', '11 pm'];
  // head: [[name, isNumber]]
  function table(head, rows) {
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + head.map(function (h) { return '<th' + (h[1] ? ' class="num"' : '') + '>' + esc(h[0]) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r) {
        return '<tr>' + r.map(function (c, i) { return '<td' + (head[i][1] ? ' class="num"' : '') + '>' + esc(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function list(rows) {
    return '<ul class="why">' + rows.map(function (r) { return '<li><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></li>'; }).join('') + '</ul>';
  }

  // ---------- one site, worked out ----------
  // Who pays for the on-site plant. Both ways are always worked out, and the
  // reader can switch between them on any page.
  var PAY = {
    developer: { fund: 'resco', name: 'A developer pays for it', short: 'Developer pays' },
    own: { fund: 'own', name: 'You pay for it', short: 'You pay' }
  };
  function work(rec, pay) {
    var inp = rec.inp;
    var x = E.prepare(inp, rec.over || {});
    if (x.error) return { error: x.error };
    var best = E.recommend(x), plan = {}, k;
    for (k in best.plan) plan[k] = best.plan[k];
    // Sizes our team set by hand win over the engine's.
    for (k in rec.plan || {}) if (rec.plan[k] != null) plan[k] = rec.plan[k];
    plan.bessKw = Math.round(plan.bessKwh / best.bess.bestHours);
    plan.offModel = 'group';
    if (!x.oa) plan.offKw = 0;
    // A fix is only worth showing if the buyer gave the figure it rests on.
    var B0 = E.bill(x), gave = { cd: inp.maxDemand && inp.contractDemand, over: inp.maxDemand && inp.contractDemand, pf: inp.powerFactor }, ask = [];
    if (!gave.cd) ask.push('maximum demand');
    if (!gave.pf) ask.push('power factor');
    B0.wins = B0.wins.filter(function (w) { return !(w.k in gave) || gave[w.k]; });
    // With no on-site plant the two ways are the same, so only one is kept.
    var ways = (plan.kwp ? ['developer', 'own'] : ['own']).map(function (id) {
      var e = E.evaluate(x, plan, PAY[id].fund), low = E.cautious(inp, rec.over || {}, plan, PAY[id].fund);
      return { id: id, name: PAY[id].name, short: PAY[id].short, fund: PAY[id].fund, e: e, low: low,
        // What is left after ten years, once the money put in is paid back.
        ten: e.cash.slice(0, 11).reduce(function (a, v) { return a + v; }, 0) };
    });
    // The pick is worth the most over the plant's life in the cautious case.
    var pick = ways.filter(function (w) { return w.low.year1 > 0; }).sort(function (a, b) { return b.low.npv - a.low.npv; })[0] || null;
    var way = ways.filter(function (w) { return w.id === pay; })[0] || pick || ways[0];
    // A premium we entered wins; otherwise the state's, if it is from an official order.
    var g = x.st.green, green = rec.inp.green != null ? rec.inp.green : g && g[1] === 'order' ? g[0] : null;
    return {
      ctx: x, bess: best.bess, plan: plan, bill: B0, ask: ask, m: E.measures(x),
      ways: ways, pick: pick, way: way, e: way.e, low: way.low,
      land: E.landed(x, { kwp: plan.kwp, exchange: rec.inp.exchange, green: green }),
      alert: x.st.alert || null
    };
  }
  // The few figures saved beside the record, for comparing sites.
  function measures(rec) {
    var x = E.prepare(rec.inp, rec.over || {}), out = {};
    if (x.error) return out;
    var m = E.measures(x);
    ['units', 'perUnit', 'loadFactor', 'solarShare', 'eveningShare', 'pf'].forEach(function (k) { if (typeof m[k] === 'number' && isFinite(m[k])) out[k] = +m[k].toFixed(4); });
    out.profiled = !!m.profiled;
    return out;
  }

  // What the plan is, in one phrase.
  function planText(x, id) {
    var p = x.plan, out = [];
    if (p.kwp) out.push(kwp(p.kwp) + ' of solar on your site' + (id === 'developer' ? ', owned by a developer' : ''));
    if (p.offKw) out.push('a ' + kwp(p.offKw) + ' share of an off-site plant');
    if (p.bessKwh) out.push('a ' + kwh(p.bessKwh) + ' battery');
    return out.join(', and ');
  }
  function years(v) { return v == null ? 'More than 25 years' : v < 1 ? 'Under a year' : v.toFixed(1) + ' years'; }

  function noFix(x) {
    return x.ask.length ? '<p class="s-empty">Add the ' + x.ask.join(' and ') + ' from your bill and we can check this. <a class="wlink" href="/business/bills/?edit=1">Add it &rarr;</a></p>' : '<p class="s-empty">Your contract demand and power factor look right for your use.</p>';
  }

  // The engine's fixes, with the numbers a reader needs to follow them.
  function fix(x, w) {
    var c = x.ctx.c, st = x.ctx.st;
    if (w.k === 'cd') return 'Your contract is ' + num(c.cd) + ' kVA, and the discom bills at least ' + pct(st.minDemand) + ' of that (' + num(x.bill.billedKva) + ' kVA) every month. You peak at ' + num(c.md) +
      '. With a contract of about ' + num(Math.max(100, Math.ceil(c.md * 1.05 / 10) * 10)) + ' kVA you would be billed for what you use. No equipment needed.';
    if (w.k === 'pf') return w.text + ' The panel\'s price isn\'t taken off this saving, so get a quote first.';
    return w.text;
  }

  // What a reader should know before trusting the figures.
  function caveats(state, money) {
    var x = state.x, rec = state.site.record, out = [], i = rec.inp;
    out.push(state.site.checked_at ? 'The land2grid team has checked these figures against the bill.' : 'These are first estimates. The land2grid team has not checked them yet.');
    if (!x.m.profiled) out.push('The hours come from a typical working pattern. Meter data would show the real ones.');
    if (x.ctx.assumed.length) out.push('Filled in from your state\'s usual figures: ' + x.ctx.assumed.join(', ') + '.');
    if (x.ctx.st.notes) out.push('About the ' + x.ctx.st.name + ' rates: ' + x.ctx.st.notes);
    if (money) out.push('Solar, battery and developer prices are planning estimates, not quotes.');
    if (money && i.roofArea == null && x.plan.kwp) out.push('You gave no roof or land area, so we assumed there is room for ' + kwp(x.plan.kwp) + ' on your site. That needs about ' + num(x.e.area) + ' sq m.');
    if (x.ask.length) out.push('Add the ' + x.ask.join(' and ') + ' from your bill and we can check for savings that need no solar.');
    if (x.m.loadFactor > 1) out.push('The units are more than the demand you entered could deliver, so one of them is wrong.');
    if (money && !x.ctx.oa) out.push('Off-site routes are left out, because we don\'t have all the open access charges for ' + x.ctx.st.name + ' at this voltage.');
    if (x.bill.gap != null && Math.abs(x.bill.gap) > 0.07) out.push('Our figure for ' + MON[i.billMonth || 0] + ' is ' + pct(Math.abs(x.bill.gap)) + (x.bill.gap > 0 ? ' above' : ' below') + ' the bill total you gave, so a rate needs checking.');
    return '<details class="surface sure"><summary><span class="st ' + (state.site.checked_at ? 'ok' : 'you') + '">' + esc(out[0]) + '</span><em>What this rests on</em></summary><ul class="plain">' +
      out.slice(1).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details>';
  }
  function alertBox(x) {
    if (!x.alert) return '';
    var link = /^https:\/\//.test(x.alert[2] || '') ? ' <a href="' + esc(x.alert[2]) + '" target="_blank" rel="noopener">' + esc(x.alert[1]) + '</a>' : '';
    return '<p class="early"><b>Rule change to check.</b> ' + esc(x.alert[0]) + link + '</p>';
  }

  // Two ways to pay, as a switch. Pages redraw through state.setPay.
  function paySwitch(state) {
    var x = state.x; if (x.ways.length < 2) return '';
    return '<div class="payrow"><span id="pay-l">Who pays for the plant?</span><div class="seg" role="group" aria-labelledby="pay-l">' + x.ways.map(function (w) {
      return '<button type="button" data-pay="' + w.id + '" aria-pressed="' + (w === x.way) + '"' + (w === x.way ? ' class="is-active"' : '') + '>' + esc(w.short) + '</button>';
    }).join('') + '</div></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pay]'); if (b && live) live.setPay(b.getAttribute('data-pay'));
  });
  var live = null;

  // ---------- bills sent as files ----------
  // Buyers can send bills instead of typing them. Our team enters the figures.
  var OK_FILE = /\.(pdf|jpe?g|png|webp|heic)$/i, MAX_FILE = 20 * 1024 * 1024;
  var MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };
  function bills(ctx, el, companyId) {
    var c = ctx.client, company = companyId || ctx.companyId;
    if (!el) return;
    function list() {
      var q = c.from('buyer_bills').select('id,company_id,name,path,entered_at,uploader_name,created_at,uploaded_by,companies(name)').order('created_at', { ascending: false }).limit(100);
      if (company) q = q.eq('company_id', company);
      return q.then(function (r) { if (r.error) throw r.error; return r.data || []; });
    }
    function draw(rows, say, bad) {
      el.innerHTML = '<section class="surface"><div class="s-head"><h2>' + (ctx.staff ? 'Bills sent to us' : 'Rather not type? Send us the bills') + '</h2><small>PDF or photo, up to 20 MB each</small></div>' +
        (company ? '<label class="drop" id="bill-drop"><input type="file" id="bill-files" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic"><b>Choose bills, or drop them here</b><span>' +
          (ctx.staff ? 'Adds them to this company.' : 'The last 12 months is best. One is enough to start. We enter the figures, and your results show up on this dashboard.') + '</span></label>' : '') +
        '<p class="pw-msg drop-msg' + (bad ? ' bad' : '') + '" role="status">' + esc(say || '') + '</p>' +
        (rows.length ? '<ul class="att">' + rows.map(function (b) {
          return '<li><span><b>' + esc(b.name) + '</b><small>' + (ctx.staff && b.companies ? esc(b.companies.name) + ' · ' : '') + 'Sent ' + esc(new Date(b.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })) + (b.uploader_name ? ' by ' + esc(b.uploader_name) : '') + '</small></span>' +
            '<span class="acts"><span class="st ' + (b.entered_at ? 'ok' : 'wait') + '">' + (b.entered_at ? 'Entered' : 'With our team') + '</span><button type="button" class="wbtn sm" data-open="' + esc(b.id) + '">Open</button>' +
            (ctx.staff && !b.entered_at ? '<button type="button" class="wbtn sm primary" data-done="' + esc(b.id) + '">Mark as entered</button>' : '') + '</span></li>';
        }).join('') + '</ul>' : '') + '</section>';
      var inp = $('bill-files'), drop = $('bill-drop');
      if (inp) inp.addEventListener('change', function () { send(Array.prototype.slice.call(inp.files)); });
      if (drop) {
        ['dragover', 'dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.toggle('is-over', ev === 'dragover'); }); });
        drop.addEventListener('drop', function (e) { send(Array.prototype.slice.call(e.dataTransfer.files)); });
      }
      el.querySelectorAll('[data-open]').forEach(function (b) {
        b.addEventListener('click', function () {
          var f = rows.filter(function (r) { return r.id === b.getAttribute('data-open'); })[0];
          c.storage.from('buyer-bills').createSignedUrl(f.path, 120, { download: f.name }).then(function (r) {
            if (r.error || !r.data) return draw(rows, 'We couldn\'t open that file. Try again.', true);
            window.open(r.data.signedUrl, '_blank', 'noopener');
          });
        });
      });
      el.querySelectorAll('[data-done]').forEach(function (b) {
        b.addEventListener('click', function () {
          c.from('buyer_bills').update({ entered_at: new Date().toISOString() }).eq('id', b.getAttribute('data-done')).then(function (r) {
            if (r.error) return draw(rows, 'We couldn\'t save that. Try again.', true);
            list().then(function (x) { draw(x); });
          });
        });
      });
    }
    function send(files) {
      if (!files.length) return;
      var wrong = files.filter(function (f) { return !OK_FILE.test(f.name) || f.size > MAX_FILE; })[0], n = 0, failed = 0, msg = el.querySelector('.drop-msg');
      if (wrong) { msg.className = 'pw-msg drop-msg bad'; msg.textContent = wrong.name + (wrong.size > MAX_FILE ? ' is over 20 MB.' : ' isn\'t a PDF or a photo.') + ' Nothing was sent.'; return; }
      msg.className = 'pw-msg drop-msg'; msg.textContent = 'Sending ' + files.length + (files.length === 1 ? ' file.' : ' files.');
      files.reduce(function (p, f) {
        return p.then(function () {
          var ext = f.name.split('.').pop().toLowerCase(), path = company + '/' + Date.now() + '-' + (n++) + '-' + (f.name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-100) || 'bill.' + ext), st = c.storage.from('buyer-bills');
          return st.upload(path, f, { contentType: MIME[ext], upsert: false }).then(function (r) {
            if (r.error) throw r.error;
            return c.from('buyer_bills').insert({ company_id: company, name: f.name.slice(0, 200), path: path, size: f.size }).then(function (q) { if (q.error) { st.remove([path]); throw q.error; } });
          }).catch(function () { failed++; });
        });
      }, Promise.resolve()).then(list).then(function (rows) {
        var ok = files.length - failed;
        draw(rows, failed ? (ok ? ok + ' sent. ' : '') + failed + (failed === 1 ? ' file' : ' files') + ' didn\'t go through. Try again.' : ok + (ok === 1 ? ' bill sent.' : ' bills sent.') + (ctx.staff ? '' : ' We\'ll enter the figures for you.'), failed > 0);
      }).catch(function () { msg.className = 'pw-msg drop-msg bad'; msg.textContent = 'That didn\'t go through. Try again.'; });
    }
    // Until the bucket exists, or if it can't be read, leave the email route only.
    list().then(function (rows) { if (company || rows.length) draw(rows); }, function () { el.innerHTML = ''; });
  }

  // ---------- loading ----------
  function load(ctx) {
    // In pages, because the database sends at most 1,000 rows at a time.
    var all = [], step = 500;
    function next() {
      return ctx.client.from('buyer_sites').select('id,company_id,name,record,checked_at,updated_at,companies(name)')
        .order('updated_at', { ascending: false }).order('id').range(all.length, all.length + step - 1)
        .then(function (r) {
          if (r.error) throw r.error;
          all = all.concat(r.data || []);
          return (r.data || []).length === step ? next() : all;
        });
    }
    return next();
  }
  function remembered() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function remember(id) { try { localStorage.setItem(KEY, id); } catch (e) { /* private window */ } }
  function label(ctx, s) { return (ctx.staff && s.companies ? s.companies.name + ' · ' : '') + s.name; }

  function noSites(ctx) {
    var full = ctx.staff || ctx.companyId;
    return '<section class="hero"><div><span class="k">Start here</span><h2>' + (ctx.staff ? 'Add a buyer\'s first site' : 'Add your first power bill') + '</h2><p>' +
      (full ? 'One recent bill is enough. You get what you pay for each unit, fixes that need no equipment, and the plan that would save the most.' : 'We are linking your account to your company. Until then, email us your bills and we\'ll enter them for you.') + '</p><div class="hero-act">' +
      (full ? '<a class="wbtn gold" href="/business/bills/?new=1">Enter a bill &rarr;</a>' : '') +
      '<a class="wbtn ' + (full ? 'ghost' : 'gold') + '" href="' + esc(B.mailto('Power bills' + (ctx.company ? ' for ' + ctx.company : ''))) + '">Email your bills &rarr;</a></div></div></section>';
  }

  function open(page, draw) {
    return B.boot(page).then(function (ctx) {
      if (!ctx) return null;
      var state = { ctx: ctx, sites: [], site: null, x: null, pay: null };
      live = state;
      state.setPay = function (id) {
        state.pay = id;
        try { sessionStorage.setItem(KEY + '-pay-' + state.site.id, id); } catch (e) { /* private window */ }
        show();
        var b = document.querySelector('[data-pay="' + id + '"]'); if (b) b.focus();
      };
      state.reload = function (id) {
        return load(ctx).then(function (sites) {
          state.sites = sites;
          var want = id || new URLSearchParams(location.search).get('site') || remembered();
          state.site = sites.filter(function (s) { return s.id === want; })[0] || sites[0] || null;
          show();
        });
      };
      function show() {
        var act = $('pw-actions');
        act.innerHTML = state.sites.length > 1 ? '<label class="pick"><span class="sr-only">Site</span><select id="site-pick">' + state.sites.map(function (s) {
          return '<option value="' + esc(s.id) + '"' + (s === state.site ? ' selected' : '') + '>' + esc(label(ctx, s)) + '</option>';
        }).join('') + '</select></label>' : '';
        if (state.sites.length > 1) $('site-pick').addEventListener('change', function () {
          var id = this.value;
          state.site = state.sites.filter(function (s) { return s.id === id; })[0];
          remember(id);
          if (location.search) history.replaceState(null, '', location.pathname);
          show();
        });
        if (state.site) {
          remember(state.site.id);
          // A record the engine can't read shouldn't take the whole page down.
          var asked = new URLSearchParams(location.search).get('pay'), payKey = KEY + '-pay-' + state.site.id;
          try { if (PAY[asked]) { sessionStorage.setItem(payKey, asked); history.replaceState(null, '', location.pathname); } state.pay = sessionStorage.getItem(payKey); } catch (e) { state.pay = asked; }
          try { state.x = work(state.site.record, state.pay); } catch (e) { state.x = { error: 'unreadable' }; }
        } else state.x = null;
        draw(state);
      }
      return state.reload().then(function () { return state; });
    }).catch(function () {
      $('portal').innerHTML = '<div class="surface"><p class="s-empty">We couldn\'t load your sites. Refresh the page to try again.</p></div>';
      return null;
    });
  }

  // Draws a results page, or says why it can't.
  function results(page, sub, html) {
    return open(page, function (state) {
      var el = $('portal');
      if (!state.site) { el.innerHTML = noSites(state.ctx) + '<div id="bills"></div>'; bills(state.ctx, $('bills')); return; }
      $('pw-sub').textContent = label(state.ctx, state.site) + '. ' + sub;
      if (state.x.error) { el.innerHTML = '<div class="surface"><p class="s-empty">We can\'t work out this site from what is saved. <a href="/business/bills/?edit=1">Check its figures</a>, starting with the monthly units.</p></div>'; return; }
      el.innerHTML = html(state);
    });
  }

  window.L2G_SITES = {
    open: open, results: results, work: work, measures: measures, load: load, label: label, noSites: noSites, bills: bills, planText: planText, years: years, fix: fix, noFix: noFix, paySwitch: paySwitch, PAY: PAY, caveats: caveats, alertBox: alertBox,
    MON: MON, DAY: DAY, num: num, inr: inr, rate: rate, pct: pct, kwp: kwp, kwh: kwh, clock: clock,
    surface: surface, hero: hero, summary: summary, bar: bar, key: key, columns: columns, table: table, list: list
  };
})();
