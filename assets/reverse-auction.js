// reverse-auction.html: one short form for buyers and developers. It saves to
// the same enquiries table as the contact and For businesses pages.
(function () {
  var form = document.getElementById('ra-form'), msg = document.getElementById('ra-message');
  var btn = document.getElementById('ra-submit'), sizeLabel = document.getElementById('size-label');
  if (!form) return;
  var role = function () { return form.elements.role.value; };
  var show = function () { sizeLabel.textContent = role() === 'developer' ? 'MW you can offer' : 'Monthly consumption or bill'; };
  form.addEventListener('change', show);
  [].forEach.call(document.querySelectorAll('[data-role]'), function (a) {
    a.addEventListener('click', function () { form.elements.role.value = a.getAttribute('data-role'); show(); });
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (form.elements['bot-field'].value) { window.location.href = 'thank-you.html'; return; }
    var client = window.L2G_AUTH && window.L2G_AUTH.isConfigured() && window.L2G_AUTH.getClient();
    var fail = 'Something went wrong. Please email us at contact@land2grid.com.';
    if (!client) { msg.textContent = fail; return; }
    var data = new FormData(form), v = function (k) { return (data.get(k) || '').toString().trim(); };
    var dev = role() === 'developer', from = new URLSearchParams(window.location.search);
    var lines = ['Phone: ' + v('phone'), (dev ? 'MW on offer: ' : 'Monthly consumption or bill: ') + (v('size') || 'not given')];
    if (from.get('utm_source')) lines.push('Came from: ' + (from.get('utm_source') + ' / ' + (from.get('utm_campaign') || '')).slice(0, 120));
    if (v('message')) lines.push('', v('message'));
    var row = { name: v('name'), email: v('email'), company: v('company'), state: v('state'), capacity: dev ? v('size') : '', need: 'Reverse auction: ' + (dev ? 'developer' : 'buyer'), message: lines.join('\n') };
    var nb = new URLSearchParams(); nb.append('form-name', 'enquiry');
    Object.keys(row).forEach(function (k) { nb.append(k, row[k]); });
    fetch('/contact.html', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: nb.toString() }).catch(function () {});
    btn.disabled = true; msg.textContent = 'Sending\u2026';
    client.from('enquiries').insert(row).then(function (res) {
      if (res.error) { btn.disabled = false; msg.textContent = fail; return; }
      var go = function () { window.location.href = 'thank-you.html'; };
      if (window.L2G_ANALYTICS) window.L2G_ANALYTICS.event('lead_form_submitted', { form_name: 'reverse_auction', need: row.need, state: row.state || null }, go); else go();
    }, function () { btn.disabled = false; msg.textContent = fail; });
  });
})();
