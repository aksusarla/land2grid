// Buyer dashboard (/business/): shared shell for businesses that buy power.
//
// L2G_BUSINESS.boot(page) - checks the session and approval, draws the
//                           sidebar and top bar, resolves with ctx.
//
// Buyers and land2grid staff only. Developers and EPCs go to /workspace/.
// Access to data is decided by the database (row-level security); this
// file only shapes what comes back.
(function () {
  // The dashboard's pages, in order. Add a page here when it ships.
  var PAGES = [
    { id: 'home', href: '/business/', label: 'Overview', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
    { id: 'bills', href: '/business/bills/', label: 'Bill analysis', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
    { id: 'landed', href: '/business/landed-cost/', label: 'Landed cost', icon: 'M4 20V10M10 20V4M16 20v-8M21 20H3' },
    { id: 'sizing', href: '/business/sizing/', label: 'Solar and battery', icon: 'M4 5h16l1 10H3zM12 5v10M3 10h18M12 15v5M8 20h8' },
    { id: 'offers', href: '/business/offers/', label: 'Offers', icon: 'M4 4h9l7 7-9 9-7-7zM8.5 8.5h.01' },
    // Its own app, with its own look, so it opens in a new tab.
    { id: 'auction', href: '/auction/', label: 'Reverse auction', tab: 1, icon: 'M5 5v14M5 19h15M9 8l4 4 3-2 4 5' }
  ];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(s) {
    return String(s || '').split(/[\s@.]+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'A';
  }
  function message(html) {
    $('portal').innerHTML = '<div class="surface"><p class="s-empty">' + html + '</p></div>';
  }
  function mailto(subject) { return 'mailto:contact@land2grid.com?subject=' + encodeURIComponent(subject); }

  function draw(ctx) {
    var side = $('pw-side');
    var cur = PAGES.filter(function (p) { return p.id === ctx.page; })[0] || PAGES[0];
    side.innerHTML =
      '<div class="side-bar"><a class="brand" href="/business/" aria-label="Dashboard home"><img src="/assets/brand/land2grid-logo_dark.svg" alt="land2grid" width="118" height="34"></a>' +
      '<button type="button" class="side-toggle" id="pw-menu-btn" aria-expanded="false" aria-controls="pw-menu"><span>' + esc(cur.label) + '</span>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span class="sr-only">Menu</span></button></div>' +
      '<div class="side-menu" id="pw-menu"><nav aria-label="Your dashboard">' + PAGES.map(function (p) {
        return '<a href="' + p.href + '"' + (p === cur ? ' class="is-on" aria-current="page"' : '') + (p.tab ? ' target="_blank" rel="noopener"' : '') + '>' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + p.icon + '"/></svg>' + esc(p.label) + '</a>';
      }).join('') +
      (ctx.staff ? '<span class="sec-label">land2grid team</span><a href="/workspace/">Partner workspace</a><a href="/admin.html">Admin</a>' : '') + '</nav>' +
      '<div class="me"><div class="me-id"><span class="av" aria-hidden="true">' + esc(initials(ctx.name)) + '</span><span><b>' + esc(ctx.name) + '</b>' +
      '<small title="' + esc(ctx.session.user.email) + '">' + esc(ctx.staff ? 'land2grid team' : ctx.company) + '</small></span></div>' +
      '<div class="me-links"><a href="/account.html">Account</a><button type="button" id="signout-btn">Log out</button></div></div></div>';

    var btn = $('pw-menu-btn');
    function fold(open) { side.classList.toggle('is-open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    btn.addEventListener('click', function () { fold(!side.classList.contains('is-open')); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && side.classList.contains('is-open')) { fold(false); btn.focus(); } });
    document.addEventListener('click', function (e) { if (!side.contains(e.target)) fold(false); });
    $('signout-btn').addEventListener('click', function () {
      window.L2G_AUTH.signOut().then(function () { location.href = '/login.html?signedout=1'; });
    });

    $('pw-top').innerHTML = '<div class="crumbs"><b>' + esc(cur.label) + '</b></div><div class="top-r">' +
      (ctx.staff ? '<span class="staff">land2grid team</span>' : '') +
      '<a class="wbtn sm" href="' + esc(mailto('Question from ' + (ctx.company || ctx.name))) + '">Ask the land2grid team &rarr;</a></div>';
  }

  function boot(page) {
    var A = window.L2G_AUTH;
    if (!A || !A.isConfigured()) { message('Login isn\'t set up yet. Check back soon.'); return Promise.resolve(null); }
    var client = A.getClient();
    if (!client) { message('We couldn\'t load the login. Check your connection and refresh the page.'); return Promise.resolve(null); }
    return client.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (!session) { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); return null; }
      return A.getAccess().then(function (a) {
        if (!a.approved) { location.replace('/account.html'); return null; }
        if (!a.buyer && !a.staff) { location.replace('/workspace/'); return null; }
        var p = a.profile;
        var named = p.company_id
          ? client.from('companies').select('name').eq('id', p.company_id).maybeSingle()
          : Promise.resolve({ data: null });
        return named.then(function (r) {
          var ctx = {
            page: page, client: client, session: session, profile: p, staff: a.staff,
            companyId: p.company_id || null,
            company: (r.data && r.data.name) || p.company_name || '',
            name: p.full_name || session.user.email
          };
          draw(ctx);
          return ctx;
        });
      });
    }).catch(function () {
      message('We couldn\'t load your dashboard. Check your connection and <a href="">try again</a>.');
      return null;
    });
  }

  window.L2G_BUSINESS = { boot: boot, esc: esc, mailto: mailto };
})();
