// land2grid: shared behaviour

// Homepage hero: rotate through a set of renewable-energy background clips,
// cross-fading to the next one every 6 seconds. Two stacked <video>
// elements (see index.html) swap which is on top so the change is a fade,
// not a cut. Clip list and credits: assets/VIDEO-CREDITS.md.
var HERO_CLIPS = [
  'https://cdn.coverr.co/videos/coverr-wind-turbines-in-the-field-7853/1080p.mp4',
  'https://videos.pexels.com/video-files/30583778/13097063_2560_1440_30fps.mp4',
  'https://videos.pexels.com/video-files/30372395/13017165_3072_1440_24fps.mp4',
  'https://cdn.coverr.co/videos/coverr-wind-turbines-in-madeira-island-56/720p.mp4',
  'https://videos.pexels.com/video-files/7042814/7042814-uhd_2732_1318_30fps.mp4',
  'https://videos.pexels.com/video-files/6133235/6133235-uhd_2560_1440_30fps.mp4'
];

document.addEventListener('DOMContentLoaded', function () {
  var heroWrap = document.getElementById('hero-video');
  if (heroWrap) {
    var vids = heroWrap.querySelectorAll('.hero-video-el');
    // Phones and data-saver connections get the two lightest clips, and if
    // the browser refuses to autoplay (iOS Low Power Mode) the videos are
    // removed so the still poster in CSS shows instead of a play button.
    var conn = navigator.connection || {};
    var small = window.matchMedia && window.matchMedia('(max-width: 48rem)').matches;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (conn.saveData || reduceMotion) { HERO_CLIPS = []; }
    else if (small) { HERO_CLIPS = HERO_CLIPS.filter(function (u) { return /coverr/.test(u); }); }
    var giveUp = function () {
      heroWrap.classList.add('is-still');
      [].forEach.call(vids, function (v) { v.removeAttribute('src'); v.load(); v.remove(); });
    };
    if (!HERO_CLIPS.length) { giveUp(); }
    if (vids.length === 2 && HERO_CLIPS.length) {
      var active = 0;
      var idx = 0;
      vids[0].src = HERO_CLIPS[0];
      vids[0].play().catch(giveUp);

      setInterval(function () {
        if (heroWrap.classList.contains('is-still')) return;
        var nextIdx = (idx + 1) % HERO_CLIPS.length;
        var incoming = vids[1 - active];
        var outgoing = vids[active];
        incoming.src = HERO_CLIPS[nextIdx];
        incoming.currentTime = 0;

        var swap = function () {
          incoming.classList.add('is-active');
          outgoing.classList.remove('is-active');
          active = 1 - active;
          idx = nextIdx;
        };
        var playPromise = incoming.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(swap).catch(swap);
        } else {
          swap();
        }
      }, 6000);
    }
  }

  var toggle = document.querySelector('.nav-toggle');
  var nav = document.querySelector('nav.primary');
  if (toggle && nav) {
    var setNavOpen = function (open) {
      nav.classList.toggle('open', open);
      toggle.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      // lock the page behind the drawer so a swipe doesn't scroll the
      // homepage underneath while the menu is covering the screen
      document.body.classList.toggle('nav-locked', open);
    };
    toggle.addEventListener('click', function () {
      setNavOpen(!nav.classList.contains('open'));
    });
    nav.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { setNavOpen(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) {
        setNavOpen(false);
        toggle.focus();
      }
    });
  }

  // "What We Do" dropdown: hover/focus opens it on desktop via CSS; the
  // chevron button toggles it for touch screens and inside the mobile
  // drawer. Escape or a click elsewhere closes it.
  var subItems = document.querySelectorAll('.nav-item.has-sub');
  subItems.forEach(function (item) {
    var btn = item.querySelector('.sub-toggle');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !item.classList.contains('is-open');
      item.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
  var closeSubs = function () {
    subItems.forEach(function (item) {
      item.classList.remove('is-open');
      var btn = item.querySelector('.sub-toggle');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  };
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.nav-item.has-sub')) closeSubs();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSubs();
  });

  // mark current nav link as active: compare by filename so this
  // works the same whether the site sits at a domain root or under
  // a GitHub Pages project subpath (e.g. /land2grid/)
  var hereFile = location.pathname.split('/').filter(Boolean).pop() || 'index.html';
  document.querySelectorAll('nav.primary > a, .sub-menu a').forEach(function (link) {
    var href = link.getAttribute('href');
    if (!href) return;
    var hrefFile = href.split('/').filter(Boolean).pop() || 'index.html';
    if (hrefFile === hereFile) {
      link.classList.add('active');
    }
  });
  // highlight "What We Do" itself when on any of its offering pages
  document.querySelectorAll('.nav-item.has-sub').forEach(function (item) {
    if (item.querySelector('.sub-menu a.active')) {
      var parent = item.querySelector('.nav-parent');
      if (parent) parent.classList.add('active');
    }
  });

  // "How an engagement runs" steps: each has a collapsed detail list that
  // opens on hover/focus via CSS alone. Touch devices have no hover, so a
  // tap toggles an .is-open class instead (and tapping a second, already-open
  // step closes the first, so only one detail panel is open at a time).
  var stepItems = document.querySelectorAll('.steps > li');
  if (stepItems.length) {
    stepItems.forEach(function (item) {
      item.addEventListener('click', function () {
        var alreadyOpen = item.classList.contains('is-open');
        stepItems.forEach(function (other) {
          other.classList.remove('is-open');
          other.setAttribute('aria-expanded', 'false');
        });
        if (!alreadyOpen) {
          item.classList.add('is-open');
          item.setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  // cookie consent: a plain accept/reject banner shown until the visitor
  // picks one, stored in localStorage so the choice persists across pages
  // and visits. PostHog (assets/analytics.js) reads the same choice: it
  // counts cookielessly until Accept and only sets its cookie after.
  var GA = window.L2G_ANALYTICS;
  var gaOn = !!(GA && GA.enabled);
  var cookieBanner = document.createElement('div');
  cookieBanner.className = 'cookie-banner';
  cookieBanner.setAttribute('role', 'region');
  cookieBanner.setAttribute('aria-label', 'Cookie consent');
  cookieBanner.innerHTML =
    (gaOn
      ? '<p>We count visits and clicks without cookies so we can improve the site. With your OK we also use an analytics cookie to recognise returning visitors. No advertising cookies. <a href="/cookie-policy.html">Cookie policy</a></p>'
      : '<p>We only use browser storage that the site needs to work, such as remembering this choice. No analytics or advertising cookies.</p>') +
    '<div class="cookie-actions">' +
    '<button type="button" class="cookie-reject">Reject</button>' +
    '<button type="button" class="cookie-accept">Accept</button>' +
    '</div>';

  function showCookieBanner() {
    if (!document.body.contains(cookieBanner)) {
      document.body.appendChild(cookieBanner);
      document.body.classList.add('has-cookie-banner');
    }
  }
  function hideCookieBanner() {
    if (document.body.contains(cookieBanner)) {
      cookieBanner.remove();
      document.body.classList.remove('has-cookie-banner');
    }
  }

  var consent = null;
  try { consent = localStorage.getItem('l2g-cookie-consent'); } catch (e) {}
  if (!consent) {
    showCookieBanner();
  }

  cookieBanner.querySelector('.cookie-accept').addEventListener('click', function () {
    try { localStorage.setItem('l2g-cookie-consent', 'accepted'); } catch (e) {}
    if (gaOn) GA.grant();
    hideCookieBanner();
  });
  cookieBanner.querySelector('.cookie-reject').addEventListener('click', function () {
    try { localStorage.setItem('l2g-cookie-consent', 'rejected'); } catch (e) {}
    if (gaOn) GA.deny();
    hideCookieBanner();
  });

  // the footer's "Cookie policy" link now goes to a real page; the button
  // there reopens this same banner so visitors can change their choice
  var manageCookiesBtn = document.getElementById('manage-cookies-btn');
  if (manageCookiesBtn) {
    manageCookiesBtn.addEventListener('click', function (e) {
      e.preventDefault();
      showCookieBanner();
    });
  }

});

// Scroll-reveal: content fades and lifts in as it enters the viewport.
// Progressive enhancement: if IntersectionObserver isn't available, or
// the person has asked for reduced motion, everything just shows up
// immediately instead.
document.addEventListener('DOMContentLoaded', function () {
  var revealSelectors = [
    '.detail-block',
    '.route-card',
    '.stat',
    '.card',
    '.case-card',
    '.insight-card',
    '.flow-node',
    '.founder',
    '.steps > li',
    'section > .wrap > h2',
    '#who-we-are p',
    '.contact',
    '.three > div'
  ];

  var targets = [];
  revealSelectors.forEach(function (sel) {
    document.querySelectorAll(sel).forEach(function (el) {
      if (targets.indexOf(el) === -1) targets.push(el);
    });
  });
  if (!targets.length) return;

  targets.forEach(function (el) { el.classList.add('reveal'); });

  var prefersReduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced || typeof IntersectionObserver === 'undefined') {
    targets.forEach(function (el) { el.classList.add('is-visible'); });
    return;
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

  targets.forEach(function (el) { io.observe(el); });

  // Safety net: on some phones (slow layout, a resize mid-scroll, a tab
  // restored from the background) the observer can miss an element that's
  // already sitting in view. Nothing should stay invisible forever, so
  // anything not revealed within a couple of seconds is shown anyway.
  setTimeout(function () {
    targets.forEach(function (el) { el.classList.add('is-visible'); });
    io.disconnect();
  }, 2000);
});

// Sticky in-page jump nav for the combined "What We Do" page: highlight
// whichever service section is actually in view as the page scrolls, so
// the nav reads as "you are here" rather than a static set of links.
// No-ops entirely on any page that doesn't have this nav.
document.addEventListener('DOMContentLoaded', function () {
  var nav = document.querySelector('.service-jump-nav');
  if (!nav || typeof IntersectionObserver === 'undefined') return;

  var links = nav.querySelectorAll('a');
  var sections = [];
  for (var i = 0; i < links.length; i++) {
    var id = (links[i].getAttribute('href') || '').replace('#', '');
    var el = id && document.getElementById(id);
    if (el) sections.push({ link: links[i], el: el });
  }
  if (!sections.length) return;

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      for (var j = 0; j < sections.length; j++) {
        if (sections[j].el === entry.target) {
          for (var k = 0; k < links.length; k++) links[k].classList.remove('current');
          sections[j].link.classList.add('current');
          break;
        }
      }
    });
    // a thin band just above the vertical middle of the viewport, a
    // section "becomes current" when it crosses that line, which tracks
    // naturally with what the reader is actually looking at.
  }, { threshold: 0, rootMargin: '-45% 0px -50% 0px' });

  sections.forEach(function (s) { io.observe(s.el); });
});

// A direct link to a specific section (old bookmarked service URLs now
// redirect here with a #hash, and the homepage's service cards link
// straight to one) relies on the browser's own on-load scroll-to-anchor.
// That native scroll can fire before the webfonts finish swapping in,
// and on a page this long the cumulative height change between the
// fallback font and Figtree/Inter is enough to land a section or two
// short of the real target. Re-run the scroll once fonts are actually
// ready to correct for that.
if (location.hash && document.fonts && document.fonts.ready) {
  document.fonts.ready.then(function () {
    var target = document.querySelector(location.hash);
    if (target) target.scrollIntoView({ behavior: 'auto', block: 'start' });
  });
}

// Header: transparent over a full-bleed hero, solid once the page scrolls.
(function () {
  var root = document.documentElement;
  var ticking = false;
  function update() { ticking = false; root.classList.toggle('is-scrolled', window.scrollY > 24); }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();

// Motion layer (brand.css): everything plays once, only when it scrolls
// into view, and is skipped entirely under prefers-reduced-motion.
//  - [data-count]  numbers count up from zero
//  - [data-anim]   sections get .is-in (map states fill, model line draws)
//  - photo frames  uncover with a soft left-to-right wipe
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || typeof IntersectionObserver === 'undefined') return;
  var root = document.documentElement;
  root.classList.add('motion');

  function countUp(el) {
    var target = parseFloat(el.getAttribute('data-count')) || 0;
    var start = null, dur = 1400;
    function step(ts) {
      if (start === null) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = Math.round(target * eased);
      if (t < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  function ready() {
    var wipes = document.querySelectorAll('.tile-photo, .news-card .news-photo, .offer-card .card-photo, .split-media');
    [].forEach.call(wipes, function (el) { el.classList.add('wipe'); });
    var targets = [].slice.call(document.querySelectorAll('[data-anim], [data-count], .wipe'));
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target;
        io.unobserve(el);
        if (el.hasAttribute('data-count')) countUp(el);
        else el.classList.add('is-in');
      });
    }, { threshold: 0.25, rootMargin: '0px 0px -6% 0px' });
    targets.forEach(function (el) { io.observe(el); });
    // never leave anything hidden if the observer misses it
    setTimeout(function () {
      targets.forEach(function (el) { if (!el.hasAttribute('data-count')) el.classList.add('is-in'); });
    }, 6000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
})();
