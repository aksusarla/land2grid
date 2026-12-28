// Signed-in account button, pinned to the bottom left of public pages.
// Visitors see nothing: they reach Log in from the footer or from the
// Live projects prompt, and the header stays as designed. If this browser
// has a saved session, a small button appears with a menu (Workspace,
// Live projects, Account, Admin for staff, Log out), so a signed-in person
// can get back to their workspace or keep browsing.
// Runs without loading supabase-js and decides nothing about access; the
// database does that.
(function () {
  var me = document.currentScript;
  var prefix = (me && me.getAttribute('data-prefix')) || '';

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
  var buyer = hint.role === 'buyer';
  var pending = hint.status && hint.status !== 'approved';

  function mount() {
    if (document.getElementById('acct-dock')) return;
    var dock = document.createElement('div');
    dock.className = 'acct-dock';
    dock.id = 'acct-dock';
    dock.innerHTML =
      '<div class="acct-dock-menu" id="acct-dock-menu" role="menu" hidden>' +
        '<div class="acct-dock-head"><strong>' + esc(name || 'Your account') + '</strong><span>' + esc(email) + '</span></div>' +
        (pending ? '' : '<a role="menuitem" href="' + (buyer ? '/business/">Dashboard' : '/workspace/">Workspace') + '</a>') +
        (buyer ? '' : !pending && hint.role === 'partner' ? '<a role="menuitem" href="/workspace/sites/">Available sites</a>' : '<a role="menuitem" href="' + prefix + 'dashboard.html">Live projects</a>') +
        '<a role="menuitem" href="' + prefix + 'account.html">Account' + (pending ? ' <em>Pending</em>' : '') + '</a>' +
        (staff ? '<a role="menuitem" href="' + prefix + 'admin.html">Admin</a>' : '') +
        '<a role="menuitem" class="acct-dock-out" href="' + prefix + 'account.html?signout=1">Log out</a>' +
      '</div>' +
      '<button type="button" class="acct-dock-btn" aria-haspopup="true" aria-expanded="false" aria-controls="acct-dock-menu" aria-label="Your account">' +
        '<span class="acct-dock-av" aria-hidden="true">' + esc(initials) +
          (pending ? '<span class="acct-dock-dot" title="Awaiting approval"></span>' : '') + '</span>' +
        '<span class="acct-dock-text"><span>' + esc(name ? name.split(' ')[0] : 'Account') + '</span>' +
          '<small>' + (pending ? 'Awaiting approval' : buyer ? 'Your dashboard' : 'Your workspace') + '</small></span>' +
        '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '</button>';
    document.body.appendChild(dock);

    var btn = dock.querySelector('.acct-dock-btn');
    var menu = dock.querySelector('.acct-dock-menu');
    function setOpen(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      dock.classList.toggle('is-open', open);
    }
    btn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(menu.hidden); });
    document.addEventListener('click', function (e) { if (!dock.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); } });
  }

  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
