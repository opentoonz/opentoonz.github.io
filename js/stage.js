/*
 * The travelling shot on the home page: one continuous scene that goes from
 * rough pencil to a finished film as the page scrolls.
 *
 *   Stage.draw(ctx, { w, h, p, t, walk, focus, colors, onion, px })
 *
 * p is the position in the pipeline:
 *   0 rough drawing, 1 scan, 2 paint, 3 composite, 4 effects, 5 to 6 screening
 */
(function (root) {
  'use strict';

  var Peg = root.Peg, TAU = Math.PI * 2, lerp = Peg.lerp, clamp = Peg.clamp, ease = Peg.ease;
  var TW = 1800, TH = 900, plates = null;

  function seg(p, a, b) { return ease(clamp((p - a) / (b - a), 0, 1)); }
  function back(t) { var c = 1.4; t = clamp(t, 0, 1) - 1; return 1 + (c + 1) * t * t * t + c * t * t; }

  /* ---------- background plates, painted once ---------- */

  function plate(res, paint) {
    var c = document.createElement('canvas');
    c.width = Math.round(TW * res); c.height = Math.round(TH * res);
    var x = c.getContext('2d'); x.scale(res, res); paint(x);
    return c;
  }
  function wrap(x, fn) { [-TW, 0, TW].forEach(function (o) { x.save(); x.translate(o, 0); fn(x); x.restore(); }); }
  function ridge(base, waves) {
    return function (px) {
      var y = base;
      waves.forEach(function (w) { y += Math.sin(px / TW * TAU * w[0] + w[1]) * w[2]; });
      return y;
    };
  }
  function land(x, line, color) {
    x.beginPath(); x.moveTo(0, TH);
    for (var i = 0; i <= TW; i += 12) x.lineTo(i, line(i));
    x.lineTo(TW, TH); x.closePath(); x.fillStyle = color; x.fill();
  }
  // Gouache: short flat strokes that follow the slope, clipped to whatever is already painted.
  function gouache(x, r, n, line, depth, colors, len, thick) {
    x.save(); x.globalCompositeOperation = 'source-atop'; x.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var px = r() * TW, d = Math.pow(r(), 1.5) * depth, py = line(px) + d + 3, L = len * (0.5 + r()), s = line(px + 10) - line(px);
      x.strokeStyle = colors[Math.floor(r() * colors.length)];
      x.globalAlpha = 0.14 + r() * 0.34; x.lineWidth = thick * (0.5 + r());
      [-TW, 0, TW].forEach(function (o) {
        x.beginPath(); x.moveTo(px + o - L, py - s * L / 10); x.quadraticCurveTo(px + o, py - 4, px + o + L, py + s * L / 10); x.stroke();
      });
    }
    x.restore();
  }
  function cloud(x, r, cx, cy, w, h) {
    var puffs = [], i;
    for (i = 0; i < 46; i++) {
      var u = r() * 2 - 1, top = Math.pow(1 - u * u, 0.7) * (0.55 + 0.45 * Math.sin(u * 5 + cx)), v = r();
      puffs.push([cx + u * w / 2, cy - v * h * Math.max(0.12, top) * 0.86, (0.14 + r() * 0.12) * h * (1.2 - v * 0.35)]);
    }
    puffs.slice().forEach(function (p) { [0.68, 0.36].forEach(function (k) { puffs.push([p[0], cy - (cy - p[1]) * k, p[2] * 1.12]); }); }); // nothing floats loose
    puffs.sort(function (a, b) { return a[1] - b[1]; });
    [['#a9cbe0', 2, 5], ['#c9dfeb', 3, 0], ['#f3f8f4', 7, -6], ['#fffdf2', 12, -13]].forEach(function (q, k) {
      x.fillStyle = q[0];
      puffs.forEach(function (p) {
        var rr = p[2] * (1 - k * 0.15);
        if (k > 1 && p[1] > cy - h * 0.1) return;
        x.beginPath(); x.ellipse(p[0] + q[1], p[1] + q[2], rr * 1.15, rr, 0, 0, TAU); x.fill();
      });
    });
    var g = x.createLinearGradient(0, cy - h * 0.2, 0, cy + h * 0.2);
    g.addColorStop(0, 'rgba(159,205,220,0)'); g.addColorStop(1, 'rgba(159,205,220,.9)');
    x.save(); x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(cx - w, cy - h * 0.2, w * 2, h * 0.5); x.restore();
  }
  function tree(x, r, px, py, s, tones) {
    x.fillStyle = '#4b3b2a'; x.beginPath(); x.moveTo(px - 5 * s, py + 6); x.lineTo(px - 2.5 * s, py - 50 * s); x.lineTo(px + 3 * s, py - 50 * s); x.lineTo(px + 6 * s, py + 6); x.fill();
    tones.forEach(function (c, k) {
      x.fillStyle = c;
      for (var i = 0; i < 22 - k * 4; i++) {
        var a = r() * TAU, d = Math.sqrt(r()) * (34 - k * 6) * s;
        x.beginPath(); x.ellipse(px + Math.cos(a) * d * 1.15 + k * 4 * s, py - 76 * s + Math.sin(a) * d - k * 6 * s, (13 - k * 2.6) * s, (10 - k * 2.2) * s, a, 0, TAU); x.fill();
      }
    });
  }

  function build(res) {
    var r = Peg.rng(24);
    var far = ridge(590, [[1, 0.4, 46], [2, 2, 26], [5, 1, 9]]);
    var mid = ridge(676, [[1, 3.4, 40], [3, 0.6, 18], [4, 2.2, 8]]);
    var path = function () { return 760; };
    var out = {};
    out.clouds = plate(res * 0.75, function (x) {
      [[230, 560, 520, 330], [900, 590, 760, 230], [1430, 550, 460, 400]].forEach(function (c) {
        var st = r() * 1000;
        [-TW, 0, TW].forEach(function (o) { x.save(); x.translate(o, 0); cloud(x, Peg.rng(st), c[0], c[1], c[2], c[3]); x.restore(); });
      });
    });
    out.far = plate(res * 0.75, function (x) {
      land(x, far, '#5fae9b');
      gouache(x, r, 520, far, 260, ['#79c2a8', '#4b9b90', '#a6d9b4', '#3f8c86'], 46, 9);
      for (var i = 0; i < 26; i++) (function (px, s, st) {
        wrap(x, function () { tree(x, Peg.rng(st), px, far(px) + 10, s, ['#357a70', '#46917c', '#64ab8a']); });
      })(r() * TW, 0.32 + r() * 0.22, i + 3);
    });
    out.mid = plate(res, function (x) {
      land(x, mid, '#54a648');
      gouache(x, r, 900, mid, 260, ['#74bf4f', '#3f8f43', '#a2d45e', '#2f7d3f', '#c6e27a'], 40, 8);
      for (var i = 0; i < 9; i++) (function (px, s, st) {
        wrap(x, function () { tree(x, Peg.rng(st), px, mid(px) + 12, s, ['#1f6238', '#2f8042', '#57a54a', '#9ccb58']); });
      })((i + r() * 0.7) * TW / 9, 0.95 + r() * 0.7, i + 60);
    });
    out.near = plate(res, function (x) {
      land(x, path, '#e9c98a');
      gouache(x, r, 620, path, 130, ['#f6dfa8', '#d8ae68', '#fff0c4', '#c99a5a'], 60, 7);
      x.lineCap = 'round';
      for (var i = 0; i < 260; i++) (function (px, h, c) { // grass along the far edge of the path
        wrap(x, function () { x.strokeStyle = c; x.lineWidth = 4; x.beginPath(); x.moveTo(px, 766); x.quadraticCurveTo(px + 2, 758 - h * 0.6, px + (h % 9) - 4, 758 - h); x.stroke(); });
      })(r() * TW, 8 + r() * 22, ['#2f7d3f', '#54a648', '#8cc653'][i % 3]);
    });
    out.front = plate(res * 0.8, function (x) {
      x.lineCap = 'round';
      for (var i = 0; i < 420; i++) (function (px, h, c, lean) {
        wrap(x, function () { x.strokeStyle = c; x.lineWidth = 9; x.beginPath(); x.moveTo(px, 915); x.quadraticCurveTo(px, 915 - h * 0.6, px + lean, 915 - h); x.stroke(); });
      })(r() * TW, 40 + Math.pow(r(), 2) * 110, ['#12402b', '#1b5733', '#25683a'][i % 3], (r() - 0.4) * 46);
      for (i = 0; i < 16; i++) (function (px, py, c) {
        wrap(x, function () {
          x.strokeStyle = '#1b5733'; x.lineWidth = 5; x.beginPath(); x.moveTo(px, 915); x.lineTo(px + 6, py); x.stroke();
          x.fillStyle = c; for (var k = 0; k < 5; k++) { var a = k / 5 * TAU; x.beginPath(); x.ellipse(px + 6 + Math.cos(a) * 12, py + Math.sin(a) * 12, 10, 8, a, 0, TAU); x.fill(); }
          x.fillStyle = '#ffc93c'; x.beginPath(); x.arc(px + 6, py, 7, 0, TAU); x.fill();
        });
      })(r() * TW, 776 + r() * 60, i % 2 ? '#fff6ea' : '#ef6a4c');
    });
    return out;
  }

  function strip(ctx, img, scroll, w, h, dy) {
    var s = h / TH, tw = TW * s, x = -(((scroll * s) % tw) + tw) % tw;
    for (; x < w; x += tw) ctx.drawImage(img, x, dy, tw + 1, h);
  }

  /* ---------- the shot ---------- */

  // The 12-field chart every layout is drawn on.
  function fieldChart(ctx, cx, cy, u, color) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
    for (var i = 2; i <= 12; i += 2) ctx.rect(cx - i * u, cy - i * u * 0.72, i * u * 2, i * u * 1.44);
    ctx.moveTo(cx - 12 * u, cy); ctx.lineTo(cx + 12 * u, cy); ctx.moveTo(cx, cy - 12 * u * 0.72); ctx.lineTo(cx, cy + 12 * u * 0.72);
    ctx.moveTo(cx - 12 * u, cy - 12 * u * 0.72); ctx.lineTo(cx + 12 * u, cy + 12 * u * 0.72); ctx.moveTo(cx + 12 * u, cy - 12 * u * 0.72); ctx.lineTo(cx - 12 * u, cy + 12 * u * 0.72);
    ctx.stroke(); ctx.restore();
  }

  function draw(ctx, o) {
    var w = o.w, h = o.h, p = o.p, t = o.t, cx = o.focus[0], ground = h * 760 / TH + h * 0.055;
    var px = o.px || 1;
    if (!plates && p > 2.2) plates = build(clamp(h * px / TH, 0.5, 1.4));

    var show = seg(p, 5.05, 5.75);          // pull back into the cinema
    var fit = Math.min(w, h * 1.72), target = Math.min(w * 0.92, h * 1.2);
    var unit = clamp(h / 640, 0.62, 1.55) * (o.zoom || 1);
    var frameH = Math.min(h * 0.97, Math.max(fit / 1.85, h * 0.085 + 300 * unit)); // never crop the top of Peg
    var K = lerp(1, target / fit, show), scr = [w / 2, Math.max(h * 0.05 + frameH * target / fit / 2, h * 0.36)];
    cx = lerp(cx, w / 2, show);
    var regW = lerp(w, fit, show), regH = lerp(h, frameH, show), fy = lerp(h / 2, h * 0.985 - frameH / 2, show);
    ctx.save();
    if (show) {
      ctx.fillStyle = '#0b120e'; ctx.fillRect(0, 0, w, h);
      ctx.translate(w / 2, lerp(h / 2, scr[1], show)); ctx.scale(K, K); ctx.translate(-w / 2, -fy);
      ctx.beginPath(); ctx.rect(w / 2 - regW / 2, fy - regH / 2, regW, regH); ctx.clip();
    }

    var comp = seg(p, 3, 3.9), world = o.walk * 128;

    /* what is behind the character */
    ctx.fillStyle = '#fbfdf9'; ctx.fillRect(-w, -h, w * 3, h * 3);
    if (comp < 1) {
      fieldChart(ctx, cx, h * 0.52, Math.min(w, h * 1.3) / 27, 'rgba(47,125,63,.16)');
      ctx.strokeStyle = 'rgba(47,127,216,.4)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, ground + 1); ctx.lineTo(w, ground - 1); ctx.stroke();
      var checker = seg(p, 2, 2.5) * (1 - comp);
      if (checker > 0.01) { // painted cels are transparent
        ctx.fillStyle = 'rgba(20,32,26,' + 0.045 * checker + ')'; var q = 26;
        for (var gy = 0; gy < h / q; gy++) for (var gx = gy % 2; gx < w / q; gx += 2) ctx.fillRect(gx * q, gy * q, q, q);
      }
    }
    if (comp > 0 && plates) {
      var par = o.pointer || [0, 0];
      var e = function (a) { return back(clamp((p - 3 - a) / 0.42, 0, 1)); };
      var g = ctx.createLinearGradient(0, 0, 0, h * 0.86), warm = seg(p, 4.05, 4.5);
      g.addColorStop(0, '#2f95c4'); g.addColorStop(0.55, '#8fd3dc'); g.addColorStop(1, '#fff0c2');
      ctx.save(); ctx.globalAlpha = clamp((p - 3) / 0.25, 0, 1); ctx.fillStyle = g; ctx.fillRect(-w, -h, w * 3, h * 3);
      if (warm > 0) { // late afternoon
        var g3 = ctx.createLinearGradient(0, 0, 0, h * 0.86);
        g3.addColorStop(0, '#5a7fc4'); g3.addColorStop(0.42, '#c9a3c4'); g3.addColorStop(0.75, '#ffc08a'); g3.addColorStop(1, '#ffe2a6');
        ctx.globalAlpha = warm; ctx.fillStyle = g3; ctx.fillRect(-w, -h, w * 3, h * 3);
      }
      ctx.restore();
      strip(ctx, plates.clouds, world * 0.06 - par[0] * 6, w, h, (1 - e(0.3)) * -h * 0.9);
      strip(ctx, plates.far, world * 0.16 - par[0] * 14, w, h, (1 - e(0.22)) * h * 0.6);
      strip(ctx, plates.mid, world * 0.42 - par[0] * 26, w, h, (1 - e(0.12)) * h * 0.6);
      strip(ctx, plates.near, world - par[0] * 44, w, h, Math.max(0, 1 - e(0)) * h * 0.4);
    }

    /* the character, on twos */
    var step = Math.floor(o.walk * 12) / 12, n = ((Math.floor(o.walk * 12) % 12) + 12) % 12;
    var hero = Peg.walk(step), wave = seg(p, 5.3, 5.8);
    if (wave > 0) hero = Peg.mix(hero, Peg.hold(t, { mouth: 'grin', gripR: 'open', handR: [92, -128 + Math.sin(t * 9) * 8, Math.sin(t * 9) * 0.35], look: [0, 0.1] }), wave);
    hero.num = 'A' + (n + 1);
    var seed = n + 1 + Math.floor(t * 8) % 3 * 20;
    function peg(style, extra) {
      ctx.save(); ctx.translate(cx, ground); ctx.scale(unit * 1.75, unit * 1.75);
      Peg.draw(ctx, hero, Object.assign({ style: style, seed: seed, colors: o.colors }, extra)); ctx.restore();
    }
    function ghost(d, tint, a) {
      var g2 = Peg.walk(step + d / 12);
      ctx.save(); ctx.translate(cx + d * 14 * unit, ground); ctx.scale(unit * 1.75, unit * 1.75);
      Peg.draw(ctx, g2, { tint: tint, seed: n + d + 7, alpha: a }); ctx.restore();
    }
    var onion = o.onion == null ? 1 - seg(p, 0.85, 1.05) : +o.onion; // rough drawings show their neighbours unless told not to
    if (comp > 0.4) { ctx.save(); ctx.globalAlpha = 0.28 * comp; ctx.fillStyle = '#5b3f1a'; ctx.beginPath(); ctx.ellipse(cx, ground + 3, 92 * unit, 11 * unit, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    if (onion > 0.02) { ghost(-2, '#e8452c', 0.34 * onion); ghost(2, '#2f9a48', 0.34 * onion); }

    if (p < 1.02) peg('rough');
    else if (p < 1.98) { // the scanner head passes, and pencil turns into line
      var sx = lerp(-40, w + 40, clamp((p - 1.08) / 0.8, 0, 1));
      ctx.save(); ctx.beginPath(); ctx.rect(sx, 0, w * 2, h); ctx.clip(); peg('rough'); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(-w, 0, sx + w, h); ctx.clip(); ctx.fillStyle = '#ffffff'; ctx.fillRect(-w, 0, w * 2, h); peg('line'); ctx.restore();
      var gl = ctx.createLinearGradient(sx - 90, 0, sx + 26, 0);
      gl.addColorStop(0, 'rgba(126,224,120,0)'); gl.addColorStop(0.78, 'rgba(126,224,120,.42)'); gl.addColorStop(0.8, '#ffffff'); gl.addColorStop(0.88, '#ffffff'); gl.addColorStop(1, 'rgba(126,224,120,0)');
      ctx.fillStyle = gl; ctx.fillRect(sx - 90, 0, 116, h);
    } else {
      var fill = clamp((p - 2.12) / 0.6, 0, 1);
      if (fill < 1) {
        peg('line');
        var ly = lerp(ground + 14, ground - 330 * unit, fill);
        ctx.save(); ctx.beginPath(); ctx.moveTo(-20, h * 2);
        for (var i = -20; i <= w + 20; i += 16) ctx.lineTo(i, ly + Math.sin(i / 38 + t * 5) * 6 + Math.sin(i / 17 - t * 7) * 2.5);
        ctx.lineTo(w + 20, h * 2); ctx.closePath(); ctx.clip(); peg('paint'); ctx.restore();
      } else peg('paint');
    }

    if (comp > 0 && plates) strip(ctx, plates.front, world * 1.55 - (o.pointer ? o.pointer[0] * 80 : 0), w, h, Math.max(0, 1 - back(clamp((p - 3.4) / 0.42, 0, 1))) * h * 0.3 + h * 0.055);

    /* effects */
    var fx = seg(p, 4.1, 4.5);
    if (fx > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.5 * fx;
      var m = ctx.createLinearGradient(0, 0, 0, h); m.addColorStop(0, '#ffe6d0'); m.addColorStop(0.6, '#ffb27a'); m.addColorStop(1, '#a86f9a');
      ctx.fillStyle = m; ctx.fillRect(-w, -h, w * 3, h * 3); ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      var lx = cx + h * 0.62, ly2 = -h * 0.12, R = h * 1.05;
      var sun = ctx.createRadialGradient(lx, ly2, 0, lx, ly2, R); sun.addColorStop(0, 'rgba(255,196,96,' + 0.62 * fx + ')'); sun.addColorStop(0.35, 'rgba(255,140,50,' + 0.24 * fx + ')'); sun.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = sun; ctx.fillRect(-w, -h, w * 3, h * 3);
      for (var s = 0; s < 7; s++) { // shafts, breathing slowly
        var a0 = 1.72 + s * 0.17 + Math.sin(t * 0.3 + s) * 0.02, wd = 0.03 + (s % 3) * 0.02, L = h * 1.9, al = (0.10 + 0.09 * Math.sin(t * 0.7 + s * 2)) * fx;
        var sg = ctx.createRadialGradient(lx, ly2, 0, lx, ly2, L); sg.addColorStop(0, 'rgba(255,186,84,' + al * 2.6 + ')'); sg.addColorStop(1, 'rgba(255,170,80,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(lx, ly2); ctx.lineTo(lx + Math.cos(a0 - wd) * L, ly2 + Math.sin(a0 - wd) * L); ctx.lineTo(lx + Math.cos(a0 + wd) * L, ly2 + Math.sin(a0 + wd) * L); ctx.fill();
      }
      for (var d = 0; d < 34; d++) { // dust in the light
        var dx = ((d * 137.5 + t * (9 + d % 5 * 4)) % (w + 40)) - 20, dy = (d * 71.3 + Math.sin(t * 0.6 + d) * 24) % (h * 0.86), rr = 1 + d % 3;
        ctx.fillStyle = 'rgba(255,236,180,' + (0.3 + 0.3 * Math.sin(t * 1.4 + d)) * fx + ')'; ctx.beginPath(); ctx.arc(dx, dy, rr, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // wavy glass sliding across, once
      var gx0 = lerp(-0.35, 1.2, clamp((p - 4.6) / 0.36, 0, 1)) * w, gw = Math.min(w * 0.3, 380);
      if (!show && o.canvas && gx0 > -gw && gx0 < w) {
        var ax = Math.max(0, gx0), aw = Math.min(w, gx0 + gw) - ax;
        if (aw > 4) {
          for (var y = 0; y < h; y += 3) {
            var off = Math.sin(y / 26 + t * 3) * 11 + Math.sin(y / 9 + t * 2) * 4, src = clamp(ax + off, 0, w - aw);
            ctx.drawImage(o.canvas, src * px, y * px, aw * px, 3 * px, ax, y, aw, 3);
          }
          ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3; ctx.strokeRect(gx0, -10, gw, h + 20);
          ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(gx0, 0, gw, h);
        }
      }
    }
    ctx.restore();

    if (show > 0) house(ctx, o, show, K, scr, regW * K, regH * K);
    return { ground: ground, screen: show > 0.95 ? [scr[0] - regW * K / 2, scr[1] - regH * K / 2, regW * K, regH * K] : null };
  }

  // A full house: every seat taken by a sheet of paper, screen light coming through the peg holes.
  function house(ctx, o, show, K, scr, sw, sh) {
    var w = o.w, h = o.h, t = o.t;
    ctx.save(); ctx.globalAlpha = show;
    var g = ctx.createRadialGradient(scr[0], scr[1] + sh * 0.5, 0, scr[0], scr[1] + sh * 0.5, w * 0.6);
    g.addColorStop(0, 'rgba(255,190,110,.22)'); g.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(0, scr[1] + sh * 0.5, w, h);
    ctx.globalCompositeOperation = 'source-over';
    for (var row = 0; row < 3; row++) {
      var s = (0.5 + row * 0.26) * clamp(h / 760, 0.62, 1.4), gap = 158 * s, y = lerp(h * 1.3, scr[1] + sh / 2 + (h - scr[1] - sh / 2) * (0.40 + row * 0.33), ease(clamp(show * 1.5 - row * 0.2, 0, 1)));
      var shade = ['#26362c', '#16211b', '#0a100d'][row], n = Math.ceil(w / gap / 2) + 1;
      for (var i = -n; i <= n; i++) {
        var id = i * 7 + row * 13, x = w / 2 + (i + (row % 2 ? 0.5 : 0)) * gap, b = Math.sin(t * 1.7 + id) * 1.6 * s, rot = Math.sin(id * 3.1) * 0.05 + Math.sin(t * 0.8 + id) * 0.012;
        ctx.save(); ctx.translate(x, y + b); ctx.rotate(rot); ctx.scale(s, s);
        ctx.fillStyle = shade; ctx.beginPath(); ctx.moveTo(-62, -52); ctx.lineTo(38, -52); ctx.lineTo(62, -28); ctx.lineTo(62, 400); ctx.lineTo(-62, 400); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,205,130,' + [0.55, 0.4, 0.24][row] + ')'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-61, -30); ctx.lineTo(-61, -51); ctx.lineTo(38, -51); ctx.lineTo(61, -28); ctx.stroke();
        var blink = Math.sin(t * 0.9 + id * 1.7) > 0.985;
        ctx.fillStyle = 'rgba(255,206,130,' + [0.95, 0.85, 0.7][row] + ')';
        [-26, 26].forEach(function (e) { ctx.beginPath(); ctx.ellipse(e, -12, 13, blink ? 1 : 5, 0, 0, TAU); ctx.fill(); });
        ctx.beginPath(); ctx.arc(0, -12, 6.4, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  root.Stage = { draw: draw, fieldChart: fieldChart };
})(window);
