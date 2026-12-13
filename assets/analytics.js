/* land2grid · Google Analytics 4 behind the cookie banner
 *
 * How it works
 * - Nothing loads until GA4_ID below is set to the real Measurement ID.
 * - Google Consent Mode v2 starts with every type of storage DENIED.
 * - A visitor who clicks Accept on the cookie banner (stored in
 *   localStorage 'l2g-cookie-consent' = 'accepted') gets analytics
 *   cookies. Advertising storage stays denied for everyone: we don't
 *   run ads or remarketing.
 * - MODE 'advanced' loads gtag.js for everyone but, until Accept, Google
 *   gets only cookieless pings (no _ga cookie, no client id), which GA4
 *   uses to model totals. MODE 'basic' loads nothing at all until Accept.
 * - Reject (or changing your mind later) sets analytics back to denied
 *   and deletes the _ga cookies.
 * - Email addresses and one-time tokens are stripped from page URLs
 *   before they reach Google.
 *
 * Used by main.js (banner buttons) and by the sign-up and enquiry forms:
 *   L2G_ANALYTICS.grant() / .deny() / .event(name, params, done)
 */
(function () {
  'use strict';

  var GA4_ID = 'G-XXXXXXXXXX'; // replace with the Measurement ID from GA4 > Admin > Data streams
  var MODE = 'advanced';       // 'advanced' (cookieless pings before consent) or 'basic'
  var KEY = 'l2g-cookie-consent';
  var STRIP = /^(email|token|token_hash|code|access_token|refresh_token)$/i;

  var enabled = /^G-[A-Z0-9]{6,}$/.test(GA4_ID) && GA4_ID !== 'G-XXXXXXXXXX';
  var loaded = false;

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function cleanUrl() {
    try {
      var u = new URL(location.href);
      var drop = [];
      u.searchParams.forEach(function (v, k) { if (STRIP.test(k)) drop.push(k); });
      drop.forEach(function (k) { u.searchParams.delete(k); });
      u.hash = '';
      return u.toString();
    } catch (e) {
      return location.origin + location.pathname;
    }
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  function load() {
    if (loaded || !enabled) return;
    loaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_ID;
    document.head.appendChild(s);
    gtag('js', new Date());
    gtag('config', GA4_ID, {
      page_location: cleanUrl(),
      page_referrer: document.referrer ? document.referrer.split('?')[0] : undefined
    });
  }

  function clearGaCookies() {
    var host = location.hostname;
    var parts = host.split('.');
    var domains = ['', host, '.' + host];
    if (parts.length > 1) domains.push('.' + parts.slice(-2).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (name === '_ga' || name.indexOf('_ga_') === 0 || name === '_gid') {
        domains.forEach(function (d) {
          document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
        });
      }
    });
  }

  if (enabled) {
    var accepted = stored() === 'accepted';
    gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: accepted ? 'granted' : 'denied',
      functionality_storage: 'granted',
      security_storage: 'granted',
      wait_for_update: 500
    });
    gtag('set', 'ads_data_redaction', true);
    gtag('set', 'url_passthrough', false);
    if (accepted || MODE === 'advanced') load();
  }

  window.L2G_ANALYTICS = {
    enabled: enabled,
    grant: function () {
      if (!enabled) return;
      gtag('consent', 'update', { analytics_storage: 'granted' });
      load();
    },
    deny: function () {
      if (!enabled) return;
      gtag('consent', 'update', { analytics_storage: 'denied' });
      clearGaCookies();
    },
    // Sends a GA4 event. `done` (optional) runs once Google has the event,
    // or after 600 ms at most, so a redirect never waits on analytics.
    event: function (name, params, done) {
      var finished = false;
      function finish() { if (!finished) { finished = true; if (done) done(); } }
      if (!enabled || !loaded) { finish(); return; }
      var p = {};
      for (var k in (params || {})) p[k] = params[k];
      if (done) { p.event_callback = finish; p.event_timeout = 600; setTimeout(finish, 700); }
      gtag('event', name, p);
      if (!done) finish();
    }
  };
})();
