// land2grid: motion for the Integrated RE Platform pages.
// Hero dot network, scroll-driven step timeline, reveals, counters and
// card spotlight. Everything degrades to a static page when JS is off or
// the visitor prefers reduced motion.
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.add('o-js');

  // ---- scroll progress bar ----
  var bar = document.createElement('div');
  bar.className = 'o-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);

  // ---- hero dot network ----
  function heroDots(canvas) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w, h, pts = [], mouse = { x: -999, y: -999 }, running = true;
    function size() {
      var r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.max(28, Math.min(90, Math.round(w * h / 16000)));
      pts = [];
      for (var i = 0; i < n; i++) {
        pts.push({ x: Math.random() * w, y: Math.random() * h,
          vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
          r: Math.random() < .15 ? 2.6 : 1.4, p: Math.random() * Math.PI * 2 });
      }
    }
    function draw() {
      ctx.clearRect(0, 0, w, h);
      var max = 130;
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i];
        if (!reduce) {
          a.x += a.vx; a.y += a.vy; a.p += .03;
          if (a.x < 0 || a.x > w) a.vx *= -1;
          if (a.y < 0 || a.y > h) a.vy *= -1;
          var dx = a.x - mouse.x, dy = a.y - mouse.y, md = Math.sqrt(dx * dx + dy * dy);
          if (md < 120) { a.x += dx / md * .8; a.y += dy / md * .8; }
        }
        for (var j = i + 1; j < pts.length; j++) {
          var b = pts[j], ex = a.x - b.x, ey = a.y - b.y, d = Math.sqrt(ex * ex + ey * ey);
          if (d < max) {
            ctx.strokeStyle = 'rgba(247,241,227,' + (0.22 * (1 - d / max)).toFixed(3) + ')';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
        var glow = a.r > 2 ? (0.65 + 0.35 * Math.sin(a.p)) : 0.7;
        ctx.fillStyle = a.r > 2 ? 'rgba(251,191,36,' + glow.toFixed(3) + ')' : 'rgba(247,241,227,.75)';
        ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
      }
      if (running && !reduce) requestAnimationFrame(draw);
    }
    size();
    window.addEventListener('resize', function () { size(); if (reduce) draw(); });
    var host = canvas.parentElement;
    host.addEventListener('mousemove', function (e) {
      var r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    });
    host.addEventListener('mouseleave', function () { mouse.x = mouse.y = -999; });
    if ('IntersectionObserver' in window && !reduce) {
      new IntersectionObserver(function (en) {
        var vis = en[0].isIntersecting;
        if (vis && !running) { running = true; requestAnimationFrame(draw); }
        running = vis;
      }).observe(canvas);
    }
    draw();
  }
  document.querySelectorAll('canvas.hero-dots').forEach(heroDots);

  // ---- scroll-driven step timeline ----
  var journeys = [].slice.call(document.querySelectorAll('.journey'));
  function updateJourney(j) {
    var cards = j._cards, steps = j._steps, rail = j._rail, vh = window.innerHeight;
    var active = -1;
    cards.forEach(function (c, i) { if (c.getBoundingClientRect().top <= vh * 0.6) active = i; });
    // how far the next card has travelled toward the active one (0..1), for a smooth line
    var frac = 0;
    if (active >= 0 && active < cards.length - 1) {
      var t1 = cards[active + 1].getBoundingClientRect().top;
      frac = Math.max(0, Math.min(1, 1 - (t1 - vh * 0.6) / (vh * 0.6)));
    }
    steps.forEach(function (s, i) {
      s.classList.toggle('is-done', i <= active);
      s.classList.toggle('is-current', i === active);
    });
    cards.forEach(function (c, i) {
      c.classList.toggle('is-active', i === active);
      c.classList.toggle('is-past', i < active);
      var next = cards[i + 1], depth = 0;
      if (next) {
        var top = c.getBoundingClientRect().top, ntop = next.getBoundingClientRect().top, hgt = c.offsetHeight;
        depth = Math.max(0, Math.min(1, 1 - (ntop - top) / hgt));
      }
      c.style.setProperty('--depth', depth.toFixed(3));
    });
    // fill line from first dot to the active one (plus progress toward the next)
    var dots = j._dots;
    if (!dots.length) return;
    var r0 = dots[0].getBoundingClientRect(), rr = rail.getBoundingClientRect();
    var horizontal = window.getComputedStyle(rail).flexDirection === 'row';
    var fill = 0;
    if (active >= 0) {
      var ra = dots[active].getBoundingClientRect();
      fill = horizontal ? ra.left - r0.left : ra.top - r0.top;
      if (dots[active + 1]) {
        var rn = dots[active + 1].getBoundingClientRect();
        fill += frac * (horizontal ? rn.left - ra.left : rn.top - ra.top);
      }
    }
    rail.style.setProperty('--fill', fill + 'px');
    j.classList.toggle('has-started', active >= 0);
  }
  journeys.forEach(function (j) {
    j._cards = [].slice.call(j.querySelectorAll('.j-card'));
    j._steps = [].slice.call(j.querySelectorAll('.j-step'));
    j._dots = j._steps.map(function (s) { return s.querySelector('.j-dot'); });
    j._rail = j.querySelector('.journey-rail');
    j._steps.forEach(function (s, i) {
      s.querySelector('a').addEventListener('click', function (e) {
        e.preventDefault();
        // cards are sticky, so their live offsetTop moves: work out where
        // card i naturally sits from the container and the card pitch
        var wrap = j.querySelector('.journey-cards');
        var c0 = j._cards[0], c1 = j._cards[1];
        var pitch = c1 ? (c0.offsetHeight + parseFloat(getComputedStyle(c0).marginBottom)) : 0;
        var top = wrap.getBoundingClientRect().top + window.scrollY + i * pitch;
        window.scrollTo({ top: top - window.innerHeight * 0.25, behavior: reduce ? 'auto' : 'smooth' });
      });
    });
  });

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      bar.style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0) + ')';
      journeys.forEach(updateJourney);
      if (!reduce) {
        document.querySelectorAll('.service-hero > img').forEach(function (img) {
          var y = Math.min(window.scrollY, window.innerHeight);
          img.style.setProperty('--py', (y * 0.25).toFixed(1) + 'px');
        });
      }
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  // ---- staggered reveals ----
  var revealSel = '.offer-block, .offer-card, .offer-faq details, .offer-facts li, .related a, .offer-group h3, .j-step';
  var items = [].slice.call(document.querySelectorAll(revealSel));
  if (!reduce && 'IntersectionObserver' in window) {
    items.forEach(function (el) {
      var sibs = [].slice.call(el.parentElement.children);
      el.style.setProperty('--d', (sibs.indexOf(el) % 8) * 80 + 'ms');
      el.classList.add('o-reveal');
    });
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('o-in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.15 });
    items.forEach(function (el) { io.observe(el); });
  }

  // ---- count-up on key facts ----
  function countUp(el) {
    var m = el.textContent.match(/^(\d+)(.*)$/);
    if (!m || reduce) return;
    var end = parseInt(m[1], 10), rest = m[2], t0 = null;
    el.textContent = '0' + rest;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / 1200), eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(end * eased) + rest;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var facts = [].slice.call(document.querySelectorAll('.offer-facts strong'));
  if ('IntersectionObserver' in window) {
    var fio = new IntersectionObserver(function (en) {
      en.forEach(function (e) { if (e.isIntersecting) { countUp(e.target); fio.unobserve(e.target); } });
    }, { threshold: 0.6 });
    facts.forEach(function (f) { fio.observe(f); });
  }

  // ---- spotlight that follows the pointer on cards ----
  document.querySelectorAll('.offer-card, .offer-block').forEach(function (c) {
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });
})();
