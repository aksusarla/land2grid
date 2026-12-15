(function () {
  var body = document.querySelector('.article-body');
  var bar = document.querySelector('.aside-progress span');
  var items = Array.prototype.slice.call(document.querySelectorAll('.aside-toc li'));
  var heads = items.map(function (li) { return document.getElementById(li.querySelector('a').getAttribute('href').slice(1)); });
  function update() {
    if (!body) return;
    var r = body.getBoundingClientRect();
    var total = r.height - window.innerHeight * 0.6;
    var done = Math.min(1, Math.max(0, -r.top / (total > 0 ? total : 1)));
    if (bar) bar.style.width = (done * 100).toFixed(1) + '%';
    var active = -1;
    heads.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < 140) active = i; });
    items.forEach(function (li, i) { li.classList.toggle('is-active', i === active); });
  }
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
  var copy = document.querySelector('.share-copy');
  if (copy) copy.addEventListener('click', function () {
    var msg = copy.querySelector('.share-copied');
    var url = copy.getAttribute('data-url');
    function done(t) { msg.textContent = t; setTimeout(function () { msg.textContent = ''; }, 1800); }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { done('Link copied'); }, function () { done(url); });
    else done(url);
  });
})();
