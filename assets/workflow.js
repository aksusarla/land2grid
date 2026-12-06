// Shared "state workflow" viewer for signed-in partners and staff.
//
// The land and connectivity roadmap (the analytics team's dashboard)
// is kept per state in the private Supabase Storage bucket
// "partner-files", at states/<state-slug>.html. Storage policies in
// supabase/schema.sql decide who can read which state. This file
// fetches a state's copy and shows it in a full-screen, sandboxed
// overlay, either as the typical workflow for that state or with one
// project's current step highlighted.
(function () {
  var BUCKET = 'partner-files';
  var cache = {};

  // Must match public.state_slug() in supabase/schema.sql.
  function slug(s) { return String(s || '').trim().replace(/\s+/g, '-').toLowerCase(); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Admins: the full dashboard uploaded on admin.html > Connectivity.
  // Used when a state's own copy hasn't been shared yet, cut down to
  // that one state here in the browser.
  var fullPromise = null;
  function fetchFull(client) {
    if (!fullPromise) {
      fullPromise = client.storage.from('admin-files').download('connectivity-dashboard.html').then(function (res) {
        return res.error || !res.data ? null : res.data.text();
      }, function () { return null; });
    }
    return fullPromise;
  }

  function oneState(html, id) {
    var span = dataSpan(html);
    if (!span) return null;
    var D;
    try { D = JSON.parse(html.slice(span.from, span.to)); } catch (e) { return null; }
    var st = (D.states || []).filter(function (x) { return x.id === id; })[0];
    if (!st) return null;
    return html.slice(0, span.from) + JSON.stringify(Object.assign({}, D, { states: [st] })) + html.slice(span.to);
  }

  function fetchState(state) {
    var id = slug(state);
    if (cache[id] !== undefined) return Promise.resolve(cache[id]);
    var client = window.L2G_AUTH && window.L2G_AUTH.getClient();
    if (!client) return Promise.resolve(null);
    return client.storage.from(BUCKET).download('states/' + id + '.html').then(function (res) {
      if (res.error || !res.data) return null;
      return res.data.text();
    }, function () { return null; }).then(function (t) {
      if (t) return t;
      return fetchFull(client).then(function (full) { return full ? oneState(full, id) : null; });
    }).then(function (t) { cache[id] = t || null; return cache[id]; });
  }

  // Pull the dashboard's data object out of a state file, for building
  // step pickers (admin) and progress summaries.
  function dataSpan(html) {
    var start = html.indexOf('const D=');
    if (start === -1) return null;
    var i = html.indexOf('{', start), depth = 0, inStr = false, bs = false;
    for (var j = i; j < html.length; j++) {
      var c = html[j];
      if (inStr) { if (bs) bs = false; else if (c === '\\') bs = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return { from: i, to: j + 1 }; }
    }
    return null;
  }
  function parseData(html) {
    var span = dataSpan(html);
    if (!span) return null;
    try { return JSON.parse(html.slice(span.from, span.to)); } catch (e) { return null; }
  }

  // The steps that exist in a state, in roadmap order (row, then lane).
  function stepsOf(D) {
    if (!D || !D.states || !D.states[0]) return [];
    var st = D.states[0], lib = {};
    (D.lib.steps || []).forEach(function (s) { lib[s.id] = s; });
    (st.extra || []).forEach(function (s) { lib[s.id] = s; });
    return Object.keys(st.steps).filter(function (k) { return lib[k]; }).sort(function (a, b) {
      return (lib[a].r - lib[b].r) || (lib[a].l - lib[b].l) || (a < b ? -1 : 1);
    }).map(function (k, n) { return { id: k, num: n + 1, title: st.steps[k].t || lib[k].t || k }; });
  }

  function listSteps(state) {
    return fetchState(state).then(function (html) { return html ? stepsOf(parseData(html)) : null; });
  }

  // Injected into the dashboard: opens on the right view and, for a
  // project, marks its current step and every step that must already
  // be behind it (all steps upstream of it in the flowchart).
  function bootScript(stateId, step, projectName) {
    var cfg = JSON.stringify({ id: stateId, step: step || null, name: projectName || null });
    return '<script>window.L2G_PROJECT=' + cfg.replace(/</g, '\\u003c') + ';' +
      'try{if(!location.hash)location.hash=L2G_PROJECT.step?"#/"+L2G_PROJECT.id+"/chart/"+L2G_PROJECT.step:"#/"+L2G_PROJECT.id+"/chart"}catch(e){}<\/script>';
  }

  var MARK_CSS =
    '<style>' +
    '.node.l2g-done{opacity:.6;box-shadow:inset 0 0 0 2px #1C3B2E}' +
    '.node.l2g-done .n::after,details.step.l2g-done .num::after{content:" \\2713"}' +
    '.node.l2g-here{outline:4px solid #F2994A;outline-offset:3px;box-shadow:0 0 0 8px rgba(242,153,74,.25)}' +
    'details.step.l2g-done{opacity:.65}' +
    'details.step.l2g-here{outline:3px solid #F2994A;outline-offset:2px;border-radius:10px}' +
    '#l2g-here-bar{position:sticky;top:0;z-index:50;background:#1C3B2E;color:#F7F1E3;font:600 14px/1.4 Inter,sans-serif;padding:10px 32px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}' +
    '#l2g-here-bar b{color:#FBBF24}#l2g-here-bar a{color:#F7F1E3;margin-left:auto;font-weight:700}' +
    '</style>';

  var MARK_SCRIPT =
    '<script>(function(){var P=window.L2G_PROJECT;if(!P||!P.step||typeof ctx!=="function")return;' +
    'var st=D.states[0];if(!st||!st.steps[P.step])return;var C=ctx(st),pred={};' +
    'C.edges.forEach(function(e){(pred[e[1]]=pred[e[1]]||[]).push(e[0])});' +
    'var done={},stack=(pred[P.step]||[]).slice();while(stack.length){var a=stack.pop();if(done[a])continue;done[a]=1;stack.push.apply(stack,pred[a]||[])}' +
    'var bar=document.createElement("div");bar.id="l2g-here-bar";' +
    'var t=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})};' +
    'bar.innerHTML=(P.name?"<span>"+t(P.name)+"</span>":"")+"<span>Now at step <b>"+C.num[P.step]+" of "+C.order.length+"</b>: "+t(st.steps[P.step].t)+"</span><span>"+Object.keys(done).length+" earlier steps done</span><a href=\\"#/"+st.id+"/chart/"+P.step+"\\">Show on flowchart</a>";' +
    'document.body.insertBefore(bar,document.body.firstChild);' +
    'function mark(){C.order.forEach(function(i){[document.getElementById("n-"+i),document.getElementById("s-"+i)].forEach(function(el){if(!el)return;' +
    'if(done[i]&&!el.classList.contains("l2g-done"))el.classList.add("l2g-done");if(i===P.step&&!el.classList.contains("l2g-here"))el.classList.add("l2g-here")})})}' +
    'mark();new MutationObserver(mark).observe(document.body,{childList:true,subtree:true});})();<\/script>';

  var overlay;
  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'wf-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="wf-sheet">' +
        '<div class="wf-head"><div><span class="wf-eyebrow"></span><h2 class="wf-title"></h2></div>' +
        '<button type="button" class="wf-close" aria-label="Close">&times;</button></div>' +
        '<div class="wf-body"></div>' +
      '</div>';
    document.body.appendChild(overlay);
    overlay.querySelector('.wf-close').addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !overlay.hidden) close(); });
    return overlay;
  }
  function close() {
    if (!overlay) return;
    overlay.hidden = true;
    overlay.querySelector('.wf-body').innerHTML = '';
    document.documentElement.classList.remove('wf-open');
  }

  // opts: { state, step (optional step id), projectName (optional) }
  function open(opts) {
    var o = ensureOverlay();
    var project = !!opts.projectName;
    o.querySelector('.wf-eyebrow').textContent = project ? opts.state + ' \u00b7 ' + 'Where this project stands' : 'Typical project workflow';
    o.querySelector('.wf-title').textContent = project ? opts.projectName : opts.state;
    var body = o.querySelector('.wf-body');
    body.innerHTML = '<p class="wf-msg">Loading the ' + esc(opts.state) + ' workflow&hellip;</p>';
    o.hidden = false;
    document.documentElement.classList.add('wf-open');

    fetchState(opts.state).then(function (html) {
      if (o.hidden) return;
      if (!html) {
        var known = ['bihar', 'jharkhand', 'west-bengal', 'karnataka'].indexOf(slug(opts.state)) !== -1;
        var getP = window.L2G_AUTH && window.L2G_AUTH.getProfile ? window.L2G_AUTH.getProfile() : Promise.resolve(null);
        getP.then(function (prof) {
          var staff = prof && (prof.role === 'admin' || prof.role === 'bd');
          var m;
          if (!known) {
            m = 'We haven\'t mapped the ' + esc(opts.state) + ' workflow yet. Step-by-step roadmaps are ready for Bihar, Jharkhand, West Bengal and Karnataka.';
          } else if (staff) {
            m = 'The ' + esc(opts.state) + ' roadmap hasn\'t been loaded into the site yet. On the <a href="admin.html">admin page</a>, open Connectivity and upload the latest dashboard file, then press Share with partners.';
          } else {
            m = 'The ' + esc(opts.state) + ' roadmap is being set up for your account. Your land2grid contact can walk you through it in the meantime, or write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.';
          }
          body.innerHTML = '<p class="wf-msg">' + m + '</p>';
        });
        return;
      }
      var stateId = slug(opts.state);
      var note = '';
      if (project && !opts.step) {
        note = '<p class="wf-note">land2grid hasn\'t marked this project\'s current step yet, so this shows the typical workflow for ' + esc(opts.state) + '.</p>';
      }
      var doc = html.replace(/<head>/i, '<head>' + bootScript(stateId, opts.step, project ? opts.projectName : null) + (opts.step ? MARK_CSS : ''));
      if (opts.step) doc = doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, MARK_SCRIPT + '</body>');
      body.innerHTML = note;
      var f = document.createElement('iframe');
      f.title = opts.state + ' workflow';
      // No allow-same-origin: the dashboard can't read this page's login session.
      f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
      f.srcdoc = doc;
      body.appendChild(f);
    });
  }

  window.L2G_WORKFLOW = { open: open, listSteps: listSteps, slug: slug };
})();
