// The live price chart: one stepped line for each bidder, newest price at the
// right. It draws only what it is given; app.js decides whose prices those are.
const Chart = (() => {
  // Fixed order, checked for colour-blind readers against the panel colour.
  // A bidder keeps its colour for the whole auction. After six, lines go grey
  // and the ranking beside the chart tells them apart.
  const COLORS = ['#F0743E', '#3987E5', '#1BA673', '#9085E9', '#C98500', '#D55181'];
  const color = i => COLORS[i] || '#7B756B';
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const rs = p => '₹' + (p / 100).toFixed(2);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const time = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const exact = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' });
  const at = (pts, t) => { let p = null; for (const x of pts) { if (x[0] > t) break; p = x[1]; } return p; };

  function make(box, opt = {}) {
    box.innerHTML = '<svg role="img"></svg><div class="tip" hidden></div>';
    const svg = box.firstChild, tip = box.lastChild;
    let d = null, shown = {}, range = null, frame = 0, hover = null, seen = {};

    function draw() {
      const W = box.clientWidth, H = box.clientHeight;
      if (!d || !W || !H) return;
      const small = W < 520, R = opt.bare ? 10 : small ? 62 : 128, L = opt.bare ? 0 : 50, T = 14, B = opt.bare ? 6 : 28;
      const t0 = d.t0, t1 = Math.max(d.t1, t0 + 1000), [lo, hi] = range;
      const x = t => L + (Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0) * (W - L - R), y = p => T + (hi - p) / (hi - lo) * (H - T - B);
      let o = '';
      if (!opt.bare) {
        const gap = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(g => (hi - lo) / g <= 5) || 1000;
        for (let p = Math.ceil(lo / gap) * gap; p <= hi; p += gap) o += `<path class="grid1" d="M${L} ${y(p).toFixed(1)}H${W - R}"/><text class="ax" x="0" y="${(y(p) + 4).toFixed(1)}">${(p / 100).toFixed(2)}</text>`;
        const n = small ? 2 : 4;
        for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; o += `<text class="ax" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="${i ? i === n ? 'end' : 'middle' : 'start'}">${i === n ? 'Now' : t1 - t0 < 6e5 ? exact(t) : time(t)}</text>`; }
        if (d.cap <= hi) o += `<path class="cap1" d="M${L} ${y(d.cap).toFixed(1)}H${W - R}"/><text class="ax" x="${W - R + 10}" y="${(y(d.cap) + 4).toFixed(1)}">Limit</text>`;
      }
      const ends = [], order = [...d.series].sort((a, b) => (a.k === d.lead) - (b.k === d.lead));
      for (const s of order) {
        const pts = s.pts, first = at(pts, t0), now = shown[s.k];
        if (now == null) continue;
        let p = first, path = '', from = t0;
        for (const q of pts) {
          if (q[0] <= t0) continue;
          if (p == null) { path = `M${x(q[0]).toFixed(1)} ${y(q[1]).toFixed(1)}`; from = q[0]; }
          else { if (!path) path = `M${x(t0).toFixed(1)} ${y(p).toFixed(1)}`; path += `H${x(q[0]).toFixed(1)}V${y(q === pts[pts.length - 1] ? now : q[1]).toFixed(1)}`; }
          p = q[1];
        }
        if (!path) path = `M${x(from).toFixed(1)} ${y(now).toFixed(1)}`;
        path += `H${x(t1).toFixed(1)}`;
        const top = s.k === d.lead, X = x(t1), Y = y(now);
        if (top) o += `<path d="${path}V${H - B}H${x(from).toFixed(1)}Z" fill="${s.color}" opacity=".1"/>`;
        o += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="${top ? 2.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
        if (seen[s.k] && Date.now() - seen[s.k] < 1200) o += `<circle class="ping" cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="5" fill="${s.color}" style="animation-delay:-${Date.now() - seen[s.k]}ms"/>`;
        o += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="5" fill="${s.color}" stroke="#131110" stroke-width="2"/>`;
        ends.push({ X, Y, s, now });
      }
      if (!opt.bare && ends.length <= 6) {
        // Names at the line ends, nudged apart, each tied to its line.
        ends.sort((a, b) => a.Y - b.Y); let last = -1e9;
        for (const e of ends) { e.L = Math.max(e.Y, last + 19); last = e.L; }
        const over = last - (H - B); if (over > 0) for (let i = ends.length - 1, m = H - B; i >= 0; i--) { ends[i].L = Math.min(ends[i].L, m); m = ends[i].L - 19; }
        for (const e of ends) o += `<path d="M${(e.X + 7).toFixed(1)} ${e.Y.toFixed(1)}L${(e.X + 15).toFixed(1)} ${e.L.toFixed(1)}" stroke="${e.s.color}" stroke-width="1.5"/><text class="tag${e.s.k === d.lead ? ' top' : ''}" x="${(e.X + 19).toFixed(1)}" y="${(e.L + 4).toFixed(1)}">${small ? '' : `<tspan class="nm">${esc(e.s.short)}</tspan> `}${(e.now / 100).toFixed(2)}</text>`;
      }
      if (hover != null && !opt.bare) {
        const t = t0 + (Math.max(L, Math.min(W - R, hover)) - L) / (W - L - R) * (t1 - t0), X = x(t);
        o += `<path class="cross" d="M${X.toFixed(1)} ${T}V${H - B}"/>`;
        const list = d.series.map(s => [s, at(s.pts, t)]).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
        for (const [s, p] of list) o += `<circle cx="${X.toFixed(1)}" cy="${y(p).toFixed(1)}" r="4" fill="${s.color}" stroke="#131110" stroke-width="2"/>`;
        tip.hidden = !list.length;
        tip.innerHTML = `<small>${exact(t)}</small>${list.slice(0, 8).map(([s, p]) => `<div><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${rs(p)}</b></div>`).join('')}`;
        tip.style.left = Math.min(W - tip.offsetWidth - 4, X + 14 > W - tip.offsetWidth - 4 ? Math.max(0, X - tip.offsetWidth - 14) : X + 14) + 'px';
      } else tip.hidden = true;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = o;
      svg.setAttribute('aria-label', 'Prices over time. ' + d.series.map(s => `${s.name} ${rs(s.pts[s.pts.length - 1][1])}`).join(', '));
    }

    // d: { series: [{ k, name, short, color, pts: [[ms, paise], …] }], lead, cap, t0, t1 }
    function set(next) {
      const had = d; d = { ...next, series: next.series.filter(s => s.pts.length) };
      if (!d.series.length) return;
      const now = {}, all = [];
      for (const s of d.series) { now[s.k] = s.pts[s.pts.length - 1][1]; const f = at(s.pts, d.t0); if (f != null) all.push(f); for (const p of s.pts) if (p[0] >= d.t0) all.push(p[1]); }
      let lo = Math.min(...all), hi = Math.max(...all); const wide = Math.max(12, hi - lo);
      if (d.cap - hi < wide * .7) hi = d.cap;
      const goal = [lo - wide * .14, hi + wide * .1];
      const from = { ...shown }, was = range;
      for (const k in now) if (had && shown[k] != null && now[k] !== shown[k] && !(k in moving)) seen[k] = Date.now();
      cancelAnimationFrame(frame);
      const same = was && Object.keys(now).every(k => now[k] === from[k]) && Math.abs(goal[0] - was[0]) + Math.abs(goal[1] - was[1]) < .5;
      if (!had || !was || calm.matches || document.hidden || same) { shown = now; range = goal; moving = {}; return draw(); }
      const start = performance.now(); moving = { ...now };
      const go = n => {
        const e = 1 - (1 - Math.min(1, (n - start) / 520)) ** 3;
        for (const k in now) shown[k] = from[k] == null ? now[k] : from[k] + (now[k] - from[k]) * e;
        range = goal.map((g, i) => was[i] + (g - was[i]) * e); draw();
        if (e < 1) frame = requestAnimationFrame(go); else { shown = now; moving = {}; }
      };
      frame = requestAnimationFrame(go);
    }
    let moving = {};
    const point = e => { hover = e.clientX - box.getBoundingClientRect().left; draw(); };
    box.addEventListener('pointermove', point); box.addEventListener('pointerdown', point);
    box.addEventListener('pointerleave', () => { hover = null; draw(); });
    new ResizeObserver(draw).observe(box);
    return { set };
  }

  // Changes only what differs inside el, so bars and numbers can move instead
  // of being replaced.
  function morph(el, html) {
    const t = document.createElement('template'); t.innerHTML = html; kids(el, t.content);
  }
  function kids(a, b) {
    const x = [...a.childNodes], y = [...b.childNodes];
    y.forEach((n, i) => {
      const o = x[i];
      if (!o) return a.append(n);
      if (o.nodeName !== n.nodeName) return o.replaceWith(n);
      if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
      for (const at of [...o.attributes]) if (!n.hasAttribute(at.name)) o.removeAttribute(at.name);
      for (const at of n.attributes) if (o.getAttribute(at.name) !== at.value) o.setAttribute(at.name, at.value);
      kids(o, n);
    });
    x.slice(y.length).forEach(n => n.remove());
  }
  // A keyed list: rows slide to a new place, and a row whose price fell flashes.
  // rows: [{ k, html, cls, price }]
  function rank(box, tag, rows) {
    const was = {}, old = {};
    for (const r of box.children) { old[r.dataset.k] = r; was[r.dataset.k] = r.getBoundingClientRect().top; }
    const keep = new Set(rows.map(r => String(r.k)));
    for (const k in old) if (!keep.has(k)) old[k].remove();
    rows.forEach((r, i) => {
      let el = old[r.k];
      if (!el) { el = document.createElement(tag); el.dataset.k = r.k; }
      if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
      if (el.className !== (r.cls || '')) el.className = r.cls || '';
      if (tag === 'tr') { const t = document.createElement('template'); t.innerHTML = `<table><tbody><tr>${r.html}</tr></tbody></table>`; kids(el, t.content.querySelector('tr')); } else morph(el, r.html);
      const fell = el._p != null && r.price != null && r.price < el._p; el._p = r.price;
      if (calm.matches) return;
      const d = r.k in was ? was[r.k] - el.getBoundingClientRect().top : 0;
      if (d) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
      if (fell) for (const c of tag === 'tr' ? el.children : [el]) c.animate([{ backgroundColor: 'rgba(61,214,140,.34)' }, {}], { duration: 1300, easing: 'ease-out' });
    });
  }
  // A number whose digits roll to their new value.
  function roll(el, s) {
    if (!el || el.dataset.v === s) return;
    const fresh = el.dataset.v == null || el.dataset.v.length !== s.length; el.dataset.v = s;
    el.setAttribute('role', 'text'); el.setAttribute('aria-label', s);
    if (fresh) el.innerHTML = [...s].map(c => /\d/.test(c) ? `<span class="reel" aria-hidden="true"><span>${'0123456789'.split('').map(n => `<i>${n}</i>`).join('')}</span></span>` : `<span aria-hidden="true">${esc(c)}</span>`).join('');
    [...s].forEach((c, i) => { if (/\d/.test(c)) el.children[i].firstChild.style.transform = `translateY(${-c * 10}%)`; });
  }
  return { make, color, rank, roll };
})();
