// Buyer dashboard: offers (/business/offers/). A buyer asks for offers on one
// site, then follows the request here. Our team replies on the same page.
// Rules for who can do what are on public.offer_requests.
(function () {
  var B = window.L2G_BUSINESS, S = window.L2G_SITES, esc = B.esc, rows = [], state;
  var PAY = { developer: 'A developer pays for the plant', own: 'We pay for the plant', unsure: 'Not sure yet' };
  var TIMING = { now: 'As soon as we can', six_months: 'Within six months', later: 'Just looking for now' };
  // What each stage means for the buyer.
  var STAGE = [
    ['new', 'Received', 'We have your request and will reply here within one business day.'],
    ['checking', 'Checking your bills', 'We check the figures against your bills, and may ask for meter data.'],
    ['mandate', 'Mandate to sign', 'You sign a mandate so that we can approach developers for you.'],
    ['collecting', 'Offers coming in', 'Developers are pricing your load.'],
    ['ready', 'Offers ready', 'We go through the offers with you. You choose, or walk away.']
  ];

  function date(d) { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function load() {
    return state.ctx.client.from('offer_requests').select('*,buyer_sites(name),companies(name)').order('created_at', { ascending: false }).limit(200)
      .then(function (r) { if (r.error) throw r.error; rows = r.data || []; });
  }

  S.open('offers', function (s) {
    state = s;
    var el = document.getElementById('portal');
    if (!s.site && !s.ctx.staff) { el.innerHTML = S.noSites(s.ctx) + '<div id="bills"></div>'; S.bills(s.ctx, document.getElementById('bills')); return; }
    load().then(draw, function () {
      el.innerHTML = '<div class="surface"><p class="s-empty">We can\'t load your requests here right now. <a href="' + esc(B.mailto('Offers for ' + (s.site ? s.site.name : 'our site'))) + '">Email us</a> and we\'ll start from there.</p></div>';
    });
  });

  function draw() {
    var el = document.getElementById('portal'), ctx = state.ctx;
    if (ctx.staff) { el.innerHTML = inbox(); wireReplies(el); return; }
    var mine = rows.filter(function (r) { return r.site_id === state.site.id; }), open = mine.filter(function (r) { return r.status !== 'closed'; })[0], past = mine.filter(function (r) { return r.status === 'closed'; });
    document.getElementById('pw-sub').textContent = state.site.name + '. ' + (open ? 'Where your request is.' : 'Ask developers to compete for your business, through us.');
    if (state.x.error) { el.innerHTML = '<div class="surface"><p class="s-empty"><a href="/business/bills/?edit=1">Check this site\'s figures</a> first. We can\'t work it out from what is saved.</p></div>'; return; }
    el.innerHTML = (open ? track(open) : ask()) + past.map(function (r) {
      return S.surface('Earlier request', date(r.created_at), '<p>' + esc(r.response || 'Closed.') + '</p>');
    }).join('');
    if (!open) wireAsk();
  }

  // ---------- asking ----------
  function radio(id, on) {
    var w = state.x.ways.filter(function (q) { return q.id === id; })[0];
    return '<label class="opt"><input type="radio" name="pay" value="' + id + '"' + (on ? ' checked' : '') + '><span><b>' + PAY[id] + (w && w === state.x.pick ? ' <em class="pw-tag ok">Our pick</em>' : '') + '</b><small>' +
      (w ? 'About ' + S.inr(w.e.year1) + ' saved in year 1 for ' + (w.e.capital > 0 ? S.inr(w.e.capital) : 'nothing') + ' put in' : 'We will price both and show you the difference') + '</small></span></label>';
  }
  function ask() {
    var x = state.x, on = x.ways.length > 1 ? x.way.id : 'unsure', plan = S.planText(x, on);
    return S.alertBox(x) + '<div class="grid2"><form class="surface" id="ask" novalidate><div class="s-head"><h2>Get offers for ' + esc(state.site.name) + '</h2><small>Takes a minute</small></div><div class="s-body askf">' +
      '<fieldset><legend>How would you like to pay?</legend>' + (x.ways.length > 1 ? x.ways.map(function (w) { return radio(w.id, w.id === on); }).join('') : '') + radio('unsure', on === 'unsure') + '</fieldset>' +
      '<fieldset><legend>When do you want to decide?</legend><div class="pills">' + Object.keys(TIMING).map(function (k, i) { return '<label><input type="radio" name="timing" value="' + k + '"' + (i === 0 ? ' checked' : '') + '><span>' + TIMING[k] + '</span></label>'; }).join('') + '</div></fieldset>' +
      '<label class="full">Anything we should know? <small>optional</small><textarea name="notes" maxlength="2000" rows="3" placeholder="Existing solar, a lease on the building, a green target, who signs"></textarea></label>' +
      '<div class="pw-actions"><button class="wbtn primary lg" type="submit">Send request &rarr;</button><span class="pw-msg" id="ask-msg" role="status"></span></div></div></form>' +
      '<div><section class="surface"><div class="s-head"><h2>What happens next</h2></div><ol class="stages">' + STAGE.map(function (g, i) { return '<li><i>' + (i + 1) + '</i><span><b>' + g[1] + '</b><small>' + g[2] + '</small></span></li>'; }).join('') + '</ol></section>' +
      '<p class="early">Sending this commits you to nothing. No developer sees your name or your load until you sign a mandate.' + (plan ? ' We start from the plan here: ' + esc(plan) + '.' : '') + '</p></div></div>';
  }
  function wireAsk() {
    document.getElementById('ask').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, msg = document.getElementById('ask-msg'), btn = f.querySelector('[type=submit]'), x = state.x, p = x.plan, w = x.ways.filter(function (q) { return q.id === f.elements.pay.value; })[0] || x.way;
      btn.disabled = true; msg.className = 'pw-msg'; msg.textContent = 'Sending.';
      state.ctx.client.from('offer_requests').insert({
        site_id: state.site.id, company_id: state.site.company_id, pay: f.elements.pay.value, timing: f.elements.timing.value, notes: f.elements.notes.value.trim() || null,
        shown: { kwp: p.kwp, offKw: p.offKw, bessKwh: p.bessKwh, bill: Math.round(x.bill.total), year1: Math.round(w.e.year1), low: Math.round(w.low.year1), capital: Math.round(w.e.capital), way: w.id }
      }).then(function (r) {
        // Someone else at the company may have asked first. Show their request.
        if (r.error && r.error.code !== '23505') throw r.error;
        return load().then(function () { draw(); window.scrollTo(0, 0); });
      }).catch(function () { btn.disabled = false; msg.className = 'pw-msg bad'; msg.textContent = 'That didn\'t go through. Try again, or write to contact@land2grid.com.'; });
    });
  }

  // ---------- following ----------
  function shown(r) {
    var q = r.shown || {}, out = [['How you want to pay', PAY[r.pay]], ['When', TIMING[r.timing] || 'Not said']];
    if (q.kwp || q.offKw) out.push(['Plan', [q.kwp ? S.kwp(q.kwp) + ' on site' : '', q.offKw ? S.kwp(q.offKw) + ' off site' : ''].filter(Boolean).join(', ')]);
    if (q.year1) out.push(['Our estimate then', S.inr(q.low) + ' to ' + S.inr(q.year1) + ' a year']);
    if (r.notes) out.push(['Your note', r.notes]);
    return '<dl class="kv">' + out.map(function (o) { return '<dt>' + esc(o[0]) + '</dt><dd>' + esc(o[1]) + '</dd>'; }).join('') + '</dl>';
  }
  function track(r) {
    var at = STAGE.map(function (g) { return g[0]; }).indexOf(r.status);
    return '<div class="grid2"><div>' + (r.response ? '<section class="surface reply"><div class="s-head"><h2>From the land2grid team</h2><small>' + esc(date(r.responded_at)) + '</small></div><div class="s-body"><p>' + esc(r.response) + '</p></div></section>' : '') +
      '<section class="surface"><div class="s-head"><h2>' + esc(STAGE[at][1]) + '</h2><small>Sent ' + esc(date(r.created_at)) + '</small></div><ol class="stages">' + STAGE.map(function (g, i) {
        return '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><i>' + (i < at ? '&#10003;' : i + 1) + '</i><span><b>' + g[1] + '</b><small>' + g[2] + '</small></span></li>';
      }).join('') + '</ol></section></div><div>' + S.surface('What you asked for', '', shown(r)) + '<p class="early">Want to change or withdraw this? <a href="' + esc(B.mailto('Our offers request for ' + state.site.name)) + '">Email us</a>.</p></div></div>';
  }

  // ---------- our team ----------
  function inbox() {
    if (!rows.length) return '<div class="surface"><p class="s-empty">No buyer has asked for offers yet.</p></div>';
    return rows.map(function (r) {
      return '<section class="surface"><div class="s-head"><h2>' + esc((r.companies ? r.companies.name + ' · ' : '') + (r.buyer_sites ? r.buyer_sites.name : '')) + '</h2><small>' + esc(date(r.created_at)) + ', ' + esc(r.requester_name || '') + ' (' + esc(r.requester_email || '') + ')</small></div><div class="s-body">' + shown(r) +
        '<form class="reply-f" data-id="' + esc(r.id) + '"><select name="status" aria-label="Stage">' + STAGE.concat([['closed', 'Closed']]).map(function (g) { return '<option value="' + g[0] + '"' + (g[0] === r.status ? ' selected' : '') + '>' + g[1] + '</option>'; }).join('') +
        '</select><textarea name="response" rows="2" maxlength="4000" aria-label="Reply to the buyer" placeholder="Reply to the buyer">' + esc(r.response || '') + '</textarea><button class="wbtn primary" type="submit">Save</button><span class="pw-msg" role="status"></span></form></div></section>';
    }).join('');
  }
  function wireReplies(el) {
    el.querySelectorAll('.reply-f').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var m = f.querySelector('.pw-msg');
        state.ctx.client.from('offer_requests').update({ status: f.elements.status.value, response: f.elements.response.value.trim() || null }).eq('id', f.getAttribute('data-id')).then(function (r) {
          m.className = 'pw-msg' + (r.error ? ' bad' : '');
          m.textContent = !r.error ? 'Saved. The buyer can see it now.' : r.error.code === '23505' ? 'This site already has another open request.' : 'We couldn\'t save that. Try again.';
        });
      });
    });
  }
})();
