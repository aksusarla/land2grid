#!/usr/bin/env node
/**
 * Writes the industry pages in industries/ from scripts/industries-data.js.
 * The output is plain static HTML. scripts/build.js runs this first, then
 * stamps the shared header and footer into the pages.
 * Run: node scripts/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { CHECKED, SOURCES, CURVES, RULES, INDUSTRIES } = require('./industries-data.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'industries');
const SITE = 'https://land2grid.com/';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const curl = (s) => esc(s).replace(/'/g, '&#8217;');
const plain = (s) => String(s).replace(/\s*\[[a-z_]+\]/g, '').replace(/'/g, '\u2019');

const sumRange = (c, a, b) => c.slice(a, b).reduce((x, y) => x + y, 0);
const dayShare = (c) => Math.round((sumRange(c, 9, 17) / sumRange(c, 0, 24)) * 100);

function page(ind) {
  // ---- citations: numbered in the order they first appear ----
  const order = [];
  const num = (key) => {
    if (!SOURCES[key]) throw new Error(`${ind.slug}: unknown source ${key}`);
    if (!order.includes(key)) order.push(key);
    return order.indexOf(key) + 1;
  };
  const cite = (key) => { const n = num(key); return `<sup class="cite"><a href="#source-${n}" aria-label="Source ${n}">${n}</a></sup>`; };
  const t = (s) => curl(s).replace(/\s*\[([a-z_]+)\]/g, (m, k) => cite(k));
  const cites = (src) => [].concat(src).map(cite).join('');

  // ---- charts ----
  const fig = (c, inner, table) => `<figure class="ind-fig">
<figcaption>${curl(c.title)}${c.unit && c.unit !== '%' ? ` <span>${curl(c.unit)}</span>` : ''}</figcaption>
${inner}
${table || ''}<p class="ind-note">${curl(c.note)} Source${[].concat(c.src).length > 1 ? 's' : ''}:${[].concat(c.src).map((k) => ` <a href="#source-${num(k)}">${num(k)}</a>`).join(',')}.</p>
</figure>`;

  const chart = {
    bars(c) {
      const rows = c.rows.map(([label, v]) => {
        const val = typeof v === 'string' ? dayShare(CURVES[v.slice(1)]) : v;
        const shown = (c.dec ? val.toFixed(c.dec) : val) + (c.unit === '%' ? '%' : '');
        return `<li><span class="ind-lab">${curl(label)}</span><span class="ind-track"><span class="ind-bar" style="width:${((val / c.max) * 100).toFixed(1)}%"></span></span><span class="ind-val">${shown}</span></li>`;
      });
      return fig(c, `<ul class="ind-bars">\n${rows.join('\n')}\n</ul>`);
    },
    ranges(c) {
      const min = c.min || 0;
      const pc = (v) => (((v - min) / (c.max - min)) * 100).toFixed(1);
      const rows = c.rows.map(([label, lo, hi]) => (lo === hi
        ? `<li><span class="ind-lab">${curl(label)}</span><span class="ind-track"><span class="ind-dot" style="left:${pc(lo)}%"></span></span><span class="ind-val">${lo}</span></li>`
        : `<li><span class="ind-lab">${curl(label)}</span><span class="ind-track"><span class="ind-span" style="left:${pc(lo)}%;width:${(pc(hi) - pc(lo)).toFixed(1)}%"></span></span><span class="ind-val">${lo} to ${hi}</span></li>`));
      return fig(c, `<ul class="ind-bars ind-ranges">\n${rows.join('\n')}\n</ul>\n<p class="ind-scale" aria-hidden="true"><span>${min}</span><span>${c.max}</span></p>`);
    },
    curve(c) {
      const W = 640; const H = 300; const L = 44; const R = 12; const T = 26; const B = 34;
      const x = (h) => L + ((W - L - R) * h) / 23;
      const y = (v) => T + (H - T - B) * (1 - v);
      const hour = (h) => (h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 pm' : `${h - 12} pm`);
      const lines = c.series.map(([, k], i) => `<path class="ind-line s${i}" d="${CURVES[k].map((v, h) => `${h ? 'L' : 'M'}${x(h).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/>`).join('');
      const grid = [0, 0.5, 1].map((v) => `<line class="ind-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ind-ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`).join('');
      const ticks = [0, 6, 12, 18, 23].map((h) => `<text class="ind-ax" x="${x(h)}" y="${H - 10}" text-anchor="${h === 0 ? 'start' : h === 23 ? 'end' : 'middle'}">${hour(h)}</text>`).join('');
      const legend = c.series.length > 1 ? `<ul class="ind-legend">${c.series.map(([n], i) => `<li><i class="s${i}"></i>${curl(n)}</li>`).join('')}</ul>` : '';
      const data = esc(JSON.stringify(c.series.map(([n, k]) => [n, CURVES[k]])));
      const sum = c.series.map(([n, k]) => `${n}: ${dayShare(CURVES[k])}% of units from 9 am to 5 pm, lowest hour ${Math.round(Math.min(...CURVES[k]) * 100)}% of peak`).join('. ');
      const table = `<details class="ind-data"><summary>See the hourly figures</summary><div class="ind-scroll" tabindex="0" role="region" aria-label="Hourly figures"><table><thead><tr><th scope="col">Hour from</th>${c.series.map(([n]) => `<th scope="col">${curl(n)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: 24 }, (_, h) => `<tr><th scope="row">${hour(h)}</th>${c.series.map(([, k]) => `<td>${Math.round(CURVES[k][h] * 100)}%</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>\n`;
      return fig(c, `${legend}<div class="ind-plot" data-curve="${data}" data-geo="${W},${L},${R}">
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${curl(c.title)}. ${curl(sum)}."><rect class="ind-sun" x="${x(9)}" y="${T}" width="${x(17) - x(9)}" height="${H - T - B}"/><text class="ind-ax" x="${x(13)}" y="${T - 9}" text-anchor="middle">9 am to 5 pm</text>${grid}${ticks}${lines}<line class="ind-cross" y1="${T}" y2="${H - B}" x1="0" x2="0"/></svg>
<div class="ind-tip" hidden></div>
</div>`, table);
    },
  };

  const section = (s, i) => `<section${i % 2 ? ' class="band-stone"' : ''}>
<div class="wrap ind-split">
<div>
<span class="eyebrow">${curl(s.eye)}</span>
<h2>${curl(s.h)}</h2>
${s.body.map((p) => `<p>${t(p)}</p>`).join('\n')}
</div>
${chart[s.chart.type](s.chart)}
</div>
</section>`;

  // ---- calculator ----
  const field = (id, label, ph, hint) => `<div><label for="${id}">${label}</label><input id="${id}" type="text" inputmode="decimal" autocomplete="off" placeholder="${ph}">${hint ? `<p class="form-hint">${hint}</p>` : ''}</div>`;
  const calc = () => {
    const c = ind.calc;
    const rate = field('c-rate', 'What you pay a unit (Rs, optional)', 'e.g. 8.50', 'Total bill divided by units');
    let h; let intro; let fields; let conf = { kind: c.kind }; let src = [];
    if (c.kind === 'lf') {
      h = 'How steady is your load?';
      intro = 'Load factor is how much of your peak you use on average. It is the quickest way to tell which kind of plant you are.';
      fields = field('c-units', 'Units used in a month (kWh)', 'e.g. 5,00,000') + field('c-kva', 'Highest demand recorded (kVA)', 'e.g. 1,800', 'On your bill as MDI or recorded demand') + field('c-pf', 'Power factor', 'e.g. 0.98', 'Leave blank to use 0.98');
      conf.marks = [['Day shift', 27], ['Two shifts', 39], ['Round the clock', 53]];
      src = ['vea'];
    } else if (c.kind === 'pue') {
      h = 'What your PUE costs in units';
      intro = 'Enter your average IT load and see how many units a year sit between your PUE and a lower one.';
      fields = field('c-it', 'Average IT load (kW)', 'e.g. 5,000', 'What the servers draw, not the installed size') + field('c-pue', 'Your PUE', 'e.g. 1.6') + field('c-pue2', 'PUE to compare with', 'e.g. 1.4') + rate;
    } else if (c.kind === 'tonne') {
      h = c.unit === 'kg' ? 'How many units a kg do you use?' : 'How many units a tonne do you use?';
      intro = `Two numbers from last month are enough. We compare your electricity for each ${c.unit === 'kg' ? 'kg' : 'tonne'} of ${c.what} with published figures.`;
      fields = (c.pick ? `<div><label for="c-pick">${c.pick}</label><select id="c-pick">${Object.keys(c.marks).map((k) => `<option>${k}</option>`).join('')}</select></div>` : '')
        + field('c-units', 'Units used in a month (kWh)', c.ph[0], 'Include captive and solar units') + field('c-out', `${c.what[0].toUpperCase() + c.what.slice(1)} in the same month (${c.unit})`, c.ph[1]) + rate;
      conf.marks = c.marks; conf.unit = c.unit === 'kg' ? 'kg' : 'tonne'; src = c.src;
    } else {
      h = 'How do you compare for your climate?';
      intro = 'Enter an average month and your built-up area. We compare your electricity a square metre a year with the government benchmark.';
      fields = `<div><label for="c-climate">Climate</label><select id="c-climate">${Object.keys(c.marks).map((k) => `<option>${k}</option>`).join('')}</select><p class="form-hint">Chennai and Mumbai are warm and humid, Delhi is composite, Ahmedabad is hot and dry, Bengaluru is moderate.</p></div>`
        + field('c-units', 'Units used in an average month (kWh)', c.ph[0], 'Include diesel units') + field('c-area', 'Built-up area (sq ft)', c.ph[1]) + rate;
      conf.marks = c.marks; src = c.src;
    }
    return `<section class="band-stone" id="check">
<div class="wrap">
<span class="eyebrow">Check your own</span>
<h2>${h}</h2>
<p class="biz-lede">${intro}</p>
<div class="ind-calc" data-calc="${esc(JSON.stringify(conf))}">
<form novalidate>
<div class="ind-fields">${fields}</div>
<button class="btn" type="submit" data-track="industry_check_${ind.slug}">Compare</button>
</form>
<div class="ind-out" aria-live="polite"><p class="ind-empty">Your result will show here. Nothing you type leaves this page.</p></div>
</div>
<p class="ind-note">${c.note ? `${curl(c.note)} ` : ''}${src.length ? `Compared with source${src.length > 1 ? 's' : ''} ${src.map((k) => `<a href="#source-${num(k)}">${num(k)}</a>`).join(', ')}. ` : ''}A gap to a benchmark is a question to look into, not a promise of savings.</p>
</div>
</section>`;
  };

  const rules = ind.rules.map((r) => (typeof r === 'string' ? RULES[r] : r));

  // Build in page order so the source numbers run in reading order.
  const facts = ind.facts.map(([a, b]) => `<li><strong>${curl(a)}</strong><span>${t(b)}</span></li>`).join('\n');
  const sections = ind.sections.map(section).join('\n\n');
  const calcHtml = calc();
  const fit = ind.fit.map(([m, w, c]) => `<tr><th scope="row">${curl(m)}</th><td data-label="Fits">${curl(w)}</td><td data-label="Watch for">${curl(c)}</td></tr>`).join('\n');
  const rulesHtml = rules.map((r) => `<li><span class="ind-when">${curl(r.d)}</span><h3>${curl(r.h)}</h3><p>${t(r.p)}</p></li>`).join('\n');
  const peers = ind.peers.map(([n, p]) => `<li><strong>${curl(n)}</strong><span>${t(p)}</span></li>`).join('\n');
  const sources = order.map((k, i) => `<li id="source-${i + 1}"><a href="${esc(SOURCES[k].u)}" target="_blank" rel="noopener noreferrer">${curl(SOURCES[k].t)}</a></li>`).join('\n');

  const url = `${SITE}industries/${ind.slug}.html`;
  const enquiry = `../for-businesses.html?industry=${encodeURIComponent(ind.form)}#enquiry`;
  const imgAt = (w, h) => esc(`${ind.img}&w=${w}&h=${h}${ind.img.includes('unsplash') ? '&q=70' : ''}`);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'For businesses', item: `${SITE}for-businesses.html` },
      { '@type': 'ListItem', position: 2, name: ind.name, item: url }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: ind.faq.map(([q, a]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(a) } })) },
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- Written by scripts/industries.js from scripts/industries-data.js. Edit those, then run: node scripts/build.js -->
<title>${curl(ind.title)} | land2grid</title>
<meta name="description" content="${curl(ind.desc)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${curl(ind.title)} | land2grid">
<meta property="og:description" content="${curl(ind.desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://land2grid.com/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="land2grid">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="../assets/favicon-16.png" sizes="16x16" type="image/png">
<link rel="apple-touch-icon" href="../assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600&amp;family=Source+Sans+3:wght@400;600;700&amp;display=swap" rel="stylesheet">
<link rel="stylesheet" href="../assets/style.css?v=118">
<link rel="stylesheet" href="../assets/tokens.css?v=1.1">
<link rel="stylesheet" href="../assets/recolour.css?v=1.1">
<link rel="stylesheet" href="../assets/offerings.css?v=5">
<link rel="stylesheet" href="../assets/brand.css?v=15">
<link rel="stylesheet" href="../assets/for-businesses.css?v=6">
<link rel="stylesheet" href="../assets/industries.css?v=1">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>

<header class="site"></header>

<main>
<div class="service-hero offer-hero">
<img class="hero-vid is-still" src="${imgAt(1600, 900)}" alt="" width="1600" height="900">
<div class="service-hero-overlay"></div>
<div class="wrap">
<p class="crumbs"><a href="../for-businesses.html">For businesses</a> <span aria-hidden="true">/</span> Industries</p>
<div class="page-head">
<span class="eyebrow offer-eyebrow">${curl(ind.name)}</span>
<h1>${curl(ind.h1)}</h1>
<p>${curl(ind.lead)}</p>
<div class="offer-for"><span class="offer-for-label">Built for</span>${ind.for.map((f) => `<span>${curl(f)}</span>`).join('')}</div>
<div class="offer-cta"><a class="btn" href="${enquiry}">Share your power bill</a><a class="btn-ghost" href="#check">Check your numbers</a></div>
</div>
</div>
</div>

<section class="offer-facts-band">
<div class="wrap">
<ul class="offer-facts">
${facts}
</ul>
</div>
</section>

${sections}

${calcHtml.replace('<section class="band-stone" id="check">', '<section id="check">')}

<section class="band-stone" id="what-fits">
<div class="wrap">
<span class="eyebrow">What fits</span>
<h2>The options, and what to watch for</h2>
<table class="ind-fit">
<thead><tr><th scope="col">Option</th><th scope="col">Fits</th><th scope="col">Watch for</th></tr></thead>
<tbody>
${fit}
</tbody>
</table>
</div>
</section>

<section id="rules">
<div class="wrap">
<span class="eyebrow">Rules that affect you</span>
<h2>What the law asks, and when</h2>
<ul class="ind-rules">
${rulesHtml}
</ul>
<p class="ind-note">Rules checked on ${CHECKED}. This is general information, not legal advice. <a href="../services/regulatory-advocacy.html">How we help with state rules</a></p>
</div>
</section>

<section class="band-dark" id="who-has-moved">
<div class="wrap ind-split">
<div>
<span class="eyebrow">Who has moved</span>
<h2>Already happening in your industry</h2>
<p>These are public announcements by the companies or press reports about them. They are not land2grid projects.</p>
</div>
<ul class="biz-why-points">
${peers}
</ul>
</div>
</section>

<section id="your-bill">
<div class="wrap ind-split">
<div>
<span class="eyebrow">Where we start</span>
<h2>What we read on your bill</h2>
<p>Twelve months of bills tell us most of this. Meter data by the quarter hour, if you have it, tells us the rest.</p>
<div class="offer-cta"><a class="btn" href="${enquiry}">Share your power bill</a></div>
</div>
<ol class="ind-list">
${ind.bill.map((b) => `<li>${curl(b)}</li>`).join('\n')}
</ol>
</div>
</section>

<section class="band-stone" id="faq">
<div class="wrap">
<span class="eyebrow">Questions</span>
<h2>Common questions</h2>
<div class="offer-faq">
${ind.faq.map(([q, a]) => `<details><summary>${curl(q)}</summary><p>${curl(a)}</p></details>`).join('\n')}
</div>
</div>
</section>

<section id="sources">
<div class="wrap">
<span class="eyebrow">Sources</span>
<h2>Where these numbers come from</h2>
<ol class="ind-sources">
${sources}
</ol>
<p class="ind-note">Some public figures are several years old because we found nothing newer in public. We give the year each time. Found a better one? <a href="../contact.html">Tell us</a>.</p>
</div>
</section>

<section class="band-stone" id="other-industries">
<div class="wrap">
<span class="eyebrow">Other industries</span>
<h2>Not quite your business?</h2>
<ul class="ind-others">
${INDUSTRIES.filter((o) => o !== ind).map((o) => `<li><a href="${o.slug}.html">${curl(o.name)}</a></li>`).join('\n')}
</ul>
</div>
</section>

<section class="flush">
<div class="wrap">
<div class="contact">
<h2>Ready to look at your power bill?</h2>
<p>Send a recent bill and your state. We come back with a free first read.</p>
<a class="btn" href="${enquiry}">Share your power bill</a>
</div>
</div>
</section>
</main>

<footer class="site band-navy"></footer>

<script src="../assets/analytics.js?v=6"></script>
<script src="../assets/main.js?v=26"></script>
<script src="../assets/offerings.js?v=3"></script>
<script src="../assets/industries.js?v=1"></script>
</body>
</html>
`;
}

fs.mkdirSync(OUT, { recursive: true });
for (const ind of INDUSTRIES) fs.writeFileSync(path.join(OUT, `${ind.slug}.html`), page(ind));
console.log(`Wrote ${INDUSTRIES.length} industry page(s).`);
