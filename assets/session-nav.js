// Header "Log in / Sign up" area. Runs on every page without loading
// supabase-js: it only looks for a saved session in this browser and,
// if there is one, swaps the two links for an account menu. It decides
// nothing about access; the database does that.
(function () {
  var root = document.getElementById('nav-auth');
  if (!root) return;
  var loginLink = root.querySelector('.nav-login');
  var prefix = loginLink ? loginLink.getAttribute('href').replace(/login\.html.*$/, '') : '';

  var session = null, hint = {};
  try {
    session = JSON.parse(localStorage.getItem('sb-qygkxxiogwalgzzblpmo-auth-token') || 'null');
    hint = JSON.parse(localStorage.getItem('l2g-account-hint') || '{}') || {};
  } catch (e) { session = null; }
  if (!session || !session.refresh_token || !session.user) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var meta = session.user.user_metadata || {};
  var name = hint.name || meta.full_name || '';
  var email = session.user.email || hint.email || '';
  var initials = (name || email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'A';
  var staff = hint.status === 'approved' && (hint.role === 'admin' || hint.role === 'bd');
  var pending = hint.status && hint.status !== 'approved';

  root.classList.add('is-signed-in');
  root.innerHTML =
    '<button type="button" class="nav-acct" aria-haspopup="true" aria-expanded="false" aria-controls="nav-acct-menu">' +
      '<span class="nav-acct-av" aria-hidden="true">' + esc(initials) + '</span>' +
      '<span class="nav-acct-name">' + esc(name ? name.split(' ')[0] : 'Account') + '</span>' +
      (pending ? '<span class="nav-acct-dot" title="Awaiting approval"></span>' : '') +
      '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
    '</button>' +
    '<div class="nav-acct-menu" id="nav-acct-menu" role="menu" hidden>' +
      '<div class="nav-acct-head"><strong>' + esc(name || 'Your account') + '</strong><span>' + esc(email) + '</span></div>' +
      '<a role="menuitem" href="' + prefix + 'account.html">Account &amp; profile' + (pending ? ' <em>Pending</em>' : '') + '</a>' +
      '<a role="menuitem" href="' + prefix + 'dashboard.html">Live projects</a>' +
      '<a role="menuitem" href="' + prefix + 'documents.html">Partner workspace</a>' +
      (staff ? '<a role="menuitem" href="' + prefix + 'admin.html">Admin console</a>' : '') +
      '<a role="menuitem" class="nav-acct-out" href="' + prefix + 'account.html?signout=1">Log out</a>' +
    '</div>';

  var btn = root.querySelector('.nav-acct');
  var menu = root.querySelector('.nav-acct-menu');
  function setOpen(open) {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    root.classList.toggle('is-open', open);
  }
  btn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(menu.hidden); });
  document.addEventListener('click', function (e) { if (!root.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setOpen(false); } });
})();
