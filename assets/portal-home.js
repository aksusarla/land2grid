// Partner workspace overview (/workspace/): what land2grid needs from the
// partner, sites open to them, then a card for each of their projects. /workspace/?project=<id>
// opens one project: where it sits on its state's roadmap, what happens
// next, what to have ready and its shared links.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');

  P.boot('home', root).then(function (ctx) {
    if (!ctx) return;
    var projects = ctx.projects;
    if (!projects.length) {
      P.setHead({ title: 'Overview', sub: 'Projects you take up with us will show here.' });
      root.innerHTML = '<div id="sites-band"></div><section class="surface nexts"><a href="/workspace/screening/"><b>Have your own site?</b><span>Send it to us for a grid and land check &rarr;</span></a>' +
        '<a href="/workspace/estimator/"><b>What would the fees be?</b><span>Published charges for your MW, state by state &rarr;</span></a></section>' +
        '<p class="early">Expecting to see a project here? Ask your land2grid contact to add you to it.</p>';
      sitesBand(ctx);
      return;
    }
    var states = [];
    projects.forEach(function (p) { if (states.indexOf(p.state) === -1) states.push(p.state); });
    root.innerHTML = '<div class="surface"><p class="s-empty">Loading your projects&hellip;</p></div>';

    Promise.all([
      ctx.client.from('documents').select('*').then(function (r) { return r.error ? null : r.data || []; }, function () { return null; }),
      ctx.client.from('project_updates').select('*').in('project_id', projects.map(function (p) { return p.id; }))
        .order('created_at', { ascending: false }).limit(5).then(function (r) { return r.error ? null : (r.data || []); }, function () { return null; }),
      Promise.all(states.map(function (s) { return P.stateData(s); }))
    ]).then(function (r) {
      ctx._recent = r[1];
      ctx._linksFailed = !r[0];
      var docsBy = {};
      (r[0] || []).forEach(function (d) { (docsBy[d.project_id] = docsBy[d.project_id] || []).push(d); });
      var dataBy = {};
      states.forEach(function (s, i) { dataBy[s] = r[2][i]; });
      projects.forEach(function (p) {
        p._map = dataBy[p.state] ? P.roadmap(dataBy[p.state], p._step) : null;
        p._mapFailed = !p._map && P.stateFailed(p.state);
      });
      var want = new URLSearchParams(location.search).get('project');
      var one = want && projects.filter(function (p) { return String(p.id) === want; })[0];
      if (one) renderProject(ctx, one, docsBy[one.id] || []);
      else render(ctx, projects, states, docsBy);
    });
  });

  function bar(pct, label) {
    return '<div class="bar" role="img" aria-label="' + esc(label) + '"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div>';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function projectHref(p) { return '/workspace/?project=' + encodeURIComponent(p.id); }
  function docsHref(p) { return '/workspace/documents/?project=' + encodeURIComponent(p.id); }
  function badge(p) {
    return p.badge ? '<span class="st ' + (p.badge_done ? 'ok' : 'wait') + '">' + esc(p.badge) + '</span>' : '';
  }

  // What the partner should have ready: the documents the current step
  // asks for, and the next steps' if the current one asks for none.
  function needs(m) {
    if (!m || !m.has) return [];
    var list = (m.current.give || []).map(function (g) { return { item: g, step: m.current }; });
    if (!list.length) {
      m.next.forEach(function (n) { (n.give || []).forEach(function (g) { list.push({ item: g, step: n }); }); });
    }
    return list;
  }


  // What the partner has to do now, ahead of everything else on the page.
  function waiting(projects) {
    var items = [];
    projects.forEach(function (p) {
      needs(p._map).forEach(function (x) { items.push({ p: p, x: x }); });
    });
    // Roadmaps that didn't load may ask for something, so don't say
    // there's nothing to do.
    if (!items.length && projects.some(function (p) { return p._mapFailed; })) return '';
    if (!items.length) return '<section class="surface wait-on wait-clear"><div class="s-head"><h2>Waiting on you</h2>' +
      '<small>Nothing right now. We\'ll show it here when a step needs something from you.</small></div></section>';
    var show = items.slice(0, 6);
    return '<section class="surface wait-on"><div class="s-head"><h2>Waiting on you</h2><small>' +
      plural(items.length, 'item', 'items') + ' to keep your projects moving</small></div><ul class="wait-grid">' +
      show.map(function (o) {
        return '<li><span class="wait-p">' + esc(o.p.name) + ' &middot; step ' + o.x.step.num + '</span>' +
          '<b>' + esc(o.x.item) + '</b><small>For ' + esc(o.x.step.title) + '</small>' +
          '<a class="wbtn primary sm" href="' + esc(docsHref(o.p)) + '">Upload &rarr;</a></li>';
      }).join('') + '</ul>' +
      (items.length > show.length ? '<p class="s-empty"><a class="wlink" href="/workspace/documents/">See all ' + items.length + ' in Documents &rarr;</a></p>' : '') +
      '</section>';
  }

  // How far a workstream has got, from the words our team typed.
  // 0 not started, 1 under way, 2 done. Unfamiliar words read as 1.
  function level(t) {
    t = String(t || '').trim();
    if (!t || /^(-|–|to be acquired|yet to|not )/i.test(t)) return 0;
    if (/^(acquired|secured|owned|registered|leased|granted|approved|signed)\b/i.test(t)) return 2;
    return 1;
  }
  function stat(k, t, lv) {
    return '<span class="ws-st"><i class="pips p' + lv + '" aria-hidden="true"><u></u><u></u></i><span><small>' + k + '</small>' + esc(t || 'Not started') + '</span></span>';
  }

  // One card a project: the three things that decide whether it gets built,
  // then the roadmap step once our team has set it.
  function projectCards(projects, team) {
    return '<div class="sec-h"><h2>' + (team ? 'Projects' : 'Your projects') + '</h2></div><div class="cards">' + projects.map(function (p) {
      var m = p._map, has = m && m.has, n = has ? needs(m).length : 0, days = has ? P.daysSince(p._stepSince) : null;
      return '<a class="pcard" href="' + esc(projectHref(p)) + '"><header><span><b>' + esc(p.name) + '</b><small>' + esc(p.state) + '</small></span><span class="mw">' + esc(P.fmtNum(p.capacity, 1)) + '<small>MW</small></span></header>' +
        '<div class="ws-sts">' + stat('Land', p.land, level(p.land)) + stat('Grid', p.connectivity, level(p.connectivity)) + stat('Power buyer', p.ppa, level(p.ppa)) + '</div>' +
        (has ? '<div class="now-l"><small>Step ' + m.current.num + ' of ' + m.total + (days != null ? ', ' + (days ? plural(days, 'day', 'days') : 'since today') : '') + '</small><b>' + esc(m.current.title) + '</b>' + bar(m.pct, m.pct + '% of the roadmap done') + '</div>' : '') +
        '<footer><span>Updated ' + esc(P.fmtDate(p.last_updated)) + '</span>' + (team ? '' : n ? '<span class="st you">' + plural(n, 'item', 'items') + ' needed</span>' : '<span>' + (p._mapFailed ? 'Roadmap couldn\'t load' : 'Nothing needed from you') + '</span>') + '</footer></a>';
    }).join('') + '</div>';
  }

  // The offer, ahead of the paperwork: sites a partner can take up now.
  function sitesBand(ctx) {
    return ctx.client.rpc('available_sites').then(function (r) { return r.error ? null : r.data || []; }, function () { return null; }).then(function (list) {
      var el = document.getElementById('sites-band');
      if (!el || !list) return;
      var mw = list.reduce(function (a, s) { return a + Number(s.capacity_mw || 0); }, 0), states = list.map(function (s) { return s.state; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
      el.innerHTML = '<section class="hero one"><div><span class="k">Available sites</span><h2>' + (list.length ? plural(list.length, 'site', 'sites') + ', ' + esc(P.fmtNum(mw)) + ' MW, open to partners now' : 'Looking for your next site?') + '</h2><p>' +
        (list.length ? 'In ' + states.map(esc).join(', ') + '. See how far land, grid and buyer have got, and ask us for the details.' : 'See where our pipeline is, state by state, and tell us what you want to build.') + '</p></div>' +
        '<div class="hero-act"><a class="wbtn gold" href="/workspace/sites/">' + (list.length ? 'See the sites' : 'See the pipeline') + ' &rarr;</a></div></section>';
    });
  }

  function updateTitle(u, p) {
    var t = u.title;
    if (u.kind === 'step' && p && p._map && u.meta && u.meta.step) {
      var s = p._map.steps.filter(function (x) { return x.id === u.meta.step; })[0];
      if (s) t = 'Moved to step ' + s.num + ', ' + s.title;
    }
    return t;
  }
  function shortDate(d) {
    var t = new Date(d);
    return isNaN(t) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function recent(ctx, projects, only) {
    var byId = {};
    projects.forEach(function (p) { byId[p.id] = p; });
    var list = (ctx._recent || []).filter(function (u) { return !only || u.project_id === only; });
    var h = '<section class="surface"><div class="s-head"><h2>Latest updates</h2><a class="wlink" href="/workspace/updates/">All updates</a></div>';
    if (ctx._recent === null) return h + '<p class="s-empty">We couldn\'t load the latest updates. Refresh the page to try again.</p></section>';
    if (!list.length) return h + '<p class="s-empty">No updates yet.</p></section>';
    return h + '<ul class="feed">' + list.map(function (u) {
      var p = byId[u.project_id];
      return '<li><time datetime="' + esc(u.created_at) + '">' + esc(shortDate(u.created_at)) + '</time><span>' + esc(updateTitle(u, p)) +
        (p && !only ? '<small>' + esc(p.name) + '</small>' : '') + '</span></li>';
    }).join('') + '</ul></section>';
  }

  // Said once at the top when a state's roadmap didn't load.
  function mapNotice(projects) {
    var st = [];
    projects.forEach(function (p) { if (p._mapFailed && st.indexOf(p.state) === -1) st.push(p.state); });
    return st.length ? '<section class="surface" id="map-failed"><p class="s-empty">' +
      P.retryHtml('We couldn\'t load the roadmap for ' + st.join(', ') + ', so progress and what\'s needed from you may be missing below.') + '</p></section>' : '';
  }
  function wireNotice() {
    P.onRetry(document.getElementById('map-failed'), function () { location.reload(); });
  }

  function render(ctx, projects, states, docsBy) {
    var mw = projects.reduce(function (a, p) { return a + (Number(p.capacity) || 0); }, 0), ask = !ctx.team && projects.some(function (p) { return needs(p._map).length; });
    P.setHead({
      sub: plural(projects.length, 'project', 'projects') + ', ' + esc(P.fmtNum(mw, 1)) + ' MW, in ' + states.map(esc).join(', ') + '.',
      actions: ctx.team ? '' : '<a class="wbtn" href="/workspace/documents/">Upload a document</a>'
    });
    root.innerHTML = mapNotice(projects) + (ask ? waiting(projects) : '') + (ctx.team ? '' : '<div id="sites-band"></div>') + projectCards(projects, ctx.team) +
      (!ctx._recent || ctx._recent.length ? recent(ctx, projects) : '');
    wireNotice();
    if (!ctx.team) sitesBand(ctx);
  }

  // ---------------- One project ----------------
  function renderProject(ctx, p, docs) {
    var m = p._map, has = m && m.has;
    P.setHead({
      title: p.name,
      sub: '<span class="p-meta"><span>' + esc(p.state) + '</span><span>' + esc(P.fmtNum(p.capacity, 1)) + ' MW</span>' + badge(p) +
        '<span>Updated ' + esc(P.fmtDate(p.last_updated)) + '</span></span>',
      actions: (m ? '<button type="button" class="wbtn" id="pw-roadmap">Full roadmap</button>' : '') +
        (ctx.team ? '' : '<a class="wbtn primary" href="' + esc(docsHref(p)) + '">Documents</a>'),
      crumbs: '<a href="/workspace/">Overview</a><span aria-hidden="true">/</span><b>' + esc(p.name) + '</b>'
    });

    var ws = '<div class="wstreams">' +
      '<div><div class="k">Land</div><div class="v">' + esc(p.land || '–') + '</div></div>' +
      '<div><div class="k">Grid connectivity</div><div class="v">' + esc(p.connectivity || '–') + '</div></div>' +
      '<div><div class="k">Power purchase (PPA)</div><div class="v">' + esc(p.ppa || '–') + '</div></div></div>';

    var left = '';
    if (has) {
      var c = m.current, days = P.daysSince(p._stepSince);
      left += '<section class="surface"><div class="s-head"><h2>Current step</h2><small>Step ' + c.num + ' of ' + m.total + ' &middot; ' + m.pct + '% of the roadmap done</small></div>' +
        '<div class="s-body">' + (c.laneName ? '<div class="eyebrow-s">' + esc(c.laneName) + '</div>' : '') +
        '<div class="now-title">' + esc(c.title) + '</div><dl class="kv">' +
        (c.who ? '<dt>With</dt><dd>' + esc(c.who) + '</dd>' : '') +
        (c.time ? '<dt>Time limit</dt><dd>' + esc(c.time) + '</dd>' : '') +
        (days != null ? '<dt>In this step</dt><dd>' + (days === 0 ? 'Since today' : plural(days, 'day', 'days') + ', since ' + esc(P.fmtDate(p._stepSince))) + '</dd>' : '') +
        (m.next.length ? '<dt>Next</dt><dd>' + m.next[0].num + '. ' + esc(m.next[0].title) + '</dd>' : '') +
        '</dl>' + (c.risk ? '<p class="note"><b>Watch.</b> ' + esc(c.risk) + '</p>' : '') + '</div>' + ws + '</section>';
      left += '<section class="surface"><div class="s-head"><h2>Progress by workstream</h2><small>Steps done in each lane</small></div>' +
        '<div class="s-body"><ul class="lanes">' + m.lanes.map(function (l) {
          return '<li><span>' + esc(l.name) + '</span>' + bar(l.total ? l.done / l.total * 100 : 0, l.name + ': ' + l.done + ' of ' + l.total + ' steps') +
            '<span class="n">' + l.done + ' / ' + l.total + '</span></li>';
        }).join('') + '</ul></div></section>';
    } else {
      left += '<section class="surface"><div class="s-head"><h2>Where it stands</h2></div>' + ws.replace('class="wstreams"', 'class="wstreams first"') + '<p class="s-empty">' +
        (m ? 'The ' + esc(p.state) + ' roadmap has ' + m.total + ' steps from land to first power. Your land2grid contact hasn\'t set this project\'s step yet.'
           : p._mapFailed ? 'Progress will show once the ' + esc(p.state) + ' roadmap loads.'
           : 'The ' + esc(p.state) + ' roadmap isn\'t published yet, so progress can\'t be shown.') + '</p></section>';
    }

    var right = '';
    var nd = needs(m);
    if (!ctx.team) right += '<section class="surface"><div class="s-head"><h2>To have ready</h2><small>' + (p._mapFailed ? '' : plural(nd.length, 'item', 'items')) + '</small></div>' +
      (p._mapFailed ? '<p class="s-empty">This will show once the roadmap loads.</p>' : nd.length ? '<ul class="att">' + nd.map(function (x) {
        return '<li><span><b>' + esc(x.item) + '</b><small>For step ' + x.step.num + ', ' + esc(x.step.title) + '</small></span>' +
          '<a class="wbtn sm" href="' + esc(docsHref(p)) + '">Upload</a></li>';
      }).join('') + '</ul>' : '<p class="s-empty">Nothing is asked of you on the current step.</p>') + '</section>';
    if (has && m.next.length) {
      var left_ = m.total - m.done - 1 - m.next.length;
      right += '<section class="surface"><div class="s-head"><h2>Coming up</h2></div><ol class="wsteps">' + m.next.map(function (n, i) {
        return '<li><span class="i">' + n.num + '</span><span>' + esc(n.title) + (n.time ? '<small>' + esc(n.time) + '</small>' : '') + '</span>' +
          '<span class="st idle">' + (i === 0 ? 'Next' : 'Later') + '</span></li>';
      }).join('') + (left_ > 0 ? '<li><span class="i"></span><span class="sub" style="color:var(--w-ink-3)">' + plural(left_, 'more step', 'more steps') + ' to first power</span><span></span></li>' : '') +
        '</ol></section>';
    }
    if (!ctx.team) right += '<section class="surface"><div class="s-head"><h2>Shared links</h2></div>' +
      (docs.length ? '<ul class="att">' + docs.map(function (d) {
        var safe = /^https?:\/\//i.test(d.url || '') ? d.url : '#';
        return '<li><span><b>' + esc(d.name) + '</b></span><a class="wbtn sm" href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">Open</a></li>';
      }).join('') + '</ul>' : '<p class="s-empty">' + (ctx._linksFailed ? 'We couldn\'t load the shared links. Refresh the page to try again.' : 'No links shared yet.') + '</p>') + '</section>';
    right += recent(ctx, ctx.projects, p.id);

    root.innerHTML = mapNotice([p]) + '<div class="grid2"><div>' + left + '</div><div>' + right + '</div></div>';
    wireNotice();
    var rb = document.getElementById('pw-roadmap');
    if (rb) rb.addEventListener('click', function () { window.L2G_WORKFLOW.open({ projectId: p.id }); });
  }
})();
