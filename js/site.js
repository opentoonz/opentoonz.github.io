/*
 * Behaviour for the whole site. No libraries, no build step.
 * Needs peg.js (the character) and, on the home page, stage.js (the travelling shot).
 *
 * Every page works without this file: the text, links and downloads are plain HTML.
 */
(function () {
  'use strict';

  var Peg = window.Peg, TAU = Math.PI * 2, lerp = Peg.lerp, clamp = Peg.clamp, ease = Peg.ease;
  var rtl = document.documentElement.dir === 'rtl';
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var small = matchMedia('(max-width: 820px)');
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- one clock for every canvas ---------- */

  var actors = [], last = 0, clock = 0, vel = 0, lastY = window.scrollY, running = false;

  // Registers a canvas. draw(ctx, w, h, t, dt) runs only while it is on screen.
  function act(cv, draw, opt) {
    opt = opt || {};
    var a = { cv: cv, ctx: cv.getContext('2d'), draw: draw, on: false, w: 0, h: 0, px: 1, q: 1, slow: 0, opt: opt };
    a.fit = function () {
      a.w = cv.clientWidth; a.h = cv.clientHeight;
      a.px = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((opt.budget || 5e6) / Math.max(1, a.w * a.h))) * a.q;
      cv.width = Math.round(a.w * a.px); cv.height = Math.round(a.h * a.px);
      if (opt.fit) opt.fit(a);
      paint(a, 0); // resizing a canvas clears it
    };
    new ResizeObserver(a.fit).observe(cv);
    new IntersectionObserver(function (e) { a.on = e[e.length - 1].isIntersecting; if (a.on) wake(); }, { rootMargin: '60px' }).observe(cv);
    actors.push(a);
    return a;
  }
  function paint(a, dt) {
    if (!a.w || !a.h) return;
    a.ctx.setTransform(a.px, 0, 0, a.px, 0, 0);
    a.ctx.clearRect(0, 0, a.w, a.h);
    a.draw(a.ctx, a.w, a.h, clock, dt, a);
  }
  function frame(now) {
    var gap = now - last, dt = clamp(gap / 1000, 0, 0.05); last = now;
    if (!calm.matches) clock += dt;
    var y = window.scrollY;
    vel = lerp(vel, (y - lastY) / Math.max(8, gap), 0.25); lastY = y;
    var live = actors.filter(function (a) { return a.on; });
    live.forEach(function (a) {
      paint(a, dt);
      // A slow machine gets fewer pixels, not fewer frames.
      if (a.opt.budget && gap < 200) {
        a.slow = gap > 27 ? a.slow + 1 : Math.max(0, a.slow - 2);
        if (a.slow > 30 && a.q > 0.5) { a.q *= 0.78; a.slow = 0; a.fit(); }
      }
    });
    running = live.length > 0 && !document.hidden && !calm.matches;
    if (running) requestAnimationFrame(frame);
  }
  function wake() {
    if (calm.matches) { actors.forEach(function (a) { if (a.on) paint(a, 0); }); return; }
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  document.addEventListener('visibilitychange', wake);
  calm.addEventListener('change', wake);

  // Hand-drawn lines shiver a little: a new drawing about eight times a second.
  function boil(t, n) { return 1 + (Math.floor(t * 8) % 3) + (n || 0) * 5; }
  function shadow(ctx, x, y, w, a) { ctx.fillStyle = 'rgba(20,32,26,' + (a || 0.16) + ')'; ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.1, 0, 0, TAU); ctx.fill(); }
  function key(i, o) { return Peg.pose(Object.assign({}, Peg.JUMP[i], { y: 0 }, o)); }
  function paints(btn) {
    var c = btn.getAttribute('data-paint').split('|');
    return { sheet: c[0], shade: c[1], ear: '#ffffff', shoe: c[2], shoeShade: { '#e8452c': '#b92f1c', '#2f7fd8': '#1f5ca6', '#7a4fd0': '#5835a0' }[c[2]] };
  }

  /* ---------- header, menu, language offer ---------- */

  (function () {
    var bar = $('.bar'); if (!bar) return;
    var menu = $('.bar_menu'), nav = $('.bar_nav'), label = menu.textContent, prev = window.scrollY;
    var first = $('.hero') || $('.tool_head') || $('.cases_head');
    function scrolled() {
      var y = window.scrollY, edge = first ? Math.min(first.offsetHeight, innerHeight) - 70 : 10;
      bar.classList.toggle('is-stuck', y > edge);
      if (Math.abs(y - prev) > 6) { bar.classList.toggle('is-away', y > prev && y > 120); prev = y; }
    }
    addEventListener('scroll', scrolled, { passive: true }); scrolled();

    function open(yes) {
      bar.classList.toggle('is-open', yes);
      document.documentElement.style.overflow = yes ? 'hidden' : '';
      menu.setAttribute('aria-expanded', yes);
      menu.textContent = yes ? menu.getAttribute('data-close') : label;
      if (yes) $('a', nav).focus({ preventScroll: true });
    }
    menu.setAttribute('role', 'button'); menu.setAttribute('aria-controls', 'menu'); menu.setAttribute('aria-expanded', 'false');
    menu.addEventListener('click', function (e) { e.preventDefault(); open(!bar.classList.contains('is-open')); });
    menu.addEventListener('keydown', function (e) { if (e.key === ' ') { e.preventDefault(); menu.click(); } });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) open(false); });
    bar.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bar.classList.contains('is-open')) { open(false); menu.focus(); } });
    bar.addEventListener('focusout', function (e) { if (bar.classList.contains('is-open') && e.relatedTarget && !bar.contains(e.relatedTarget)) open(false); });
    matchMedia('(min-width: 1181px)').addEventListener('change', function () { open(false); });

    // Offer the visitor's own language once. Never redirect.
    var links = $$('.bar_langs a'), here = document.documentElement.lang, want = null;
    (navigator.languages || [navigator.language || '']).some(function (l) {
      want = links.filter(function (a) { return a.lang === l.slice(0, 2).toLowerCase(); })[0]; return want;
    });
    if (want && want.lang !== here && !store('ot-lang-offer')) {
      var box = document.createElement('div'); box.className = 'offer'; box.lang = want.lang; box.dir = want.lang === 'fa' ? 'rtl' : 'ltr';
      var a = document.createElement('a'); a.href = want.href; a.textContent = want.getAttribute('data-go');
      var x = document.createElement('button'); x.type = 'button'; x.textContent = want.getAttribute('data-close');
      box.append(want.getAttribute('data-hint'), a, x);
      function done() { store('ot-lang-offer', '1'); box.remove(); document.body.classList.remove('has-offer'); }
      x.addEventListener('click', done); a.addEventListener('click', done);
      setTimeout(function () { document.body.append(box); document.body.classList.add('has-offer'); }, 3200);
    }
    links.forEach(function (l) { l.addEventListener('click', function () { store('ot-lang-offer', '1'); }); });
  })();

  /* ---------- paper aeroplane: a path in screen space ---------- */

  function flight(pts, seconds, scale, done) {
    var path = Peg.spline(pts, false, 40), cv = document.createElement('canvas'); cv.className = 'flight'; cv.setAttribute('aria-hidden', 'true');
    document.body.append(cv);
    var len = [0], i; for (i = 1; i < path.length; i++) len[i] = len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    var total = len[len.length - 1], start = null, px = Math.min(devicePixelRatio || 1, 2), ctx = cv.getContext('2d');
    cv.width = innerWidth * px; cv.height = innerHeight * px;
    function at(d) { var k = 1; while (k < len.length - 1 && len[k] < d) k++; var u = (d - len[k - 1]) / ((len[k] - len[k - 1]) || 1); return [lerp(path[k - 1][0], path[k][0], u), lerp(path[k - 1][1], path[k][1], u), Math.atan2(path[k][1] - path[k - 1][1], path[k][0] - path[k - 1][0])]; }
    requestAnimationFrame(function tick(now) {
      if (start === null) start = now;
      var k = (now - start) / 1000 / seconds;
      ctx.setTransform(px, 0, 0, px, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (k >= 1) { cv.remove(); if (done) done(); return; }
      var d = (k * 0.82 + 0.18 * k * k) * total, q = at(d), roll = Math.sin(k * 11) * 0.7;
      ctx.strokeStyle = 'rgba(20,32,26,.55)'; ctx.lineWidth = 2.5; ctx.setLineDash([9, 11]); ctx.lineCap = 'round'; ctx.beginPath();
      for (var j = 0; j <= 26; j++) { var g = at(Math.max(0, d - 60 * scale - (26 - j) * 13)); if (j) ctx.lineTo(g[0], g[1]); else ctx.moveTo(g[0], g[1]); }
      ctx.stroke(); ctx.setLineDash([]);
      Peg.plane(ctx, q[0], q[1], q[2], scale, roll);
      requestAnimationFrame(tick);
    });
  }

  /* ---------- hero: a blank sheet lands on the title and wakes up ---------- */

  (function () {
    var cv = $('.hero_art'); if (!cv) return;
    var sec = $('.hero'), title = $('.hero_title'), spans = $$('.word span', title);
    var TOP = { O: 0.747, p: 0.56, e: 0.56, n: 0.56, T: 0.726, o: 0.56, z: 0.546 };
    var L = [], perch = [], S = 1, tall = 1;
    var P = { i: 0, x: 0, y: 0, rot: 0, mode: 'fall', m: 0 }, goal = null, sticky = false, mouse = null, mouseAt = -9, wander = 5, pokes = 0, pokeAt = -9;

    function measure(a) {
      var fs = parseFloat(getComputedStyle(title).fontSize); tall = parseFloat(getComputedStyle(title).getPropertyValue('--tall')) || 1;
      L = spans.map(function (el, i) {
        var o = L[i] || { s: 1, v: 0 };
        return { el: el, x: el.offsetLeft + el.offsetWidth / 2, w: el.offsetWidth, base: el.offsetTop + fs * 0.936, h: fs * TOP[el.textContent] * tall, s: o.s, v: o.v };
      });
      var two = L[4].base > L[0].base + 10;
      perch = two ? [0, 1, 2, 3, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
      S = clamp(fs / 165, 0.66, 1.9);
      if (perch.indexOf(P.i) < 0 || P.mode === 'fall' && P.m === 0) P.i = two ? 2 : 4;
      P.x = L[P.i].x;
    }
    function top(i) { return L[i].base - L[i].h * L[i].s; }
    function nearest(x) { return perch.reduce(function (b, i) { return Math.abs(L[i].x - x) < Math.abs(L[b].x - x) ? i : b; }, perch[0]); }
    function go(mode) { P.mode = mode; P.m = 0; }
    function hop(to) { P.from = P.i; P.to = to; P.x0 = P.x; P.y0 = top(P.i); go('hop'); sec.classList.add('was-played'); }

    function step(dt, t, w, h) {
      P.m += dt;
      var pose = null, i = P.i;
      if (P.mode === 'fall') { // a loose sheet, swinging as it comes down
        var k = clamp(P.m / 1.9, 0, 1), sway = (1 - k) * (1 - k * 0.3);
        P.x = L[i].x + Math.sin(P.m * 3.7) * w * 0.17 * sway; P.y = lerp(-150 * S, top(i), k * k * 0.35 + k * 0.65);
        pose = { limbs: 0, hip: 2, eye: 0, mouth: 'none', ear: 0, rot: Math.cos(P.m * 3.7) * 0.5 * sway, sq: lerp(0.5 + 0.2 * Math.sin(P.m * 7.4), 1, k * k), curl: Math.sin(P.m * 7.4) * 16 * sway, bend: Math.cos(P.m * 3.7) * 18 * sway };
        if (k === 1) { L[i].v -= 2.2; go('wake'); }
      } else if (P.mode === 'wake') {
        var up = clamp((P.m - 0.95) / 0.34, 0, 1), pop = up ? 1 + Math.sin(up * Math.PI * 1.5) * (1 - up) * 0.7 : 0, m = P.m;
        pose = { limbs: Math.min(1, up * 1.4), hip: 2 + 38 * up * pop, eye: m < 0.55 ? 0 : m < 0.66 ? 1 : m < 0.76 ? 0 : 1.15, look: [m < 0.95 ? Math.sin((m - 0.55) * 9) : 0, m < 0.95 ? 0.4 : 0], mouth: m < 0.8 ? 'none' : up < 1 ? 'oh' : 'grin', sq: 1 + Math.sin(clamp(m / 0.5, 0, 1) * Math.PI) * -0.14 + (pop - up) * 0.5, handL: [-80, -96, 0], handR: [80, -96, 0], gripL: 'open', gripR: 'open', ear: up };
        P.x = L[i].x; P.y = top(i);
        if (m > 1.75) go('idle');
      } else if (P.mode === 'hop') {
        var dist = Math.abs(L[P.to].x - P.x0), air = 0.4 + dist / (900 * S), pre = 0.13, u = (P.m - pre) / air;
        if (u < 0) { pose = Peg.mix(key(0), key(1), ease(P.m / pre)); P.y = top(P.from); }
        else if (u < 1) {
          var hi = Math.max(74 * S, dist * 0.36);
          if (P.m - dt < pre) L[P.from].v -= 2.4;
          P.x = lerp(P.x0, L[P.to].x, u); P.y = lerp(P.y0, top(P.to), u) - 4 * u * (1 - u) * hi;
          pose = u < 0.45 ? Peg.mix(key(2), key(3), ease(u / 0.45)) : Peg.mix(key(3), key(4), ease((u - 0.45) / 0.55));
          var d = L[P.to].x > P.x0 ? 1 : -1; pose.rot = d * (0.22 - 0.44 * u); pose.look = [d * 0.8, lerp(-0.5, 0.7, u)];
        } else { P.i = P.to; P.x = L[P.i].x; L[P.i].v -= 5.2; go('land'); }
      }
      if (P.mode === 'land') {
        var q = P.m / 0.1; P.y = top(P.i);
        pose = q < 1 ? key(5) : q < 2.1 ? Peg.mix(key(5), key(6), ease((q - 1) / 1.1)) : Peg.mix(key(6), key(7), ease(clamp((q - 2.1) / 1.2, 0, 1)));
        if (q > 3.3) go('idle');
      }
      if (P.mode === 'idle') {
        P.x = L[P.i].x; P.y = top(P.i);
        var lx = 0, ly = 0, awake = mouse && t - mouseAt < 4;
        if (awake) { lx = clamp((mouse[0] - P.x) / 260, -1, 1); ly = clamp((mouse[1] - (P.y - 90 * S)) / 220, -1, 1); }
        pose = Peg.mix(key(7), Peg.hold(t, { look: [lx, ly], mouth: vel > 0.5 ? 'oh' : 'smile' }), clamp(P.m / 0.25, 0, 1));
        if (vel > 0.5) { pose.handL = [-78, -118, 0]; pose.handR = [78, -118, 0]; pose.gripL = pose.gripR = 'open'; } // the title is moving under Peg
        if (goal !== null && goal !== P.i && P.m > 0.12) {
          var at = perch.indexOf(P.i), to = perch.indexOf(goal); hop(perch[at + clamp(to - at, -3, 3)]);
        } else if (goal === P.i) { goal = null; sticky = false; wander = 3.5 + (t * 7 % 3); }
        else if (P.m > wander) { var c = perch.indexOf(P.i), n = c + ((Math.floor(t * 13) % 2) ? 1 : -1); hop(perch[n < 0 ? 1 : n >= perch.length ? perch.length - 2 : n]); wander = 2.5 + (t * 5 % 4); }
      }
      return pose;
    }
    function springs(dt) {
      L.forEach(function (l) {
        var rest = 1 + clamp(vel * 0.12, -0.18, 0.34);
        l.v += ((rest - l.s) * 210 - l.v * 11) * dt; l.s = clamp(l.s + l.v * dt, 0.5, 1.7);
        l.el.style.transform = 'scale(' + (1 / Math.sqrt(l.s)).toFixed(4) + ',' + (tall * l.s).toFixed(4) + ')';
      });
    }

    var a = act(cv, function (ctx, w, h, t, dt) {
      if (!L.length) measure();
      window.Stage.fieldChart(ctx, w / 2, h * 0.44, Math.min(w, h * 1.7) / 25, 'rgba(255,255,255,.26)');
      if (calm.matches) { P.x = L[P.i].x; Peg.draw(ctx, Peg.pose({ x: P.x, y: top(P.i), scale: S, mouth: 'grin', gripR: 'open', handR: [86, -118, 0.2] }), { style: 'ink' }); return; }
      springs(dt);
      if (P.mode === 'gone') return;
      var pose = step(dt, t, w, h); if (!pose) return;
      pose = Peg.pose(Object.assign({}, pose, { x: P.x, y: P.y + 2, scale: S }));
      Peg.draw(ctx, pose, { style: 'ink', seed: boil(t) });
    }, { fit: measure, budget: 6e6 });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { a.fit(); });

    sec.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || !L.length) return;
      var r = sec.getBoundingClientRect(); mouse = [e.clientX - r.left, e.clientY - r.top]; mouseAt = clock;
      if (!sticky && P.mode === 'idle' && mouse[1] > h1top()) goal = nearest(mouse[0]);
    });
    function h1top() { return top(perch[0]) - 40; }
    sec.addEventListener('click', function (e) {
      if (e.target.closest('a') || calm.matches || !L.length) return;
      var r = sec.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (Math.abs(x - P.x) < 75 * S && y < P.y + 8 && y > P.y - 150 * S && P.mode !== 'gone') { // poked
        pokes = clock - pokeAt < 1.6 ? pokes + 1 : 1; pokeAt = clock;
        if (pokes >= 3) {
          pokes = 0; P.mode = 'gone'; sec.classList.add('was-played');
          var W = innerWidth, H = innerHeight, sx = P.x, sy = P.y + r.top - 60 * S;
          flight([[sx, sy], [W * 0.78, H * 0.3], [W * 0.86, H * 0.12], [W * 0.66, H * 0.1], [W * 0.56, H * 0.3], [W * 0.3, H * 0.46], [W * 0.1, H * 0.26], [W * 0.3, H * 0.1], [W * 0.6, H * 0.22], [W + 160, H * 0.05]], 3.4, S * 0.85, function () { go('fall'); });
        } else if (P.mode === 'idle') hop(P.i);
        return;
      }
      goal = nearest(x); sticky = true;
      if (goal === P.i && P.mode === 'idle') hop(P.i);
    });
  })();

  /* ---------- the walk across the page: scrolling is the crank ---------- */

  $$('.stroll').forEach(function (cv) {
    var still = 0;
    act(cv, function (ctx, w, h, t, dt) {
      var r = cv.getBoundingClientRect(), k = clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1), s = h / 168;
      var x = lerp(-70 * s, w + 70 * s, calm.matches ? 0.5 : k), n = Math.floor(x / (123.6 * s) * 12);
      still = clamp(still + (Math.abs(vel) < 0.02 ? dt : -dt * 5), 0, 0.3);
      ctx.save(); if (rtl) { ctx.translate(w, 0); ctx.scale(-1, 1); }
      [[-2, '#e8452c', 0.4], [2, '#2f9a48', 0.4]].forEach(function (g) {
        Peg.draw(ctx, Object.assign(Peg.walk((n + g[0]) / 12), { x: x + g[0] * 20 * s, y: h - 3, scale: s }), { tint: g[1], alpha: g[2] * (1 - still / 0.3), seed: n + 40 + g[0] });
      });
      var pose = Peg.mix(Peg.walk(n / 12), Peg.hold(t, { look: [0.7, -0.4] }), ease(still / 0.3)); pose.num = rtl ? '' : String((n % 12 + 12) % 12 + 1);
      Peg.draw(ctx, Object.assign(pose, { x: x, y: h - 3, scale: s }), { style: 'ink', seed: boil(t, n % 5) });
      ctx.restore();
    });
  });

  /* ---------- the shot ---------- */

  (function () {
    var sec = $('.shot'); if (!sec) return;
    var stage = $('.shot_stage', sec), cv = $('canvas', stage), steps = $$('[data-p]', sec), cue = $('.cue', sec), onionBtn = $('.onion', sec), sheet = $('.xsheet', sec);
    var p = 0.35, walk = 0, held = 0, onion = null, colors = paints($('.paints button', sec)), point = [0, 0], aim = [0, 0];
    var MARKS = [0, 1.05, 2.05, 3, 4.05, 5.05, 6];

    function target() {
      var top = small.matches ? stage.offsetHeight : 0, line = top + (innerHeight - top) * 0.5, best = null;
      var c = steps.map(function (s) { var r = s.getBoundingClientRect(); return [r.top + r.height / 2, +s.getAttribute('data-p')]; });
      if (line <= c[0][0]) return c[0][1];
      for (var i = 1; i < c.length; i++) if (line <= c[i][0]) {
        var u = (line - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
        if (calm.matches) return c[u < 0.5 ? i - 1 : i][1];
        best = lerp(c[i - 1][1], c[i][1], u); break;
      }
      return best === null ? c[c.length - 1][1] : best;
    }
    var a = act(cv, function (ctx, w, h, t, dt, me) {
      var to = target();
      p = calm.matches ? (to > 1 && to < 2 ? 1.95 : to) : Math.abs(to - p) > 2.5 ? to : lerp(p, to, 1 - Math.exp(-dt * 7));
      if (clock > held) walk += dt * 0.95 + clamp(vel, -4, 4) * dt * 0.6;
      point[0] = lerp(point[0], aim[0], 0.06); point[1] = lerp(point[1], aim[1], 0.06);
      var wide = !small.matches, res = window.Stage.draw(ctx, { w: w, h: h, p: p, t: t, walk: walk, px: me.px, canvas: cv, colors: colors, onion: onion, pointer: point, zoom: wide ? 1 : 0.92, focus: [w * (wide ? (rtl ? 0.32 : 0.68) : 0.5), 0] });
      sec.classList.toggle('is-show', p > 5.3);
      if (sheet) { var i = 0; while (i < 5 && p >= MARKS[i + 1]) i++; sheet.style.setProperty('--k', ((i + clamp((p - MARKS[i]) / (MARKS[i + 1] - MARKS[i]), 0, 1)) / 6).toFixed(4)); }
      // the changeover mark a projectionist watches for, top right, a moment before the reel ends
      var on = !!res.screen && (t % 5 < 1.1 || cue.matches(':focus, :hover'));
      cue.classList.toggle('is-on', on); cue.tabIndex = res.screen ? 0 : -1;
      if (res.screen) { cue.style.left = res.screen[0] + res.screen[2] - 62 + 'px'; cue.style.top = res.screen[1] + 14 + 'px'; }
    }, { budget: 2.5e6 });
    if (calm.matches) addEventListener('scroll', function () { if (a.on) paint(a, 0); }, { passive: true });

    stage.addEventListener('click', function (e) { // the mark is easy to miss, so its corner counts too
      var r = cue.getBoundingClientRect(); if (e.target !== cue && cue.tabIndex === 0 && Math.hypot(e.clientX - r.left - 22, e.clientY - r.top - 22) < 40) cue.click();
    });
    cue.addEventListener('click', function () { cue.setAttribute('aria-pressed', stage.classList.toggle('reel2')); });
    sec.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') aim = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; });

    onionBtn.setAttribute('aria-pressed', 'true'); // the rough drawings already show their neighbours
    function flip() { onion = onion === null ? false : !onion; onionBtn.setAttribute('aria-pressed', onion); if (calm.matches) paint(a, 0); }
    onionBtn.addEventListener('click', flip);
    $$('.paints button', sec).forEach(function (b, i, all) {
      b.addEventListener('click', function () { colors = paints(b); all.forEach(function (o) { o.setAttribute('aria-pressed', o === b); }); if (calm.matches) paint(a, 0); });
    });
    addEventListener('keydown', function (e) { // the same keys an animator reaches for
      if (!a.on || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'o' || e.key === 'O') flip();
      else if (e.key === ',' || e.key === '.') { held = clock + 2.5; walk = (Math.round(walk * 12) + (e.key === '.' ? 1 : -1)) / 12 + 0.001; if (calm.matches) paint(a, 0); }
    });
  })();

  /* ---------- films: drag the strip with a mouse ---------- */

  $$('.reel').forEach(function (el) {
    var x0 = null, s0 = 0;
    el.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button === 0) { x0 = e.clientX; s0 = el.scrollLeft; } });
    addEventListener('pointermove', function (e) { if (x0 === null) return; if (Math.abs(e.clientX - x0) > 5) el.classList.add('is-drag'); if (el.classList.contains('is-drag')) el.scrollLeft = s0 - (e.clientX - x0); });
    addEventListener('pointerup', function () { x0 = null; setTimeout(function () { el.classList.remove('is-drag'); }, 0); });
    el.addEventListener('dragstart', function (e) { e.preventDefault(); });
  });

  /* ---------- exposure sheet ---------- */

  (function () {
    var sec = $('.toy'); if (!sec) return;
    var box = $('.toy_sheet', sec), draws = $('.toy_draws', sec), play = $('.toy_play', sec), presets = $$('[data-preset]', sec), cv = $('.toy_screen canvas', sec);
    var T = { 1: [1, 2, 3, 4, 5, 6, 7, 8], 2: [1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 8], 3: [1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0, 5, 0, 0, 6, 0, 0, 7, 0, 0, 8], 4: [1, 0, 2, 0, 0, 0, 3, 4, 0, 0, 0, 0, 5, 6, 0, 0, 7, 0, 8] };
    var cells = [], keys = [], pick = 1, now = 0, time = 0, playing = !calm.matches, brush = false;
    function say(s, o) { return sec.getAttribute('data-' + s).replace(/\{(\w)\}/g, function (m, k) { return o[k]; }); }
    function shown(f) { for (var i = f; i >= 0; i--) if (keys[i]) return keys[i]; for (i = 23; i > f; i--) if (keys[i]) return keys[i]; return 0; }
    function refresh() {
      cells.forEach(function (c, f) {
        c.className = keys[f] ? 'is-key' : shown(f) ? 'is-hold' : ''; if (f === now) c.classList.add('is-now');
        c.lastChild.textContent = keys[f] || '';
        c.setAttribute('aria-label', say('frame', { f: f + 1 }) + ', ' + (keys[f] ? say('draw', { n: keys[f] }) : say('hold', {})));
      });
      if (calm.matches || !playing) paint(a, 0);
    }
    function preset(n) { keys = []; for (var f = 0; f < 24; f++) keys[f] = T[n][f] || 0; presets.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-preset') === String(n)); }); }
    function put(f, n) { keys[f] = n; presets.forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); if (!playing) now = f; refresh(); }
    function run(yes) { playing = yes; play.textContent = play.getAttribute(yes ? 'data-stop' : 'data-play'); }

    for (var f = 0; f < 24; f++) (function (f) {
      var b = document.createElement('button'), i = document.createElement('i'); b.type = 'button'; b.tabIndex = f ? -1 : 0; i.textContent = f + 1; b.append(i, document.createElement('b'));
      b.addEventListener('click', function () { if (b.skip) { b.skip = false; return; } put(f, keys[f] === pick ? 0 : pick); });
      b.addEventListener('pointerdown', function (e) { brush = e.pointerType === 'mouse' && f; });
      b.addEventListener('pointerenter', function (e) { if (e.buttons === 1 && brush !== false && brush !== f) put(f, pick); });
      b.addEventListener('focus', function () { cells.forEach(function (c) { c.tabIndex = c === b ? 0 : -1; }); if (!playing) { now = f; refresh(); } });
      b.addEventListener('keydown', function (e) {
        var rows = getComputedStyle(box).gridTemplateRows.split(' ').length, d = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rows, ArrowLeft: -rows }[e.key];
        if (d) { e.preventDefault(); if (cells[f + d]) cells[f + d].focus(); }
        else if (/^[0-8]$/.test(e.key)) put(f, +e.key);
        else if (e.key === 'Backspace' || e.key === 'Delete') put(f, 0);
      });
      box.append(b); cells.push(b);
    })(f);
    addEventListener('pointerup', function () { brush = false; });

    for (var n = 1; n <= 9; n++) (function (n) {
      var b = document.createElement('button'); b.type = 'button'; n = n === 9 ? 0 : n;
      b.setAttribute('aria-pressed', n === pick);
      if (n) {
        var c = document.createElement('canvas'), l = document.createElement('b'); l.textContent = n; b.append(c, l); b.setAttribute('aria-label', say('draw', { n: n }));
        act(c, function (ctx, w, h) { Peg.draw(ctx, Object.assign({}, Peg.JUMP[n - 1], { x: w / 2, y: h * 0.95 + Peg.JUMP[n - 1].y * w / 230, scale: w / 230 }), { style: 'ink', seed: n, weight: 6 }); });
      } else { b.textContent = '\u00d7'; b.className = 'is-clear'; b.setAttribute('aria-label', draws.getAttribute('data-clear')); b.title = draws.getAttribute('data-clear'); }
      b.addEventListener('click', function () { pick = n; $$('button', draws).forEach(function (o) { o.setAttribute('aria-pressed', o === b); }); });
      draws.append(b);
    })(n);

    var a = act(cv, function (ctx, w, h, t, dt) {
      if (playing && !calm.matches) { time += dt; var g = Math.floor(time * 24) % 24; if (g !== now) { cells[now].classList.remove('is-now'); now = g; cells[now].classList.add('is-now'); } }
      var s = h / 290, x = w / 2, y = h * 0.86, d = shown(now);
      window.Stage && window.Stage.fieldChart(ctx, x, h / 2, Math.min(w / 25, h / 18), 'rgba(47,125,59,.2)');
      ctx.fillStyle = 'rgba(20,32,26,.85)'; ctx.fillRect(w * 0.12, y, w * 0.76, 3);
      function at(n) { var q = Peg.JUMP[n - 1]; return Object.assign({}, q, { x: x, y: y + q.y * s, scale: s, num: rtl ? '' : String(n) }); }
      if (!playing && d) { if (d > 1) Peg.draw(ctx, at(d - 1), { tint: '#e8452c', alpha: 0.45, seed: 3 }); if (d < 8) Peg.draw(ctx, at(d + 1), { tint: '#2f9a48', alpha: 0.45, seed: 4 }); }
      if (d) Peg.draw(ctx, at(d), { style: 'ink', seed: d });
    });
    presets.forEach(function (b) { b.addEventListener('click', function () { preset(b.getAttribute('data-preset')); time = 0; if (!calm.matches) run(true); refresh(); }); });
    play.addEventListener('click', function () {
      if (calm.matches) { now = (now + 1) % 24; refresh(); return; } // one frame at a time
      run(!playing); time = now / 24; refresh();
    });
    preset(2); run(playing); refresh();
  })();

  /* ---------- small performances ---------- */

  var ACTS = {
    // Peg uses the download button as a trampoline, and the button gives.
    jump: function (cv) {
      var btn = $('a', cv.parentNode), hot = false, T = [0, 0.10, 0.24, 0.32, 0.58, 0.68, 0.76, 0.86, 1.0], c = 0;
      ['pointerenter', 'focus'].forEach(function (e) { btn.addEventListener(e, function () { hot = true; }); });
      ['pointerleave', 'blur'].forEach(function (e) { btn.addEventListener(e, function () { hot = false; }); });
      return function (ctx, w, h, t, dt) {
        var s = h / 300, pose, press = 0; c += dt / 1.05;
        if (c > 1 && (hot || c > 1.9)) c = 0;
        if (calm.matches || c > 1) pose = Peg.hold(t, { mouth: 'grin', look: [0, 0.9], handR: [70, -30, 0], gripR: 'point' });
        else {
          var i = 0; while (i < 7 && c >= T[i + 1]) i++;
          pose = Peg.mix(Peg.JUMP[i], Peg.JUMP[(i + 1) % 8], ease((c - T[i]) / (T[i + 1] - T[i])));
          press = i === 1 || i === 0 ? 0.5 * Math.sin(clamp(c / 0.24, 0, 1) * Math.PI) : c > 0.64 && c < 0.86 ? Math.sin((c - 0.64) / 0.22 * Math.PI) : 0;
        }
        btn.style.setProperty('--press', press.toFixed(3));
        Peg.draw(ctx, Object.assign(pose, { x: w / 2, y: h + 2 + Math.min(0, pose.y) * s + press * btn.offsetHeight * 0.16, scale: s }), { style: 'ink', seed: boil(t) });
      };
    },

    // The iris closes on every cartoon. Peg would like a word.
    iris: function (cv) {
      return function (ctx, w, h, t) {
        var r = cv.getBoundingClientRect(), k = calm.matches ? 0.85 : clamp((innerHeight - r.top) / (r.height * 1.05), 0, 1);
        var s = clamp(Math.min(w / 420, h / 560), 0.6, 1.7), x = w / 2, y = h * 0.6, end = 104 * s;
        var fight = k > 0.88 ? Math.sin(t * 2.1) * 7 * s : 0, R = lerp(Math.hypot(w / 2, h * 0.65) * 1.05, end + 16 * s, Math.sqrt(ease(clamp((k - 0.28) / 0.6, 0, 1)))) + fight, hold = clamp((k - 0.68) / 0.2, 0, 1);
        ctx.save(); ctx.beginPath(); ctx.arc(x, y - 58 * s, R, 0, TAU); ctx.fillStyle = '#4fae48'; ctx.fill(); ctx.clip();
        ctx.fillStyle = '#fbfdf9'; ctx.fillRect(0, 0, w, Math.max(0, h * 0.12 * (1 - k * 2)));
        ctx.fillStyle = '#2f7d3b'; ctx.fillRect(0, y, w, h); shadow(ctx, x, y + 4, 70 * s, 0.3); ctx.restore();
        var reach = Math.min(92, (R - 4 * s) / s * 0.93), push = Math.sin(t * 2.1) * 2;
        var pose = Peg.mix(Peg.hold(t, { mouth: 'grin', gripR: 'open', handR: [88, -122 + Math.sin(t * 8) * 8, 0] }), { handL: [-reach, -74, 0.2], handR: [reach, -74, -0.2], gripL: 'open', gripR: 'open', mouth: 'flat', brow: -1, sq: 1 - push * 0.02, hip: 38 + push, look: [Math.sin(t * 0.9), -0.2], ear: 0.3 }, hold);
        Peg.draw(ctx, Object.assign(pose, { x: x, y: y, scale: s }), { style: 'ink', seed: boil(t) });
        ctx.globalAlpha = clamp((k - 0.8) / 0.15, 0, 1); ctx.fillStyle = '#fbfdf9'; ctx.textAlign = 'center'; ctx.direction = rtl ? 'rtl' : 'ltr';
        ctx.font = '400 ' + Math.round(clamp(w * 0.085, 40, Math.min(110, h * 0.16))) + 'px ' + getComputedStyle($('.foot')).getPropertyValue('--display');
        ctx.fillText(cv.getAttribute('data-end'), x, h * 0.93); ctx.globalAlpha = 1;
      };
    },

    look: function (cv) { // watching the screen below
      return function (ctx, w, h, t) {
        var s = Math.min(h / 215, w / 440); // three heads in front of a lit screen
        ctx.fillStyle = '#f4f1e4'; ctx.fillRect(w / 2 - 205 * s, h - 205 * s, 410 * s, 205 * s);
        [[-132, 0.6, '#d5e4d8'], [132, 1.7, '#8fd3f0'], [0, 0, '#ffc93c']].forEach(function (q, i) {
          Peg.draw(ctx, Object.assign(Peg.hold(t + q[1] * 2, { look: [Math.sin(t * 0.7 + i) * 0.4, 1], mouth: i === 2 ? 'grin' : 'oh', handL: [-60, -30, 0], handR: [60, -30, 0] }), { x: w / 2 + q[0] * s, y: h + (q[0] ? 40 : 26) * s, scale: s * 0.9 }), { style: 'ink', seed: boil(t, i), colors: { sheet: q[2], shade: i === 2 ? '#e8982a' : i ? '#55a4d3' : '#a9bfb0' } });
        });
      };
    },

    lost: function () {
      return function (ctx, w, h, t) {
        var s = Math.min(h / 290, w / 860), y = h - 8, gap = 190 * s;
        [[2, -1.5], [3, -0.5], [5, 1.5]].forEach(function (q, i) { Peg.draw(ctx, Object.assign({}, Peg.JUMP[q[0]], { x: w / 2 + q[1] * gap, y: y + Peg.JUMP[q[0]].y * s, scale: s, num: String(q[0] + 1) }), { style: 'rough', seed: boil(t, i) }); });
        ctx.save(); ctx.setLineDash([9, 9]); ctx.lineWidth = 2.5; ctx.strokeStyle = '#e8452c'; ctx.strokeRect(w / 2 + gap * 0.5 - 62 * s, y - 180 * s, 124 * s, 100 * s); ctx.fillStyle = '#e8452c'; ctx.font = '400 ' + 54 * s + 'px "Yusei Magic", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('5?', w / 2 + gap * 0.5, y - 112 * s); ctx.restore();
        ctx.fillStyle = Peg.INK; ctx.fillRect(0, h - 3, w, 3);
      };
    }
  };

  /* Each tool page shows what the tool does. */
  var TOOL = {
    opentoonz: function (ctx, w, h, t, s, y) {
      Peg.draw(ctx, Object.assign(Peg.hold(t, { mouth: 'grin', gripR: 'open', handR: [90, -126 + Math.sin(t * 9) * 8, Math.sin(t * 9) * 0.35], look: [-0.5, 0] }), { x: w / 2, y: y, scale: s }), { style: 'ink', seed: boil(t) });
    },
    gts: function (ctx, w, h, t, s, y) { // pencil goes in, clean line comes out
      s *= 0.9; y -= 30 * s;
      var k = calm.matches ? 0.5 : (Math.sin(t * 1.1 - 1.2) + 1) / 2, sx = lerp(w / 2 - 130 * s, w / 2 + 130 * s, ease(k)), n = Math.floor(t * 12), pose = Object.assign(Peg.walk(n / 12), { x: w / 2, y: y, scale: s });
      ctx.fillStyle = '#fbfdf9'; ctx.strokeStyle = Peg.INK; ctx.lineWidth = 3; ctx.fillRect(w / 2 - 140 * s, y - 190 * s, 280 * s, 210 * s); ctx.strokeRect(w / 2 - 140 * s, y - 190 * s, 280 * s, 210 * s);
      ctx.save(); ctx.beginPath(); ctx.rect(sx, 0, w, h); ctx.clip(); Peg.draw(ctx, pose, { style: 'rough', seed: n % 12 + 1 }); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, sx, h); ctx.clip(); Peg.draw(ctx, pose, { style: 'line', seed: n % 12 + 1 }); ctx.restore();
      ctx.fillStyle = 'rgba(126,224,120,.35)'; ctx.fillRect(sx - 34 * s, y - 188 * s, 34 * s, 206 * s); ctx.fillStyle = Peg.INK; ctx.fillRect(sx - 3, y - 204 * s, 6, 236 * s);
    },
    kumoworks: function (ctx, w, h, t, s, y) { // riding the cloud
      var b = Math.sin(t * 1.3) * 7 * s, r = Peg.rng(5), puffs = [], i;
      for (i = 0; i < 24; i++) { var u = i / 23 * 2 - 1; puffs.push([w / 2 + u * 170 * s, y - 40 * s + b - Math.sqrt(1 - u * u) * 26 * s * r(), (22 + 34 * (1 - u * u) + r() * 10) * s]); }
      function blob(d, c, g) { ctx.fillStyle = c; ctx.beginPath(); puffs.forEach(function (p) { ctx.moveTo(p[0] + p[2] + g, p[1] + d); ctx.arc(p[0], p[1] + d, p[2] + g, 0, TAU); }); ctx.fill(); }
      Peg.draw(ctx, Object.assign(Peg.hold(t, { hip: 8, footL: [-34, 6, 0.2], footR: [34, 6, -0.2], mouth: 'smile', look: [Math.sin(t * 0.6), -0.3], bend: Math.sin(t * 1.3) * 6 }), { x: w / 2, y: y - 118 * s + b, scale: s * 0.92 }), { style: 'ink', seed: boil(t) });
      blob(0, Peg.INK, 3.5 * s); blob(0, '#a9d2e4', 0);
      ctx.save(); ctx.beginPath(); puffs.forEach(function (p) { ctx.moveTo(p[0] + p[2], p[1]); ctx.arc(p[0], p[1], p[2], 0, TAU); }); ctx.clip(); blob(-13 * s, '#ffffff', 0); ctx.restore();
    },
    iwawarper: function (ctx, w, h, t, s, y) { // a flat pattern pulled over a moving shape
      s *= 0.9;
      var N = 9, M = 6, gx = w / 2 - 88 * s, tug = Math.sin(t * 1.6);
      function q(i, j) { var u = i / N, v = j / M; return [gx + (u - 0.5) * 200 * s + Math.sin(v * 4 + t * 1.6) * 13 * s * u + tug * 22 * s * u * u, y - 178 * s + v * 160 * s + Math.sin(u * 5 + t * 1.9) * 12 * s * u - tug * 10 * s * u * v]; }
      for (var j = 0; j < M; j++) for (var i = 0; i < N; i++) { ctx.fillStyle = (i + j) % 2 ? '#e8452c' : '#fbfdf9'; ctx.beginPath(); [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)].forEach(function (c, k) { if (k) ctx.lineTo(c[0], c[1]); else ctx.moveTo(c[0], c[1]); }); ctx.closePath(); ctx.fill(); ctx.strokeStyle = Peg.INK; ctx.lineWidth = 1.4; ctx.stroke(); }
      var e = q(N, 2.2), g = q(N, 4.9), px = w / 2 + 118 * s + tug * 9 * s;
      Peg.draw(ctx, Object.assign(Peg.hold(t, { rot: 0.1 + tug * 0.05, handL: [(e[0] - px) / s, (e[1] - y) / s, 0], handR: [(g[0] - px) / s, (g[1] - y) / s, 0], gripL: 'fist', gripR: 'fist', look: [-1, 0], mouth: 'flat', brow: -1 }), { x: px, y: y, scale: s }), { style: 'ink', seed: boil(t) });
    },
    xdts_viewer: function (ctx, w, h, t, s, y) { // an exposure sheet, and what it exposes
      var f = calm.matches ? 8 : Math.floor(t * 12) % 24, d = Math.min(7, Math.floor(f / 2)), x = w / 2 + 70 * s, sx = w / 2 - 160 * s, sy = y - 232 * s, rh = 9.6 * s;
      ctx.fillStyle = '#fbfdf9'; ctx.strokeStyle = Peg.INK; ctx.lineWidth = 3; ctx.fillRect(sx, sy, 84 * s, rh * 24); ctx.fillStyle = '#ffc93c'; ctx.fillRect(sx, sy + f * rh, 84 * s, rh);
      ctx.strokeStyle = 'rgba(47,125,59,.5)'; ctx.lineWidth = 1; for (var i = 1; i < 24; i++) { ctx.globalAlpha = i % 6 ? 0.5 : 1; ctx.beginPath(); ctx.moveTo(sx, sy + i * rh); ctx.lineTo(sx + 84 * s, sy + i * rh); ctx.stroke(); } ctx.globalAlpha = 1;
      ctx.fillStyle = Peg.INK; ctx.font = '400 ' + 11 * s + 'px "Yusei Magic", sans-serif'; ctx.textAlign = 'center'; for (i = 0; i < 8; i++) ctx.fillText(i + 1, sx + 42 * s, sy + (i * 2 + 0.95) * rh); ctx.fillRect(sx + 41 * s, sy + 16 * rh, 2, rh * 8);
      ctx.strokeStyle = Peg.INK; ctx.lineWidth = 3; ctx.strokeRect(sx, sy, 84 * s, rh * 24);
      Peg.draw(ctx, Object.assign({}, Peg.JUMP[d], { x: x, y: y + Peg.JUMP[d].y * s * 0.9, scale: s, num: rtl ? '' : String(d + 1) }), { style: 'ink', seed: d + 1 });
    },
    ppm: function (ctx, w, h, t, s, y) { // the schedule fills in behind the walk
      var n = 12, cw = Math.min(w * 0.94, 460 * s) / n, x0 = (w - cw * n) / 2, k = calm.matches ? 0.6 : (t * 0.115) % 1.12, x = x0 + Math.min(1, k) * cw * n, by = y - 34 * s, st = Math.floor((x - x0) / (123.6 * s) * 12) / 12;
      for (var i = 0; i < n; i++) { ctx.fillStyle = x > x0 + (i + 0.5) * cw ? '#ffc93c' : '#fbfdf9'; ctx.strokeStyle = Peg.INK; ctx.lineWidth = 3; ctx.fillRect(x0 + i * cw, by, cw, 30 * s); ctx.strokeRect(x0 + i * cw, by, cw, 30 * s); }
      Peg.draw(ctx, Object.assign(k > 1 ? Peg.pose({ mouth: 'grin', handL: [-72, -128, 0], handR: [72, -128, 0], gripL: 'open', gripR: 'open', ear: 1 }) : Peg.walk(st), { x: x, y: by, scale: s }), { style: 'ink', seed: boil(t) });
    },
    sample: function (ctx, w, h, t, s, y) {
      var n = Math.floor(t * 12);
      [[-4, '#e8452c', 0.3], [-2, '#e8452c', 0.5], [2, '#2f7d3b', 0.5], [4, '#2f7d3b', 0.3]].forEach(function (g) { Peg.draw(ctx, Object.assign(Peg.walk((n + g[0]) / 12), { x: w / 2 + g[0] * 17 * s, y: y, scale: s }), { tint: g[1], alpha: g[2], seed: n % 12 + g[0] + 6 }); });
      Peg.draw(ctx, Object.assign(Peg.walk(n / 12), { x: w / 2, y: y, scale: s }), { style: 'ink', seed: n % 12 + 1 });
    }
  };
  ACTS.tool = function (cv) {
    var run = TOOL[cv.getAttribute('data-act')] || TOOL.opentoonz, away = 0, back = 9;
    // Start a download and Peg takes off with it. The file itself is an ordinary link.
    $$('[data-dl]').forEach(function (l) {
      l.addEventListener('click', function () {
        if (calm.matches || away) return;
        var r = cv.getBoundingClientRect(), s = clamp(r.height / 300, 0.6, 1.4), W = innerWidth, H = innerHeight, x = r.left + r.width / 2, y = r.bottom - 90 * s;
        away = 1; if (y < 0) { x = W * 0.2; y = H + 60; }
        flight([[x, y], [x - W * 0.12, Math.max(60, y - H * 0.2)], [W * 0.34, H * 0.62], [W * 0.62, H * 0.7], [W * 0.74, H * 0.42], [W * 0.6, H * 0.3], [W * 0.56, H * 0.52], [W * 0.8, H * 0.5], [W + 160, H * 0.04]], 2.6, s * 0.9, function () { away = 0; back = 0; });
      });
    });
    return function (ctx, w, h, t, dt) {
      var s = Math.min(h / 262, w / 400), y = h - 16 * s;
      if (away) return;
      back += dt;
      if (back < 1.5) { // a sheet drifts back in and stands up
        var k = back / 1.5, sway = 1 - k; Peg.draw(ctx, Peg.pose({ limbs: clamp((k - 0.85) / 0.15, 0, 1), hip: lerp(2, 40, clamp((k - 0.85) / 0.15, 0, 1)), eye: k > 0.85 ? 1 : 0, mouth: k > 0.85 ? 'oh' : 'none', x: w / 2 + Math.sin(back * 4) * 70 * s * sway, y: lerp(-20, y, Math.min(1, k / 0.85)), rot: Math.cos(back * 4) * 0.5 * sway, scale: s }), { style: 'ink', seed: boil(t) }); return;
      }
      run(ctx, w, h, t, s, y);
    };
  };
  $$('[data-actor]').forEach(function (cv) { act(cv, ACTS[cv.getAttribute('data-actor')](cv)); });

  if (calm.matches) $$('video[autoplay]').forEach(function (v) { v.autoplay = false; v.pause(); });

  if (window.console) console.log('%c▬ ● ▬  %cYou lifted the cel. The drawings are in js/peg.js, the camera is in js/stage.js.\nOn the home page: O for onion skin, comma and full stop to step one drawing.', 'color:#3f9c3d;font-size:22px', 'font-size:13px');
})();
