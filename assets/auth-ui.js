// Small UI helpers shared by the account pages: field states, password
// show/hide, button loading, alerts and toasts.
(function () {
  var ICONS = {
    err: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 6v4.5M10 13.6v.1" stroke-linecap="round"/></svg>',
    ok: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="m6.5 10.2 2.3 2.3 4.7-4.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.2v.1" stroke-linecap="round"/></svg>'
  };
  ICONS.warn = ICONS.err;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // state: 'valid' | 'invalid' | 'checking' | null
  function setField(input, state, message, okMessage) {
    var f = input.closest('.f');
    if (!f) return;
    f.classList.remove('is-valid', 'is-invalid', 'is-checking');
    if (state) f.classList.add('is-' + state);
    var msg = f.querySelector('.f-msg');
    if (msg) {
      var hint = msg.getAttribute('data-hint') || '';
      if (state === 'invalid') msg.textContent = message || '';
      else if (state === 'valid' && okMessage) { msg.textContent = okMessage; msg.classList.add('ok'); return; }
      else msg.textContent = hint;
      msg.classList.remove('ok');
    }
    input.setAttribute('aria-invalid', state === 'invalid' ? 'true' : 'false');
  }

  function wirePasswordToggles(root) {
    (root || document).querySelectorAll('[data-pw-toggle]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('data-pw-toggle'));
      if (!input) return;
      btn.addEventListener('click', function () {
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        input.focus();
      });
    });
  }

  function setLoading(btn, on, label) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('is-loading', !!on);
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    if (label) btn.querySelector('.label') ? (btn.querySelector('.label').textContent = label) : null;
  }

  function showAlert(el, kind, html) {
    if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; return; }
    el.className = 'a-alert ' + kind;
    el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    el.innerHTML = (ICONS[kind] || ICONS.info) + '<div>' + html + '</div>';
    el.hidden = false;
  }

  var toastTimer = null;
  function toast(text, kind) {
    var t = document.querySelector('.a-toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'a-toast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.classList.toggle('err', kind === 'err');
    t.textContent = text;
    requestAnimationFrame(function () { t.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3600);
  }

  function initials(name, email) {
    return (name || email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2)
      .map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function formatDate(iso, withTime) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var s = d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    if (withTime) {
      var h = d.getHours(), m = d.getMinutes();
      s += ', ' + ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' am' : ' pm');
    }
    return s;
  }
  function relative(iso) {
    if (!iso) return 'Never';
    var diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return 'Just now';
    if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
    if (diff < 86400) return Math.floor(diff / 3600) + ' h ago';
    if (diff < 86400 * 7) return Math.floor(diff / 86400) + ' d ago';
    return formatDate(iso);
  }

  var STATUS_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended' };
  function statusPill(status) {
    return '<span class="pill ' + esc(status) + '">' + esc(STATUS_LABEL[status] || status) + '</span>';
  }
  var ROLE_LABEL = { admin: 'Admin', bd: 'BD team', partner: 'Developer or EPC', buyer: 'Power buyer', land: 'Land team', legal: 'Legal team', finance: 'Finance team' };

  window.L2G_UI = {
    esc: esc,
    setField: setField,
    wirePasswordToggles: wirePasswordToggles,
    setLoading: setLoading,
    showAlert: showAlert,
    toast: toast,
    initials: initials,
    formatDate: formatDate,
    relative: relative,
    statusPill: statusPill,
    STATUS_LABEL: STATUS_LABEL,
    ROLE_LABEL: ROLE_LABEL
  };
})();
