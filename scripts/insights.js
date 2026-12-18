#!/usr/bin/env node
/**
 * Adds the article extras to every page in insights/:
 *  - a side box with reading time, a progress bar, "In this article" links and share links
 *  - ids on each h2 so the section links work
 *  - a "Related reading" block linking to three other articles
 * Safe to run again: it replaces what it added last time.
 * Run: node scripts/insights.js  (build.js runs it too)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'insights');
const SITE = 'https://land2grid.com/insights/';

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '\u2019').replace(/&nbsp;/g, ' ').replace(/&middot;/g, '\u00b7').replace(/&quot;/g, '"');
const strip = (h) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const slugify = (s) => strip(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.html'));
const articles = files.map((file) => {
  const html = fs.readFileSync(path.join(DIR, file), 'utf8');
  const h1 = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || file;
  const tag = (html.match(/<span class="eyebrow">([\s\S]*?)<\/span>/) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const iso = (html.match(/"datePublished":\s*"([0-9-]+)"/) || [])[1];
  const meta = (html.match(/<div class="article-meta"><span>([A-Za-z]+) (\d{4})<\/span>/) || []);
  const sortKey = iso || (meta[2] ? `${meta[2]}-${String(MONTHS[meta[1].toLowerCase()] || 1).padStart(2, '0')}-01` : '0000');
  const body = (html.match(/<div class="article-body">([\s\S]*?)<!--aside:start-->/) || html.match(/<div class="article-body">([\s\S]*?)<\/div>\s*<\/div>\s*<\/section>/) || [])[1] || '';
  const words = strip(body).split(' ').length;
  return { file, html, h1, title: strip(h1), tag, desc, sortKey, mins: Math.max(2, Math.ceil(words / 200)) };
});
articles.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1));

const ICON = {
  linkedin: '<path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.05c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.78 2.65 4.78 6.1V21h-4v-5.1c0-1.22-.02-2.79-1.7-2.79-1.7 0-1.96 1.33-1.96 2.7V21h-4z"/>',
  whatsapp: '<path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.95L2 22l5.2-1.5A9.9 9.9 0 1 0 12.04 2Zm5.8 14.1c-.25.7-1.43 1.33-2 1.41-.5.08-1.15.11-1.86-.12a17 17 0 0 1-1.68-.62c-2.96-1.28-4.9-4.27-5.04-4.47-.15-.2-1.2-1.6-1.2-3.05s.76-2.17 1.03-2.46c.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.25.59.84 2.04.91 2.19.08.15.13.32.03.52-.1.2-.15.32-.3.5l-.44.52c-.15.15-.3.31-.13.6.17.3.77 1.27 1.65 2.05 1.13 1.01 2.08 1.32 2.38 1.47.3.15.47.13.64-.07.18-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.72.81 2.02.96.3.15.5.22.57.35.07.12.07.72-.17 1.4Z"/>',
  x: '<path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77zm-1.08 16.2h1.7L7.4 4.72H5.58z"/>',
  facebook: '<path d="M13.5 21v-7.6h2.55l.38-2.96H13.5V8.55c0-.86.24-1.44 1.47-1.44h1.57V4.46A21 21 0 0 0 14.25 4.3c-2.27 0-3.82 1.38-3.82 3.93v2.2H7.86v2.96h2.57V21z"/>',
  link: '<path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.4-3.4a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0Z"/><path d="M8.5 17.6a3.6 3.6 0 0 1-2.55-6.15l2.12-2.12a1 1 0 0 1 1.42 1.42l-2.13 2.12a1.6 1.6 0 0 0 2.27 2.27l2.12-2.13a1 1 0 0 1 1.42 1.42L11.05 16.6a3.6 3.6 0 0 1-2.55 1Zm6.8-3.2a1 1 0 0 1-.71-1.7l2.13-2.12a1.6 1.6 0 0 0-2.27-2.27l-2.12 2.13a1 1 0 1 1-1.42-1.42l2.12-2.12a3.6 3.6 0 0 1 5.1 5.1l-2.12 2.12a1 1 0 0 1-.71.28Z"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;

for (const a of articles) {
  let html = a.html;
  const url = SITE + a.file;
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(a.title);

  // clear anything added on a previous run
  html = html.replace(/\s*<!--aside:start-->[\s\S]*?<!--aside:end-->/, '');
  html = html.replace(/\s*<!--related:start-->[\s\S]*?<!--related:end-->/, '');
  html = html.replace('<div class="wrap article-layout">', '<div class="wrap">');
  html = html.replace(/<link rel="stylesheet" href="\.\.\/assets\/article\.css[^>]*>\n?/, '');
  html = html.replace(/<script src="\.\.\/assets\/article\.js[^>]*><\/script>\n?/, '');

  // ids on h2s inside the article body, and the section list
  const toc = [];
  html = html.replace(/(<div class="article-body">)([\s\S]*?)(<\/div>\s*<\/div>\s*<\/section>)/, (m, open, body, close) => {
    const seen = new Set();
    body = body.replace(/<h2(?: id="[^"]*")?>([\s\S]*?)<\/h2>/g, (mm, inner) => {
      let id = slugify(inner) || 'section';
      while (seen.has(id)) id += '-2';
      seen.add(id);
      toc.push({ id, text: strip(inner) });
      return `<h2 id="${id}">${inner}</h2>`;
    });
    return open + body + close;
  });

  // reading time shown in the byline matches the box
  html = html.replace(/(<div class="article-meta">[\s\S]*?<span>)\d+ min read(<\/span>)/, `$1${a.mins} min read$2`);

  const aside = `
<!--aside:start-->
<aside class="article-aside" aria-label="About this article">
<div class="aside-box">
<p class="aside-time">${a.mins} min read</p>
<div class="aside-progress" aria-hidden="true"><span></span></div>
${toc.length ? `<p class="aside-label">In this article</p>\n<ol class="aside-toc">\n${toc.map((s) => `<li><a href="#${s.id}">${esc(s.text)}</a></li>`).join('\n')}\n</ol>` : ''}
</div>
<div class="aside-share">
<p class="aside-label">Share</p>
<div class="share-row">
<a href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener" aria-label="Share on LinkedIn">${svg('linkedin')}</a>
<a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener" aria-label="Share on WhatsApp">${svg('whatsapp')}</a>
<a href="https://twitter.com/intent/tweet?url=${u}&amp;text=${t}" target="_blank" rel="noopener" aria-label="Share on X">${svg('x')}</a>
<a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Share on Facebook">${svg('facebook')}</a>
<button type="button" class="share-copy" data-url="${url}" aria-label="Copy link">${svg('link')}<span class="share-copied" role="status"></span></button>
</div>
</div>
</aside>
<!--aside:end-->`;
  html = html.replace(/(<section>\s*)<div class="wrap">(\s*<div class="article-body">[\s\S]*?<\/div>)(\s*<\/div>\s*<\/section>)/, `$1<div class="wrap article-layout">$2${aside}$3`);

  // related reading: same topic first, then newest
  const others = articles.filter((o) => o.file !== a.file);
  const related = [...others.filter((o) => o.tag === a.tag), ...others.filter((o) => o.tag !== a.tag)].slice(0, 3);
  const block = `
<!--related:start-->
<section class="related-reading">
<div class="wrap">
<h2>Related reading</h2>
<div class="insight-grid">
${related.map((o) => `<a class="insight-card" href="${o.file}">
<span class="case-tag">${o.tag}</span>
<h3>${esc(o.title)}</h3>
<p>${esc(o.desc)}</p>
<span class="insight-meta">${o.mins} min read</span>
</a>`).join('\n')}
</div>
</div>
</section>
<!--related:end-->`;
  html = html.replace(/(\n<section class="flush">\s*<div class="wrap">\s*<div class="contact">)/, `${block}$1`);

  html = html.replace(/(<link rel="stylesheet" href="\.\.\/assets\/brand\.css[^>]*>)/, `$1\n<link rel="stylesheet" href="../assets/article.css?v=2">`);
  html = html.replace(/(<script src="\.\.\/assets\/main\.js[^>]*><\/script>)/, `$1\n<script src="../assets/article.js?v=1" defer></script>`);

  fs.writeFileSync(path.join(DIR, a.file), html);

  // keep the listing card's reading time in step
  const listPath = path.join(ROOT, 'insights.html');
  let list = fs.readFileSync(listPath, 'utf8');
  const re = new RegExp(`(href="insights/${a.file.replace('.', '\\.')}"[\\s\\S]*?<span class="insight-meta">[^<]*?&middot; )\\d+ min read`);
  list = list.replace(re, `$1${a.mins} min read`);
  fs.writeFileSync(listPath, list);
}
console.log(`Article extras added to ${articles.length} page(s) in insights/.`);
