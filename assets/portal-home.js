// Partner workspace overview (documents.html): every project the
// account can see, where it sits on its state's land and grid roadmap,
// what happens next, and what land2grid needs from the partner.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');

  P.boot('home', root).then(function (ctx) {
    if (!ctx) return;
    var projects = ctx.projects;
    if (!projects.length) {
      root.innerHTML = '<div class="panel auth-card"><p class="panel-empty">Your login isn\'t linked to any projects yet. ' +
        'Ask your land2grid contact to add you, or write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.</p></div>';
      return;
    }
    var states = [];
    projects.forEach(function (p) { if (states.indexOf(p.state) === -1) states.push(p.state); });
    root.innerHTML = '<p class="wf-msg">Loading your projects&hellip;</p>';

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
      render(ctx, projects, states, docsBy);
    });
  });

  function meter(pct, label) {
    return '<div class="pw-meter" role="img" aria-label="' + esc(label) + '"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div>';
  }

  function kpis(projects) {
    var mw = 0, tracked = 0, pctSum = 0, need = 0;
    projects.forEach(function (p) {
      mw += Number(p.capacity) || 0;
      if (p._map && p._map.has) {
        tracked++;
        pctSum += p._map.pct;
        need += needs(p._map).length;
      }
    });
    var tiles = [
      ['Projects', String(projects.length), ''],
      ['Capacity', P.fmtNum(mw, 1), 'MW'],
      ['Roadmap progress', tracked ? String(Math.round(pctSum / tracked)) : '–', tracked ? '% average' : 'not marked yet'],
      ['From you', String(need), need === 1 ? 'item to provide' : 'items to provide']
    ];
    return '<div class="pw-kpis">' + tiles.map(function (t) {
      return '<div class="pw-kpi"><span class="pw-kpi-label">' + esc(t[0]) + '</span>' +
        '<b>' + esc(t[1]) + '</b><span class="pw-kpi-unit">' + esc(t[2]) + '</span></div>';
    }).join('') + '</div>';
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

  function projectCard(p, docs) {
    var m = p._map;
    var h = '<article class="card portal-project pw-project">' +
      '<div class="portal-project-head"><div><h3>' + esc(p.name) + '</h3>' +
      '<p class="portal-project-meta">' + esc(p.state) + ' &middot; ' + esc(p.capacity) + ' MW</p></div>' +
      '<span class="portal-badge' + (p.badge_done ? ' is-done' : '') + '">' + esc(p.badge) + '</span></div>';

    if (m && m.has) {
      var days = P.daysSince(p._stepSince);
      h += '<div class="pw-progress">' +
        '<div class="pw-progress-head"><span>Step <b>' + m.current.num + '</b> of ' + m.total + '</span><span><b>' + m.pct + '%</b> of the roadmap done</span></div>' +
        meter(m.pct, m.pct + '% of the roadmap done') +
        '<ul class="pw-lanes">' + m.lanes.map(function (l) {
          return '<li><span>' + esc(l.name) + '</span>' + meter(l.total ? l.done / l.total * 100 : 0, l.name + ': ' + l.done + ' of ' + l.total + ' steps') +
            '<span class="pw-lane-n">' + l.done + '/' + l.total + '</span></li>';
        }).join('') + '</ul></div>';
      h += '<div class="pw-now"><span class="pw-label">Now</span><strong>' + esc(m.current.title) + '</strong>' +
        '<dl class="pw-facts">' +
        (m.current.who ? '<div><dt>With</dt><dd>' + esc(m.current.who) + '</dd></div>' : '') +
        (m.current.time ? '<div><dt>Time limit</dt><dd>' + esc(m.current.time) + '</dd></div>' : '') +
        (days != null ? '<div><dt>In this step</dt><dd>' + (days === 0 ? 'since today' : days + (days === 1 ? ' day' : ' days')) + '</dd></div>' : '') +
        '</dl>' +
        (m.current.risk ? '<p class="pw-risk"><span class="pw-label">Watch</span>' + esc(m.current.risk) + '</p>' : '') +
        '</div>';
      if (m.next.length) {
        h += '<div class="pw-next"><span class="pw-label">Next</span><ol>' + m.next.map(function (n) {
          return '<li>' + esc(n.title) + (n.time ? '<small>' + esc(n.time) + '</small>' : '') + '</li>';
        }).join('') + '</ol></div>';
      }
      var nd = needs(m);
      if (nd.length) {
        h += '<div class="pw-need"><span class="pw-label">Have ready</span><ul>' + nd.map(function (x) {
          return '<li>' + esc(x.item) + '<small>for ' + esc(x.step.title) + '</small></li>';
        }).join('') + '</ul><a class="pw-link" href="portal-documents.html?project=' + encodeURIComponent(p.id) + '">Upload documents &rarr;</a></div>';
      }
    } else if (m) {
      h += '<div class="pw-progress pw-progress-empty"><p>' + m.total + ' steps from land to first power in ' + esc(p.state) +
        '. land2grid will mark where this project stands soon.</p>' + meter(0, 'Not marked yet') + '</div>';
    } else {
      h += '<div class="pw-progress pw-progress-empty"><p>The ' + esc(p.state) + ' roadmap isn\'t published yet, so progress can\'t be shown.</p></div>';
    }

    h += '<dl class="portal-status">' +
      '<div><dt>Land</dt><dd>' + esc(p.land) + '</dd></div>' +
      '<div><dt>Grid connectivity</dt><dd>' + esc(p.connectivity) + '</dd></div>' +
      '<div><dt>Power purchase (PPA)</dt><dd>' + esc(p.ppa) + '</dd></div>' +
      '</dl>' +
      '<button type="button" class="btn btn-sm portal-stands" data-id="' + esc(p.id) + '">Open the full roadmap</button>' +
      '<div class="portal-docs"><h4>Documents</h4><p><a class="pw-link" href="portal-documents.html?project=' + encodeURIComponent(p.id) + '">Open the document room &rarr;</a></p>' +
      '<h4>Shared links</h4>' +
      (docs.length ? '<ul>' + docs.map(function (d) {
        var safe = /^https?:\/\//i.test(d.url || '') ? d.url : '#';
        return '<li><a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + esc(d.name) + '</a></li>';
      }).join('') + '</ul>' : '<p>No links shared yet.</p>') + '</div>' +
      '<div class="portal-project-foot"><span>Updated ' + esc(P.fmtDate(p.last_updated)) + '</span>' +
      '<a href="#workflow" class="portal-wf-link" data-state="' + esc(p.state) + '">' + esc(p.state) + ' workflow &rarr;</a></div>' +
      '</article>';
    return h;
  }

  function render(ctx, projects, states, docsBy) {
    var h = kpis(projects);
    if (ctx._recent && ctx._recent.length) {
      var byId = {};
      projects.forEach(function (p) { byId[p.id] = p; });
      h += '<section class="pw-panel pw-recent"><div class="pw-recent-head"><h2 class="pw-h">Latest updates</h2>' +
        '<a class="pw-link" href="portal-updates.html">All updates &rarr;</a></div><ul>' + ctx._recent.map(function (u) {
          var p = byId[u.project_id];
          var t = u.title;
          if (u.kind === 'step' && p && p._map && u.meta && u.meta.step) {
            var s = p._map.steps.filter(function (x) { return x.id === u.meta.step; })[0];
            if (s) t = 'Moved to step ' + s.num + ': ' + s.title;
          }
          return '<li><strong>' + esc(t) + '</strong><small>' + (p ? esc(p.name) + ' &middot; ' : '') + esc(P.fmtDate(u.created_at)) + '</small></li>';
        }).join('') + '</ul></section>';
    }
    h += '<h2 class="portal-h">Your projects</h2><div class="portal-projects">';
    projects.forEach(function (p) { h += projectCard(p, docsBy[p.id] || []); });
    h += '</div>';

    h += '<h2 class="portal-h" id="workflow">State workflows</h2>' +
      '<p class="portal-sub">Every step to get land and a grid connection in the state, with timelines, fees and guarantees.' +
      (ctx.staff ? '' : ' You see the states where you have a project with us.') + '</p>' +
      '<div class="portal-tabs" role="tablist">' + states.map(function (s) {
        return '<button type="button" class="portal-tab" data-state="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('') + '</div>' +
      '<p><button type="button" class="btn btn-sm outline" id="wf-newtab" hidden>Open in a new tab</button></p>' +
      '<div class="admin-conn-frame portal-frame" id="wf-frame"><p class="panel-empty">Pick a state.</p></div>';

    root.innerHTML = h;

    function openState(state) {
      document.querySelectorAll('.portal-tab').forEach(function (t) {
        t.classList.toggle('is-active', t.getAttribute('data-state') === state);
      });
      window.L2G_WORKFLOW.render(document.getElementById('wf-frame'), { state: state });
      var nt = document.getElementById('wf-newtab');
      nt.hidden = false;
      nt.onclick = function () { window.L2G_WORKFLOW.open({ state: state }); };
    }
    document.querySelectorAll('.portal-tab').forEach(function (t) {
      t.addEventListener('click', function () { openState(t.getAttribute('data-state')); });
    });
    document.querySelectorAll('.portal-stands').forEach(function (b) {
      b.addEventListener('click', function () { window.L2G_WORKFLOW.open({ projectId: b.getAttribute('data-id') }); });
    });
    document.querySelectorAll('.portal-wf-link').forEach(function (a) {
      a.addEventListener('click', function () { openState(a.getAttribute('data-state')); });
    });
    openState(states[0]);
  }
})();
