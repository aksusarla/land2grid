// Outreach (/workspace/outreach/), for admin and BD accounts.
//
// People come live from the team's Google Sheet, through the "outreach"
// Edge Function. Emails live in public.outreach_emails: a person drafts,
// reads and approves them here, and the function sends a few each
// working day. This page never sends to a contact by itself.
//
// The database decides who may do what (supabase/migrations/
// 20261227_outreach.sql). Setup: docs/OUTREACH.md.
(function () {
  var P = window.L2G_PORTAL;
  var esc = P.esc;
  var root = document.getElementById('portal');
  var ctx, emails = [], settings = null, people = null, peopleError = '', claude = false, checks = null;
  var tab = 'people', picked = {}, busy = false, note = '';
  var f = { q: '', state: '', group: '' };

  var LABEL = {
    draft: ['Draft', 'you'], approved: ['Waiting to send', 'wait'], sending: ['Sending', 'wait'], sent: ['Sent, no reply yet', 'wait'],
    replied: ['Replied', 'ok'], bounced: ['Bounced', 'you'], opted_out: ['Asked to stop', 'idle'], failed: ['Not sent', 'you'],
    cancelled: ['Cancelled', 'idle'], closed: ['Closed', 'idle']
  };
  var ERR = {
    blanks_left: 'An email still has a blank in {brackets}. Fill it in, save, then approve.',
    admin_only: 'Only an admin can start sending or change the limit.',
    staff_only: 'Your account can\'t do this.'
  };
  function plain(e) {
    var m = (e && e.message) || 'Something went wrong.';
    return ERR[m] || m;
  }

  P.boot('outreach', root).then(function (c) {
    if (!c) return;
    ctx = c;
    load().then(loadPeople);
  });

  function load() {
    return Promise.all([
      ctx.client.from('outreach_emails').select('*').order('created_at', { ascending: false }).limit(1000),
      ctx.client.from('outreach_settings').select('*').eq('id', 1).single()
    ]).then(function (r) {
      if (r[0].error || r[1].error) throw r[0].error || r[1].error;
      emails = r[0].data; settings = r[1].data;
      render();
    }).catch(function (e) {
      settings = null;
      var missing = /outreach_|schema cache|does not exist/i.test((e && e.message) || '');
      root.innerHTML = '<div class="surface"><p class="s-empty">' + (missing
        ? 'Outreach isn\'t set up yet. An admin needs to follow <code>docs/OUTREACH.md</code>.'
        : 'Outreach didn\'t load. Reload the page to try again.') + '</p></div>';
    });
  }

  function call(body) {
    return ctx.client.functions.invoke('outreach', { body: body }).then(function (r) {
      if (!r.error) return r.data;
      var res = r.error.context;
      if (!res || !res.json) throw new Error('The outreach service didn\'t answer. Check that the Edge Function is deployed.');
      return res.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || j.message || 'Something went wrong.'); });
    });
  }
  function rpc(name, args) {
    return ctx.client.rpc(name, args).then(function (r) { if (r.error) throw r.error; return r.data; });
  }

  function loadPeople() {
    if (!settings) return;
    return call({ action: 'contacts' }).then(function (d) {
      claude = d.claude;
      // One row per address: an agent can stand for many listings.
      var by = {};
      people = [];
      d.people.forEach(function (p) {
        if (!by[p.email]) { by[p.email] = { email: p.email, list: [] }; people.push(by[p.email]); }
        by[p.email].list.push(p);
      });
      people.total = d.total;
      people.withEmail = d.people.length;
      peopleError = '';
    }).catch(function (e) { peopleError = e.message; }).then(render);
  }

  // ---------------- Page ----------------
  function by(list) { return emails.filter(function (e) { return list.indexOf(e.status) !== -1; }); }
  function render() {
    if (!settings) return;
    var drafts = by(['draft']), queue = by(['approved', 'sending']), done = by(['sent', 'replied', 'bounced', 'opted_out', 'failed', 'cancelled', 'closed']);
    root.innerHTML = statusHtml(queue.length) +
      '<div class="seg or-tabs">' + [['people', 'People'], ['drafts', 'To approve', drafts.length], ['queue', 'Waiting to send', queue.length], ['done', 'Sent and replies', done.length], ['setup', 'Connections']]
        .map(function (t) {
          return '<button type="button" data-tab="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '"' + (tab === t[0] ? ' class="is-active"' : '') + '>' + t[1] + (t[2] ? ' ' + t[2] : '') + '</button>';
        }).join('') + '</div>' +
      '<section class="surface">' + (note ? '<p class="or-msg" role="status">' + esc(note) + '</p>' : '') +
      ({ people: peopleHtml, drafts: function () { return draftsHtml(drafts); }, queue: function () { return listHtml(queue, 'Nothing is waiting. Approve a draft and it joins the queue.'); },
        done: function () { return listHtml(done, 'Nothing has been sent yet.'); }, setup: setupHtml })[tab]() + '</section>';
  }

  function sentToday() {
    var day = new Date().toDateString();
    return emails.filter(function (e) { return e.claimed_at && new Date(e.claimed_at).toDateString() === day; }).length;
  }
  function hour(h) { return (h % 12 || 12) + (h < 12 ? ' am' : ' pm'); }

  function statusHtml(waiting) {
    var s = settings;
    return '<section class="surface"><div class="or-status"><div class="grow"><span class="st ' + (s.paused ? 'you' : 'ok') + '">' + (s.paused ? 'Sending is off' : 'Sending is on') + '</span>' +
      '<small>' + (s.paused ? esc(s.paused_reason || '') + (waiting ? ' ' + waiting + ' approved and waiting.' : '')
        : sentToday() + ' of ' + s.daily_limit + ' sent today. Monday to Friday, ' + hour(s.start_hour) + ' to ' + hour(s.end_hour) + ' India time.' +
          (s.last_run_at ? ' Last run ' + esc(P.fmtDateTime(s.last_run_at)) + '.' : ' It hasn\'t run yet.')) + '</small>' +
      (s.last_error ? '<small class="or-err">' + esc(s.last_error) + '</small>' : '') + '</div>' +
      (ctx.admin ? '<label>Emails a day <input type="number" id="or-limit" min="1" max="50" value="' + s.daily_limit + '"></label>' : '') +
      (s.paused ? (ctx.admin ? '<button type="button" class="wbtn primary" data-do="start">Start sending</button>' : '')
        : '<button type="button" class="wbtn" data-do="pause">Pause</button>') + '</div></section>';
  }

  // ---------------- People ----------------
  function state(g) {
    var e = emails.filter(function (x) { return x.to_email === g.email; })[0];
    if (e) return { e: e, free: ['cancelled', 'closed'].indexOf(e.status) !== -1, label: LABEL[e.status] };
    var st = g.list.map(function (p) { return p.status; });
    if (st.indexOf('Do not contact') !== -1) return { free: false, label: ['Do not contact', 'idle'] };
    var same = st.every(function (x) { return x === st[0]; });
    return { free: true, label: [same ? st[0] || 'Not started' : 'Mixed', st[0] === 'Not started' ? 'idle' : 'wait'] };
  }
  function title(g) {
    var p = g.list[0];
    return g.list.length === 1 ? [p.who, p.office] : [p.office.replace(/ listing.*$/i, ''), g.list.length + ' listings or contacts share this address'];
  }
  function options(key, any) {
    var seen = [];
    people.forEach(function (g) { g.list.forEach(function (p) { if (p[key] && seen.indexOf(p[key]) === -1) seen.push(p[key]); }); });
    return '<option value="">' + any + '</option>' + seen.sort().map(function (v) { return '<option' + (f[key] === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function shown() {
    return people.filter(function (g) {
      return g.list.some(function (p) {
        return (!f.state || p.state === f.state) && (!f.group || p.group === f.group) &&
          (!f.q || [p.id, p.who, p.office, p.area, p.email].join(' ').toLowerCase().indexOf(f.q) !== -1);
      });
    });
  }

  function peopleHtml() {
    if (peopleError) return '<p class="s-empty">Couldn\'t read the Google Sheet. ' + esc(peopleError) + '</p>';
    if (!people) return '<p class="s-empty">Reading the Google Sheet&hellip;</p>';
    var rows = shown(), n = Object.keys(picked).length;
    return '<div class="or-bar"><input type="search" id="or-q" placeholder="Search" aria-label="Search people" value="' + esc(f.q) + '">' +
      '<select data-f="state" aria-label="State">' + options('state', 'Both states') + '</select>' +
      '<select data-f="group" aria-label="Group">' + options('group', 'All groups') + '</select>' +
      '<small>' + people.length + ' addresses. ' + (people.total - people.withEmail) + ' of ' + people.total + ' contacts have no email, so call them.</small></div>' +
      '<div class="or-bar"><input type="text" id="or-note" maxlength="1000" aria-label="Anything Claude should know" placeholder="Optional: anything Claude should know, such as the site you mean"' + (claude ? '' : ' disabled') + '>' +
      '<button type="button" class="wbtn primary" data-do="claude"' + (n && claude && !busy ? '' : ' disabled') + '>Write with Claude' + (n ? ' (' + n + ')' : '') + '</button>' +
      '<button type="button" class="wbtn" data-do="template"' + (n && !busy ? '' : ' disabled') + '>Use the template</button></div>' +
      (claude ? '' : '<p class="or-msg">Claude isn\'t connected yet, so only the sheet\'s templates work.</p>') +
      (rows.length ? '<div class="or-page-scroll"><table class="tbl or-tbl"><thead><tr><th class="check"><input type="checkbox" id="or-all" aria-label="Pick everyone shown"></th><th>Who</th><th class="hide-s">Group</th><th class="hide-s">Area</th><th>Status</th></tr></thead><tbody>' +
        rows.map(function (g) {
          var s = state(g), t = title(g), p = g.list[0];
          return '<tr><td class="check"><input type="checkbox" data-pick="' + esc(g.email) + '" aria-label="Pick ' + esc(t[0]) + '"' + (picked[g.email] ? ' checked' : '') + (s.free && !busy ? '' : ' disabled') + '></td>' +
            '<td><span class="name">' + esc(t[0]) + '</span><span class="sub">' + esc(t[1]) + '</span><span class="sub">' + esc(g.email) + '</span></td>' +
            '<td class="hide-s">' + esc(p.group) + '</td><td class="hide-s">' + esc(g.list.length === 1 ? p.area : 'Several') + '</td>' +
            '<td><span class="st ' + s.label[1] + '">' + esc(s.label[0]) + '</span></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="s-empty">Nobody matches.</p>');
  }

  // One address at a time, so a slow or failed draft doesn't lose the rest.
  function draftPicked(how) {
    var todo = people.filter(function (g) { return picked[g.email]; }), extra = document.getElementById('or-note').value.trim(), made = 0, failed = [];
    busy = true;
    (function next(i) {
      if (i === todo.length) {
        busy = false; picked = {};
        note = made + (made === 1 ? ' draft is' : ' drafts are') + ' ready to read.' + (failed.length ? ' Not written: ' + failed.join(' ') : '');
        if (made) tab = 'drafts';
        load();
        return;
      }
      note = 'Writing ' + (i + 1) + ' of ' + todo.length + '. Keep this page open.';
      render();
      call({ action: 'draft', ids: todo[i].list.map(function (p) { return p.id; }), 'with': how, note: extra })
        .then(function () { made++; }, function (e) { failed.push(todo[i].email + ': ' + e.message); })
        .then(function () { next(i + 1); });
    })(0);
  }

  // ---------------- Drafts ----------------
  function draftsHtml(list) {
    if (!list.length) return '<p class="s-empty">No drafts. Pick people and write to them first.</p>';
    return list.map(function (e) {
      return '<article class="or-mail" data-id="' + esc(e.id) + '"><header><div><b>' + esc(e.to_name) + '</b><small>' + esc(e.to_email) + '</small></div>' +
        '<small>' + ({ claude: 'Written by Claude', template: 'From the template' }[e.drafted_by] || '') + ', signed ' + esc(e.sender_name) + '</small></header>' +
        (e.review_note ? '<p class="note"><b>Check first:</b> ' + esc(e.review_note) + '</p>' : '') +
        '<label>Subject<input name="subject" maxlength="200" value="' + esc(e.subject) + '"></label>' +
        '<label>Email<textarea name="body" rows="14" maxlength="6000">' + esc(e.body) + '</textarea></label>' +
        '<label>Follow-up, sent once after ' + settings.followup_days + ' days if there is no reply. Leave empty for none.<textarea name="followup_body" rows="7" maxlength="3000">' + esc(e.followup_body || '') + '</textarea></label>' +
        '<div class="or-acts"><button type="button" class="wbtn primary" data-do="approve">Approve</button><button type="button" class="wbtn" data-do="save">Save</button>' +
        '<button type="button" class="wbtn" data-do="discard">Discard</button><span role="status"></span></div></article>';
    }).join('');
  }

  function saveDraft(card) {
    var v = function (n) { return card.querySelector('[name=' + n + ']').value.trim(); };
    return ctx.client.from('outreach_emails').update({ subject: v('subject'), body: v('body'), followup_body: v('followup_body') || null })
      .eq('id', card.getAttribute('data-id')).select().then(function (r) {
        if (r.error) throw r.error;
        if (!r.data.length) throw new Error('Someone already approved or discarded this one. Reload the page.');
        emails = emails.map(function (e) { return e.id === r.data[0].id ? r.data[0] : e; });
      });
  }

  // ---------------- Queue and history ----------------
  function when(e) {
    if (e.status === 'approved') return 'Approved ' + P.fmtDate(e.approved_at);
    if (!e.sent_at) return '';
    return 'Sent ' + P.fmtDateTime(e.sent_at) + (e.followup_sent_at ? ', follow-up ' + P.fmtDate(e.followup_sent_at)
      : e.status === 'sent' && e.followup_body ? ', follow-up from ' + P.fmtDate(e.followup_due) : '');
  }
  function listHtml(list, empty) {
    if (!list.length) return '<p class="s-empty">' + empty + '</p>';
    var acts = {
      approved: [['unapprove', 'Back to draft']], sent: [['close', 'No follow-up']], replied: [['close', 'Close'], ['block', 'Never email again']],
      failed: [['redraft', 'Back to draft'], ['close', 'Close']], cancelled: [['redraft', 'Back to draft']], bounced: [['close', 'Close']]
    };
    return list.map(function (e) {
      var l = LABEL[e.status];
      return '<article class="or-mail" data-id="' + esc(e.id) + '"><header><div><b>' + esc(e.to_name) + '</b><small>' + esc(e.to_email) + '</small></div>' +
        '<div><span class="st ' + l[1] + '">' + l[0] + '</span><small>' + esc(when(e)) + '</small></div></header>' +
        (e.error ? '<p class="note">' + esc(e.error) + '</p>' : '') +
        '<details><summary>' + esc(e.subject) + '</summary><p class="or-read">' + esc(e.body) + '</p>' +
        (e.followup_body ? '<p class="or-read"><b>Follow-up</b>\n' + esc(e.followup_body) + '</p>' : '') + '</details>' +
        '<div class="or-acts">' + (acts[e.status] || []).filter(function (a) { return !(a[0] === 'redraft' && e.sent_at); }).map(function (a) {
          return '<button type="button" class="wbtn sm" data-do="' + a[0] + '">' + a[1] + '</button>';
        }).join('') + '<span role="status"></span></div></article>';
    }).join('');
  }

  // ---------------- Connections ----------------
  function setupHtml() {
    var names = { send: 'Send from the mailbox', replies: 'Read replies', sheet: 'Google Sheet', claude: 'Claude', schedule: 'Schedule secret' };
    return '<div class="or-bar"><button type="button" class="wbtn" data-do="check"' + (busy ? ' disabled' : '') + '>Test the connections</button>' +
      '<button type="button" class="wbtn" data-do="test"' + (busy ? ' disabled' : '') + '>Send me a test email</button><small>Neither one contacts anyone in the sheet.</small></div>' +
      (checks ? '<ul class="or-checks">' + Object.keys(names).map(function (k) {
        return '<li><span class="st ' + (checks[k].ok ? 'ok' : 'you') + '">' + names[k] + '</span><span>' + (checks[k].ok ? 'Working' + (k === 'send' ? ', from ' + esc(checks.from) : '') : esc(checks[k].error)) + '</span></li>';
      }).join('') + '</ul>' : '<p class="s-empty">Setup steps are in <code>docs/OUTREACH.md</code>.</p>');
  }

  // ---------------- Actions ----------------
  function configure(paused) {
    var el = document.getElementById('or-limit'), n = el ? parseInt(el.value, 10) : null;
    return rpc('outreach_configure', ctx.admin ? { p_paused: paused, p_daily_limit: Math.min(50, Math.max(1, n || settings.daily_limit)) } : { p_paused: paused });
  }
  function service(body, done) {
    busy = true; note = 'Working\u2026'; render();
    call(body).then(done, function (e) { note = e.message; }).then(function () { busy = false; render(); });
  }

  root.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab]');
    if (t) {
      if (busy) return;
      tab = t.getAttribute('data-tab'); note = '';
      render();
      return;
    }
    var b = ev.target.closest('[data-do]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-do'), card = b.closest('.or-mail'), id = card && card.getAttribute('data-id');
    if (act === 'claude' || act === 'template') { draftPicked(act); return; }
    if (act === 'check') { service({ action: 'check' }, function (d) { checks = d; note = ''; }); return; }
    if (act === 'test') { service({ action: 'test' }, function (d) { note = 'Sent to ' + d.sent_to + '. Check that it is in the inbox, not in spam.'; }); return; }
    var out = card && card.querySelector('[role=status]');
    var job = {
      start: function () { return configure(false); },
      pause: function () { return configure(true); },
      save: function () { return saveDraft(card).then(function () { out.textContent = 'Saved.'; return 'stay'; }); },
      approve: function () { return saveDraft(card).then(function () { return rpc('outreach_move', { p_ids: [id], p_action: 'approve' }); }); },
      discard: function () {
        return ctx.client.from('outreach_emails')['delete']().eq('id', id).then(function (r) { if (r.error) throw r.error; });
      },
      block: function () {
        return rpc('outreach_block', { p_email: emails.filter(function (e) { return e.id === id; })[0].to_email });
      }
    }[act] || function () { return rpc('outreach_move', { p_ids: [id], p_action: act }); };
    // Discarding can't be undone, so ask with a second press.
    if ((act === 'discard' || act === 'block') && !b.hasAttribute('data-sure')) {
      b.setAttribute('data-sure', ''); b.textContent = act === 'discard' ? 'Press again to discard' : 'Press again to confirm';
      return;
    }
    b.disabled = true;
    job().then(function (r) {
      b.disabled = false;
      if (r === 'stay') return;
      note = '';
      // Take out just this card, so edits in the other drafts aren't lost.
      if (tab === 'drafts' && card) return refreshAround(card);
      return load();
    }).catch(function (e) {
      b.disabled = false;
      if (out) out.textContent = plain(e); else { note = plain(e); render(); }
    });
  });
  function refreshAround(card) {
    var keep = {};
    root.querySelectorAll('.or-mail').forEach(function (c) {
      if (c === card) return;
      keep[c.getAttribute('data-id')] = Array.prototype.map.call(c.querySelectorAll('input,textarea'), function (x) { return x.value; });
    });
    return load().then(function () {
      root.querySelectorAll('.or-mail').forEach(function (c) {
        var v = keep[c.getAttribute('data-id')];
        if (v) c.querySelectorAll('input,textarea').forEach(function (x, i) { x.value = v[i]; });
      });
    });
  }
  root.addEventListener('change', function (ev) {
    var t = ev.target, k = t.getAttribute('data-f'), e = t.getAttribute('data-pick');
    if (t.id === 'or-limit') {
      configure(settings.paused).then(load, function (x) { note = plain(x); render(); });
      return;
    }
    if (k) f[k] = t.value;
    else if (e) { if (t.checked) picked[e] = 1; else delete picked[e]; }
    else if (t.id === 'or-all') shown().forEach(function (g) { if (!state(g).free) return; if (t.checked) picked[g.email] = 1; else delete picked[g.email]; });
    else return;
    redrawPeople();
  });
  root.addEventListener('input', function (ev) {
    if (ev.target.id !== 'or-q') return;
    f.q = ev.target.value.trim().toLowerCase();
    var at = ev.target.selectionStart, raw = ev.target.value;
    redrawPeople();
    var q = document.getElementById('or-q');
    q.value = raw; q.focus(); q.setSelectionRange(at, at);
  });
  function redrawPeople() {
    var n = document.getElementById('or-note'), v = n ? n.value : '';
    render();
    n = document.getElementById('or-note');
    if (n) n.value = v;
  }
})();
