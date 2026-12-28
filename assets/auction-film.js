// for-businesses.html: plays the reverse auction animation only while it is on
// screen, and picks "Reverse auction" in the form when someone asks for one.
(function () {
  var film = document.getElementById('auction-film');
  var toggle = document.getElementById('auction-toggle');
  var ask = document.getElementById('ask-auction');
  var interest = document.getElementById('interest');

  if (ask && interest) {
    ask.addEventListener('click', function () { interest.value = 'Reverse auction'; });
  }
  if (!film || !toggle) return;

  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var stopped = calm;   // the visitor's choice, kept while they scroll
  var visible = false;

  function update() {
    if (visible && !stopped) {
      var p = film.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      film.pause();
    }
    toggle.textContent = stopped ? 'Play animation' : 'Pause animation';
  }
  toggle.hidden = false;
  toggle.addEventListener('click', function () { stopped = !stopped; visible = true; update(); });

  if (typeof IntersectionObserver === 'undefined') { visible = true; update(); return; }
  new IntersectionObserver(function (entries) {
    visible = entries[entries.length - 1].isIntersecting;
    update();
  }, { threshold: 0.25 }).observe(film);
})();
