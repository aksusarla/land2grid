// The live price chart: one stepped line for each bidder, newest price at the
// right. It draws only what it is given; app.js decides whose prices those are.
const Chart = (() => {
  // Fixed order (--s0 to --s5 in style.css), checked for colour-blind readers
  // on both themes. A bidder keeps its colour for the whole auction. After
  // six, lines go grey and the ranking beside the chart tells them apart.
  const color = i => `var(--s${Math.min(i, 6)})`;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const rs = p => '₹' + (p / 100).toFixed(2);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const time = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const exact = t => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' });
  const day = t => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const at = (pts, t) => { let p = null; for (const x of pts) { if (x[0] > t) break; p = x[1]; } return p; };

  function make(box) {
    box.innerHTML = '<svg role="img"></svg><div class="tip" hidden></div>';
    const svg = box.firstChild, tip = box.lastChild;
    let d = null, shown = {}, range = null, frame = 0, hover = null, seen = {};

    function draw() {
      const W = box.clientWidth, H = box.clientHeight;
      if (!d || !W || !H) return;
      const L = 0, R = 62, T = 12, B = 26, t0 = d.t0, t1 = Math.max(d.t1, t0 + 1000), [lo, hi] = range;
      const x = t => L + (Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0) * (W - L - R - 14), y = p => T + (hi - p) / (hi - lo) * (H - T - B), edge = W - R;
      const when = t => t1 - t0 < 6e5 ? exact(t) : t1 - t0 > 864e5 ? day(t) : time(t);
      let o = '';
      const gap = [1, 2, 5, 10, 20, 50, 100, 200, 500].find(g => (hi - lo) / g <= 9) || 1000;
      for (let p = Math.ceil(lo / gap) * gap; p <= hi; p += gap) o += `<path class="g1" d="M0 ${y(p).toFixed(1)}H${edge}"/>`;
      const n = Math.max(2, Math.floor((W - R) / 130));
      for (let i = 1; i < n; i++) { const t = t0 + (t1 - t0) * i / n, X = x(t).toFixed(1); o += `<path class="g1" d="M${X} 0V${H - B}"/><text class="ax" x="${X}" y="${H - 8}" text-anchor="middle">${when(t)}</text>`; }
      o += `<path class="g1" style="opacity:1" d="M${edge} 0V${H - B}M0 ${H - B}H${W}"/>`;
      if (d.cap <= hi) o += `<path class="cap1" d="M0 ${y(d.cap).toFixed(1)}H${edge}"/><text class="ax" x="10" y="${(y(d.cap) + 15).toFixed(1)}">Limit ${(d.cap / 100).toFixed(2)}</text>`;
      const ends = [], order = [...d.series].sort((a, b) => (a.k === d.lead) - (b.k === d.lead));
      for (const s of order) {
        const pts = s.pts, now = shown[s.k];
        if (now == null) continue;
        let p = at(pts, t0), path = '', from = t0;
        for (const q of pts) {
          if (q[0] <= t0) continue;
          if (p == null) { path = `M${x(q[0]).toFixed(1)} ${y(q[1]).toFixed(1)}`; from = q[0]; }
          else { if (!path) path = `M${x(t0).toFixed(1)} ${y(p).toFixed(1)}`; path += `H${x(q[0]).toFixed(1)}V${y(q === pts[pts.length - 1] ? now : q[1]).toFixed(1)}`; }
          p = q[1];
        }
        if (!path) path = `M${x(from).toFixed(1)} ${y(now).toFixed(1)}`;
        path += `H${x(t1).toFixed(1)}`;
        const top = s.k === d.lead, X = x(t1), Y = y(now);
        if (top) o += `<path class="last1" style="stroke:${s.color}" d="M${X.toFixed(1)} ${Y.toFixed(1)}H${edge}"/>`;
        o += `<path d="${path}" fill="none" style="stroke:${s.color}" stroke-width="${top ? 2.5 : 1.75}" stroke-linejoin="round"/>`;
        if (seen[s.k] && Date.now() - seen[s.k] < 900) o += `<circle class="ping" cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="4" style="fill:${s.color};animation-delay:-${Date.now() - seen[s.k]}ms"/>`;
        o += `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="4" style="fill:${s.color};stroke:var(--pane)" stroke-width="2"/>`;
        ends.push({ X, Y, s, now });
      }
      if (ends.length <= 8) {
        // Price tags on the axis, nudged apart so none hides another.
        ends.sort((a, b) => a.Y - b.Y); let last = -1e9;
        for (const e of ends) { e.L = Math.max(e.Y, last + 20); last = e.L; }
        for (let i = ends.length - 1, m = H - B - 10; i >= 0; i--) { ends[i].L = Math.min(ends[i].L, m); m = ends[i].L - 20; }
        for (const e of ends) o += `<path d="M${(e.X + 4).toFixed(1)} ${e.Y.toFixed(1)}L${edge} ${e.L.toFixed(1)}" style="stroke:${e.s.color}"/><path d="M${edge} ${e.L.toFixed(1)}l5 -9.5h${R - 7}v19h-${R - 7}z" style="fill:${e.s.dark || e.s.color}"/><text class="tagt" x="${edge + 11}" y="${(e.L + 4).toFixed(1)}">${(e.now / 100).toFixed(2)}</text>`;
      }
      for (let p = Math.ceil(lo / gap) * gap; p <= hi; p += gap) if (!ends.some(e => Math.abs(e.L - y(p)) < 16)) o += `<text class="ax" x="${edge + 11}" y="${(y(p) + 4).toFixed(1)}">${(p / 100).toFixed(2)}</text>`;
      if (hover && hover[0] < edge) {
        const t = t0 + Math.max(0, Math.min(1, hover[0] / (W - R - 14))) * (t1 - t0), X = x(t), Y = Math.max(T, Math.min(H - B, hover[1])), p = hi - (Y - T) / (H - T - B) * (hi - lo);
        o += `<path class="cross" d="M${X.toFixed(1)} 0V${H - B}M0 ${Y.toFixed(1)}H${edge}"/><rect class="xb" x="${edge}" y="${Y - 10}" width="${R}" height="20"/><text class="xt" x="${edge + 11}" y="${Y + 4}">${(p / 100).toFixed(2)}</text><rect class="xb" x="${Math.max(0, X - 40)}" y="${H - B}" width="80" height="20"/><text class="xt" x="${Math.max(40, X)}" y="${H - B + 14}" text-anchor="middle">${exact(t)}</text>`;
        const list = d.series.map(s => [s, at(s.pts, t)]).filter(e => e[1] != null).sort((a, b) => a[1] - b[1]);
        for (const [s, q] of list) o += `<circle cx="${X.toFixed(1)}" cy="${y(q).toFixed(1)}" r="4" style="fill:${s.color};stroke:var(--pane)" stroke-width="2"/>`;
        tip.hidden = !list.length;
        tip.innerHTML = list.slice(0, 8).map(([s, q]) => `<div><i class="chip" style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${rs(q)}</b></div>`).join('');
        tip.style.left = (X + 14 + tip.offsetWidth > edge ? Math.max(4, X - tip.offsetWidth - 14) : X + 14) + 'px';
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
    const point = e => { const r = box.getBoundingClientRect(); hover = [e.clientX - r.left, e.clientY - r.top]; draw(); };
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
      if (fell) for (const c of tag === 'tr' ? el.children : [el]) c.animate([{ backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--flash') }, {}], { duration: 1300, easing: 'ease-out' });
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
