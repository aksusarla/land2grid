// Partner workspace: shared pieces for every signed-in workspace page
// (documents.html and the portal-*.html pages).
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
    { id: 'home', href: 'documents.html', label: 'Overview' },
    { id: 'documents', href: 'portal-documents.html', label: 'Documents' },
    { id: 'updates', href: 'portal-updates.html', label: 'Updates' },
    { id: 'screening', href: 'portal-screening.html', label: 'Site screening' },
    { id: 'estimator', href: 'portal-estimator.html', label: 'Estimator' }
  ];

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

  function drawBar(ctx) {
    var bar = document.getElementById('pw-bar');
    if (!bar) return;
    bar.innerHTML =
      '<div class="portal-bar"><span>Signed in as <b>' + esc(ctx.session.user.email) + '</b>' +
      (ctx.company ? ' &middot; ' + esc(ctx.company) : '') +
      (ctx.staff ? ' &middot; land2grid team (sees every project)' : '') + '</span>' +
      '<span class="portal-bar-actions">' + (ctx.admin ? '<a href="admin.html">Admin page</a>' : '') +
      '<a href="account.html">Account</a>' +
      '<button class="btn btn-sm outline" type="button" id="signout-btn">Sign out</button></span></div>' +
      '<nav class="pw-tabs" aria-label="Partner workspace">' + PAGES.map(function (p) {
        var on = p.id === ctx.page;
        return '<a href="' + p.href + '"' + (on ? ' class="is-on" aria-current="page"' : '') + '>' + esc(p.label) +
          '<span class="pw-tab-count" data-pw-tab="' + p.id + '" hidden></span></a>';
      }).join('') + '</nav>';
    document.getElementById('signout-btn').addEventListener('click', function () {
      window.L2G_AUTH.signOut().then(function () { window.location.href = 'login.html?signedout=1'; });
    });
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
    var self = location.pathname.split('/').pop() || 'documents.html';
    return client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (!session) { window.location.href = 'login.html?next=' + encodeURIComponent(self + location.search); return null; }
      return window.L2G_AUTH.getProfile().then(function (profile) {
        // Pending, rejected and suspended accounts get nothing from the
        // database anyway; send them to their account status page.
        if (!profile || profile.status !== 'approved') { window.location.replace('account.html'); return null; }
        var staff = profile.role === 'admin' || profile.role === 'bd';
        var companyId = profile.company_id || null;
        return Promise.all([
          client.from('projects').select('*').order('state').order('name'),
          client.from('project_progress').select('project_id,step,updated_at').then(function (r) { return r; }, function () { return { data: [] }; }),
          companyId ? client.from('companies').select('name').eq('id', companyId).maybeSingle() : Promise.resolve({ data: null })
        ]).then(function (r) {
          var all = (r[0] && r[0].data) || [];
          var progress = {};
          ((r[1] && r[1].data) || []).forEach(function (x) { progress[x.project_id] = x; });
          var mine = staff ? all : all.filter(function (p) { return companyId && p.company_id === companyId; });
          mine.forEach(function (p) {
            var pr = progress[p.id];
            p._step = (pr && pr.step) || null;
            p._stepSince = (pr && pr.updated_at) || null;
          });
          var ctx = {
            page: page, client: client, session: session, profile: profile,
            staff: staff, admin: profile.role === 'admin', companyId: companyId,
            company: r[2] && r[2].data && r[2].data.name, projects: mine
          };
          drawBar(ctx);
          if (page !== 'updates') unread(ctx);
          return ctx;
        });
      });
    }).catch(function () {
      message(root, 'Something went wrong loading your workspace. <a href="login.html">Try signing in again</a>.');
      return null;
    });
  }

  // ---------------- Roadmap data ----------------
  var dataCache = {};
  function stateData(state) {
    var k = String(state || '').toLowerCase();
    if (!dataCache[k]) {
      dataCache[k] = window.L2G_WORKFLOW && window.L2G_WORKFLOW.getData
        ? window.L2G_WORKFLOW.getData(state).catch(function () { return null; })
        : Promise.resolve(null);
    }
    return dataCache[k];
  }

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
  var statesPromise = null;
  function publishedStates(client) {
    if (!statesPromise) {
      statesPromise = client.storage.from('partner-files').list('states', { limit: 100 }).then(function (r) {
        return ((r && r.data) || []).map(function (f) { return String(f.name || ''); })
          .filter(function (n) { return /\.html$/.test(n); })
          .map(function (n) {
            var slug = n.replace(/\.html$/, '');
            var name = slug.split('-').map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(' ');
            return { slug: slug, name: name };
          })
          .sort(function (a, b) { return a.name < b.name ? -1 : 1; });
      }, function () { return []; });
    }
    return statesPromise;
  }

  window.L2G_PORTAL = {
    publishedStates: publishedStates,
    PAGES: PAGES, boot: boot, esc: esc, fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtNum: fmtNum,
    daysSince: daysSince, message: message, setTabCount: setTabCount,
    stateData: stateData, structure: structure, roadmap: roadmap, stepInfo: stepInfo
  };
})();
