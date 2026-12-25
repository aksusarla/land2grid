// Approximate visitor location for analytics, from Netlify's own edge
// geolocation (worked out from the request's IP address by Netlify,
// which already hosts the site). Returns country, state/region and city
// only. The IP address itself is never returned, logged or stored.
//
// assets/analytics.js calls this once per page so that visitors who
// haven't accepted cookies (PostHog's cookieless mode drops the IP
// before its own location lookup) still show up by country and city.
import type { Config, Context } from "@netlify/edge-functions";

export default (_request: Request, context: Context) => {
  const g = context.geo || {};
  const body = {
    country_code: g.country?.code || null,
    country_name: g.country?.name || null,
    region_code: g.subdivision?.code || null,
    region_name: g.subdivision?.name || null,
    city: g.city || null,
    timezone: g.timezone || null,
  };
  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      // Per-visitor answer: never cache it in a shared cache.
      "cache-control": "private, no-store",
    },
  });
};

export const config: Config = { path: "/l2g-geo" };
