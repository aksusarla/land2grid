// land2grid industry pages: chart read-outs and the "check your own" form.
// Everything runs in the browser; nothing typed here is sent anywhere.
(function () {
  'use strict';

  // ---- load curves: show the hour under the pointer ----
  document.querySelectorAll('.ind-plot').forEach(function (plot) {
    var series = JSON.parse(plot.getAttribute('data-curve'));
    var geo = plot.getAttribute('data-geo').split(',').map(Number); // width, left, right
    var svg = plot.querySelector('svg');
    var tip = plot.querySelector('.ind-tip');
    var cross = plot.querySelector('.ind-cross');
    var hourName = function (h) { return (h % 12 || 12) + (h < 12 ? ' am' : ' pm'); };

    function show(e) {
      var box = svg.getBoundingClientRect();
      var x = (e.clientX - box.left) / box.width * geo[0];
      var h = Math.round((x - geo[1]) / (geo[0] - geo[1] - geo[2]) * 23);
      h = Math.max(0, Math.min(23, h));
      var at = geo[1] + (geo[0] - geo[1] - geo[2]) * h / 23;
      cross.setAttribute('x1', at); cross.setAttribute('x2', at);
      cross.style.visibility = 'visible';
      tip.textContent = '';
      var b = document.createElement('b');
      b.textContent = hourName(h);
      tip.appendChild(b);
      series.forEach(function (s) {
        var d = document.createElement('div');
        d.textContent = s[0] + ': ' + Math.round(s[1][h] * 100) + '%';
        tip.appendChild(d);
      });
      tip.hidden = false;
      var px = at / geo[0] * box.width;
      var left = px + 12;
      if (left + tip.offsetWidth > box.width) left = px - tip.offsetWidth - 12;
      tip.style.left = Math.max(0, left) + 'px';
    }
    function hide() { tip.hidden = true; cross.style.visibility = 'hidden'; }
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', hide);
  });

  // ---- check your own ----
  var box = document.querySelector('.ind-calc');
  if (!box) return;
  var conf = JSON.parse(box.getAttribute('data-calc'));
  var out = box.querySelector('.ind-out');
  var $ = function (id) { return document.getElementById(id); };
  var num = function (id) {
    var el = $(id);
    if (!el) return NaN;
    var s = el.value.replace(/[,\s\u20b9]/g, '').replace(/^rs\.?/i, '');
    return /^\d*\.?\d+$/.test(s) ? parseFloat(s) : NaN;
  };
  var fmt = function (n, d) { return n.toLocaleString('en-IN', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); };
  var rupees = function (n) {
    if (n >= 1e7) return 'Rs ' + fmt(n / 1e7, 1) + ' crore';
    if (n >= 1e5) return 'Rs ' + fmt(n / 1e5, 1) + ' lakh';
    return 'Rs ' + fmt(n);
  };
  function add(tag, cls, text, parent) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    (parent || out).appendChild(el);
    return el;
  }
  function fail(msg, id) {
    out.textContent = '';
    add('p', 'ind-empty', msg);
    if ($(id)) $(id).focus();
  }
  function bars(rows, dec, unit) {
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    var ul = add('ul', 'ind-bars');
    rows.forEach(function (r, i) {
      var li = add('li', i === 0 ? 'is-you' : '', null, ul);
      add('span', 'ind-lab', r[0], li);
      var track = add('span', 'ind-track', null, li);
      add('span', 'ind-bar', null, track).style.width = (r[1] / max * 100) + '%';
      add('span', 'ind-val', fmt(r[1], dec) + (unit || ''), li);
    });
  }
  // The units between the site and the first benchmark, over a year.
  function gap(units, name) {
    if (units < 1) { add('p', '', 'You are at or below: ' + name + '.'); return; }
    var rate = num('c-rate');
    add('p', '', 'The gap to "' + name + '" is ' + fmt(units) + ' units a year' +
      (rate > 0 ? ', or ' + rupees(units * rate) + ' at the rate you entered.' : '.'));
  }

  var run = {
    lf: function () {
      var u = num('c-units'), kva = num('c-kva'), pf = num('c-pf');
      if (!(u > 0)) return fail('Enter the units you use in a month.', 'c-units');
      if (!(kva > 0)) return fail('Enter the highest demand on your bill.', 'c-kva');
      if ($('c-pf').value.trim() === '') pf = 0.98;
      if (!(pf > 0 && pf <= 1)) return fail('Power factor should be between 0 and 1.', 'c-pf');
      var lf = u / (kva * pf * 730) * 100;
      if (lf > 100) return fail('Those units are more than this demand could use in a month. Check that both numbers are from the same bill.', 'c-units');
      out.textContent = '';
      add('p', 'ind-big', fmt(lf) + '% load factor');
      bars([['You', lf]].concat(conf.marks), 0, '%');
      add('p', '', lf < 33 ? 'Your load looks like a day-shift plant. Solar is the natural first step.' :
        lf < 46 ? 'Your load looks like a two-shift plant. Solar covers part of it; the evening needs wind, a battery or the grid.' :
          'Your load is steady. A wind-solar hybrid usually suits it better than solar alone.');
    },
    tonne: function () {
      var u = num('c-units'), o = num('c-out');
      if (!(u > 0)) return fail('Enter the units you use in a month.', 'c-units');
      if (!(o > 0)) return fail('Enter your output for the same month.', 'c-out');
      var v = u / o, dec = conf.unit === 'kg' ? 1 : 0;
      var marks = $('c-pick') ? conf.marks[$('c-pick').value] : conf.marks;
      out.textContent = '';
      add('p', 'ind-big', fmt(v, dec) + ' units a ' + conf.unit);
      bars([['You', v]].concat(marks), dec);
      gap((v - marks[0][1]) * o * 12, marks[0][0]);
    },
    area: function () {
      var u = num('c-units'), a = num('c-area');
      if (!(u > 0)) return fail('Enter the units you use in an average month.', 'c-units');
      if (!(a > 0)) return fail('Enter your built-up area.', 'c-area');
      var m2 = a / 10.7639, v = u * 12 / m2, marks = conf.marks[$('c-climate').value];
      out.textContent = '';
      add('p', 'ind-big', fmt(v) + ' units a sq m a year');
      bars([['You', v]].concat(marks), 0);
      gap((v - marks[0][1]) * m2, marks[0][0]);
    },
    pue: function () {
      var it = num('c-it'), p = num('c-pue'), q = num('c-pue2');
      if (!(it > 0)) return fail('Enter your average IT load.', 'c-it');
      if (!(p >= 1)) return fail('PUE is 1 or more. Enter yours.', 'c-pue');
      if (!(q >= 1)) return fail('PUE is 1 or more. Enter one to compare with.', 'c-pue2');
      var a = it * p * 8760, b = it * q * 8760;
      out.textContent = '';
      add('p', 'ind-big', fmt(a) + ' units a year');
      bars([['You, at PUE ' + p, a], ['At PUE ' + q, b]], 0);
      gap(a - b, 'PUE ' + q);
    }
  };

  box.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    run[conf.kind]();
  });
})();
