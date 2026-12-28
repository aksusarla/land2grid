// Partner workspace: shared pieces for every signed-in workspace page
// (/workspace/ and its tab pages).
//
// L2G_PORTAL.boot(page)  - checks the session and approval, loads the
//                          projects this account can see, draws the
//                          workspace bar and tabs, and resolves with ctx.
// L2G_PORTAL.roadmap(D, stepId) - where a step sits in a state's roadmap:
//                          step N of T, lanes, next steps, what the
//                          partner has to provide.
//
// Access is decided by the database (RLS in supabase/schema.sql and
// supabase/migrations/): this file only shapes what comes back.
(function () {
  // The workspace tabs, in order. Each page sets its own id.
  var PAGES = [
    { id: 'home', href: '/workspace/', label: 'Overview' },
    { id: 'sites', href: '/workspace/sites/', label: 'Available sites' },
    { id: 'documents', href: '/workspace/documents/', label: 'Documents' },
    { id: 'updates', href: '/workspace/updates/', label: 'Updates' },
    // internal: land2grid's own people only, never shown to partners.
    { id: 'landbank', href: '/workspace/land-bank/', label: 'Land bank', internal: true },
    { id: 'screening', href: '/workspace/screening/', label: 'Check your own site', tool: 1 },
    { id: 'estimator', href: '/workspace/estimator/', label: 'Fee estimator', tool: 1 }
  ];

  // land2grid's own land, legal and finance teams: every project, the
  // Overview, Updates and Land bank only, read-only, and their slice of each
  // roadmap (see viewFor in assets/workflow.js).
  var TEAMS = { land: 'Land team', legal: 'Legal team', finance: 'Finance team' };
  var TEAM_PAGES = ['home', 'updates', 'landbank'];
  function pagesFor(ctx) {
    return PAGES.filter(function (p) {
      return ctx.team ? TEAM_PAGES.indexOf(p.id) !== -1 : ctx.staff || !p.internal;
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(d) {
    if (!d) return '';
    var t = new Date(String(d).length <= 10 ? d + 'T00:00:00' : d);
    return isNaN(t) ? String(d) : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(d) {
    var t = new Date(d);
    if (isNaN(t)) return '';
    return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' +
      t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }
  function daysSince(d) {
    var t = new Date(d);
    if (isNaN(t)) return null;
    return Math.max(0, Math.floor((Date.now() - t.getTime()) / 86400000));
  }
  function fmtNum(n, dp) {
    if (n == null || isNaN(n)) return '';
    return Number(n).toLocaleString('en-IN', { maximumFractionDigits: dp == null ? 0 : dp });
  }

  function message(root, html) {
    root.innerHTML = '<div class="panel auth-card"><p class="panel-empty">' + html + '</p></div>';
  }

  // ---------------- Failed loads ----------------
  // A request that failed is never shown as "nothing here". Pages say
  // what couldn't be loaded and offer to try again.
  function retryHtml(text) {
    return esc(text) + ' <button type="button" class="wbtn sm" data-retry>Try again</button>';
  }
  function onRetry(el, fn) {
    var b = el && el.querySelector('[data-retry]');
    if (b) b.addEventListener('click', function () { b.disabled = true; fn(); });
  }
  // True only when the table hasn't been created (Postgres 42P01,
  // PostgREST PGRST205), not for any other error.
  function tableMissing(e) {
    return !!e && (e.code === '42P01' || e.code === 'PGRST205');
  }
  // What to show when a page's main request fails. The setup hint is for
  // land2grid staff only; customers can't act on it.
  function loadError(ctx, e, what, sqlFile) {
    if (ctx.staff && tableMissing(e)) {
      return 'This part of the workspace isn\'t switched on yet. An admin needs to run <code>supabase/migrations/' + esc(sqlFile) + '</code> in Supabase.';
    }
    return retryHtml('We couldn\'t load ' + what + '. Check your connection and try again.');
  }

  var ICONS = {
    home: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    sites: '<path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/>',
    documents: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>',
    updates: '<path d="M4 6h16M4 12h10M4 18h7"/>',
    screening: '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
    estimator: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M8 18h8"/>',
    landbank: '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    auction: '<path d="M5 5v14M5 19h15M9 8l4 4 3-2 4 5"/>',
    roadmaps: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    live: '<circle cx="12" cy="12" r="3"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
    admin: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'
  };
  function ico(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[k] + '</svg>'; }
  function initials(s) {
    var w = String(s || '').replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
    return ((w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : '')).toUpperCase();
  }

  // The app shell: sidebar (company, sections, tools, the signed-in
  // person) and the top bar. Pages without the shell markup fall back
  // to the old bar above the content.
  function drawBar(ctx) {
    var side = document.getElementById('pw-side');
    var me = ctx.profile || {};
    var who = me.full_name || ctx.session.user.email;
    var org = ctx.company || (ctx.staff || ctx.team ? 'land2grid' : me.company_name || '');
    var pages = pagesFor(ctx);
    var cur = PAGES.filter(function (p) { return p.id === ctx.page; })[0];
    if (side) {
      side.innerHTML =
        '<div class="side-bar"><a class="brand" href="/workspace/" aria-label="Partner workspace home"><img src="/assets/brand/land2grid-logo_dark.svg" alt="land2grid" width="118" height="34"></a>' +
        // Phones and tablets: the sidebar folds into this menu.
        '<button type="button" class="side-toggle" id="pw-menu-btn" aria-expanded="false" aria-controls="pw-menu">' +
        '<span class="side-toggle-label">' + esc(cur ? cur.label : 'Menu') + '</span>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' +
        '<span class="sr-only">Open the workspace menu</span></button></div>' +
        '<div class="side-menu" id="pw-menu">' +
        '<nav aria-label="Partner workspace">' + pages.map(function (p, i) {
          var on = p.id === ctx.page;
          return (p.tool && !(pages[i - 1] || {}).tool ? '<span class="sec-label">Tools</span>' : '') + '<a href="' + p.href + '"' + (on ? ' class="is-on" aria-current="page"' : '') + '>' + ico(p.id) + esc(p.label) +
            '<span class="pw-tab-count" data-pw-tab="' + p.id + '" hidden></span></a>';
        }).join('') +
 (ctx.team ? '<span class="sec-label">Reference</span>' : '') +
        // Its own app, with its own look, so it opens in a new tab.
        (ctx.team ? '' : '<a href="/auction/" target="_blank" rel="noopener">' + ico('auction') + 'Reverse auction</a>') +
        '<a href="/roadmaps/" target="_blank" rel="noopener">' + ico('roadmaps') + 'State roadmaps</a>' +
        // The full map is for our own people. Partners get Available sites.
        (ctx.staff || ctx.team ? '<a href="/dashboard.html" target="_blank" rel="noopener">' + ico('live') + 'Live projects map</a>' : '') +
        (ctx.staff ? '<a href="/admin.html">' + ico('admin') + 'Admin</a>' : '') +
        '</nav>' +
        // Who is signed in, and for which company: shown once, here.
        '<div class="me"><div class="me-id"><span class="av" aria-hidden="true">' + esc(initials(who)) + '</span><span><b>' + esc(who) + '</b>' +
        '<small title="' + esc(ctx.session.user.email) + '">' + esc(ctx.team ? TEAMS[ctx.team] : ctx.staff ? 'land2grid team' : org || ctx.session.user.email) + '</small></span></div>' +
        '<div class="me-links"><a href="/account.html">Account</a><button type="button" id="signout-btn">Log out</button></div></div>' +
        '</div>';
      menu(side);
      var top = document.getElementById('pw-top');
      if (top) {
        top.innerHTML = '<div class="crumbs" id="pw-crumbs"><b>' + esc(cur ? cur.label : '') + '</b></div>' +
          '<div class="top-r">' + (ctx.staff ? '<span class="staff">land2grid team</span>' : ctx.team ? '<span class="staff">' + esc(TEAMS[ctx.team]) + '</span>' : '') +
          '<a class="wbtn sm" id="pw-ask" href="mailto:contact@land2grid.com">Ask the land2grid team &rarr;</a></div>';
        // The email names the page or project the partner is looking at,
        // so the team can answer without a back-and-forth.
        document.getElementById('pw-ask').addEventListener('click', function () {
          var about = (document.getElementById('pw-title') || {}).textContent || (cur ? cur.label : 'the workspace');
          this.href = 'mailto:contact@land2grid.com?subject=' + encodeURIComponent('Question about ' + about.trim() + (org ? ' (' + org + ')' : '')) +
            '&body=' + encodeURIComponent('Page: ' + location.href + '\n\n');
        });
      }
    } else {
      var bar = document.getElementById('pw-bar');
      if (!bar) return;
      bar.innerHTML =
        '<div class="portal-bar"><span>Signed in as <b>' + esc(ctx.session.user.email) + '</b>' +
        (ctx.company ? ' &middot; ' + esc(ctx.company) : '') +
        (ctx.staff ? ' &middot; land2grid team (sees every project)' : ctx.team ? ' &middot; ' + esc(TEAMS[ctx.team]) + ' (sees every project)' : '') + '</span>' +
        '<span class="portal-bar-actions">' + (ctx.staff ? '<a href="/admin.html">Admin</a>' : '') +
        '<a href="/account.html">Account</a>' +
        '<button class="btn btn-sm outline" type="button" id="signout-btn">Log out</button></span></div>' +
        '<nav class="pw-tabs" aria-label="Partner workspace">' + pages.map(function (p) {
          var on = p.id === ctx.page;
          return '<a href="' + p.href + '"' + (on ? ' class="is-on" aria-current="page"' : '') + '>' + esc(p.label) +
            '<span class="pw-tab-count" data-pw-tab="' + p.id + '" hidden></span></a>';
        }).join('') + '</nav>';
    }
    document.getElementById('signout-btn').addEventListener('click', function () {
      window.L2G_AUTH.signOut().then(function () { window.location.href = '/login.html?signedout=1'; });
    });
  }

  // The folded sidebar on phones and tablets: one button opens the
  // whole menu (sections, reference links, account, log out).
  function menu(side) {
    var btn = document.getElementById('pw-menu-btn');
    if (!btn) return;
    function set(open) {
      side.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.querySelector('.sr-only').textContent = open ? 'Close the workspace menu' : 'Open the workspace menu';
    }
    btn.addEventListener('click', function () { set(!side.classList.contains('is-open')); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && side.classList.contains('is-open')) { set(false); btn.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (side.classList.contains('is-open') && !side.contains(e.target)) set(false);
    });
    side.querySelectorAll('.side-menu a').forEach(function (a) { a.addEventListener('click', function () { set(false); }); });
  }

  // Page title, intro, actions and breadcrumb, for views drawn after boot
  // (a project page inside the Overview, for example).
  function setHead(o) {
    var t = document.getElementById('pw-title'), s = document.getElementById('pw-sub'), a = document.getElementById('pw-actions');
    var c = document.getElementById('pw-crumbs');
    if (t && o.title != null) { t.textContent = o.title; document.title = o.title + ' | land2grid'; }
    if (s && o.sub != null) s.innerHTML = o.sub;
    if (a) a.innerHTML = o.actions || '';
    if (c && o.crumbs) c.innerHTML = o.crumbs;
  }

  // Show a small number on a tab (for example, new updates).
  function setTabCount(id, n) {
    var el = document.querySelector('.pw-tab-count[data-pw-tab="' + id + '"]');
    if (!el) return;
    el.hidden = !n;
    el.textContent = n > 99 ? '99+' : String(n || '');
  }

  // Number of updates since the account last opened the Updates tab,
  // shown on that tab. Quietly does nothing if updates aren't set up.
  function unread(ctx) {
    var ids = ctx.projects.map(function (p) { return p.id; });
    if (!ids.length) return;
    ctx.client.from('notification_prefs').select('feed_seen_at').eq('user_id', ctx.session.user.id).maybeSingle()
      .then(function (r) {
        var seen = (r && r.data && r.data.feed_seen_at) || new Date(Date.now() - 14 * 86400000).toISOString();
        return ctx.client.from('project_updates').select('id', { count: 'exact', head: true })
          .in('project_id', ids).gt('created_at', seen);
      })
      .then(function (r) {
        if (!r || r.error) return;
        setTabCount('updates', r.count != null ? r.count : (r.data || []).length);
      }, function () {});
  }

  function boot(page, root) {
    if (!window.L2G_AUTH || !window.L2G_AUTH.isConfigured()) {
      message(root, 'Partner login isn\'t set up yet. Check back soon.');
      return Promise.resolve(null);
    }
    var client = window.L2G_AUTH.getClient();
    var self = location.pathname || '/workspace/';
    return client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (!session) { window.location.href = '/login.html?next=' + encodeURIComponent(self + location.search); return null; }
      return window.L2G_AUTH.getProfile().then(function (profile) {
        // Pending, rejected and suspended accounts get nothing from the
        // database anyway; send them to their account status page.
        if (!profile || profile.status !== 'approved') { window.location.replace('/account.html'); return null; }
        if (profile.role === 'buyer') { window.location.replace('/business/'); return null; }
        var staff = profile.role === 'admin' || profile.role === 'bd';
        var team = TEAMS[profile.role] ? profile.role : null;
        if (team && TEAM_PAGES.indexOf(page) === -1) { window.location.replace('/workspace/'); return null; }
        if (!staff && !team && PAGES.some(function (p) { return p.id === page && p.internal; })) { window.location.replace('/workspace/'); return null; }
        var companyId = team ? null : profile.company_id || null;
        return Promise.all([
          client.from('projects').select('*').order('state').order('name'),
          client.from('project_progress').select('project_id,step,updated_at'),
          companyId ? client.from('companies').select('name').eq('id', companyId).maybeSingle() : Promise.resolve({ data: null })
        ]).then(function (r) {
          // A failed request isn't an empty list: without this, a customer
          // with projects is told their login has none.
          if (r[0].error) throw r[0].error;
          if (r[1].error && !tableMissing(r[1].error)) throw r[1].error;
          var all = r[0].data || [];
          var progress = {};
          ((r[1] && r[1].data) || []).forEach(function (x) { progress[x.project_id] = x; });
          var mine = staff || team ? all : all.filter(function (p) { return companyId && p.company_id === companyId; });
          mine.forEach(function (p) {
            var pr = progress[p.id];
            p._step = (pr && pr.step) || null;
            p._stepSince = (pr && pr.updated_at) || null;
          });
          var ctx = {
            page: page, client: client, session: session, profile: profile,
            staff: staff, team: team, admin: profile.role === 'admin', companyId: companyId,
            company: r[2] && r[2].data && r[2].data.name, projects: mine
          };
          drawBar(ctx);
          if (page !== 'updates') unread(ctx);
          return ctx;
        });
      });
    }).catch(function () {
      message(root, retryHtml('We couldn\'t load your workspace. Check your connection and try again.') +
        ' If it keeps happening, write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.');
      onRetry(root, function () { location.reload(); });
      return null;
    });
  }

  // ---------------- Roadmap data ----------------
  // Resolves with the state's data, or null. After a null,
  // stateFailed(state) says whether the roadmap couldn't be loaded
  // (true) or isn't published (false). A failed load isn't kept, so
  // asking again tries again.
  var dataCache = {}, dataFailed = {};
  function stateKey(state) { return String(state || '').toLowerCase(); }
  function stateData(state) {
    var k = stateKey(state);
    if (!dataCache[k]) {
      dataCache[k] = window.L2G_WORKFLOW && window.L2G_WORKFLOW.getData
        ? window.L2G_WORKFLOW.getData(state).then(function (D) { dataFailed[k] = false; return D; }, function () {
          dataFailed[k] = true;
          delete dataCache[k];
          return null;
        })
        : Promise.resolve(null);
    }
    return dataCache[k];
  }
  function stateFailed(state) { return !!dataFailed[stateKey(state)]; }

  // Mirrors the dashboard's own ctx(): the steps that exist in this
  // state in roadmap order (row, then lane), with the state's extra
  // steps merged in, and edges collapsed past steps the state skips.
  function structure(D) {
    var st = D && D.states && D.states[0];
    if (!st) return null;
    if (st._pw) return st._pw;
    var S = {};
    ((D.lib && D.lib.steps) || []).forEach(function (s) { S[s.id] = s; });
    (st.extra || []).forEach(function (e) { S[e.id] = Object.assign({ nat: [], ask: '', k: '' }, e); });
    var order = Object.keys(st.steps || {}).filter(function (i) { return S[i]; }).sort(function (a, b) {
      return ((S[a].r || 0) - (S[b].r || 0)) || ((S[a].l || 0) - (S[b].l || 0)) || (a < b ? -1 : a > b ? 1 : 0);
    });
    var num = {};
    order.forEach(function (id, i) { num[id] = i + 1; });
    var all = ((D.lib && D.lib.edges) || []).slice();
    (st.extra || []).forEach(function (e) {
      (e.after || []).forEach(function (a) { all.push([a, e.id]); });
      (e.before || []).forEach(function (b) { all.push([e.id, b]); });
    });
    var raw = {};
    all.forEach(function (e) { (raw[e[0]] = raw[e[0]] || []).push(e[1]); });
    var succ = {}, pred = {};
    order.forEach(function (a) {
      var seen = {}, stack = (raw[a] || []).slice();
      while (stack.length) {
        var b = stack.pop();
        if (seen[b]) continue;
        seen[b] = 1;
        if (st.steps[b]) {
          (succ[a] = succ[a] || []).push(b);
          (pred[b] = pred[b] || []).push(a);
        } else {
          stack.push.apply(stack, raw[b] || []);
        }
      }
    });
    var lanes = ((D.lib && D.lib.lanes) || []).map(function (l) { return l[0]; });
    st._pw = { st: st, S: S, order: order, num: num, succ: succ, pred: pred, lanes: lanes };
    return st._pw;
  }

  function stepInfo(C, id) {
    var x = C.st.steps[id] || {};
    var s = C.S[id] || {};
    return {
      id: id, num: C.num[id], title: x.t || s.t || id, sub: x.s || '', who: x.who || '',
      time: x.time || '', fee: x.fee || '', fees: x.fees || [], give: x.give || [],
      risk: x.risk || '', what: x.what || [], lane: s.l || 0, laneName: C.lanes[s.l || 0] || ''
    };
  }

  // Where `stepId` sits in the state's roadmap. Steps numbered before
  // the current one, and everything upstream of it, count as done.
  function roadmap(D, stepId) {
    var C = structure(D);
    if (!C) return null;
    var total = C.order.length;
    var has = !!(stepId && C.num[stepId]);
    var done = {};
    if (has) {
      var cur = C.num[stepId];
      C.order.forEach(function (i) { if (C.num[i] < cur) done[i] = 1; });
      var stack = (C.pred[stepId] || []).slice();
      while (stack.length) {
        var a = stack.pop();
        if (done[a] === 2) continue;
        done[a] = 2;
        stack.push.apply(stack, C.pred[a] || []);
      }
    }
    var nDone = Object.keys(done).length;
    var lanes = C.lanes.map(function (name, li) {
      var t = 0, d = 0;
      C.order.forEach(function (i) { if ((C.S[i].l || 0) === li) { t++; if (done[i]) d++; } });
      return { name: name, total: t, done: d };
    }).filter(function (l) { return l.total; });
    var next = [];
    if (has) {
      next = (C.succ[stepId] || []).filter(function (i) { return !done[i]; });
      if (!next.length) {
        var after = C.order[C.num[stepId]];
        if (after) next = [after];
      }
      next = next.sort(function (a, b) { return C.num[a] - C.num[b]; }).slice(0, 3).map(function (i) { return stepInfo(C, i); });
    }
    return {
      state: C.st, total: total, has: has, done: nDone,
      pct: total ? Math.round(nDone / total * 100) : 0,
      current: has ? stepInfo(C, stepId) : null,
      next: next, lanes: lanes,
      steps: C.order.map(function (i) {
        var s = stepInfo(C, i);
        s.done = !!done[i];
        s.upstream = done[i] === 2; // on the project's own path, not an alternative route
        s.here = i === stepId;
        return s;
      })
    };
  }

  // The states with a published roadmap, as [{slug, name}], sorted.
  // Rejects if the list couldn't be loaded.
  var statesPromise = null;
  function publishedStates(client) {
    if (!statesPromise) {
      statesPromise = client.storage.from('partner-files').list('states', { limit: 100 }).then(function (r) {
        if (r.error) throw r.error;
        return (r.data || []).map(function (f) { return String(f.name || ''); })
          .filter(function (n) { return /\.html$/.test(n); })
          .map(function (n) {
            var slug = n.replace(/\.html$/, '');
            var name = slug.split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
            return { slug: slug, name: name };
          })
          .sort(function (a, b) { return a.name < b.name ? -1 : 1; });
      });
      statesPromise.catch(function () { statesPromise = null; });
    }
    return statesPromise;
  }

  window.L2G_PORTAL = {
    publishedStates: publishedStates,
    PAGES: PAGES, boot: boot, esc: esc, fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtNum: fmtNum,
    daysSince: daysSince, message: message, setTabCount: setTabCount, setHead: setHead,
    retryHtml: retryHtml, onRetry: onRetry, tableMissing: tableMissing, loadError: loadError,
    stateData: stateData, stateFailed: stateFailed, structure: structure, roadmap: roadmap, stepInfo: stepInfo
  };
})();
