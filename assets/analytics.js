/* land2grid · PostHog web analytics behind the cookie banner
 *
 * What it records
 * - Pageviews, page leaves (time on page, scroll depth) and clicks on
 *   links and buttons (PostHog autocapture). Typed values in form fields
 *   are never sent: autocapture records that a field was used, not what
 *   was typed, and password fields are always skipped.
 * - A few named events for the actions that matter (see EVENTS below),
 *   sent from the forms and from the click listener at the bottom.
 *
 * Consent (same banner and same localStorage key as before:
 * 'l2g-cookie-consent' = 'accepted' | 'rejected')
 * - No choice yet, or Reject: PostHog runs in cookieless mode. No
 *   cookies, no localStorage, no session replay. PostHog counts visitors
 *   with a daily, privacy-preserving hash made on its servers, so the
 *   totals stay usable without tracking anyone across days.
 * - Accept: PostHog may use a first-party cookie, so returning visitors
 *   are recognised, signed-in partners are linked to their account id,
 *   and session replay (with every input masked) can run.
 * - Changing your mind later from the footer's "Cookie policy" button
 *   switches back to cookieless and deletes PostHog's cookie.
 * - Emails and one-time tokens are stripped from URLs before they leave
 *   the browser.
 * - Every event carries an approximate location (country, state, city)
 *   from our host's edge (netlify/edge-functions/l2g-geo.ts). The IP
 *   address itself is never sent to PostHog for cookieless visitors.
 *
 * The project token below is PostHog's public client key: it can only
 * send events, never read them, so it is safe in page source. Never put
 * a personal API key (phx_...) here.
 *
 * Used by main.js (banner buttons), auth.js (sign-in identity) and the
 * enquiry, sign-up, verify and login pages:
 *   L2G_ANALYTICS.grant() / .deny() / .event(name, props, done)
 *   L2G_ANALYTICS.identify(profile) / .reset()
 *
 * EVENTS
 *   lead_form_started    first time someone types in an enquiry form   { form_name }
 *   lead_form_submitted  enquiry saved     { form_name, company, state, capacity, need } (never name, email or phone)
 *   signup_submitted     partner account created, waiting on the code  { method }
 *   email_verified       6-digit code or email link accepted
 *   partner_logged_in    password login succeeded
 *   partner_logged_out   "Log out" in the workspace, account or admin
 *   cta_clicked          a .btn / .a-btn / [data-track] link or button { label, href, section }
 *   contact_clicked      a mailto:, tel: or WhatsApp link               { channel, section }
 */
