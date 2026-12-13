// Partner workspace: updates feed (portal-updates.html).
//
// Everything that changed on the account's projects, newest first,
// from public.project_updates (written by database triggers, plus notes
// the land2grid team posts here). Filter by project and kind. Staff
// can post a note and preview this week's email. Everyone can switch
// the Monday email on or off. Opening the page marks the feed as read.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, updates = [], prefs = null, seenBefore = null, titles = {};
  var filter = { project: '', kind: '' };
  var KINDS = { step: 'Roadmap', status: 'Status', file: 'Document', review: 'Review', note: 'Note' };

  P.boot('updates', root).then(function (c) {
    if (!c) return;
    ctx = c;
    var want = new URLSearchParams(location.search).get('project');
    if (want && ctx.projects.some(function (p) { return p.id === want; })) filter.project = want;
    load();
  });

  function load() {
    root.innerHTML = '<p class="wf-msg">Loading updates&hellip;</p>';
    var c = ctx.client, uid = ctx.session.user.id;
    var ids = ctx.projects.map(function (p) { return p.id; });
    var states = [];
    ctx.projects.forEach(function (p) { if (states.indexOf(p.state) === -1) states.push(p.state); });
    Promise.all([
      ids.length ? c.from('project_updates').select('*').in('project_id', ids).order('created_at', { ascending: false }).limit(300)
        .then(function (r) { if (r.error) throw r.error; return r.data || []; }) : Promise.resolve([]),
      c.from('notification_prefs').select('*').eq('user_id', uid).maybeSingle().then(function (r) { return r.data || null; }, function () { return null; }),
      Promise.all(states.map(function (s) { return P.stateData(s); }))
    ]).then(function (r) {
      updates = r[0];
      prefs = r[1];
      seenBefore = prefs && prefs.feed_seen_at;
      states.forEach(function (s, i) {
        var C = r[2][i] && P.structure(r[2][i]);
        if (C) titles[s] = C;
      });
      render();
      markSeen();
    }).catch(function (e) {
      var missing = e && /project_updates|relation|does not exist|schema cache/i.test(e.message || '');
      root.innerHTML = '<div class="pw-panel"><p class="pw-empty">' + (missing
        ? 'Updates aren\'t switched on yet. An admin needs to run <code>supabase/migrations/20261213b_workspace_updates.sql</code> in Supabase.'
        : 'Something went wrong loading updates. Refresh the page to try again.') + '</p></div>';
    });
  }

  function markSeen() {
    P.setTabCount('updates', 0);
    ctx.client.from('notification_prefs').upsert({
      user_id: ctx.session.user.id, feed_seen_at: new Date().toISOString(), updated_at: new Date().toISOString()
    }).then(function () {}, function () {});
  }

  function projectById(id) { return ctx.projects.filter(function (p) { return p.id === id; })[0]; }

  function line(u, p) {
    if (u.kind === 'step' && p && titles[p.state]) {
      var C = titles[p.state], id = u.meta && u.meta.step;
      if (id && C.num[id]) return 'Moved to step ' + C.num[id] + ': ' + (C.st.steps[id].t || id);
    }
    return u.title;
  }

  function dayLabel(d) {
    var t = new Date(d), today = new Date();
    var a = new Date(t.getFullYear(), t.getMonth(), t.getDate()), b = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var diff = Math.round((b - a) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return t.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: diff > 300 ? 'numeric' : undefined });
  }

  function feedHtml() {
    var list = updates.filter(function (u) {
      return (!filter.project || u.project_id === filter.project) && (!filter.kind || u.kind === filter.kind);
    });
    if (!list.length) return '<p class="pw-empty">' + (updates.length ? 'Nothing matches these filters.' : 'No updates yet. Changes to your projects will show here as they happen.') + '</p>';
    var h = '', day = null;
    list.forEach(function (u) {
      var dl = dayLabel(u.created_at);
      if (dl !== day) { if (day !== null) h += '</ol>'; h += '<h3 class="pw-day">' + esc(dl) + '</h3><ol class="pw-feed">'; day = dl; }
      var p = projectById(u.project_id);
      var isNew = seenBefore ? new Date(u.created_at) > new Date(seenBefore) : false;
      h += '<li class="pw-upd pw-upd-' + esc(u.kind) + (isNew ? ' is-new' : '') + '">' +
        '<span class="pw-upd-kind">' + esc(KINDS[u.kind] || u.kind) + '</span>' +
        '<div class="pw-upd-main"><strong>' + esc(line(u, p)) + '</strong>' +
        (u.body ? '<p>' + esc(u.body) + '</p>' : '') +
        '<small>' + (p ? esc(p.name) + ' &middot; ' : '') + esc(new Date(u.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })) +
        (u.author_name ? ' &middot; ' + esc(u.author_name) : '') + (isNew ? ' &middot; <b>New</b>' : '') + '</small>' +
        (u.kind === 'file' || u.kind === 'review' ? '<a class="pw-link" href="portal-documents.html?project=' + encodeURIComponent(u.project_id) + '">Open documents &rarr;</a>' : '') +
        '</div>' +
        (ctx.staff ? '<button type="button" class="pw-x" data-id="' + esc(u.id) + '" aria-label="Remove this update" title="Remove">&times;</button>' : '') +
        '</li>';
    });
    return h + '</ol>';
  }

  function render() {
    var h = '<div class="pw-docs-grid pw-upd-grid"><section class="pw-panel">' +
      '<div class="pw-filters">' +
      '<label>Project <select id="f-project"><option value="">All projects</option>' + ctx.projects.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (filter.project === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Kind <select id="f-kind"><option value="">Everything</option>' + Object.keys(KINDS).map(function (k) {
        return '<option value="' + k + '"' + (filter.kind === k ? ' selected' : '') + '>' + KINDS[k] + '</option>';
      }).join('') + '</select></label></div>' +
      '<div id="feed">' + feedHtml() + '</div></section><aside>';

    if (ctx.staff) {
      h += '<section class="pw-panel"><h2 class="pw-h">Post an update</h2>' +
        '<form class="pw-form" id="note-form" novalidate>' +
        '<label class="full">Project <select name="project" required>' + ctx.projects.map(function (p) {
          return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' (' + esc(p.state) + ')</option>';
        }).join('') + '</select></label>' +
        '<label class="full">Headline <input name="title" maxlength="300" required placeholder="Load flow study submitted to KPTCL"></label>' +
        '<label class="full">Details <small>(optional)</small><textarea name="body" maxlength="4000"></textarea></label>' +
        '<div class="full pw-actions"><button class="btn btn-sm" type="submit">Post update</button><span class="pw-msg" id="note-msg" role="status"></span></div>' +
        '</form><p class="pw-fine">Partners on that project see it here at once and in their Monday email.</p></section>';
    }

    var on = !prefs || prefs.weekly_digest !== false;
    h += '<section class="pw-panel" id="email"><h2 class="pw-h">Monday email</h2>' +
      '<p class="pw-empty">A short summary of the week\'s updates on your projects, sent on Monday morning. Weeks with nothing new are skipped.</p>' +
      '<label class="pw-switch"><input type="checkbox" id="digest"' + (on ? ' checked' : '') + '> Send me the Monday email</label>' +
      '<span class="pw-msg" id="digest-msg" role="status"></span>' +
      (ctx.staff ? '<div class="pw-actions pw-top"><button type="button" class="btn btn-sm outline" id="preview">Preview this week\'s emails</button></div><div id="preview-out"></div>' : '') +
      '</section></aside></div>';

    root.innerHTML = h;
    wire();
  }

  function wire() {
    document.getElementById('f-project').addEventListener('change', function (e) { filter.project = e.target.value; document.getElementById('feed').innerHTML = feedHtml(); wireFeed(); });
    document.getElementById('f-kind').addEventListener('change', function (e) { filter.kind = e.target.value; document.getElementById('feed').innerHTML = feedHtml(); wireFeed(); });
    wireFeed();

    var form = document.getElementById('note-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form), msg = document.getElementById('note-msg');
      var title = String(fd.get('title') || '').trim();
      if (!title) { msg.textContent = 'Add a headline.'; msg.className = 'pw-msg bad'; return; }
      msg.textContent = 'Posting…'; msg.className = 'pw-msg';
      ctx.client.from('project_updates').insert({
        project_id: fd.get('project'), kind: 'note', title: title.slice(0, 300),
        body: String(fd.get('body') || '').trim().slice(0, 4000) || null
      }).then(function (r) {
        if (r.error) throw r.error;
        load();
      }).catch(function () { msg.textContent = 'Couldn\'t post that update.'; msg.className = 'pw-msg bad'; });
    });

    document.getElementById('digest').addEventListener('change', function (e) {
      var m = document.getElementById('digest-msg');
      var v = e.target.checked;
      ctx.client.from('notification_prefs').upsert({ user_id: ctx.session.user.id, weekly_digest: v, updated_at: new Date().toISOString() })
        .then(function (r) {
          if (r.error) throw r.error;
          prefs = Object.assign({}, prefs, { weekly_digest: v });
          m.textContent = v ? ' Saved. You\'ll get it on Mondays.' : ' Saved. No more Monday emails.';
          m.className = 'pw-msg';
        }).catch(function () { m.textContent = ' Couldn\'t save that.'; m.className = 'pw-msg bad'; e.target.checked = !v; });
    });

    var pv = document.getElementById('preview');
    if (pv) pv.addEventListener('click', function () {
      var out = document.getElementById('preview-out');
      out.innerHTML = '<p class="pw-msg">Building the preview…</p>';
      ctx.client.functions.invoke('weekly-digest', { body: { dry: true, days: 7 } }).then(function (r) {
        if (r.error || !r.data) throw r.error || new Error('no data');
        var res = r.data.results || [];
        var sendTo = res.filter(function (x) { return x.status === 'would send'; });
        out.innerHTML = '<p class="pw-msg pw-top">' + sendTo.length + ' of ' + res.length + ' partners would get an email this week.</p>' +
          (sendTo.length ? '<ul class="pw-links">' + sendTo.map(function (x) { return '<li>' + esc(x.email) + ' &middot; ' + x.updates + ' updates</li>'; }).join('') + '</ul>' : '') +
          (r.data.previewHtml ? '<iframe class="pw-mail" title="Email preview" sandbox="" srcdoc="' + esc(r.data.previewHtml) + '"></iframe>' : '');
      }).catch(function () {
        out.innerHTML = '<p class="pw-msg bad">The weekly-digest function isn\'t deployed yet. See docs/PARTNER_WORKSPACE.md.</p>';
      });
    });
  }

  function wireFeed() {
    root.querySelectorAll('.pw-x').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Remove?'; b.classList.add('is-sure'); return; }
        ctx.client.from('project_updates').delete().eq('id', b.getAttribute('data-id')).then(function () { load(); });
      });
    });
  }
})();
