// Partner workspace overview (documents.html): every project the
// account can see as one table, what land2grid needs from the partner,
// the latest updates and the state roadmaps. documents.html?project=<id>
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
      root.innerHTML = '<div class="surface"><p class="s-empty">Your login isn\'t linked to any projects yet. ' +
        'Ask your land2grid contact to add you, or write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.</p></div>';
      return;
    }
    var states = [];
    projects.forEach(function (p) { if (states.indexOf(p.state) === -1) states.push(p.state); });
    root.innerHTML = '<div class="surface"><p class="s-empty">Loading your projects&hellip;</p></div>';

    Promise.all([
      ctx.client.from('documents').select('*').then(function (r) { return r.data || []; }, function () { return []; }),
      ctx.client.from('project_updates').select('*').in('project_id', projects.map(function (p) { return p.id; }))
        .order('created_at', { ascending: false }).limit(5).then(function (r) { return r.error ? null : (r.data || []); }, function () { return null; }),
      Promise.all(states.map(function (s) { return P.stateData(s); }))
    ]).then(function (r) {
      ctx._recent = r[1];
      var docsBy = {};
      r[0].forEach(function (d) { (docsBy[d.project_id] = docsBy[d.project_id] || []).push(d); });
      var dataBy = {};
      states.forEach(function (s, i) { dataBy[s] = r[2][i]; });
      projects.forEach(function (p) {
        p._map = dataBy[p.state] ? P.roadmap(dataBy[p.state], p._step) : null;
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
  function projectHref(p) { return 'documents.html?project=' + encodeURIComponent(p.id); }
  function docsHref(p) { return 'portal-documents.html?project=' + encodeURIComponent(p.id); }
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

  function summary(projects, states, team) {
    var mw = 0, tracked = 0, pctSum = 0, done = 0, total = 0, need = 0, needP = 0;
    projects.forEach(function (p) {
      mw += Number(p.capacity) || 0;
      if (p._map && p._map.has) {
        tracked++;
        pctSum += p._map.pct;
        done += p._map.done;
        total += p._map.total;
        var n = needs(p._map).length;
        need += n;
        if (n) needP++;
      }
    });
    var off = projects.length - tracked;
    var cells = [
      ['Projects', String(projects.length), '', off ? plural(off, 'project', 'projects') + ' not yet marked on a roadmap' : 'All marked on their state roadmap', ''],
      ['Capacity', P.fmtNum(mw, 1), 'MW', 'Across ' + plural(states.length, 'state', 'states'), ''],
      ['Roadmap progress', tracked ? String(Math.round(pctSum / tracked)) : '–', tracked ? '% average' : '', tracked ? done + ' of ' + total + ' steps done' : 'Not marked yet', ''],
      ['To have ready', String(need), need === 1 ? 'item' : 'items', need ? 'For the current step on ' + plural(needP, 'project', 'projects') : 'Nothing asked of you right now', need ? ' you' : '']
    ];
    // The land, legal and finance teams don't collect partner documents.
    if (team) cells.pop();
    return '<div class="surface summary">' + cells.map(function (c) {
      return '<div><div class="k">' + esc(c[0]) + '</div><div class="v">' + esc(c[1]) + (c[2] ? '<small>' + esc(c[2]) + '</small>' : '') + '</div>' +
        '<div class="d' + c[4] + '">' + esc(c[3]) + '</div></div>';
    }).join('') + '</div>';
  }

  function projectTable(projects, team) {
    return '<section class="surface"><div class="s-head"><h2>Projects</h2><small>Select a project to open it</small></div>' +
      '<div style="overflow-x:auto"><table class="tbl"><thead><tr><th scope="col">Project</th><th scope="col" class="num">MW</th><th scope="col">Stage</th>' +
      '<th scope="col">Roadmap</th><th scope="col" class="hm">Current step</th><th scope="col" class="hm num">Days in step</th>' +
      (team ? '' : '<th scope="col" class="hm">From you</th>') + '<th scope="col" class="hm">Updated</th></tr></thead><tbody>' +
      projects.map(function (p) {
        var m = p._map, has = m && m.has;
        var days = has ? P.daysSince(p._stepSince) : null;
        var n = has ? needs(m).length : 0;
        return '<tr class="row" data-href="' + esc(projectHref(p)) + '">' +
          '<td><a class="name" href="' + esc(projectHref(p)) + '">' + esc(p.name) + '</a><span class="sub">' + esc(p.state) + '</span></td>' +
          '<td class="num">' + esc(P.fmtNum(p.capacity, 1)) + '</td>' +
          '<td>' + badge(p) + '</td>' +
          '<td><div class="prog">' + bar(has ? m.pct : 0, has ? m.pct + '% of the roadmap done' : 'Not marked yet') +
            '<span>' + (has ? 'Step ' + m.current.num + ' of ' + m.total : (m ? 'Not marked yet' : 'No roadmap yet')) + '</span></div></td>' +
          '<td class="hm">' + (has ? esc(m.current.title) + (m.current.who ? '<span class="sub">' + esc(m.current.who) + '</span>' : '') : '<span class="sub">' + esc(p.land || '') + '</span>') + '</td>' +
          '<td class="hm num">' + (days != null ? days : '&ndash;') + '</td>' +
          (team ? '' : '<td class="hm">' + (n ? '<span class="st you">' + plural(n, 'item', 'items') + '</span>' : '<span class="st idle">Nothing now</span>') + '</td>') +
          '<td class="hm">' + esc(P.fmtDate(p.last_updated)) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  function attention(projects) {
    var items = [];
    projects.forEach(function (p) {
      needs(p._map).forEach(function (x) { items.push({ p: p, x: x }); });
    });
    var h = '<section class="surface"><div class="s-head"><h2>To have ready</h2><small>' + plural(items.length, 'item', 'items') + '</small></div>';
    if (!items.length) return h + '<p class="s-empty">Nothing is asked of you on the current steps.</p></section>';
    return h + '<ul class="att">' + items.slice(0, 8).map(function (o) {
      return '<li><span><b>' + esc(o.x.item) + '</b><small>' + esc(o.p.name) + ' &middot; for step ' + o.x.step.num + ', ' + esc(o.x.step.title) + '</small></span>' +
        '<a class="wbtn sm" href="' + esc(docsHref(o.p)) + '">Upload</a></li>';
    }).join('') + '</ul>' +
      (items.length > 8 ? '<p class="s-empty"><a class="wlink" href="portal-documents.html">See all ' + items.length + ' in Documents</a></p>' : '') + '</section>';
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
    var h = '<section class="surface"><div class="s-head"><h2>Latest updates</h2><a class="wlink" href="portal-updates.html">All updates</a></div>';
    if (ctx._recent === null) return h + '<p class="s-empty">Updates aren\'t switched on yet.</p></section>';
    if (!list.length) return h + '<p class="s-empty">No updates yet.</p></section>';
    return h + '<ul class="feed">' + list.map(function (u) {
      var p = byId[u.project_id];
      return '<li><time datetime="' + esc(u.created_at) + '">' + esc(shortDate(u.created_at)) + '</time><span>' + esc(updateTitle(u, p)) +
        (p && !only ? '<small>' + esc(p.name) + '</small>' : '') + '</span></li>';
    }).join('') + '</ul></section>';
  }

  function render(ctx, projects, states, docsBy) {
    var tracked = projects.filter(function (p) { return p._map && p._map.has; }).length;
    P.setHead({
      sub: plural(projects.length, 'project', 'projects') + ' in ' + states.map(esc).join(', ') +
        (tracked < projects.length ? '. ' + (projects.length - tracked) + ' not yet marked on a roadmap.' : '.'),
      actions: ctx.team ? '' : '<a class="wbtn primary" href="portal-documents.html">Upload a document</a>'
    });
    var h = summary(projects, states, ctx.team) + projectTable(projects, ctx.team) +
      (ctx.team ? recent(ctx, projects) : '<div class="grid2"><div>' + attention(projects) + '</div><div>' + recent(ctx, projects) + '</div></div>');

    h += '<section class="surface wf-wrap" id="workflow"><div class="s-head"><div><h2>State roadmaps</h2>' +
      '<small>Every step to land and a grid connection in the state, with time limits, fees and guarantees.' +
      (ctx.staff || ctx.team ? '' : ' You see the states where you have a project with us.') + '</small></div>' +
      '<button type="button" class="wbtn sm" id="wf-newtab" hidden>Open in a new tab</button></div>' +
      '<div class="s-body" style="padding-bottom:.85rem"><div class="seg" role="tablist" aria-label="State">' + states.map(function (s) {
        return '<button type="button" class="portal-tab" role="tab" data-state="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="admin-conn-frame portal-frame" id="wf-frame"><p class="s-empty">Pick a state.</p></div></section>';

    root.innerHTML = h;

    function openState(state) {
      document.querySelectorAll('.portal-tab').forEach(function (t) {
        var on = t.getAttribute('data-state') === state;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      window.L2G_WORKFLOW.render(document.getElementById('wf-frame'), { state: state });
      var nt = document.getElementById('wf-newtab');
      nt.hidden = false;
      nt.onclick = function () { window.L2G_WORKFLOW.open({ state: state }); };
    }
    document.querySelectorAll('.portal-tab').forEach(function (t) {
      t.addEventListener('click', function () { openState(t.getAttribute('data-state')); });
    });
    document.querySelectorAll('tr.row[data-href]').forEach(function (tr) {
      tr.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        location.href = tr.getAttribute('data-href');
      });
    });
    openState(states[0]);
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
      crumbs: '<a href="documents.html">Overview</a><span aria-hidden="true">/</span><b>' + esc(p.name) + '</b>'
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
      left += '<section class="surface"><div class="s-head"><h2>Current step</h2></div><p class="s-empty">' +
        (m ? m.total + ' steps from land to first power in ' + esc(p.state) + '. land2grid will mark where this project stands soon.'
           : 'The ' + esc(p.state) + ' roadmap isn\'t published yet, so progress can\'t be shown.') + '</p>' + ws + '</section>';
    }

    var right = '';
    var nd = needs(m);
    if (!ctx.team) right += '<section class="surface"><div class="s-head"><h2>To have ready</h2><small>' + plural(nd.length, 'item', 'items') + '</small></div>' +
      (nd.length ? '<ul class="att">' + nd.map(function (x) {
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
      }).join('') + '</ul>' : '<p class="s-empty">No links shared yet.</p>') + '</section>';
    right += recent(ctx, ctx.projects, p.id);

    root.innerHTML = '<div class="grid2"><div>' + left + '</div><div>' + right + '</div></div>';
    var rb = document.getElementById('pw-roadmap');
    if (rb) rb.addEventListener('click', function () { window.L2G_WORKFLOW.open({ projectId: p.id }); });
  }
})();
