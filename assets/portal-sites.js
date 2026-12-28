// Partner workspace: available sites (/workspace/sites/).
//
// Sites our team has opened to partners: state, MW and how far land, grid
// and buyer have got. The database never sends a name, place or substation
// (public.available_sites). A partner asks about a site or a state, and
// reads our reply here. Staff choose which sites to open, and reply.
(function () {
  var P = window.L2G_PORTAL, esc = P.esc, root = document.getElementById('portal');
  var ctx, sites = [], states = [], asked = [], filter = { state: '', mw: 0 };
  var STATUS = { new: ['Sent', 'wait'], talking: ['In discussion', 'wait'], shared: ['Details shared', 'ok'], closed: ['Closed', 'idle'] };

  P.boot('sites', root).then(function (c) { if (!c) return; ctx = c; load(); });

  function load() {
    var c = ctx.client;
    return Promise.all([
      c.rpc('available_sites'), c.rpc('public_pipeline_summary'),
      c.from('site_requests').select('*').order('created_at', { ascending: false }).limit(200)
    ]).then(function (r) {
      r.forEach(function (x) { if (x.error) throw x.error; });
      sites = r[0].data || []; states = r[1].data || []; asked = r[2].data || [];
      render();
    }).catch(function () {
      root.innerHTML = '<div class="surface"><p class="s-empty">We can\'t show the sites right now. Refresh the page, or tell us your MW and your state at <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.</p></div>';
    });
  }

  function plural(n, a) { return n + ' ' + a + (n === 1 ? '' : 's'); }
  function openAsk(id) { return asked.filter(function (r) { return r.project_id === id && r.status !== 'closed' && r.created_by === ctx.session.user.id; })[0]; }
  function lane(k, s) {
    return '<li class="p' + (s.level | 0) + '"><i class="pips p' + (s.level | 0) + '" aria-hidden="true"><u></u><u></u></i><span><small>' + k + '</small>' + esc(s.text) + '</span></li>';
  }
  function askForm(attrs, label, hint) {
    return '<form class="ask-f" ' + attrs + ' hidden><label>' + label + ' <small>optional</small><textarea name="message" rows="2" maxlength="2000" placeholder="' + hint + '"></textarea></label>' +
      '<div class="acts"><button class="wbtn primary" type="submit">Send</button><button class="wbtn" type="button" data-cancel>Cancel</button></div><span class="pw-msg" role="status"></span></form>';
  }

  function card(s) {
    var q = openAsk(s.id);
    return '<article class="pcard site"><header><span><b>' + esc(s.state) + '</b><small>Site ' + esc(s.ref) + '</small></span><span class="mw">' + esc(P.fmtNum(s.capacity_mw, 1)) + '<small>MW</small></span></header>' +
      '<ul class="ws-sts">' + lane('Land', s.land) + lane('Grid', s.grid) + lane('Power buyer', s.buyer) + '</ul>' +
      '<footer><span>' + (s.updated ? 'Updated ' + esc(P.fmtDate(s.updated)) : '') + '</span>' + (ctx.staff ? '' : q ? '<span class="st ok">You asked on ' + esc(P.fmtDate(q.created_at)) + '</span>' : '<button type="button" class="wbtn primary sm" data-ask aria-expanded="false">Ask for details</button>') + '</footer>' +
      (q || ctx.staff ? '' : askForm('data-site="' + esc(s.id) + '" data-state="' + esc(s.state) + '"', 'What would you like to know?', 'Location, title papers, load flow study, price')) + '</article>';
  }

  // Everything else in the pipeline, as totals only.
  function rest() {
    var open = {}, own = {};
    sites.forEach(function (s) { (open[s.state] = open[s.state] || { n: 0, mw: 0 }).n++; open[s.state].mw += Number(s.capacity_mw); });
    if (!ctx.staff) ctx.projects.forEach(function (p) { (own[p.state] = own[p.state] || { n: 0, mw: 0 }).n++; own[p.state].mw += Number(p.capacity); });
    return states.map(function (s) {
      var a = open[s.state] || { n: 0, mw: 0 }, b = own[s.state] || { n: 0, mw: 0 };
      return { state: s.state, n: s.projects - a.n - b.n, mw: Number(s.capacity_mw) - a.mw - b.mw };
    }).filter(function (s) { return s.n > 0; });
  }

  function render() {
    var show = sites.filter(function (s) { return (!filter.state || s.state === filter.state) && Number(s.capacity_mw) >= filter.mw; });
    var names = sites.map(function (s) { return s.state; }).filter(function (s, i, a) { return a.indexOf(s) === i; }), more = rest(), h = '';
    if (ctx.staff) h += staffPick();
    if (sites.length > 3) h += '<div class="filters"><label>State <select id="f-state"><option value="">All states</option>' + names.map(function (n) { return '<option' + (n === filter.state ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' +
      '<label>Size <select id="f-mw">' + [[0, 'Any size'], [25, '25 MW or more'], [50, '50 MW or more'], [100, '100 MW or more']].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === filter.mw ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label><span>' + plural(show.length, 'site') + '</span></div>';
    h += show.length ? '<div class="cards">' + show.map(card).join('') + '</div><p class="legend"><i class="pips p0"><u></u><u></u></i>Not started <i class="pips p1"><u></u><u></u></i>Under way <i class="pips p2"><u></u><u></u></i>Done</p>'
      : '<section class="surface"><p class="s-empty">' + (sites.length ? 'No open site matches that. Try a smaller size or another state.' : ctx.staff ? 'No site is open to partners yet. Tick the ones to show above.' : 'No site is open right now. Tell us your MW and your state below, and we\'ll come to you first.') + '</p></section>';
    if (!ctx.staff) h += (more.length ? '<section class="surface"><div class="s-head"><h2>' + (sites.length ? 'Also in our pipeline' : 'Where our pipeline is') + '</h2><small>Not open yet. Ask, and we\'ll tell you when one is</small></div><ul class="att states">' + more.map(function (s) {
      return '<li><span><b>' + esc(s.state) + '</b><small>' + plural(s.n, 'project') + ', ' + esc(P.fmtNum(s.mw)) + ' MW</small></span><button type="button" class="wbtn sm" data-ask aria-expanded="false">Ask about ' + esc(s.state) + '</button>' +
        askForm('data-state="' + esc(s.state) + '"', 'What do you want to build there?', 'MW, solar or wind, when you want to start') + '</li>';
    }).join('') + '</ul></section>' : '') + '<p class="early">Building somewhere else, or have your own land? <a href="/workspace/screening/">Send us the site</a> and we\'ll check land and grid.</p>';
    h += requests();
    root.innerHTML = h;
    wire();
  }

  function requests() {
    if (!asked.length) return '';
    return '<section class="surface"><div class="s-head"><h2>' + (ctx.staff ? 'Requests from partners' : 'What you asked') + '</h2></div><ul class="att">' + asked.map(function (r) {
      var s = STATUS[r.status] || [r.status, ''];
      return '<li class="req"><span><b>' + esc(r.state) + (r.capacity_mw ? ', ' + esc(P.fmtNum(r.capacity_mw, 1)) + ' MW' : '') + (r.site_ref ? ' (site ' + esc(r.site_ref) + ')' : '') + '</b><small>' + esc(P.fmtDate(r.created_at)) + ', ' + esc(r.requester_name || '') + (ctx.staff ? ' (' + esc(r.requester_email || '') + ')' : '') + '</small>' +
        (r.message ? '<p>' + esc(r.message) + '</p>' : '') + (r.response && !ctx.staff ? '<div class="pw-req-reply"><span class="pw-label">land2grid</span>' + esc(r.response) + '</div>' : '') + '</span><span class="st ' + s[1] + '">' + esc(s[0]) + '</span>' +
        (ctx.staff ? '<form class="pw-req-staff" data-id="' + esc(r.id) + '"><select name="status" aria-label="Status">' + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (k === r.status ? ' selected' : '') + '>' + STATUS[k][0] + '</option>'; }).join('') +
          '</select><input name="response" maxlength="4000" placeholder="Reply to the partner" aria-label="Reply to the partner" value="' + esc(r.response || '') + '"><button class="wbtn primary" type="submit">Save</button><span class="pw-msg" role="status"></span></form>' : '') + '</li>';
    }).join('') + '</ul></section>';
  }

  // Staff: which unassigned projects partners can see.
  function staffPick() {
    var free = ctx.projects.filter(function (p) { return !p.company_id; });
    return '<section class="surface"><div class="s-head"><h2>Open to partners</h2><small>Partners see state, MW and progress only. Never the name, place or substation</small></div><div class="picks">' + free.map(function (p) {
      return '<label><input type="checkbox" data-list="' + esc(p.id) + '"' + (p.listed ? ' checked' : '') + '><span><b>' + esc(p.name) + '</b><small>' + esc(p.state) + ', ' + esc(P.fmtNum(p.capacity, 1)) + ' MW</small></span></label>';
    }).join('') + '</div><p class="pw-msg drop-msg" id="pick-msg" role="status"></p></section>';
  }

  function wire() {
    var fs = document.getElementById('f-state'), fm = document.getElementById('f-mw');
    if (fs) fs.addEventListener('change', function () { filter.state = fs.value; render(); document.getElementById('f-state').focus(); });
    if (fm) fm.addEventListener('change', function () { filter.mw = +fm.value; render(); document.getElementById('f-mw').focus(); });
    root.querySelectorAll('[data-ask]').forEach(function (b) {
      var f = b.closest('.pcard, li').querySelector('.ask-f');
      b.addEventListener('click', function () { f.hidden = false; b.hidden = true; b.setAttribute('aria-expanded', 'true'); f.elements.message.focus(); });
      f.querySelector('[data-cancel]').addEventListener('click', function () { f.hidden = true; b.hidden = false; b.setAttribute('aria-expanded', 'false'); b.focus(); });
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = f.querySelector('.pw-msg'), go = f.querySelector('[type=submit]');
        go.disabled = true; m.className = 'pw-msg'; m.textContent = 'Sending.';
        ctx.client.from('site_requests').insert({ project_id: f.getAttribute('data-site') || null, state: f.getAttribute('data-state'), message: f.elements.message.value.trim() || null }).then(function (r) {
          if (r.error) throw r.error;
          return load();
        }).catch(function (err) { go.disabled = false; m.className = 'pw-msg bad'; m.textContent = err && /site_not_available/.test(err.message || '') ? 'This site has just been taken off the list.' : 'That didn\'t go through. Try again.'; });
      });
    });
    root.querySelectorAll('[data-list]').forEach(function (c) {
      c.addEventListener('change', function () {
        var id = c.getAttribute('data-list'), m = document.getElementById('pick-msg');
        ctx.client.from('projects').update({ listed: c.checked }).eq('id', id).then(function (r) {
          if (r.error) { c.checked = !c.checked; m.className = 'pw-msg drop-msg bad'; m.textContent = 'We couldn\'t save that. Try again.'; return; }
          ctx.projects.forEach(function (p) { if (p.id === id) p.listed = c.checked; });
          load();
        });
      });
    });
    root.querySelectorAll('.pw-req-staff').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = f.querySelector('.pw-msg');
        ctx.client.from('site_requests').update({ status: f.elements.status.value, response: f.elements.response.value.trim() || null }).eq('id', f.getAttribute('data-id')).then(function (r) {
          m.className = 'pw-msg' + (r.error ? ' bad' : ''); m.textContent = r.error ? 'We couldn\'t save that.' : 'Saved. The partner can see it now.';
        });
      });
    });
  }
})();
