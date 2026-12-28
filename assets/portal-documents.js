// Partner workspace: document room (/workspace/documents/).
//
// For one project at a time:
//  - a checklist of every document the state's roadmap asks the
//    partner for ("Documents you give" on each step), with its status:
//    needed, sent (awaiting review), accepted, changes asked, not needed
//  - upload straight against a checklist item, or any other file
//  - every uploaded file with its versions (same name = new version),
//    download through a short-lived signed URL, delete own uploads
//  - staff can accept, ask for changes, or mark an item not needed.
// Files live in the private "project-files" bucket at
// <project_id>/<timestamp>-<name>; access is enforced by the policies
// in supabase/migrations/20261213_workspace_documents.sql.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var BUCKET = 'project-files';
  var MAX = 50 * 1024 * 1024;
  var root = document.getElementById('portal');
  var ctx, project, files = [], reviews = {}, links = [], linksFailed = false, map = null, mapFailed = false;

  P.boot('documents', root).then(function (c) {
    if (!c) return;
    ctx = c;
    if (!ctx.projects.length) {
      root.innerHTML = '<div class="pw-panel"><p class="pw-empty">Your login isn\'t linked to any projects yet. ' +
        'Ask your land2grid contact to add you, or write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.</p></div>';
      return;
    }
    var want = new URLSearchParams(location.search).get('project');
    project = ctx.projects.filter(function (p) { return p.id === want; })[0] || ctx.projects[0];
    load();
  });

  function itemKey(stepId, text) { return stepId + '::' + text; }
  function fmtSize(n) {
    if (n == null) return '';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return Math.round(n / 1024) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function safeName(n) {
    return String(n || 'file').normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-120) || 'file';
  }

  function load() {
    root.innerHTML = '<p class="wf-msg">Loading documents&hellip;</p>';
    var c = ctx.client;
    Promise.all([
      c.from('project_files').select('*').eq('project_id', project.id).order('created_at', { ascending: false })
        .then(function (r) { if (r.error) throw r.error; return r.data || []; }),
      // Without the reviews, accepted items would show as "Needed", so a
      // failure here stops the page like a failure to load the files.
      c.from('document_reviews').select('*').eq('project_id', project.id)
        .then(function (r) { if (r.error) throw r.error; return r.data || []; }),
      c.from('documents').select('*').eq('project_id', project.id)
        .then(function (r) { return r.error ? null : r.data || []; }, function () { return null; }),
      P.stateData(project.state)
    ]).then(function (r) {
      files = r[0];
      reviews = {};
      r[1].forEach(function (x) { reviews[x.item_key] = x; });
      linksFailed = !r[2];
      links = r[2] || [];
      mapFailed = !r[3] && P.stateFailed(project.state);
      map = r[3] ? P.roadmap(r[3], project._step) : null;
      render();
    }).catch(function (e) {
      root.innerHTML = '<div class="pw-panel"><p class="pw-empty">' +
        P.loadError(ctx, e, 'the documents for ' + project.name, '20261213_workspace_documents.sql') + '</p></div>';
      P.onRetry(root, load);
    });
  }

  // ---------- Checklist ----------
  function checklist() {
    if (!map) return [];
    var nextIds = {};
    map.next.forEach(function (n) { nextIds[n.id] = 1; });
    // done: steps upstream of the current one on this project's path.
    // other: earlier steps on alternative routes (for example another
    // land route) that this project may not take.
    var groups = { now: [], done: [], other: [], later: [] };
    map.steps.forEach(function (s) {
      if (!s.give || !s.give.length) return;
      var g = (s.here || nextIds[s.id]) ? 'now' : s.upstream ? 'done' : s.done ? 'other' : 'later';
      if (!map.has) g = 'later';
      groups[g].push(s);
    });
    return groups;
  }

  function statusOf(key) {
    var rv = reviews[key];
    var sent = files.filter(function (f) { return f.item_key === key; });
    if (rv && rv.status === 'accepted') return { k: 'accepted', label: 'Accepted', cls: 'ok', files: sent, note: rv.note };
    if (rv && rv.status === 'not_needed') return { k: 'not_needed', label: 'Not needed', cls: '', files: sent, note: rv.note };
    if (rv && rv.status === 'changes') {
      var newer = sent.some(function (f) { return new Date(f.created_at) > new Date(rv.reviewed_at); });
      return newer ? { k: 'sent', label: 'Sent, awaiting review', cls: 'wait', files: sent }
        : { k: 'changes', label: 'Changes asked', cls: 'wait', files: sent, note: rv.note };
    }
    if (sent.length) return { k: 'sent', label: 'Sent, awaiting review', cls: 'wait', files: sent };
    // Nothing is asked for until our team has set the project's step.
    return { k: 'needed', label: map && map.has ? 'Needed' : 'Not asked yet', cls: map && map.has ? 'need' : '', files: sent };
  }

  function itemRow(step, text) {
    var key = itemKey(step.id, text);
    var st = statusOf(key);
    var h = '<li class="pw-doc-item" data-key="' + esc(key) + '">' +
      '<div class="pw-doc-main"><strong>' + esc(text) + '</strong>' +
      (st.files.length ? '<small>' + st.files.length + (st.files.length === 1 ? ' file' : ' files') + ', latest ' + esc(st.files[0].name) + ' &middot; ' + esc(P.fmtDate(st.files[0].created_at)) + '</small>' : '') +
      (st.note ? '<small class="pw-doc-note">' + esc(st.note) + '</small>' : '') + '</div>' +
      '<span class="pw-tag ' + st.cls + '">' + esc(st.label) + '</span>' +
      '<div class="pw-doc-acts">';
    if (st.k !== 'accepted' && st.k !== 'not_needed') {
      h += '<label class="btn btn-sm outline pw-upload">' + (st.files.length ? 'Send a new version' : 'Upload') +
        '<input type="file" hidden data-key="' + esc(key) + '"></label>';
    }
    if (ctx.staff) {
      h += '<select class="pw-review" data-key="' + esc(key) + '" aria-label="Review status">' +
        '<option value="">Review&hellip;</option>' +
        '<option value="accepted">Accept</option>' +
        '<option value="changes">Ask for changes</option>' +
        '<option value="not_needed">Not needed</option>' +
        (reviews[key] ? '<option value="clear">Clear review</option>' : '') +
        '</select>';
    }
    return h + '</div></li>';
  }

  function stepBlock(s) {
    return '<div class="pw-doc-step"><h4><span>' + s.num + '.</span> ' + esc(s.title) +
      (s.here ? ' <span class="pw-tag wait">Current step</span>' : '') + '</h4><ul>' +
      s.give.map(function (g) { return itemRow(s, g); }).join('') + '</ul></div>';
  }

  function counts() {
    var n = { needed: 0, sent: 0, accepted: 0, total: 0 };
    if (!map) return n;
    var g = checklist();
    (g.now || []).concat(g.done || []).forEach(function (s) {
      s.give.forEach(function (t) {
        var k = statusOf(itemKey(s.id, t)).k;
        if (k === 'not_needed') return;
        n.total++;
        if (k === 'accepted') n.accepted++;
        else if (k === 'sent') n.sent++;
        else n.needed++;
      });
    });
    return n;
  }

  // ---------- Files ----------
  function grouped() {
    var by = {}, order = [];
    files.forEach(function (f) {
      var k = f.name.toLowerCase();
      if (!by[k]) { by[k] = []; order.push(k); }
      by[k].push(f);
    });
    return order.map(function (k) { return by[k]; });
  }
  function itemLabel(key) {
    if (!key) return '';
    var parts = key.split('::');
    return parts.slice(1).join('::');
  }

  function filesTable() {
    var g = grouped();
    if (!g.length) return '<p class="pw-empty">No files uploaded yet.</p>';
    return '<table class="pw-table pw-files"><thead><tr><th>File</th><th>For</th><th>Sent by</th><th class="num">Size</th><th></th></tr></thead><tbody>' +
      g.map(function (vs) {
        var f = vs[0];
        var mine = f.uploaded_by === ctx.session.user.id;
        return '<tr><td><strong>' + esc(f.name) + '</strong>' +
          (vs.length > 1 ? '<small>Version ' + vs.length + ' &middot; <a href="#" class="pw-hist" data-name="' + esc(f.name.toLowerCase()) + '">earlier versions</a></small>' : '') +
          (f.note ? '<small>' + esc(f.note) + '</small>' : '') + '</td>' +
          '<td data-label="For">' + esc(itemLabel(f.item_key) || 'General') + '</td>' +
          '<td data-label="Sent by">' + esc(f.uploader_name || '') + '<small>' + esc(P.fmtDateTime(f.created_at)) + '</small></td>' +
          '<td class="num" data-label="Size">' + esc(fmtSize(f.size)) + '</td>' +
          '<td class="num pw-file-act"><a href="#" class="pw-dl" data-id="' + esc(f.id) + '">Download</a>' +
          ((ctx.staff || mine) ? ' &middot; <a href="#" class="pw-del" data-id="' + esc(f.id) + '">Delete</a>' : '') + '</td></tr>' +
          (vs.length > 1 ? '<tr class="pw-hist-rows" data-name="' + esc(f.name.toLowerCase()) + '" hidden><td colspan="5"><ul class="pw-hist-list">' +
            vs.slice(1).map(function (o, i) {
              return '<li>Version ' + (vs.length - 1 - i) + ' &middot; ' + esc(o.uploader_name || '') + ' &middot; ' + esc(P.fmtDateTime(o.created_at)) +
                ' &middot; <a href="#" class="pw-dl" data-id="' + esc(o.id) + '">Download</a></li>';
            }).join('') + '</ul></td></tr>' : '');
      }).join('') + '</tbody></table>';
  }

  // ---------- Render ----------
  function render() {
    var n = counts();
    P.setTabCount('documents', n.needed);
    var h = '';
    if (ctx.projects.length > 1) {
      h += '<div class="pw-picker"><label>Project <select id="pw-project">' + ctx.projects.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === project.id ? ' selected' : '') + '>' + esc(p.name) + ' (' + esc(p.state) + ')</option>';
      }).join('') + '</select></label></div>';
    }
    if (map && map.has) h += '<div class="pw-kpis">' +
      [['Asked for so far', n.total, ''], ['Still needed', n.needed, ''], ['Awaiting review', n.sent, ''], ['Accepted', n.accepted, '']].map(function (t) {
        return '<div class="pw-kpi"><span class="pw-kpi-label">' + t[0] + '</span><b>' + t[1] + '</b></div>';
      }).join('') + '</div>';

    h += '<div class="pw-docs-grid"><section class="pw-panel"><h2 class="pw-h">Documents the roadmap asks for</h2>';
    if (mapFailed) {
      h += '<p class="pw-empty" id="pw-map-failed">' + P.retryHtml('We couldn\'t load the ' + project.state + ' roadmap, so the checklist isn\'t showing. You can still upload files.') + '</p>';
    } else if (!map) {
      h += '<p class="pw-empty">The ' + esc(project.state) + ' roadmap isn\'t published yet, so there\'s no checklist. You can still upload files below.</p>';
    } else {
      var g = checklist();
      if (!map.has) h += '<p class="pw-empty">Nothing is needed from you now. This is everything the ' + esc(project.state) + ' roadmap asks for along the way, if you want to send something early.</p>';
      if (g.now.length) h += '<h3 class="pw-sub">Now and next</h3>' + g.now.map(stepBlock).join('');
      if (g.done.length) h += '<details class="pw-more"' + (g.now.length ? '' : ' open') + '><summary>Earlier steps (' + g.done.length + ')</summary>' + g.done.map(stepBlock).join('') + '</details>';
      if (g.later.length) h += '<details class="pw-more"><summary>' + (map.has ? 'Later steps' : 'See the full list') + ' (' + g.later.length + (g.later.length === 1 ? ' step' : ' steps') + ')</summary>' + g.later.map(stepBlock).join('') + '</details>';
      if (g.other.length) h += '<details class="pw-more"><summary>Other routes, if they apply (' + g.other.length + ')</summary>' + g.other.map(stepBlock).join('') + '</details>';
      if (!g.now.length && !g.done.length && !g.later.length && !g.other.length) h += '<p class="pw-empty">This roadmap doesn\'t list documents to provide.</p>';
    }
    h += '</section>';

    h += '<section class="pw-panel"><h2 class="pw-h">All files</h2>' +
      '<div class="pw-actions pw-gap"><label class="btn btn-sm pw-upload">Upload a file<input type="file" hidden data-key=""></label>' +
      '<span class="pw-msg" id="pw-msg" role="status"></span></div>' + filesTable();
    if (linksFailed) {
      h += '<h3 class="pw-sub">Shared links</h3><p class="pw-empty">We couldn\'t load the shared links. Refresh the page to try again.</p>';
    } else if (links.length) {
      h += '<h3 class="pw-sub">Shared links</h3><ul class="pw-links">' + links.map(function (d) {
        var safe = /^https?:\/\//i.test(d.url || '') ? d.url : '#';
        return '<li><a href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer">' + esc(d.name) + '</a></li>';
      }).join('') + '</ul>';
    }
    h += '<p class="pw-fine">Up to 50 MB a file. Files are private: only your company\'s approved users and the land2grid team can open them.</p></section></div>';
    root.innerHTML = h;
    wire();
  }

  function say(text, bad) {
    var m = document.getElementById('pw-msg');
    if (!m) return;
    m.textContent = text;
    m.className = 'pw-msg' + (bad ? ' bad' : '');
  }

  function upload(file, key) {
    if (!file) return;
    if (file.size > MAX) { say(file.name + ' is over 50 MB. Share a link with your land2grid contact instead.', true); return; }
    say('Uploading ' + file.name + '…');
    var path = project.id + '/' + Date.now() + '-' + safeName(file.name);
    var store = ctx.client.storage.from(BUCKET);
    store.upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false }).then(function (res) {
      if (res.error) throw res.error;
      return ctx.client.from('project_files').insert({
        project_id: project.id, name: file.name.slice(0, 200), path: path, size: file.size,
        mime: file.type || null, item_key: key || null, uploaded_by: ctx.session.user.id
      }).then(function (r) {
        if (r.error) { store.remove([path]); throw r.error; }
      });
    }).then(function () { load(); }).catch(function (e) {
      say('Upload failed: ' + ((e && e.message) || 'please try again') + '.', true);
    });
  }

  function wire() {
    P.onRetry(document.getElementById('pw-map-failed'), load);
    var pick = document.getElementById('pw-project');
    if (pick) pick.addEventListener('change', function () {
      project = ctx.projects.filter(function (p) { return p.id === pick.value; })[0];
      history.replaceState(null, '', '?project=' + encodeURIComponent(project.id));
      load();
    });
    root.querySelectorAll('input[type=file]').forEach(function (inp) {
      inp.addEventListener('change', function () { upload(inp.files[0], inp.getAttribute('data-key')); inp.value = ''; });
    });
    root.querySelectorAll('.pw-dl').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var f = files.filter(function (x) { return x.id === a.getAttribute('data-id'); })[0];
        if (!f) return;
        ctx.client.storage.from(BUCKET).createSignedUrl(f.path, 120, { download: f.name }).then(function (r) {
          if (r.error || !r.data) { say('Couldn\'t open that file. Try again.', true); return; }
          window.open(r.data.signedUrl, '_blank', 'noopener');
        });
      });
    });
    root.querySelectorAll('.pw-del').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var f = files.filter(function (x) { return x.id === a.getAttribute('data-id'); })[0];
        if (!f) return;
        if (a.getAttribute('data-sure') !== '1') { a.setAttribute('data-sure', '1'); a.textContent = 'Click again to delete'; return; }
        ctx.client.from('project_files').delete().eq('id', f.id).then(function (r) {
          if (r.error) throw r.error;
          return ctx.client.storage.from(BUCKET).remove([f.path]);
        }).then(function () { load(); }).catch(function () { say('Couldn\'t delete that file.', true); });
      });
    });
    root.querySelectorAll('.pw-hist').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var row = root.querySelector('.pw-hist-rows[data-name="' + CSS.escape(a.getAttribute('data-name')) + '"]');
        if (row) row.hidden = !row.hidden;
      });
    });
    root.querySelectorAll('.pw-review').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var key = sel.getAttribute('data-key'), v = sel.value;
        if (!v) return;
        if (v === 'changes') {
          // Ask for a note inline; the partner sees it on the item.
          if (sel.nextElementSibling && sel.nextElementSibling.classList.contains('pw-note-form')) return;
          sel.insertAdjacentHTML('afterend', '<span class="pw-note-form"><input type="text" maxlength="1000" placeholder="What needs to change?" aria-label="What needs to change">' +
            '<button type="button" class="btn btn-sm">Send</button></span>');
          var form = sel.nextElementSibling;
          form.querySelector('input').focus();
          form.querySelector('button').addEventListener('click', function () { save(key, 'changes', form.querySelector('input').value); });
          return;
        }
        save(key, v, null);
      });
    });
  }

  function save(key, v, note) {
    var q;
    if (v === 'clear') {
      q = ctx.client.from('document_reviews').delete().eq('project_id', project.id).eq('item_key', key);
    } else {
      q = ctx.client.from('document_reviews').upsert({
        project_id: project.id, item_key: key, status: v, note: note ? String(note).slice(0, 1000) : null,
        reviewed_by: ctx.session.user.id, reviewed_at: new Date().toISOString()
      });
    }
    q.then(function (r) { if (r.error) throw r.error; load(); }).catch(function () { say('Couldn\'t save that review.', true); });
  }
})();
