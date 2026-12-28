// land2grid accounts: shared Supabase client, access checks, form
// validation and the "Please log in to continue" dialog.
//
// Used by login.html, signup.html, verify.html, account.html,
// dashboard.html, /workspace/, /roadmaps/ and admin.html.
// After login, approved accounts land on /workspace/, and power buyers
// on /business/.
//
// Security note: nothing here decides what a person may see. The
// database does that (row-level security, private storage and the
// functions in supabase/migrations/). This file only shapes the
// experience: which page to send someone to, and what to show while
// the database answers.
(function () {
  var SUPABASE_URL = 'https://qygkxxiogwalgzzblpmo.supabase.co';
  // The "publishable" key (formerly "anon"). Safe in client-side code:
  // it identifies the project, not a person, and grants nothing that
  // the row-level-security policies don't allow a signed-out visitor.
  var SUPABASE_ANON_KEY = 'sb_publishable_SUxI53uBdIsPfA3kjE1Uew_0mVW8HYU';
  var STORAGE_KEY = 'sb-qygkxxiogwalgzzblpmo-auth-token';
  var HINT_KEY = 'l2g-account-hint';

  var configured = SUPABASE_URL.indexOf('supabase.co') !== -1 && SUPABASE_ANON_KEY.length > 20;
  var client = null;

  function getClient() {
    if (!configured || typeof window.supabase === 'undefined') return null;
    if (!client) {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: STORAGE_KEY }
      });
      client.auth.onAuthStateChange(function (event) {
        if (event === 'SIGNED_OUT') clearHint();
      });
    }
    return client;
  }

  // ---------------------------------------------------------------
  // Session and profile
  // ---------------------------------------------------------------
  var PROFILE_COLUMNS = 'id,email,role,status,full_name,company_name,phone,email_verified,company_id,' +
    'created_at,last_login_at,status_reason';

  function getProfile() {
    var c = getClient();
    if (!c) return Promise.resolve(null);
    return c.auth.getSession().then(function (res) {
      var session = res.data && res.data.session;
      if (!session) return null;
      return c.from('profiles').select(PROFILE_COLUMNS).eq('id', session.user.id).maybeSingle()
        .then(function (r) {
          // A failed request says nothing about the account, so don't guess
          // "pending". Callers show a "try again" message instead.
          if (r.error) {
            var err = new Error('Couldn\'t load the account');
            err.code = 'profile_unavailable';
            throw err;
          }
          if (!r.data) {
            return { id: session.user.id, email: session.user.email, role: 'partner', status: 'pending' };
          }
          saveHint(r.data);
          return r.data;
        });
    });
  }

  // One call that answers "who is this and what may they do".
  function getAccess() {
    return getProfile().then(function (p) {
      var status = p ? p.status : null;
      var approved = status === 'approved';
      return {
        signedIn: !!p,
        profile: p,
        status: status,
        approved: approved,
        staff: approved && (p.role === 'admin' || p.role === 'bd'),
        admin: approved && p.role === 'admin',
        buyer: approved && p.role === 'buyer'
      };
    });
  }

  // A small, non-sensitive hint for the navigation bar on pages that
  // don't load supabase-js (name, initials, role). It's never used to
  // decide access.
  function saveHint(p) {
    if (window.L2G_ANALYTICS) window.L2G_ANALYTICS.identify(p);
    try {
      localStorage.setItem(HINT_KEY, JSON.stringify({
        name: p.full_name || '', email: p.email || '', role: p.role, status: p.status
      }));
    } catch (e) {}
  }
  function clearHint() { try { localStorage.removeItem(HINT_KEY); } catch (e) {} }

  function signOut(scope) {
    var c = getClient();
    clearHint();
    if (window.L2G_ANALYTICS) { window.L2G_ANALYTICS.event('partner_logged_out', {}, function () {}); window.L2G_ANALYTICS.reset(); }
    if (!c) return Promise.resolve();
    return c.auth.signOut(scope ? { scope: scope } : undefined).catch(function () {});
  }

  // Only paths on this site, so ?next= can't send someone to another
  // website after they log in: "account.html", "/workspace/documents/",
  // "/roadmaps/?state=Bihar". No "//", no scheme, no backslashes.
  function safeNext(next) {
    if (!next || typeof next !== 'string') return null;
    if (next.indexOf('//') !== -1 || next.indexOf('\\') !== -1) return null;
    if (!/^\/?[a-z0-9][a-z0-9_\-\/]*(\.html)?\/?(\?[^#]*)?(#.*)?$/i.test(next)) return null;
    return next;
  }

  function destinationFor(access, next) {
    if (!access || !access.signedIn) return '/login.html';
    if (!access.approved) return '/account.html';
    // Every approved role starts in the workspace; staff reach the admin
    // page from its sidebar.
    // Businesses that buy power have their own dashboard, and nothing in
    // the workspace, so only their own pages count as a next page.
    var to = safeNext(next);
    if (access.buyer) return to && /^\/?(business\/|auction\/|account\.html)/.test(to) ? to : '/business/';
    return to || '/workspace/';
  }

  // ---------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------
  // Mirrors the database list for instant feedback. The database
  // (public.personal_email_domains) is the rule that actually applies.
  var PERSONAL = ('gmail.com googlemail.com yahoo.com yahoo.co.in yahoo.in yahoo.co.uk ymail.com rocketmail.com ' +
    'outlook.com outlook.in hotmail.com hotmail.co.in hotmail.co.uk live.com live.in msn.com icloud.com me.com mac.com ' +
    'aol.com protonmail.com proton.me pm.me zoho.com zohomail.com zohomail.in gmx.com gmx.net gmx.de mail.com email.com ' +
    'yandex.com yandex.ru mail.ru tutanota.com tuta.io hey.com fastmail.com inbox.com lycos.com hushmail.com qq.com ' +
    '163.com 126.com sina.com naver.com hanmail.net web.de libero.it orange.fr free.fr comcast.net verizon.net att.net ' +
    'sbcglobal.net bellsouth.net btinternet.com sky.com rambler.ru seznam.cz wp.pl o2.pl interia.pl rediffmail.com ' +
    'rediff.com indiatimes.com sify.com in.com vsnl.net vsnl.com bsnl.in mailinator.com guerrillamail.com ' +
    '10minutemail.com tempmail.com temp-mail.org yopmail.com sharklasers.com trashmail.com getnada.com dispostable.com ' +
    'maildrop.cc throwawaymail.com fakeinbox.com mailnesia.com emailondeck.com mintemail.com spamgourmet.com burnermail.io').split(' ');

  var EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i;

  function emailDomain(email) { return String(email || '').trim().toLowerCase().split('@')[1] || ''; }

  function checkEmailLocal(email) {
    email = String(email || '').trim();
    if (!email) return { ok: false, message: 'Enter your company email address.' };
    if (!EMAIL_RE.test(email)) return { ok: false, message: 'That doesn’t look like a valid email address.' };
    var d = emailDomain(email);
    for (var i = 0; i < PERSONAL.length; i++) {
      if (d === PERSONAL[i] || d.slice(-(PERSONAL[i].length + 1)) === '.' + PERSONAL[i]) {
        return { ok: false, personal: true, message: 'Please use your company email. Personal addresses such as @' + d + ' can’t be used to register.' };
      }
    }
    return { ok: true };
  }

  // Asks the database too, so the list stays in one place.
  function checkEmail(email) {
    var local = checkEmailLocal(email);
    if (!local.ok) return Promise.resolve(local);
    var c = getClient();
    if (!c) return Promise.resolve(local);
    return c.rpc('check_signup_email', { addr: String(email).trim() }).then(function (r) {
      if (r.error || !r.data) return local;
      if (r.data.ok) return { ok: true };
      if (r.data.reason === 'personal_domain') {
        return { ok: false, personal: true, message: 'Please use your company email. Personal addresses can’t be used to register.' };
      }
      return { ok: false, message: 'That doesn’t look like a valid email address.' };
    }, function () { return local; });
  }

  // Phone: a country code plus the national number. India (+91) must be
  // a 10-digit mobile starting 6 to 9; other countries 6 to 14 digits,
  // checked against E.164's 15-digit maximum.
  function normalisePhone(code, number) {
    var cc = String(code || '').replace(/[^\d]/g, '');
    var n = String(number || '').replace(/[^\d]/g, '');
    if (cc === '91' && n.length === 11 && n.charAt(0) === '0') n = n.slice(1);
    return { cc: cc, national: n, e164: '+' + cc + n };
  }
  function checkPhone(code, number) {
    var p = normalisePhone(code, number);
    if (!p.national) return { ok: false, message: 'Enter your mobile number.' };
    if (!p.cc) return { ok: false, message: 'Choose a country code.' };
    if (p.cc === '91') {
      if (!/^[6-9]\d{9}$/.test(p.national)) return { ok: false, message: 'Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.' };
    } else if (!/^\d{6,14}$/.test(p.national) || (p.cc + p.national).length > 15) {
      return { ok: false, message: 'Enter a valid mobile number for that country code.' };
    }
    return { ok: true, e164: p.e164 };
  }

  // 0 to 4. Requires 10+ characters with a mix; Supabase is also set to
  // enforce a minimum server-side (see docs/AUTH_SETUP.md).
  function passwordStrength(pw) {
    pw = String(pw || '');
    var classes = 0;
    if (/[a-z]/.test(pw)) classes++;
    if (/[A-Z]/.test(pw)) classes++;
    if (/\d/.test(pw)) classes++;
    if (/[^A-Za-z0-9]/.test(pw)) classes++;
    var score = 0;
    if (pw.length >= 10) score++;
    if (pw.length >= 14) score++;
    if (classes >= 3) score++;
    if (classes === 4 && pw.length >= 12) score++;
    if (/^(.)\1+$/.test(pw) || /password|land2grid|qwerty|123456/i.test(pw)) score = Math.min(score, 1);
    var labels = ['Too short', 'Weak', 'Fair', 'Strong', 'Excellent'];
    return {
      score: score,
      label: labels[score],
      ok: pw.length >= 10 && classes >= 3 && score >= 2
    };
  }

  // Turns Supabase's error text into something a person can act on.
  function friendlyError(err, fallback) {
    var m = String((err && (err.message || err.msg || err.error_description)) || '').toLowerCase();
    var code = String((err && (err.code || err.error_code)) || '').toLowerCase();
    if (m.indexOf('invalid login credentials') !== -1) return 'That email and password don’t match an account. Check them and try again.';
    if (m.indexOf('email not confirmed') !== -1 || code === 'email_not_confirmed') return 'Please verify your email address first. We’ve sent you a code.';
    if (m.indexOf('already registered') !== -1 || code === 'user_already_exists') return 'An account with this email already exists. Log in instead, or reset your password.';
    if (m.indexOf('personal_email') !== -1 || m.indexOf('database error saving new user') !== -1) return 'Please register with your company email address. Personal email providers aren’t accepted.';
    if (code === 'over_email_send_rate_limit' || m.indexOf('rate limit') !== -1 || m.indexOf('too many') !== -1 || (err && err.status === 429)) return 'Too many attempts. Please wait a few minutes and try again.';
    if (m.indexOf('expired') !== -1 || m.indexOf('invalid') !== -1 && m.indexOf('token') !== -1 || code === 'otp_expired') return 'That code is invalid or has expired. Request a new one and try again.';
    if (m.indexOf('weak') !== -1 || code === 'weak_password') return 'That password is too easy to guess. Use at least 10 characters with upper and lower case letters, numbers and a symbol.';
    if (m.indexOf('same_password') !== -1 || m.indexOf('different from the old') !== -1) return 'Choose a password you haven’t used here before.';
    if (m.indexOf('failed to fetch') !== -1 || m.indexOf('network') !== -1) return 'We couldn’t reach the server. Check your connection and try again.';
    if (m.indexOf('invalid_phone') !== -1) return 'Enter a valid mobile number with its country code.';
    return fallback || 'Something went wrong. Please try again.';
  }

  // ---------------------------------------------------------------
  // "Please log in to continue" dialog
  // ---------------------------------------------------------------
  var dialog = null;
  var lastFocus = null;

  function icon(name) {
    if (window.L2G_ICON) return window.L2G_ICON(name);
    // fallback if assets/icons.js isn't on the page
    var P = { lock: '<rect x="5" y="11" width="14" height="9.5" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', 'arrow-right': '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>' };
    return '<svg class="ic ic-' + name + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (P[name] || '') + '</svg>';
  }

  function buildDialog() {
    var el = document.createElement('div');
    el.className = 'gate';
    el.hidden = true;
    el.innerHTML =
      '<div class="gate-backdrop" data-gate-close></div>' +
      '<div class="gate-panel" role="dialog" aria-modal="true" aria-labelledby="gate-title" aria-describedby="gate-body">' +
        '<button type="button" class="gate-x" data-gate-close aria-label="Close">' + icon('x') + '</button>' +
        '<figure class="gate-photo">' +
          '<img src="https://images.pexels.com/photos/11769072/pexels-photo-11769072.jpeg?auto=compress&amp;w=900&amp;h=1100&amp;fit=crop&amp;dpr=1" alt="Farmland seen from above in the Kashmir valley" width="900" height="1100" decoding="async">' +
          '<figcaption><strong>Land, grid and offtake</strong>Your company&rsquo;s projects in one place, for approved accounts.</figcaption>' +
        '</figure>' +
        '<div class="gate-copy">' +
          '<p class="gate-kicker">' + icon('lock') + '<span id="gate-kicker">Members only</span></p>' +
          '<h2 id="gate-title"></h2>' +
          '<p id="gate-body"></p>' +
          '<div class="gate-actions" id="gate-actions"></div>' +
          '<p class="gate-fine" id="gate-fine"></p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target.closest('[data-gate-close]')) closeGate();
    });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeGate(); }
      if (e.key === 'Tab') {
        var f = el.querySelectorAll('a[href], button:not([disabled])');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    return el;
  }

  function currentPath() {
    var p = location.pathname.split('/').pop() || '/index.html';
    return p + location.search;
  }

  // opts.mode: 'visitor' (default) or 'pending'. opts.next overrides
  // where to come back to after logging in.
  function openGate(opts) {
    opts = opts || {};
    if (!dialog) dialog = buildDialog();
    var next = encodeURIComponent(safeNext(opts.next) || currentPath());
    var actions = dialog.querySelector('#gate-actions');
    var fine = dialog.querySelector('#gate-fine');
    var kicker = dialog.querySelector('#gate-kicker');
    var title = dialog.querySelector('#gate-title');
    var body = dialog.querySelector('#gate-body');
    if (opts.mode === 'pending') {
      kicker.textContent = 'Awaiting approval';
      title.textContent = 'Your account is under review';
      body.textContent = 'We check every company account, usually within one business day. Your workspace opens as soon as yours is approved.';
      fine.innerHTML = 'Questions? Write to <a href="mailto:contact@land2grid.com">contact@land2grid.com</a>.';
      actions.innerHTML = '<a class="btn" href="/account.html">View account status</a>';
    } else {
      kicker.textContent = 'Members only';
      title.textContent = 'Log in to see project detail';
      body.textContent = 'Approved accounts see their own company\u2019s projects: land, grid connectivity and PPA status, and shared documents. They also get state connectivity flowcharts.';
      fine.textContent = 'Company email required. Every account is reviewed by our team.';
      actions.innerHTML =
        '<a class="btn" href="/login.html?next=' + next + '">Log in</a>' +
        '<a class="btn outline" href="/signup.html?next=' + next + '">Create account</a>';
    }
    lastFocus = document.activeElement;
    dialog.hidden = false;
    document.documentElement.classList.add('gate-open');
    requestAnimationFrame(function () {
      dialog.classList.add('is-open');
      var first = actions.querySelector('a');
      if (first) first.focus();
    });
  }

  function closeGate() {
    if (!dialog || dialog.hidden) return;
    dialog.classList.remove('is-open');
    document.documentElement.classList.remove('gate-open');
    setTimeout(function () { dialog.hidden = true; }, 180);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // Any element with data-requires-access opens the dialog for visitors
  // and pending users instead of doing its normal action.
  var accessPromise = null;
  function cachedAccess() {
    if (!accessPromise) accessPromise = getAccess().catch(function () { accessPromise = null; return { signedIn: false }; });
    return accessPromise;
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-requires-access]');
    if (!t || t.getAttribute('data-access-ok') === '1') return;
    e.preventDefault();
    e.stopPropagation();
    cachedAccess().then(function (a) {
      if (a.approved) {
        t.setAttribute('data-access-ok', '1');
        t.click();
        return;
      }
      openGate({ mode: a.signedIn ? 'pending' : 'visitor', next: t.getAttribute('data-next') });
    });
  }, true);

  window.L2G_AUTH = {
    isConfigured: function () { return configured; },
    getClient: getClient,
    getProfile: getProfile,
    getAccess: getAccess,
    signOut: signOut,
    safeNext: safeNext,
    destinationFor: destinationFor,
    checkEmail: checkEmail,
    checkEmailLocal: checkEmailLocal,
    checkPhone: checkPhone,
    normalisePhone: normalisePhone,
    passwordStrength: passwordStrength,
    friendlyError: friendlyError,
    openGate: openGate,
    closeGate: closeGate
  };
})();
