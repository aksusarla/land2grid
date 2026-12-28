// Land and connectivity workflow viewer for signed-in partners and staff.
//
// The roadmap (the analytics team's dashboard) is stored per state in the
// private Supabase Storage bucket "partner-files" at states/<slug>.html;
// storage policies in supabase/schema.sql decide who can read which state.
// Admins fall back to the full dashboard in "admin-files".
//
// open()   - from any page: opens /roadmaps/ in a new tab.
// render() - used by /roadmaps/ (and the partner portal) to show a
//            state's typical workflow, or one project's place in it, in a
//            sandboxed frame.
(function () {
  var BUCKET = 'partner-files';
  // The brand theme for the dashboard sits next to this script.
  var THEME_URL = (function () {
    try { return new URL('roadmap-theme.css?v=3', document.currentScript.src).href; } catch (e) { return 'assets/roadmap-theme.css?v=3'; }
  })();
  var cache = {};

  // Must match public.state_slug() in supabase/schema.sql.
  function slug(s) { return String(s || '').trim().replace(/\s+/g, '-').toLowerCase(); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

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
  function oneState(html, id) {
    var span = dataSpan(html);
    if (!span) return null;
    var D;
    try { D = JSON.parse(html.slice(span.from, span.to)); } catch (e) { return null; }
    var st = (D.states || []).filter(function (x) { return x.id === id; })[0];
    if (!st) return null;
    return html.slice(0, span.from) + JSON.stringify(Object.assign({}, D, { states: [st] })) + html.slice(span.to);
  }

  // A file that isn't there means "not published yet". Anything else (no
  // connection, a server error) is a failed load, and callers must not
  // tell people the roadmap doesn't exist. Storage answers a missing
  // file with HTTP 400 and statusCode "404".
  function isMissing(err) {
    return !!err && (String(err.statusCode) === '404' || err.status === 404);
  }
  // The file's text, or null if it doesn't exist. Rejects if the load failed.
  function download(client, bucket, path) {
    return client.storage.from(bucket).download(path).then(function (res) {
      if (res.error) { if (isMissing(res.error)) return null; throw res.error; }
      return res.data ? res.data.text() : null;
    });
  }

  var fullPromise = null;
  function fetchFull(client) {
    if (!fullPromise) {
      fullPromise = download(client, 'admin-files', 'connectivity-dashboard.html');
      fullPromise.catch(function () { fullPromise = null; }); // so the next try asks again
    }
    return fullPromise;
  }

  // Admins read the full dashboard (it includes the cost estimator);
  // everyone else reads the shared per-state copy, which doesn't.
  // Resolves with null if the state isn't published; rejects if it
  // couldn't be loaded.
  function fetchState(state, admin) {
    var id = slug(state) + (admin ? ':admin' : '');
    if (cache[id] !== undefined) return Promise.resolve(cache[id]);
    var client = window.L2G_AUTH && window.L2G_AUTH.getClient();
    if (!client) return Promise.resolve(null);
    var sid = slug(state);
    if (admin) {
      var failed = null;
      return fetchFull(client).catch(function (e) { failed = e; return null; }).then(function (full) {
        var t = full ? oneState(full, sid) : null;
        if (t) { cache[id] = t; return t; }
        cache[id] = undefined;
        return fetchState(state, false).then(function (shared) {
          if (!shared && failed) throw failed;
          return shared;
        });
      });
    }
    id = sid;
    return download(client, BUCKET, 'states/' + id + '.html')
      .then(function (t) { cache[id] = t || null; return cache[id]; });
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
    return fetchState(state).then(function (html) { return html ? stepsOf(parseData(html)) : null; }, function () { return null; });
  }

  // ---- What gets injected into the dashboard ----

  // In <head>: config, the starting view, and a fix for in-page links.
  // The frame's document is srcdoc, whose links resolve against the
  // parent page's URL, so "#/bihar/plan" would leave the dashboard;
  // catching those clicks and changing location.hash keeps every tab
  // (Step-by-step guide, Flowchart, step links) working. A state opens on
  // its guide; a project opens on the flowchart at its current step.
  function headInject(cfg) {
    var json = JSON.stringify(cfg).replace(/</g, '\\u003c');
    return '<script>window.L2G_VIEW=' + json + ';(function(){var V=L2G_VIEW,base="#/"+V.id;' +
      // The dashboard reads its starting view ("Show for") from
      // localStorage, which a sandboxed frame can't use. Hand it the view
      // this person is allowed; only admins can switch.
      'if(V.view){try{var m={};Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:function(k){return k==="l2g-view"?V.view:(m[k]||null)},setItem:function(k,v){if(k!=="l2g-view")m[k]=String(v)},removeItem:function(k){delete m[k]}}})}catch(e){}}' +
      'function ok(h){return (h===base||h.indexOf(base+"/")===0)&&(V.admin||h.indexOf(base+"/estimate")!==0)}' +
      // srcdoc frames have an opaque origin, so history.replaceState throws;
      // the dashboard calls it when a step is opened, so make it a no-op.
      'try{var rs=history.replaceState.bind(history);history.replaceState=function(){try{rs.apply(null,arguments)}catch(e){}}}catch(e){}' +
      'try{if(!ok(location.hash))location.hash=V.step?base+"/"+V.step:(V.project?base+"/chart":base)}catch(e){}' +
      'document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href^=\\"#\\"]");if(!a)return;' +
      'e.preventDefault();var h=a.getAttribute("href");location.hash=ok(h)?h:base},true);' +
      'window.addEventListener("hashchange",function(){if(!ok(location.hash))location.hash=base},true);' +
      '})();<\/script>' +
      // One state per frame, so the all-states tabs and "Compare" link go.
      '<style>#tabs,.l2g-bar,.sub2 a[href="#/compare"]{display:none!important}' +
      (cfg.admin ? '' : '.tool a[href$="/estimate"]{display:none!important}') +
      (cfg.view ? '.vsel,.vnote{display:none!important}' : '') +
      '.node.l2g-done{opacity:.6;box-shadow:inset 0 0 0 2px #16332a}' +
      '.node.l2g-done .n::after,details.step.l2g-done .num::after{content:" \\2713"}' +
      '.node.l2g-here{outline:4px solid #FBBF24;outline-offset:3px;box-shadow:0 0 0 8px rgba(251,191,36,.25)}' +
      'details.step.l2g-done{opacity:.65}details.step.l2g-here{outline:3px solid #FBBF24;outline-offset:2px;border-radius:10px}' +
      '.l2g-sum{display:flex;flex-wrap:wrap;margin:4px 0 14px;background:#fff;border:1px solid var(--line,#dadfd9);border-radius:8px;overflow:hidden;width:max-content;max-width:100%}' +
      '.l2g-sum div{padding:12px 18px;border-left:1px solid var(--line,#dadfd9);min-width:160px;max-width:420px}' +
      '.l2g-sum div:first-child{border-left:0}' +
      '.l2g-sum b{display:block;font:600 18px/1.25 Archivo,sans-serif;letter-spacing:-.01em;color:#0F2219;margin-top:2px}' +
      '.l2g-sum span{font-size:13px;color:#76847D}.l2g-sum .here{box-shadow:inset 3px 0 0 #FBBF24}' +
      '.l2g-sum ul{margin:4px 0 0;padding-left:18px;font-size:14px;color:#0F2219}' +
      '</style>';
  }

  // Before </body>, project view only: swap the state header for the
  // project's own progress, and tick off finished steps everywhere.
  var PROJECT_SCRIPT =
    '<script>(function(){var V=window.L2G_VIEW;if(!V||!V.project||typeof ctx!=="function")return;' +
    'var st=D.states[0];if(!st)return;var C=ctx(st),has=!!(V.step&&st.steps[V.step]);' +
    'var pred={},succ={};C.edges.forEach(function(e){(pred[e[1]]=pred[e[1]]||[]).push(e[0]);(succ[e[0]]=succ[e[0]]||[]).push(e[1])});' +
    'var done={};if(has){var cur=C.num[V.step];C.order.forEach(function(i){if(C.num[i]<cur)done[i]=1});' +
    'var stack=(pred[V.step]||[]).slice();while(stack.length){var a=stack.pop();if(done[a]===2)continue;done[a]=2;stack.push.apply(stack,pred[a]||[])}}' +
    'var nd=Object.keys(done).length,tot=C.order.length;' +
    'var t=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})};' +
    'function sum(){var h="<div class=\\"l2g-sum\\">";' +
    'if(has){h+="<div class=\\"here\\"><span>Current step, "+C.num[V.step]+" of "+tot+"</span><b>"+t(st.steps[V.step].t)+"</b></div>";' +
    'h+="<div><span>Done</span><b>"+nd+" of "+tot+" steps</b></div>";' +
    'var nx=(succ[V.step]||[]).filter(function(i){return st.steps[i]}).slice(0,3);' +
    'if(nx.length)h+="<div><span>Next</span><ul>"+nx.map(function(i){return "<li>"+t(st.steps[i].t)+"</li>"}).join("")+"</ul></div>";}' +
    'else{h+="<div><span>Roadmap</span><b>"+tot+" steps to first power</b></div><div><span>Current step</span><b>Not marked yet</b></div>";}' +
    'return h+"</div>"}' +
    'function tweak(){var hd=document.querySelector("#app header,header.page");if(hd&&!hd.getAttribute("data-l2g")){hd.setAttribute("data-l2g","1");' +
    'var eb=hd.querySelector(".eyebrow");if(eb)eb.textContent="Project roadmap";' +
    'var h1=hd.querySelector("h1");if(h1){h1.textContent=V.project;h1.insertAdjacentHTML("afterend",sum())}' +
    'hd.querySelectorAll(".agline,.kgrp,.ksrc").forEach(function(e){e.remove()})}' +
    'if(!has)return;C.order.forEach(function(i){[document.getElementById("n-"+i),document.getElementById("s-"+i)].forEach(function(el){if(!el)return;' +
    'if(done[i]&&!el.classList.contains("l2g-done"))el.classList.add("l2g-done");if(i===V.step&&!el.classList.contains("l2g-here"))el.classList.add("l2g-here")})})}' +
    'tweak();new MutationObserver(tweak).observe(document.body,{childList:true,subtree:true});' +
    'document.title=V.project+" \\u00b7 where it stands \\u00b7 land2grid";})();<\/script>';

  // No printing or PDF export from any roadmap view (partners, staff and
  // the admin preview): remove the dashboard's Print / save PDF control.
  var NO_PRINT = '<script>(function(){window.print=function(){};' +
    'function np(){var n=document.querySelectorAll("button,a");for(var i=0;i<n.length;i++){var e=n[i],t=(e.textContent||"").trim(),c=e.getAttribute("onclick")||"";if(/^print\\b/i.test(t)||/save (as )?pdf/i.test(t)||/print\\(/.test(c))e.remove()}}' +
    'document.addEventListener("DOMContentLoaded",function(){np();new MutationObserver(np).observe(document.body,{childList:true,subtree:true})})})();<\/script>';

  // Restyle any dashboard file to the current brand: fonts plus
  // roadmap-theme.css, placed last in <head> so it wins over the file's
  // own older styles.
  function theme(html) {
    var tags = NO_PRINT + '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600&family=Source+Sans+3:wght@400;600;700&display=swap">' +
      '<link rel="stylesheet" href="' + THEME_URL + '">';
    return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, tags + '</head>') : tags + html;
  }

  // Before </body> when the view is locked: setView is the dashboard's
  // only way to change it, so make it keep this person's view.
  var LOCK_SCRIPT = '<script>(function(){var V=window.L2G_VIEW;if(!V||!V.view||typeof setView!=="function")return;' +
    'var sv=setView;setView=function(){sv(V.view)};if(typeof VIEW!=="undefined"&&VIEW!==V.view)sv(V.view)})();<\/script>';

  // Which roadmap view ("Show for") a person sees. Only admins can
  // switch between them. land2grid's land, legal and finance teams get
  // their team's slice; partners and everyone else get the leadership
  // and partners view.
  var ROLE_VIEW = { land: 'land', legal: 'legal', finance: 'fin' };
  function viewFor(prof) {
    if (prof && prof.role === 'admin') return null;
    return (prof && ROLE_VIEW[prof.role]) || 'lead';
  }

  function buildDoc(html, opts) {
    var cfg = { id: slug(opts.state), step: opts.step || null, project: opts.projectName || null, admin: !!opts.admin, view: opts.view || null };
    var doc = theme(html).replace(/<head>/i, '<head>' + headInject(cfg));
    if (cfg.view) doc = doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, LOCK_SCRIPT + '</body>');
    if (opts.projectName) doc = doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, PROJECT_SCRIPT + '</body>');
    return doc;
  }

  // States the current dashboard covers (keep in step with its D.states).
  var MAPPED = ['Andhra Pradesh', 'Bihar', 'Jharkhand', 'Karnataka', 'Tamil Nadu', 'Telangana', 'West Bengal'];

  function missingMessage(state) {
    var known = MAPPED.map(slug).indexOf(slug(state)) !== -1;
    var getP = window.L2G_AUTH && window.L2G_AUTH.getProfile ? window.L2G_AUTH.getProfile() : Promise.resolve(null);
    return getP.then(function (prof) {
      var staff = prof && (prof.role === 'admin' || prof.role === 'bd');
      if (!known) return 'We haven\'t mapped the ' + esc(state) + ' workflow yet. Step-by-step roadmaps are ready for ' + MAPPED.slice(0, -1).join(', ') + ' and ' + MAPPED[MAPPED.length - 1] + '.';
      if (staff) return 'The ' + esc(state) + ' roadmap hasn\'t been loaded yet. On the <a href="/admin.html">admin page</a>, open Connectivity and upload the latest dashboard file.';
      return 'This workflow is being set up for your account. Your land2grid contact can walk you through it in the meantime, or write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.';
    });
  }

  // Show a workflow inside `container` (replaces its contents).
  // opts: { state, step, projectName }
  function render(container, opts) {
    container.innerHTML = '<p class="wf-msg">Loading&hellip;</p>';
    var getP = window.L2G_AUTH && window.L2G_AUTH.getProfile ? window.L2G_AUTH.getProfile() : Promise.resolve(null);
    return getP.then(function (prof) {
      opts = Object.assign({}, opts, { admin: !!(prof && prof.role === 'admin'), view: viewFor(prof) });
      return fetchState(opts.state, opts.admin);
    }).then(function (html) {
      if (!html) {
        return missingMessage(opts.state).then(function (m) { container.innerHTML = '<p class="wf-msg">' + m + '</p>'; });
      }
      container.innerHTML = '';
      var f = document.createElement('iframe');
      f.title = (opts.projectName || opts.state) + ' workflow';
      // No allow-same-origin: the dashboard can't read the login session.
      f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads');
      f.srcdoc = buildDoc(html, opts);
      container.appendChild(f);
    }).catch(function () {
      container.innerHTML = '<p class="wf-msg">We couldn\'t load the ' + esc(opts.state) + ' roadmap. Check your connection and try again. ' +
        '<button type="button" class="btn btn-sm outline wf-retry">Try again</button></p>';
      container.querySelector('.wf-retry').addEventListener('click', function () { render(container, opts); });
    });
  }

  // From the Live Projects page / partner portal: open in a new tab.
  // opts: { state } for the typical workflow, or { projectId } for one project.
  function open(opts) {
    var base = '/roadmaps/';
    var q = opts.projectId ? '?project=' + encodeURIComponent(opts.projectId) : '?state=' + encodeURIComponent(opts.state);
    window.open(base + q, '_blank', 'noopener');
  }

  // The parsed roadmap data (const D={lib,states}) for one state, with
  // D.states cut down to that state, or null if it isn't published.
  // Rejects if the file couldn't be loaded or read.
  // Used by the partner workspace (assets/portal-core.js).
  function getData(state) {
    return fetchState(state).then(function (html) {
      if (!html) return null;
      var D = parseData(html);
      if (!D) throw new Error('Unreadable roadmap file');
      return D;
    });
  }

  window.L2G_WORKFLOW = { viewFor: viewFor, open: open, render: render, listSteps: listSteps, slug: slug, theme: theme, getData: getData, MAPPED: MAPPED };
})();
