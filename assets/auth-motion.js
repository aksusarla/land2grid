// Calm motion for the log in, sign up and verify pages: survey grid layer,
// icon outlines that draw once, and stats that count up. Skipped entirely
// when the visitor prefers reduced motion; the numbers are already in the HTML.
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var aside = document.querySelector('.auth-brand');
  if (!aside) return;

  var grid = document.createElement('div');
  grid.className = 'auth-grid';
  grid.setAttribute('aria-hidden', 'true');
  aside.insertBefore(grid, aside.firstChild);

  if (reduce) return;

  var proof = aside.querySelector('.auth-proof');
  if (proof) {
    proof.querySelectorAll('svg path, svg rect, svg circle').forEach(function (s) { s.setAttribute('pathLength', '1'); });
    proof.classList.add('draw');
  }

  var ease = function (t) { return 1 - Math.pow(1 - t, 3); };
  aside.querySelectorAll('[data-count]').forEach(function (el, i) {
    var end = parseInt(el.getAttribute('data-count'), 10);
    var suffix = el.getAttribute('data-suffix') || '';
    if (!end) return;
    var dur = 1400, delay = 1000 + i * 100, start = null;
    el.textContent = '0' + suffix;
    function tick(now) {
      if (start === null) start = now;
      var t = Math.min(1, (now - start) / dur);
      el.textContent = Math.round(end * ease(t)) + suffix;
      if (t < 1) requestAnimationFrame(tick);
    }
    setTimeout(function () { requestAnimationFrame(tick); }, delay);
  });
})();