(function () {
  'use strict';

  var TOKEN = 'phc_spkakg6bqQF5A9UdtjGFctLw49gTb8cFdAtPGNBFN5Bz'; // PostHog project 819041 (public)
  // On land2grid.com events go through our own domain (see netlify.toml),
  // which ad blockers leave alone. Elsewhere (deploy previews, localhost)
  // they go straight to PostHog.
  var FIRST_PARTY = /(^|\.)land2grid\.com$/.test(location.hostname);
  var API_HOST = FIRST_PARTY ? '/l2g-r' : 'https://us.i.posthog.com';
  var KEY = 'l2g-cookie-consent';
  // Team devices: every event from a browser marked as ours carries
  // team_member: true, and PostHog's "filter out internal and test users"
  // leaves it out of the dashboard. A browser is marked when an admin or
  // BD account signs in on it, or by opening any page once with
  // ?l2g_team=1 (?l2g_team=0 unmarks it). The mark is one localStorage
  // entry on our own team's browsers; visitors never get it.
  var TEAM_KEY = 'l2g-team-device';
  function isTeam() {
    try { return localStorage.getItem(TEAM_KEY) === '1'; } catch (e) { return false; }
  }
  function markTeam(on) {
    try { if (on) localStorage.setItem(TEAM_KEY, '1'); else localStorage.removeItem(TEAM_KEY); } catch (e) {}
  }
  (function () {
    var m = /[?&]l2g_team=([01])\b/.exec(location.search);
    if (m) markTeam(m[1] === '1');
  })();
  var STRIP = /^(l2g_team|email|token|token_hash|code|access_token|refresh_token|type|error_description)$/i;

  var enabled = /^phc_[A-Za-z0-9]{20,}$/.test(TOKEN);

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  // Remove emails and tokens from a URL string (query and #fragment).
  function cleanUrl(value) {
    if (typeof value !== 'string' || value.indexOf('://') === -1) return value;
    try {
      var u = new URL(value);
      var drop = [];
      u.searchParams.forEach(function (v, k) { if (STRIP.test(k)) drop.push(k); });
      drop.forEach(function (k) { u.searchParams.delete(k); });
      if (/(access_token|refresh_token|token_hash|error_description)=/.test(u.hash)) u.hash = '';
      return u.toString();
    } catch (e) {
      return value.split(/[?#]/)[0];
    }
  }

  var ENVIRONMENT = /(^|\.)localhost$|^127\./.test(location.hostname) ? 'local'
    : /netlify\.app$/.test(location.hostname) ? 'preview' : 'production';

  // Filled by fetchGeo() below; added to every event by scrub().
  var geo = null;
  function fetchGeo(done) {
    var finished = false;
    function finish() { if (!finished) { finished = true; done(); } }
    setTimeout(finish, 800); // never hold the first pageview longer than this
    if (ENVIRONMENT === 'local' || !window.fetch) { finish(); return; }
    fetch('/l2g-geo', { credentials: 'omit', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.country_code) {
          geo = {
            $geoip_country_code: d.country_code,
            $geoip_country_name: d.country_name,
            $geoip_subdivision_1_code: d.region_code,
            $geoip_subdivision_1_name: d.region_name,
            $geoip_city_name: d.city,
            $geoip_time_zone: d.timezone,
            geo_source: 'host_edge'
          };
        }
      })
      .catch(function () {})
      .then(finish);
  }

  function scrub(event) {
    if (!event || !event.properties) return event;
    var p = event.properties;
    p.environment = ENVIRONMENT;
    if (isTeam()) p.team_member = true;
    // Approximate location from our own host (see netlify/edge-functions/
    // l2g-geo.ts). PostHog fills these itself for visitors who accepted
    // cookies; for cookieless visitors this is the only location it gets.
    if (geo) {
      for (var g in geo) if (geo[g] && p[g] == null) p[g] = geo[g];
    }
    ['$current_url', '$referrer', '$initial_current_url', '$initial_referrer', '$prev_pageview_pathname', 'href']
      .forEach(function (k) { if (p[k]) p[k] = cleanUrl(p[k]); });
    ['$set', '$set_once'].forEach(function (bag) {
      var o = p[bag] || event[bag];
      if (!o) return;
      for (var k in o) if (typeof o[k] === 'string') o[k] = cleanUrl(o[k]);
    });
    return event;
  }

  if (enabled) {
    /* PostHog's standard loader snippet (loads the SDK from us-assets.i.posthog.com) */
    !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing get_explicit_consent_status is_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);

    var accepted = stored() === 'accepted';
    window.posthog.init(TOKEN, {
      api_host: API_HOST,
      ui_host: 'https://us.posthog.com',
      defaults: '2026-05-30',
      person_profiles: 'identified_only',
      // Consent: cookieless until Accept, cookieless again after Reject.
      cookieless_mode: 'on_reject',
      opt_out_capturing_by_default: true,
      autocapture: true,
      // The first pageview is sent by hand once the approximate location
      // is known (or after 800 ms), so it carries country and city too.
      capture_pageview: false,
      capture_pageleave: true,
      enable_heatmaps: true,
      disable_session_recording: !accepted,
      session_recording: { maskAllInputs: true },
      mask_personal_data_properties: true,
      custom_personal_data_properties: ['email', 'token', 'token_hash', 'code', 'access_token', 'refresh_token'],
      before_send: scrub,
      loaded: function (ph) {
        // Keep PostHog's own consent record in step with the banner's.
        var c = stored();
        var status = ph.get_explicit_consent_status ? ph.get_explicit_consent_status() : 'pending';
        if (c === 'accepted' && status !== 'granted') ph.opt_in_capturing({ captureEventName: false });
        else if (c === 'rejected' && status !== 'denied') ph.opt_out_capturing();
        else if (!c && status !== 'pending') ph.clear_opt_in_out_capturing();
        if (c === 'accepted') ph.startSessionRecording();
        fetchGeo(function () { ph.capture('$pageview'); });
      }
    });
  }

  function ph() { return enabled ? window.posthog : null; }
  function isLoaded() { return !!(window.posthog && window.posthog.__loaded); }

  function clearPhCookies() {
    var host = location.hostname;
    var parts = host.split('.');
    var domains = ['', host, '.' + host];
    if (parts.length > 1) domains.push('.' + parts.slice(-2).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (/^ph_/.test(name)) {
        domains.forEach(function (d) {
          document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
        });
      }
    });
    try {
      for (var i = localStorage.length - 1; i >= 0; i--) {
        var k = localStorage.key(i);
        if (k && /^ph_/.test(k) && !/_consent|__user_state/.test(k)) localStorage.removeItem(k);
      }
    } catch (e) {}
  }

  function sectionOf(el) {
    var s = el.closest('[data-track-section], section[id], header, footer, nav, main');
    if (!s) return 'page';
    return s.getAttribute('data-track-section') || s.id || s.tagName.toLowerCase();
  }

  var api = {
    enabled: enabled,
    grant: function () {
      var p = ph(); if (!p) return;
      p.opt_in_capturing();
      p.startSessionRecording();
    },
    deny: function () {
      var p = ph(); if (!p) return;
      p.stopSessionRecording();
      p.opt_out_capturing();
      clearPhCookies();
    },
    // Sends a named event. `done` (optional) runs right after the event is
    // handed to the browser (sendBeacon survives the page changing), or
    // after 600 ms at most if the SDK is still loading, so a redirect
    // never waits long on analytics.
    event: function (name, props, done) {
      var finished = false;
      function finish() { if (!finished) { finished = true; if (done) done(); } }
      var p = ph();
      if (!p) { finish(); return; }
      if (isLoaded()) {
        p.capture(name, props || {}, done ? { transport: 'sendBeacon' } : undefined);
        finish();
        return;
      }
      p.capture(name, props || {});
      if (!done) return;
      var waited = 0;
      var t = setInterval(function () {
        waited += 50;
        if (isLoaded() || waited >= 600) { clearInterval(t); setTimeout(finish, isLoaded() ? 50 : 0); }
      }, 50);
    },
    // Link events to a signed-in partner. Only takes effect after Accept:
    // in cookieless mode PostHog ignores identify(). No email is sent.
    identify: function (profile) {
      if (profile && profile.status === 'approved' && (profile.role === 'admin' || profile.role === 'bd')) markTeam(true);
      var p = ph(); if (!p || !profile || !profile.id) return;
      if (stored() !== 'accepted') return;
      p.identify(profile.id, {
        role: profile.role || null,
        account_status: profile.status || null,
        company_name: profile.company_name || null
      });
    },
    // On log out: forget the partner's identity, keep the cookie choice.
    reset: function () {
      var p = ph(); if (!p) return;
      p.reset();
      var c = stored();
      if (c === 'accepted') p.opt_in_capturing({ captureEventName: false });
      else if (c === 'rejected') p.opt_out_capturing();
    }
  };
  window.L2G_ANALYTICS = api;

  // CTA and contact-link clicks, site-wide. Autocapture records every
  // click too; these named events make the ones that matter easy to chart.
  if (enabled) {
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest && e.target.closest('a, button');
      if (!el) return;
      var href = el.getAttribute('href') || '';
      var label = (el.getAttribute('data-track') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (/^(mailto:|tel:)|wa\.me|whatsapp\.com/i.test(href)) {
        api.event('contact_clicked', {
          channel: /^mailto:/i.test(href) ? 'email' : /^tel:/i.test(href) ? 'phone' : 'whatsapp',
          section: sectionOf(el)
        });
        return;
      }
      if (el.hasAttribute('data-track') || el.matches('.btn, .a-btn, .btn-ghost')) {
        if (el.id === 'signout-btn') return;
        api.event('cta_clicked', { label: label, href: href ? cleanUrl(el.href || href) : null, section: sectionOf(el) });
      }
    }, true);

    // First keystroke in an enquiry form: the start of the lead funnel.
    document.addEventListener('input', function (e) {
      var form = e.target && e.target.form;
      if (!form || !form.hasAttribute('data-track-form') || form.__l2gStarted) return;
      form.__l2gStarted = true;
      api.event('lead_form_started', { form_name: form.getAttribute('data-track-form') });
    }, true);
  }
})();
