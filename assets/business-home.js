// Buyer dashboard overview (/business/). Until a company's bills are in,
// it says what happens next and how to send them.
(function () {
  var B = window.L2G_BUSINESS, esc = B.esc;

  // One line per step. A buyer can stop after any of them.
  var STEPS = [
    ['Share your bills', 'The last 12 months, and your meter data if you have it. PDFs or photos are fine.', 'With you'],
    ['Read your first look', 'When you use power, what it costs, and what could change.', 'land2grid'],
    ['Decide if you want offers', 'If it is worth going further, you sign a mandate and developers compete for your business.', 'You choose'],
    ['Power at your meter', 'We follow the approvals and the build until it shows on your bill.', 'land2grid']
  ];

  B.boot('home').then(function (ctx) {
    if (!ctx) return;
    var subject = 'Power bills' + (ctx.company ? ' for ' + ctx.company : '');
    if (ctx.company && !ctx.staff) document.getElementById('pw-sub').textContent = ctx.company;
    document.getElementById('portal').innerHTML =
      (ctx.staff ? '<p class="early">This is what a power buyer sees after you approve them.</p>' : '') +
      '<section class="hero"><div><span class="k">Start here</span><h2>Send us your power bills</h2>' +
      '<p>We read them and come back with a first look, free. Nothing is signed at this stage.</p>' +
      '<div class="hero-act"><a class="wbtn gold" href="' + esc(B.mailto(subject)) + '">Email your bills &rarr;</a>' +
      '<a class="wbtn ghost" href="https://wa.me/918920339597" target="_blank" rel="noopener">WhatsApp us</a></div></div>' +
      '<div><span class="k">Who can see this</span><h2>Your company and the land2grid team</h2>' +
      '<p>Developers and other buyers can\'t open your dashboard.</p></div></section>' +
      '<section class="surface"><div class="s-head"><h2>What happens next</h2><small>You can stop after any step</small></div><ol class="bsteps">' +
      STEPS.map(function (s, i) {
        return '<li' + (i ? '' : ' class="now"') + '><span><b>' + esc(s[0]) + '</b><small>' + esc(s[1]) + '</small></span><em>' + esc(s[2]) + '</em></li>';
      }).join('') + '</ol></section>';
  });
})();
