// Partner workspace overview (/workspace/): every project the
// account can see as one table, what land2grid needs from the partner,
// the latest updates and the state roadmaps. /workspace/?project=<id>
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


  // One segmented track per workstream: a segment for every step,
  // filled when it's done. Shows where a project is held up at a glance.
  function tracks(m) {
    return '<div class="tracks" role="img" aria-label="' + esc(m.pct + '% done, step ' + m.current.num + ' of ' + m.total + '. ' +
      m.lanes.map(function (l) { return l.name + ' ' + l.done + ' of ' + l.total; }).join(', ')) + '">' +
      m.lanes.map(function (l) {
        var seg = '';
        for (var i = 0; i < l.total; i++) seg += '<i' + (i < l.done ? ' class="on"' : '') + '></i>';
        return '<div class="trk"><span class="trk-k">' + esc(l.name) + '</span><span class="trk-s">' + seg + '</span>' +
          '<span class="trk-n">' + l.done + '/' + l.total + '</span></div>';
      }).join('') + '<div class="trk-foot">' + m.pct + '% &middot; step ' + m.current.num + ' of ' + m.total + '</div></div>';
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

  function summary(projects, states, team) {
    var mw = 0, unloaded = projects.filter(function (p) { return p._mapFailed; }).length, tracked = 0, pctSum = 0, done = 0, total = 0, need = 0, needP = 0;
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
    var off = projects.length - tracked - unloaded;
    var cells = [
      ['Projects', String(projects.length), '', unloaded ? plural(unloaded, 'roadmap', 'roadmaps') + ' couldn\'t be loaded' : off ? plural(off, 'project', 'projects') + ' not yet marked on a roadmap' : 'All marked on their state roadmap', ''],
      ['Capacity', P.fmtNum(mw, 1), 'MW', 'Across ' + plural(states.length, 'state', 'states'), ''],
      ['Roadmap progress', tracked ? String(Math.round(pctSum / tracked)) : '–', tracked ? '% average' : '', tracked ? done + ' of ' + total + ' steps done' : unloaded ? 'Couldn\'t be loaded' : 'Not marked yet', ''],
      ['To have ready', !need && unloaded ? '–' : String(need), !need && unloaded ? '' : need === 1 ? 'item' : 'items', !need && unloaded ? 'Couldn\'t be checked' : need ? 'For the current step on ' + plural(needP, 'project', 'projects') : 'Nothing asked of you right now', need ? ' you' : '']
    ];
    // The land, legal and finance teams don't collect partner documents.
    if (team) cells.pop();
    return '<div class="surface summary">' + cells.map(function (c) {
      return '<div><div class="k">' + esc(c[0]) + '</div><div class="v">' + esc(c[1]) + (c[2] ? '<small>' + esc(c[2]) + '</small>' : '') + '</div>' +
        '<div class="d' + c[4] + '">' + esc(c[3]) + '</div></div>';
    }).join('') + '</div>';
  }

  function projectTable(projects, team) {
    return '<section class="surface"><div class="s-head"><h2>Path to first power</h2><small>Steps done in each workstream. Select a project to open it</small></div>' +
      '<div class="tbl-wrap"><table class="tbl tbl-projects"><thead><tr><th scope="col">Project</th><th scope="col" class="num">MW</th><th scope="col">Stage</th>' +
      '<th scope="col">Path to first power</th><th scope="col" class="hm">Current step</th><th scope="col" class="hm num">Days in step</th>' +
      (team ? '' : '<th scope="col" class="hm">From you</th>') + '<th scope="col" class="hm">Updated</th></tr></thead><tbody>' +
      projects.map(function (p) {
        var m = p._map, has = m && m.has;
        var days = has ? P.daysSince(p._stepSince) : null;
        var n = has ? needs(m).length : 0;
        return '<tr class="row" data-href="' + esc(projectHref(p)) + '">' +
          '<td class="c-name"><a class="name" href="' + esc(projectHref(p)) + '">' + esc(p.name) + '</a><span class="sub">' + esc(p.state) + '</span></td>' +
          '<td class="num c-mw" data-label="MW">' + esc(P.fmtNum(p.capacity, 1)) + '</td>' +
          '<td class="c-stage">' + badge(p) + '</td>' +
          '<td class="c-prog">' + (has ? tracks(m) : '<div class="prog">' + bar(0, 'Not marked yet') +
            '<span>' + (m ? 'Not marked yet' : p._mapFailed ? 'Couldn\'t load' : 'No roadmap yet') + '</span></div>') + '</td>' +
          '<td class="hm c-step" data-label="Current step">' + (has ? esc(m.current.title) + (m.current.who ? '<span class="sub">' + esc(m.current.who) + '</span>' : '') : '<span class="sub">' + esc(p.land || '') + '</span>') + '</td>' +
          '<td class="hm num c-days" data-label="Days in step">' + (days != null ? days : '&ndash;') + '</td>' +
          (team ? '' : '<td class="hm c-you" data-label="From you">' + (n ? '<span class="st you">' + plural(n, 'item', 'items') + '</span>' : '<span class="st idle">' + (p._mapFailed ? 'Not known' : 'Nothing now') + '</span>') + '</td>') +
          '<td class="hm c-upd" data-label="Updated">' + esc(P.fmtDate(p.last_updated)) + '</td></tr>';
      }).join('') + '</tbody></table></div></section>';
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
    var off = projects.filter(function (p) { return !(p._map && p._map.has) && !p._mapFailed; }).length;
    P.setHead({
      sub: plural(projects.length, 'project', 'projects') + ' in ' + states.map(esc).join(', ') +
        (off ? '. ' + off + ' not yet marked on a roadmap.' : '.'),
      actions: ctx.team ? '' : '<a class="wbtn primary" href="/workspace/documents/">Upload a document &rarr;</a>'
    });
    var h = mapNotice(projects) + (ctx.team ? '' : waiting(projects)) + summary(projects, states, ctx.team) + projectTable(projects, ctx.team) +
      recent(ctx, projects);

    root.innerHTML = h;
    wireNotice();

    document.querySelectorAll('tr.row[data-href]').forEach(function (tr) {
      tr.addEventListener('click', function (e) {
        if (e.target.closest('a')) return;
        location.href = tr.getAttribute('data-href');
      });
    });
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
      left += '<section class="surface"><div class="s-head"><h2>Current step</h2></div><p class="s-empty">' +
        (m ? m.total + ' steps from land to first power in ' + esc(p.state) + '. land2grid will mark where this project stands soon.'
           : p._mapFailed ? 'Progress will show once the ' + esc(p.state) + ' roadmap loads.'
           : 'The ' + esc(p.state) + ' roadmap isn\'t published yet, so progress can\'t be shown.') + '</p>' + ws + '</section>';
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
