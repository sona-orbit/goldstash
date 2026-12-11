/* 藏金官網：捲動時換 App 畫面、逐段浮現、「自己試試看」四個小樣。
   金價讀官網每天更新的 prices.json（和 App 同一份）；介面字用 App 自己的翻譯（由 build 放進 #play-cfg）。 */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 逐段浮現 ── */
  var rv = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else rv.forEach(function (el) { el.classList.add('in'); });

  /* ── 捲動故事：讀到哪一段，右邊手機就換哪張 ── */
  var steps = document.querySelectorAll('.story .step');
  if (steps.length && 'IntersectionObserver' in window) {
    var parts = ['.screen', '.loupe', '.dot'].map(function (q) { return document.querySelectorAll('.story ' + q); });
    var cur = -1;
    var show = function (i) {
      if (i === cur) return; cur = i;
      parts.forEach(function (list) { list.forEach(function (el, k) { el.classList.toggle('on', k === i); }); });
      steps.forEach(function (el, k) { el.classList.toggle('now', k === i); });
    };
    var so = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.isIntersecting) show(+x.target.dataset.i); });
    }, { rootMargin: '-42% 0px -42% 0px' });
    steps.forEach(function (el) { so.observe(el); });
    show(0);
  }

  /* ── 自己試試看 ── */
  var cfgEl = document.getElementById('play-cfg');
  if (!cfgEl) return;
  var C = JSON.parse(cfgEl.textContent), X = JSON.parse(document.getElementById('play-txt').textContent), S = C.s;
  var app = document.querySelector('.play .app');
  var OZ = 31.1034768, QIAN = 3.75;
  var st = { unit: C.unit, tray: 'green', mask: false, who: 'all', range: 365, open: null, buyAdj: null, q: null };
  var P = null;   // 價格：{date, buy, sell, pt}（每公克、當地貨幣），history

  var nf0 = new Intl.NumberFormat(C.intl, { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat(C.intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var cf = C.cur === 'TWD' ? null : new Intl.NumberFormat(C.intl, { style: 'currency', currency: C.cur, maximumFractionDigits: 0, currencyDisplay: 'narrowSymbol' });
  var num = function (n) { return nf0.format(Math.round(n)); };
  var money = function (n) { return cf ? cf.format(Math.round(n)) : num(n) + ' ' + S['元']; };
  var pct1 = function (x) { return (Math.round(x * 10) / 10).toLocaleString(C.intl); };
  var signed = function (n, f) { return (n >= 0 ? '+' : '−') + (f || num)(Math.abs(n)); };
  var fmt = function (s) { var a = [].slice.call(arguments, 1); return s.replace(/%@/g, function () { return a.shift(); }); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var g = function () { return C.units[st.unit][1]; };
  var ul = function () { return C.units[st.unit][0]; };
  var wt = function (grams) { return (st.unit === 'gram' && grams >= 100 ? nf0 : nf2).format(grams / g()); };
  var hide = function (s) { return st.mask ? s.replace(/[0-9][0-9.,\s ]*/g, '•••') : s; };

  /* 示範資料（新台幣、錢）換成這個語言的貨幣與單位：和 App 的商店截圖同一套做法 */
  var toCur = function (twd) { var v = twd * P.fx; return v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v); };
  function pieces() {
    return C.demo.map(function (d) {
      var grams = d.w * QIAN, per = d.metal === 'pt' ? P.pt * 0.95 : P.buy;
      var total = d.total == null ? null : toCur(d.total);
      return { d: d, grams: grams, total: total, value: grams * per, gift: d.total == null, ref: d.metal === 'pt' };
    });
  }

  function load() {
    return fetch(C.prices, { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
      var t = j.today, gUsd = t.usd.XAU / OZ, fx = t.fx[C.cur];
      var gram = gUsd * fx, tw = C.tw;
      P = { date: t.date, fx: fx / t.fx.TWD, buy: tw ? gram * j.ratio.buy : gram, sell: tw ? gram * j.ratio.sell : gram,
            pt: t.usd.XPT / OZ * fx, ratio: j.ratio,
            hist: j.gold.map(function (r) { return [r[0], r[1] / OZ * (tw ? r[2] * j.ratio.buy : fx)]; }) };
      var note = document.querySelector('[data-note]');
      if (note) note.textContent = X.date.replace('{date}', P.date);
    });
  }

  /* 數字跳動（重新算的時候） */
  function roll(el, to, f) {
    var from = +el.dataset.v || 0; el.dataset.v = to;
    if (reduce || st.mask || !from) { el.textContent = hide(f(to)); return; }
    var t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / 450), v = from + (to - from) * (1 - Math.pow(1 - k, 3));
      el.textContent = f(v); if (k < 1) requestAnimationFrame(step); else el.textContent = hide(f(to));
    })(t0);
  }

  var panes = {};
  ['pieces', 'overview', 'prices', 'quote'].forEach(function (k) { panes[k] = document.getElementById('pp-' + k); });

  /* ── 金飾：卡片 → 單件（回本線可以拖） ── */
  function renderPieces() {
    var el = panes.pieces;
    if (st.open) return renderDetail(el);
    var list = pieces();
    el.innerHTML = '<div class="a-title"><h3>' + esc(S['金飾']) + '</h3></div>' +
      '<p class="a-hint">' + esc(X.tap) + '</p><div class="cards">' + list.map(function (p, i) {
        var badge = p.gift ? S['受贈'] : p.ref ? S['參考'] : signed(p.value - p.total);
        return '<button type="button" class="card" data-i="' + i + '" style="--d:' + (i * 60) + 'ms"><span class="ph"><img src="' + C.img + 'item-' + p.d.img + '.webp" width="720" height="720" alt="" loading="lazy" decoding="async"><i>' + esc(hide(badge)) + '</i></span>' +
          '<b>' + esc(p.d.name) + '</b><small>' + esc(hide(wt(p.grams) + ' ' + ul() + '・' + num(p.value))) + '</small></button>';
      }).join('') + '</div>';
    el.querySelectorAll('.card').forEach(function (b) {
      b.addEventListener('click', function () { st.open = +b.dataset.i; st.buyAdj = null; renderPieces(); el.querySelector('.back').focus(); });
    });
  }

  function renderDetail(el) {
    var p = pieces()[st.open], per = st.buyAdj == null ? (p.ref ? P.pt * 0.95 : P.buy) : st.buyAdj;
    var value = p.grams * per, perU = per * g();
    var be = p.total ? p.total / p.grams * g() : null;
    var lo = Math.floor(Math.min(perU, be || perU) * 0.55), hi = Math.ceil(Math.max(perU, be || perU) * 1.45);
    var pct = function (v) { return Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)); };
    var gain = p.total ? value - p.total : null;
    el.innerHTML = '<div class="detail"><div class="d-photo"><img src="' + C.img + 'item-' + p.d.img + '.webp" width="720" height="720" alt=""><button type="button" class="back" aria-label="' + esc(X.back) + '">‹</button></div>' +
      '<div class="d-body"><h3>' + esc(p.d.name) + '</h3>' +
      '<p class="lbl">' + esc(S['現在賣掉大約']) + (p.ref ? '・' + esc(S['參考']) : '') + '</p><p class="big" data-big></p>' +
      (gain != null ? '<p class="gain" data-gain></p>' : '<p class="gain soft">' + esc(S['受贈']) + '・' + esc(S['別人送的・另計']) + '</p>') +
      (be ? '<div class="beline"><div class="be-top"><span>' + esc(S['回本金價']) + ' <b>' + esc(hide(num(be))) + '</b> / ' + esc(ul()) + '</span><span class="g"></span></div>' +
        '<div class="track"><span class="be" style="left:' + pct(be) + '%"></span><span class="fill" data-fill></span><span class="knob" data-knob></span></div>' +
        '<div class="be-foot"><span>' + esc(num(lo)) + '</span><span data-gap></span><span>' + esc(num(hi)) + '</span></div></div>' : '') +
      '<label class="drag"><span>' + esc(X.drag) + '</span><input type="range" min="' + lo + '" max="' + hi + '" step="' + Math.max(1, Math.pow(10, Math.floor(Math.log10((hi - lo) / 150)))) + '" value="' + Math.round(perU) + '" aria-label="' + esc(X.drag) + '"></label>' +
      '<dl class="rows"><div><dt>' + esc(S['重量']) + '</dt><dd>' + esc(wt(p.grams) + ' ' + ul()) + '</dd></div>' +
      (p.total ? '<div><dt>' + esc(S['購買總價']) + '</dt><dd>' + esc(hide(money(p.total))) + '</dd></div>' : '') + '</dl></div></div>';
    // 「今天買進 X／錢」：把數字放進可更新的 <b>
    var todayEl = el.querySelector('.be-top .g');
    if (todayEl) todayEl.innerHTML = esc(fmt(S['今天買進 %@／%@'], '\u0000', ul())).replace('\u0000', '<b data-today></b>');
    var big = el.querySelector('[data-big]'), gainEl = el.querySelector('[data-gain]'), today = el.querySelector('[data-today]');
    var knob = el.querySelector('[data-knob]'), fill = el.querySelector('[data-fill]'), gap = el.querySelector('[data-gap]');
    var range = el.querySelector('input[type=range]');
    function upd(vU, first) {
      var v = p.grams * vU / g();
      big.dataset.v = first ? '' : big.dataset.v;
      if (first) big.textContent = hide(money(v)); else { big.textContent = hide(money(v)); }
      if (gainEl) {
        var d = v - p.total;
        gainEl.textContent = hide(fmt(S['比買的時候 %@%@'], signed(d), ' (' + signed(d / p.total * 100, pct1) + '%)'));
        gainEl.classList.toggle('down', d < 0);
      }
      if (today) today.textContent = hide(num(vU));
      if (knob) { knob.style.left = pct(vU) + '%'; var a = pct(be), b = pct(vU); fill.style.left = Math.min(a, b) + '%'; fill.style.width = Math.abs(b - a) + '%'; fill.classList.toggle('down', vU < be); }
      if (gap) gap.textContent = hide(fmt(vU >= be ? S['已高出回本 %@／%@'] : S['離回本還差 %@／%@'], num(Math.abs(vU - be)), ul()));
    }
    upd(perU, true);
    range.addEventListener('input', function () { st.buyAdj = +range.value / g(); upd(+range.value); });
    el.querySelector('.back').addEventListener('click', function () { st.open = null; st.buyAdj = null; renderPieces(); });
  }

  /* ── 總覽 ── */
  function renderOverview() {
    var el = panes.overview, all = pieces();
    var who = st.who, list = all.filter(function (p) { return who === 'all' || p.d.who === who; });
    var sum = function (a, f) { return a.reduce(function (s, p) { return s + f(p); }, 0); };
    var bought = list.filter(function (p) { return !p.gift; }), gifts = list.filter(function (p) { return p.gift; });
    var total = sum(list, function (p) { return p.value; }), cost = sum(bought, function (p) { return p.total; });
    var gain = sum(bought, function (p) { return p.value; }) - cost, giftV = sum(gifts, function (p) { return p.value; });
    var dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light';
    var people = [['me', S['我'], '#8A6A17'], ['an', S['小安'], '#B5835A'], ['le', S['小樂'], '#5D7F95']];
    var first = !el.querySelector('[data-total]');
    if (first) {
      el.innerHTML = '<div class="a-title"><h3>' + esc(S['總覽']) + '</h3></div>' +
        '<div class="velvet"><img data-band alt="" width="1000" height="333"><div class="v-in"><div class="v-top"><span>' + esc(S['全部現在賣掉大約']) + '</span>' +
        '<button type="button" class="eye" aria-pressed="false" aria-label="•••"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button></div>' +
        '<p class="v-big" data-total></p><div class="v-cols"><div><span>' + esc(S['買的成本']) + '</span><b data-cost></b></div><div><span>' + esc(S['損益']) + '</span><b class="g" data-gainv></b></div><div><span>' + esc(S['別人送的・另計']) + '</span><b data-gift></b></div></div></div></div>' +
        '<div class="chips" role="group" aria-label="' + esc(S['依人']) + '">' + [['all', S['全部']]].concat(people).map(function (x) {
          return '<button type="button" class="chip" data-who="' + x[0] + '">' + (x[2] ? '<i style="background:' + x[2] + '"></i>' : '') + esc(x[1]) + '</button>'; }).join('') + '</div>' +
        '<p class="sec">' + esc(S['依人']) + '</p><ul class="people" data-people></ul>' +
        '<div class="tray-pick"><span>' + esc(X.tray) + '</span>' + [['green', S['綠絨布']], ['wine', S['酒紅絨布']], ['relief', S['金色浮雕']], ['mascot', S['貔貅']]].map(function (t) {
          return '<button type="button" data-tray="' + t[0] + '" aria-label="' + esc(t[1]) + '"><i></i>' + esc(t[1]) + '</button>'; }).join('') + '</div>';
      el.querySelector('.eye').addEventListener('click', function () { st.mask = !st.mask; this.setAttribute('aria-pressed', st.mask); renderAll(); });
      el.querySelectorAll('.chip').forEach(function (b) { b.addEventListener('click', function () { st.who = b.dataset.who; renderOverview(); }); });
      el.querySelectorAll('.tray-pick button').forEach(function (b) { b.addEventListener('click', function () { st.tray = b.dataset.tray; app.dataset.tray = st.tray; renderOverview(); }); });
    }
    el.querySelector('[data-band]').src = C.img + 'band-' + st.tray + (dark ? '-dark' : '') + '-1000.webp';
    el.querySelectorAll('.chip').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.who === who); });
    el.querySelectorAll('.tray-pick button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tray === st.tray); });
    roll(el.querySelector('[data-total]'), total, money);
    el.querySelector('[data-cost]').textContent = hide(cost ? num(cost) : '—');
    var gv = el.querySelector('[data-gainv]'); gv.textContent = hide(cost ? signed(gain) + ' (' + signed(gain / cost * 100, function (x) { return (Math.round(x * 10) / 10).toLocaleString(C.intl); }) + '%)' : '—');
    el.querySelector('[data-gift]').textContent = hide(giftV ? num(giftV) : '—');
    el.querySelector('[data-people]').innerHTML = people.map(function (x) {
      var mine = all.filter(function (p) { return p.d.who === x[0]; });
      return '<li class="' + (who === 'all' || who === x[0] ? '' : 'dim') + '"><i style="background:' + x[2] + '"></i>' + esc(x[1]) + '<small>・' + mine.length + '</small><b>' + esc(hide(num(sum(mine, function (p) { return p.value; })))) + '</b></li>';
    }).join('');
  }

  /* ── 金價走勢 ── */
  function renderPrices() {
    var el = panes.prices, u = g(), ul0 = ul();
    var allPieces = pieces().filter(function (p) { return !p.gift && !p.ref; });
    var be = allPieces.reduce(function (s, p) { return s + p.total; }, 0) / allPieces.reduce(function (s, p) { return s + p.grams; }, 0) * u;
    var since = new Date(P.date); since.setDate(since.getDate() - st.range);
    var pts = P.hist.filter(function (r) { return st.range > 9000 || new Date(r[0]) >= since; }).map(function (r) { return [r[0], r[1] * u]; });
    var heads = C.tw
      ? '<div class="pp-two"><div><span>' + esc(S['你買的價']) + '</span><b>' + esc(num(P.sell * u)) + '</b><small>' + esc(S['元']) + ' / ' + esc(ul0) + '</small></div><div><span>' + esc(S['你賣的價']) + '</span><b class="g">' + esc(num(P.buy * u)) + '</b><small>' + esc(S['元']) + ' / ' + esc(ul0) + '</small></div></div>'
      : '<div class="pp-two one"><div><span>' + esc(S['國際金價換算']) + '</span><b class="g">' + esc(money(P.buy * u)) + '</b><small>/ ' + esc(ul0) + '</small></div></div>';
    var ranges = [[183, S['半年']], [365, S['一年']], [99999, S['全部']]];
    el.innerHTML = '<div class="a-title"><h3>' + esc(S['金價']) + '</h3></div>' + heads +
      '<div class="seg" role="group">' + ranges.map(function (r) { return '<button type="button" data-r="' + r[0] + '" aria-pressed="' + (st.range === r[0]) + '">' + esc(r[1]) + '</button>'; }).join('') + '</div>' +
      '<div class="chart"><svg role="img" aria-label="' + esc(S['金價']) + '"></svg><div class="tip" hidden></div></div>' +
      '<div class="units"><span>' + esc(S['單位']) + '</span>' + Object.keys(C.units).map(function (k) { return '<button type="button" data-u="' + k + '" aria-pressed="' + (st.unit === k) + '">' + esc(C.units[k][0]) + '</button>'; }).join('') + '</div>';
    var svg = el.querySelector('svg'), tip = el.querySelector('.tip');
    var WD = svg.clientWidth || 340, HT = 192, L = 4, R = WD - 44;
    svg.setAttribute('viewBox', '0 0 ' + WD + ' ' + HT);
    var vs = pts.map(function (p) { return p[1]; }).concat([be]);
    var mn = Math.min.apply(null, vs) * 0.96, mx = Math.max.apply(null, vs) * 1.03;
    var t0 = +new Date(pts[0][0]), t1 = +new Date(pts[pts.length - 1][0]);
    var X0 = function (d) { return L + (+new Date(d) - t0) / Math.max(1, t1 - t0) * (R - L); };
    var Y = function (v) { return 168 - (v - mn) / (mx - mn) * 156; };
    var path = pts.map(function (p, i) { return (i ? 'L' : 'M') + X0(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }).join('');
    var last = pts[pts.length - 1], ym = function (d) { return d.slice(0, 7).replace('-', '/'); };
    var hiV = Math.max.apply(null, pts.map(function (p) { return p[1]; })), loV = Math.min.apply(null, pts.map(function (p) { return p[1]; }));
    svg.innerHTML = '<line class="grid" x1="' + L + '" x2="' + R + '" y1="' + Y(hiV).toFixed(1) + '" y2="' + Y(hiV).toFixed(1) + '"/><line class="grid" x1="' + L + '" x2="' + R + '" y1="' + Y(loV).toFixed(1) + '" y2="' + Y(loV).toFixed(1) + '"/>' +
      '<text class="ax" x="' + (R + 4) + '" y="' + (Y(hiV) + 4).toFixed(1) + '">' + esc(num(hiV)) + '</text><text class="ax" x="' + (R + 4) + '" y="' + (Y(loV) + 4).toFixed(1) + '">' + esc(num(loV)) + '</text>' +
      '<path class="area" d="' + path + 'L' + X0(last[0]).toFixed(1) + ' 172L' + L + ' 172Z"/><path class="ln" d="' + path + '" pathLength="1"/>' +
      '<line class="be" x1="' + L + '" x2="' + R + '" y1="' + Y(be).toFixed(1) + '" y2="' + Y(be).toFixed(1) + '"/>' +
      '<text class="be-t" x="' + (L + 2) + '" y="' + (Y(be) - 5).toFixed(1) + '">' + esc(fmt(S['我的回本金價 %@'], num(be))) + '</text>' +
      '<text class="ax" x="' + L + '" y="188">' + ym(pts[0][0]) + '</text><text class="ax" x="' + R + '" y="188" text-anchor="end">' + ym(last[0]) + '</text>' +
      '<circle class="end" r="4" cx="' + X0(last[0]).toFixed(1) + '" cy="' + Y(last[1]).toFixed(1) + '"/><line class="cross" y1="8" y2="172" hidden/><circle class="hov" r="4" hidden/>';
    var cross = svg.querySelector('.cross'), hov = svg.querySelector('.hov');
    function at(ev) {
      var r = svg.getBoundingClientRect(), x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * WD;
      var best = pts[0], bd = 1e9; pts.forEach(function (p) { var d = Math.abs(X0(p[0]) - x); if (d < bd) { bd = d; best = p; } });
      var bx = X0(best[0]), by = Y(best[1]);
      cross.setAttribute('x1', bx); cross.setAttribute('x2', bx); cross.hidden = false; hov.hidden = false; hov.setAttribute('cx', bx); hov.setAttribute('cy', by);
      tip.hidden = false; tip.textContent = ym(best[0]) + '・' + num(best[1]) + ' / ' + ul0;
      tip.style.left = Math.min(62, Math.max(0, bx / WD * 100 - 18)) + '%';
    }
    svg.addEventListener('pointermove', at); svg.addEventListener('touchstart', at, { passive: true });
    svg.addEventListener('pointerleave', function () { cross.hidden = hov.hidden = tip.hidden = true; });
    el.querySelectorAll('.seg button').forEach(function (b) { b.addEventListener('click', function () { st.range = +b.dataset.r; renderPrices(); }); });
    el.querySelectorAll('.units button').forEach(function (b) { b.addEventListener('click', function () { st.unit = b.dataset.u; renderAll(); }); });
  }

  /* ── 買前算一算 ── */
  function renderQuote() {
    var el = panes.quote;
    if (!st.q) { var w0 = 5 * QIAN / g(); st.q = { w: +(w0 >= 10 ? w0.toFixed(1) : w0.toFixed(2)), total: Math.round(80500 * P.fx / 100) * 100 || 80500 }; }
    if (!el.querySelector('input')) {
      el.innerHTML = '<div class="a-title"><h3>' + esc(S['買前算一算']) + '</h3><p>' + esc(S['把店家的報價拆開來看']) + '</p></div>' +
        '<div class="q-in"><label><span>' + esc(S['重量']) + '</span><span class="f"><input inputmode="decimal" data-w><em data-ul></em></span></label>' +
        '<label><span>' + esc(S['店家報的總價']) + '</span><span class="f"><input inputmode="numeric" data-t><em>' + esc(C.cur === 'TWD' ? S['元'] : C.cur) + '</em></span></label></div>' +
        '<dl class="rows q-rows"><div><dt>' + esc(S['黃金本身']) + '</dt><dd data-gold></dd></div><div><dt>' + esc(S['工錢與其他']) + '<small data-share></small></dt><dd data-making></dd></div>' +
        '<div><dt>' + esc(S['買了馬上賣回去']) + '</dt><dd data-back></dd></div></dl>' +
        '<div class="q-be"><span>' + esc(S['回本金價']) + '</span><p data-be></p></div><p class="q-note">' + esc(S['只用今天的參考牌價計算，實際以店家為準']) + '</p>';
      var wi = el.querySelector('[data-w]'), ti = el.querySelector('[data-t]');
      var parse = function (s) { return parseFloat(String(s).replace(/[^\d.,]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0; };
      wi.addEventListener('input', function () { st.q.w = parse(wi.value); calc(); });
      ti.addEventListener('input', function () { st.q.total = parse(ti.value); calc(); });
      ti.addEventListener('blur', function () { ti.value = num(st.q.total); });
    }
    var wi2 = el.querySelector('[data-w]'), ti2 = el.querySelector('[data-t]');
    if (document.activeElement !== wi2) wi2.value = st.q.w;
    if (document.activeElement !== ti2) ti2.value = num(st.q.total);
    el.querySelector('[data-ul]').textContent = ul();
    calc();
    function calc() {
      var grams = st.q.w * g(), gold = grams * P.sell, making = st.q.total - gold, back = grams * P.buy, be = grams ? st.q.total / grams * g() : 0;
      el.querySelector('[data-gold]').textContent = num(gold);
      el.querySelector('[data-making]').textContent = num(making);
      el.querySelector('[data-share]').textContent = st.q.total ? ' ' + pct1(making / st.q.total * 100) + '%' : '';
      el.querySelector('[data-back]').textContent = '≈ ' + num(back);
      el.querySelector('[data-be]').innerHTML = esc(fmt(S['金價要到 %@／%@才回本'], '\u0000', ul())).replace('\u0000', '<b>' + esc(num(be)) + '</b>');
    }
  }

  function renderAll() { renderPieces(); renderOverview(); renderPrices(); renderQuote(); }

  /* 分頁：滑鼠、鍵盤左右鍵 */
  var tabs = document.querySelectorAll('.play-tabs [role=tab]');
  function select(b, focus) {
    tabs.forEach(function (x) { var on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
    if (focus) b.focus();
    app.dataset.pane = b.dataset.tab;
    if (P && b.dataset.tab === 'prices') renderPrices();
  }
  tabs.forEach(function (b, i) {
    b.tabIndex = i ? -1 : 0;
    b.addEventListener('click', function () { select(b); });
    b.addEventListener('keydown', function (ev) {
      var k = ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowUp' || ev.key === 'ArrowLeft' ? -1 : 0;
      if (k) { ev.preventDefault(); select(tabs[(i + k + tabs.length) % tabs.length], true); }
    });
  });
  app.dataset.pane = 'pieces';
  load().then(renderAll).catch(function () { document.querySelector('.play').classList.add('offline'); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderOverview);
})();
