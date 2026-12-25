/*
 * Peg: a sheet of animation paper.
 *
 * The three peg holes punched in every sheet (slot, round, slot) are the face.
 * Everything is drawn in code on a 2D canvas, so there are no image files to edit.
 *
 *   Peg.draw(ctx, pose, { style: 'rough' | 'line' | 'ink' | 'paint', seed, colors })
 *
 * A pose is a plain object (see REST). Units are roughly pixels at scale 1:
 * the sheet is 124 x 100 and the ground is y = 0, with y pointing down.
 */
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;
  var INK = '#14201a';
  var W = 124, H = 100, LEG = 40;

  var COLORS = { sheet: '#ffffff', shade: '#d5e4d8', ear: '#eaf3ec', shoe: '#e8452c', shoeShade: '#b92f1c', glove: '#ffffff', ink: INK };

  var REST = {
    x: 0, y: 0, rot: 0, scale: 1, dir: 1,
    sq: 1,            // vertical squash (<1) and stretch (>1), volume preserved
    bend: 0,          // the top of the sheet lags behind the bottom
    curl: 0,          // the side edges lift or droop
    hip: LEG,         // height of the bottom edge above the ground
    limbs: 1,         // 0 hides arms and legs (a plain sheet of paper)
    footL: [-24, 0, 0], footR: [24, 0, 0],     // x, y, angle
    handL: [-84, -62, 0], handR: [84, -62, 0], // x, y, angle
    gripL: 'mitt', gripR: 'mitt',
    eye: 1,           // 0 is the bare slot, 1 is open, 1.4 is startled
    look: [0, 0],
    mouth: 'smile',   // smile | grin | oh | flat | wobble | none
    brow: 0,
    ear: 0,           // the dog-eared corner: 0 folded in, 1 flipped up
    num: ''           // drawing number pencilled in the corner
  };

  /* ---------- small maths ---------- */

  function rng(seed) {
    var s = (seed * 9301 + 49297) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t * t * (3 - 2 * t); }

  function mix(a, b, t) {
    var out = {}, k;
    for (k in REST) {
      var p = a[k] === undefined ? REST[k] : a[k], q = b[k] === undefined ? REST[k] : b[k];
      if (typeof p === 'number') out[k] = lerp(p, q, t);
      else if (Array.isArray(p)) out[k] = p.map(function (v, i) { return lerp(v, q[i], t); });
      else out[k] = t < 0.5 ? p : q;
    }
    return out;
  }
  function pose(o) {
    var out = {}, k;
    for (k in REST) out[k] = o && o[k] !== undefined ? o[k] : (Array.isArray(REST[k]) ? REST[k].slice() : REST[k]);
    return out;
  }

  // Catmull-Rom through a few hand-placed points.
  function spline(pts, closed, steps) {
    var n = pts.length, out = [], i, j;
    steps = steps || 8;
    var last = closed ? n : n - 1;
    for (i = 0; i < last; i++) {
      var p0 = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], p1 = pts[i],
          p2 = pts[(i + 1) % n], p3 = pts[closed ? (i + 2) % n : Math.min(i + 2, n - 1)];
      for (j = 0; j < steps; j++) {
        var t = j / steps, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    if (!closed) out.push(pts[n - 1]);
    return out;
  }
  function place(pts, x, y, a, sx, sy) {
    var c = Math.cos(a), s = Math.sin(a);
    return pts.map(function (p) {
      var px = p[0] * (sx || 1), py = p[1] * (sy || 1);
      return [x + px * c - py * s, y + px * s + py * c];
    });
  }

  /* ---------- the pens ---------- */

  function trace(ctx, pts, closed) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
  }

  // A brush line: a filled ribbon whose width swells and thins along its length.
  function brush(ctx, pts, w, closed, r, taper) {
    var n = pts.length, L = [], R = [], i;
    if (n < 2) return;
    var ph = r() * TAU, ph2 = r() * TAU, amp = 0.16 + r() * 0.1;
    for (i = 0; i < n; i++) {
      var a = pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], b = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, u = i / (closed ? n : n - 1);
      var k = 1 + amp * Math.sin(u * TAU + ph) + 0.1 * Math.sin(u * TAU * 3 + ph2);
      if (taper && !closed) k *= Math.min(1, 0.35 + 2.6 * Math.min(u, 1 - u));
      var h = w * k / 2;
      L.push([pts[i][0] - dy / d * h, pts[i][1] + dx / d * h]);
      R.push([pts[i][0] + dy / d * h, pts[i][1] - dx / d * h]);
    }
    ctx.beginPath();
    ctx.moveTo(L[0][0], L[0][1]);
    for (i = 1; i < n; i++) ctx.lineTo(L[i][0], L[i][1]);
    if (closed) { ctx.closePath(); ctx.moveTo(R[n - 1][0], R[n - 1][1]); }
    for (i = n - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
    ctx.closePath();
    ctx.fill();
    if (!closed && !taper) {
      ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], w * 0.46, 0, TAU);
      ctx.arc(pts[n - 1][0], pts[n - 1][1], w * 0.46, 0, TAU); ctx.fill();
    }
  }

  // Searching pencil: several loose passes that never quite agree.
  function pencil(ctx, pts, closed, r, color, passes, spread, w, alpha) {
    ctx.strokeStyle = color;
    ctx.lineCap = ctx.lineJoin = 'round';
    var n = pts.length;
    for (var p = 0; p < passes; p++) {
      var ox = (r() - 0.5) * spread, oy = (r() - 0.5) * spread, ph = r() * TAU, f = 1 + r() * 2;
      var start = closed ? Math.floor(r() * n) : 0, over = closed ? Math.floor(n * 0.08) : 0;
      ctx.globalAlpha = alpha * (0.6 + r() * 0.5);
      ctx.lineWidth = w * (0.7 + r() * 0.6);
      ctx.beginPath();
      for (var i = 0; i < n + over; i++) {
        var q = pts[(start + i) % n], u = i / n;
        if (!closed && i >= n) break;
        var wob = Math.sin(u * TAU * f + ph) * spread * 0.4;
        if (i) ctx.lineTo(q[0] + ox + wob, q[1] + oy - wob * 0.7); else ctx.moveTo(q[0] + ox + wob, q[1] + oy - wob * 0.7);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- drawing ---------- */

  function draw(ctx, p, opt) {
    opt = opt || {};
    var style = opt.style || 'ink';
    var c = Object.assign({}, COLORS, opt.colors);
    var r = rng(opt.seed || 1);
    var boil = opt.boil === undefined ? 1 : opt.boil;
    var tint = opt.tint;                 // single colour, for onion skins
    var rough = style === 'rough', line = style === 'line';
    var lw = opt.weight || 3.6;
    p = pose(p);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scale * p.dir, p.scale);
    if (p.rot) { ctx.translate(0, -p.hip - H / 2); ctx.rotate(p.rot); ctx.translate(0, p.hip + H / 2); }
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;

    var sy = p.sq, sx = 1 / Math.sqrt(Math.max(0.2, p.sq)), hip = p.hip;
    var jx = (r() - 0.5) * boil, jy = (r() - 0.5) * boil;

    // Paper space: u is -1..1 across, v is 0 (top) to 1 (bottom).
    function S(u, v) {
      var up = 1 - v;
      return [
        u * W / 2 * sx * (1 - 0.03 * up) + p.bend * up * up * 0.9 + jx * up,
        -hip - up * H * sy + p.curl * u * u * (0.4 + up * 0.6) + Math.abs(p.bend) * up * up * 0.12 + jy * up
      ];
    }
    function edge(u0, v0, u1, v1, n) {
      var out = [];
      for (var i = 0; i < n; i++) out.push(S(lerp(u0, u1, i / n), lerp(v0, v1, i / n)));
      return out;
    }

    function fillShape(pts, color) {
      if (tint) return;
      trace(ctx, pts, true);
      if (rough) { ctx.save(); ctx.globalAlpha *= 0.82; ctx.fillStyle = opt.paper || '#fbfdf9'; ctx.fill(); ctx.restore(); return; }
      ctx.fillStyle = line ? '#ffffff' : color;
      ctx.fill();
    }
    function outline(pts, w, closed, taper) {
      if (rough || tint) {
        if (tint) { pencil(ctx, pts, closed, r, tint, 1, 0.6, 1.5, opt.alpha === undefined ? 0.7 : opt.alpha); return; }
        pencil(ctx, pts, closed, r, '#2f7fd8', 2, 4.2, 1.5, 0.42);
        pencil(ctx, pts, closed, r, '#2a2f2c', 2, 1.7, 1.25, 0.72);
        return;
      }
      ctx.fillStyle = c.ink;
      brush(ctx, pts, line ? Math.min(w, 2.1) : w, closed, r, taper);
    }

    function hose(a, b, len, side, w) {
      // Rubber hose: whatever length is left over becomes the curve.
      var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      var slack = Math.sqrt(Math.max(0, len * len - d * d)) * 0.78 + 3;
      var mx = (a[0] + b[0]) / 2 - dy / d * slack * side, my = (a[1] + b[1]) / 2 + dx / d * slack * side;
      var pts = [];
      for (var i = 0; i <= 14; i++) {
        var t = i / 14, q = 1 - t;
        pts.push([q * q * a[0] + 2 * q * t * mx + t * t * b[0], q * q * a[1] + 2 * q * t * my + t * t * b[1]]);
      }
      if (rough || tint || line) {
        [-w / 2, w / 2].forEach(function (o) {
          outline(pts.map(function (pt, i) {
            var A = pts[Math.max(0, i - 1)], B = pts[Math.min(14, i + 1)], ex = B[0] - A[0], ey = B[1] - A[1], e = Math.hypot(ex, ey) || 1;
            return [pt[0] - ey / e * o, pt[1] + ex / e * o];
          }), 1.8, false);
        });
      } else {
        ctx.fillStyle = c.ink;
        brush(ctx, pts, w, false, r);
      }
      return Math.atan2(b[1] - my, b[0] - mx);
    }

    function shoe(f, side) {
      var facing = f[3] === undefined ? side : f[3];
      var body = spline([[-13, -1], [-13, -11], [-5, -16], [4, -14], [15, -13], [24, -6], [22, 0], [4, 1]], true, 6);
      var pts = place(body, f[0], f[1], f[2], facing, 1);
      fillShape(pts, c.shoe);
      if (!rough && !line && !tint) {
        trace(ctx, place(spline([[-13, -1], [-12, -6], [2, -5], [22, -4], [22, 0], [4, 1]], true, 5), f[0], f[1], f[2], facing, 1), true);
        ctx.fillStyle = c.shoeShade; ctx.fill();
        trace(ctx, place(spline([[8, -10.5], [14, -10.5], [17, -8]], false, 4), f[0], f[1], f[2], facing, 1), false);
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.stroke();
      }
      outline(pts, lw * 0.95, true);
    }

    var GRIPS = {
      mitt: [[-7, -3], [-9, 6], [-7, 14], [0, 18], [7, 15], [9, 7], [14, 3], [12, -3], [7, -1], [4, -5]],
      open: [[-6, -4], [-11, 2], [-19, 5], [-18, 10], [-10, 10], [-13, 20], [-8, 22], [-3, 14], [0, 24], [5, 23], [5, 13], [12, 19], [15, 15], [9, 6], [8, -2], [3, -5]],
      point: [[-6, -4], [-9, 4], [-6, 12], [-1, 13], [-1, 25], [4, 26], [6, 13], [10, 8], [9, 0], [4, -5]],
      fist: [[-7, -4], [-10, 4], [-7, 12], [1, 14], [9, 11], [11, 3], [7, -3], [2, -5]]
    };
    function glove(h, grip, side, armAngle) {
      var pts = place(spline(GRIPS[grip] || GRIPS.mitt, true, 5), h[0], h[1], armAngle - Math.PI / 2 + h[2], side, 1);
      fillShape(pts, c.glove);
      outline(pts, lw * 0.85, true);
      if (grip === 'mitt' || grip === 'fist') {
        [[-2.5, 0], [2.5, 0]].forEach(function (q) {
          outline(place([[q[0], 8], [q[0] * 1.05, 12.5]], h[0], h[1], armAngle - Math.PI / 2 + h[2], side, 1), 1.7, false);
        });
      }
    }

    var k = clamp(p.limbs, 0, 1);
    function limb(from, to) { return [lerp(from[0], to[0], k), lerp(from[1], to[1], k), to[2] || 0, to[3]]; }

    /* legs, then the far arm, then the sheet, then the near arm */
    if (k > 0.02) {
      [['footL', -1, -0.34], ['footR', 1, 0.34]].forEach(function (q) {
        var root0 = S(q[2], 0.97), f = limb(root0, p[q[0]]);
        hose(root0, [f[0] - 1 * q[1], f[1] - 12 * k], LEG * k, -q[1] * 0.8, 6.4);
        shoe([f[0], f[1], f[2], f[3]], q[1]);
      });
      var sh = S(-0.94, 0.56), hl = limb(sh, p.handL);
      var al = hose(sh, hl, 52 * k, 0.8, 6);
      glove(hl, p.gripL, -1, al);
    }

    /* the sheet, with its dog-eared corner cut away */
    var fu = 0.7, fv = 0.33;
    var body = [].concat(edge(-1, 0, fu, 0, 14), edge(fu, 0, 1, fv, 6), edge(1, fv, 1, 1, 9), edge(1, 1, -1, 1, 16), edge(-1, 1, -1, 0, 12));
    if (rough && !tint) {
      // construction lines
      pencil(ctx, [S(-1.15, 0.5), S(1.12, 0.48)], false, r, '#2f7fd8', 1, 2, 1, 0.35);
      pencil(ctx, [S(0.02, -0.16), S(0, 1.1)], false, r, '#2f7fd8', 1, 2, 1, 0.35);
    }
    fillShape(body, c.sheet);
    if (!rough && !line && !tint) {
      // cel shadow: one hard-edged shape along the bottom and the trailing edge
      ctx.save(); trace(ctx, body, true); ctx.clip();
      trace(ctx, [].concat(edge(-1, 0.1, -0.88, 0.8, 8), edge(-0.88, 0.8, -0.6, 0.88, 4), edge(-0.6, 0.88, 1, 0.86, 12), [S(1.1, 1.1), S(-1.1, 1.1), S(-1.1, 0)]), true);
      ctx.fillStyle = c.shade; ctx.fill(); ctx.restore();
    } else if (rough && !tint) {
      // shadow side marked in blue pencil, the way key drawings are
      for (var hh = 0; hh < 11; hh++) pencil(ctx, [S(-0.86 + hh * 0.16, 0.98), S(-0.76 + hh * 0.16, 0.86)], false, r, '#2f7fd8', 1, 1, 1.1, 0.45);
      pencil(ctx, edge(-0.86, 0.86, 0.98, 0.84, 10), false, r, '#e8452c', 1, 1, 1, 0.55);
    } else if (line) {
      ctx.fillStyle = '#2f6fe0'; brush(ctx, edge(-0.92, 0.88, 0.99, 0.86, 14), 1.4, false, r);
      ctx.fillStyle = INK;
    }
    outline(body, lw, true);

    /* the folded corner */
    var A = S(fu, 0), B = S(1, fv), tipIn = S(fu + 0.02, fv - 0.02), tipOut = S(1.04, -0.1);
    var tip = [lerp(tipIn[0], tipOut[0], p.ear), lerp(tipIn[1], tipOut[1], p.ear) - Math.sin(clamp(p.ear, 0, 1) * Math.PI) * 10];
    var flap = [].concat(spline([A, [(A[0] + tip[0]) / 2 - 1.5, (A[1] + tip[1]) / 2 + 1.5], tip], false, 5), spline([tip, [(B[0] + tip[0]) / 2 - 1.5, (B[1] + tip[1]) / 2 + 1.5], B], false, 5));
    fillShape(flap, c.ear);
    outline(flap, lw * 0.85, true);

    /* the face: slot, round, slot */
    var fx = p.look[0], fy = p.look[1];
    var shiftU = fx * 0.1, shiftV = fy * 0.05;
    var lid = clamp(p.eye, 0, 1.6);
    function eye(u) {
      var hw = lerp(12.5, 8.6, clamp(lid, 0, 1)) + Math.max(0, lid - 1) * 4, hh2 = lerp(3.6, 14.5, Math.min(lid, 1)) + Math.max(0, lid - 1) * 12;
      var m = S(u + shiftU, 0.47 + shiftV), up = S(u + shiftU, 0.37 + shiftV);
      var a = Math.atan2(up[1] - m[1], up[0] - m[0]) + Math.PI / 2;
      var cy = m[1] - Math.max(0, hh2 - 3.6) * 0.72;
      var pts = [], i, rad = Math.min(hw, hh2);
      for (i = 0; i < 28; i++) {
        var t = i / 28 * TAU, cx = Math.cos(t), sn = Math.sin(t);
        pts.push([(hw - rad) * Math.sign(cx) + cx * rad, (hh2 - rad) * Math.sign(sn) + sn * rad]);
      }
      pts = place(pts, m[0], cy, a, 1, Math.min(1.1, sy));
      if (rough || tint) {
        outline(pts, 2, true);
        if (!tint && lid > 0.5) { // scribbled in, not filled
          var zig = [];
          for (i = 0; i < 9; i++) zig.push([m[0] + (i % 2 ? 1 : -1) * hw * 0.62, cy - hh2 * 0.72 + i / 8 * hh2 * 1.44]);
          pencil(ctx, zig, false, r, '#2a2f2c', 3, 2.4, 2, 0.6);
        }
        return;
      }
      trace(ctx, pts, true); ctx.fillStyle = c.ink; ctx.fill();
      if (lid > 0.45) {
        // pie cut, pointing away from where Peg is looking
        ctx.save(); trace(ctx, pts, true); ctx.clip();
        var hx = m[0] + fx * 3 + 2, hy = cy + fy * 5, ang = Math.atan2(-0.8 - fy * 0.5, 0.75 - fx * 0.5);
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.arc(hx, hy, 40, ang - 0.36, ang + 0.36); ctx.closePath();
        ctx.fillStyle = line ? '#fff' : c.sheet; ctx.fill(); ctx.restore();
      }
      if (p.brow && lid > 0.4) {
        var bs = u < 0 ? 1 : -1;
        outline([[m[0] - 9, cy - hh2 - 6 + p.brow * 4 * bs], [m[0] + 9, cy - hh2 - 6 - p.brow * 4 * bs]], 3, false);
      }
    }
    eye(-0.42); eye(0.42);
    var nose = S(shiftU * 1.35, 0.47 + shiftV * 1.3);
    var nosePts = []; for (var ni = 0; ni < 18; ni++) nosePts.push([nose[0] + Math.cos(ni / 18 * TAU) * 5.4, nose[1] + Math.sin(ni / 18 * TAU) * 5.4]);
    if (rough || tint) outline(nosePts, 2, true); else { trace(ctx, nosePts, true); ctx.fillStyle = c.ink; ctx.fill(); }

    function M(u, v) { return S(u + shiftU * 1.2, v + shiftV); }
    if (p.mouth === 'smile') {
      outline(spline([M(-0.2, 0.63), M(-0.1, 0.705), M(0.03, 0.72), M(0.16, 0.69), M(0.26, 0.6)], false, 6), 2.9, false, true);
      outline([M(0.225, 0.585), M(0.3, 0.625)], 2.4, false);
    } else if (p.mouth === 'grin') {
      var g = spline([M(-0.26, 0.61), M(0, 0.655), M(0.28, 0.6), M(0.2, 0.77), M(0.02, 0.84), M(-0.17, 0.77)], true, 6);
      if (!rough && !tint && !line) {
        trace(ctx, g, true); ctx.fillStyle = '#5b1512'; ctx.fill(); ctx.save(); ctx.clip();
        var tg = M(0.03, 0.86); ctx.beginPath(); ctx.ellipse(tg[0], tg[1], 13, 9, 0, 0, TAU); ctx.fillStyle = '#ff7a62'; ctx.fill(); ctx.restore();
      }
      outline(g, 2.7, true);
    } else if (p.mouth === 'oh') {
      var o = M(0.02, 0.72), op = []; for (var oi = 0; oi < 18; oi++) op.push([o[0] + Math.cos(oi / 18 * TAU) * 6.5, o[1] + Math.sin(oi / 18 * TAU) * 8.5]);
      if (!rough && !tint) { trace(ctx, op, true); ctx.fillStyle = line ? '#fff' : '#5b1512'; ctx.fill(); }
      outline(op, 2.6, true);
    } else if (p.mouth === 'flat') {
      outline([M(-0.12, 0.68), M(0.14, 0.675)], 2.8, false);
    } else if (p.mouth === 'wobble') {
      outline(spline([M(-0.2, 0.69), M(-0.1, 0.65), M(0, 0.69), M(0.1, 0.65), M(0.2, 0.69)], false, 5), 2.7, false);
    }

    /* drawing number, pencilled top left and circled */
    if (p.num !== '' && !tint) {
      var np = S(-0.8, 0.135);
      ctx.save();
      ctx.translate(np[0], np[1]); ctx.scale(p.dir, 1); ctx.rotate(-0.08);
      ctx.fillStyle = ctx.strokeStyle = rough ? '#2a2f2c' : '#3a8f49';
      ctx.font = '600 11px "Yusei Magic", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.num, 0, 0.6);
      ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(0, 0, 10, 8, 0, 0.3, TAU + 0.1); ctx.stroke();
      ctx.restore();
    }

    if (k > 0.02) {
      var sr = S(0.94, 0.58), hr = limb(sr, p.handR);
      var ar = hose(sr, hr, 52 * k, -0.8, 6);
      glove(hr, p.gripR, 1, ar);
    }
    ctx.restore();
  }

  /* ---------- acting ---------- */

  // One full stride. t runs 0..1. Contact, down, passing, up.
  function walk(t, o) {
    o = o || {};
    var stride = o.stride || 34;
    function foot(q) {
      q = ((q % 1) + 1) % 1;
      if (q < 0.55) { // planted: slides back at ground speed
        var s = q / 0.55;
        return [lerp(stride, -stride, s), 0, s < 0.14 ? lerp(-0.45, 0, s / 0.14) : s > 0.78 ? lerp(0, 0.6, (s - 0.78) / 0.22) : 0, 1];
      }
      var a = (q - 0.55) / 0.45, e = ease(a);
      return [lerp(-stride, stride, e), -Math.sin(a * Math.PI) * 17, lerp(0.85, -0.45, e), 1];
    }
    var beat = t * 2 * TAU, bob = Math.cos(beat - 0.9);
    var sw = Math.sin(t * TAU + 1.35), drag = Math.sin(t * TAU + 0.7);
    return pose({
      hip: LEG - 3.5 - bob * 5, sq: 1 - bob * 0.055,
      bend: -7 + Math.sin(beat + 0.2) * 5, curl: Math.sin(beat - 1.1) * 3.5, rot: 0.035 + Math.sin(t * TAU) * 0.035,
      footL: foot(t), footR: foot(t + 0.5),
      handL: [-66 - sw * 26, -46 - Math.abs(sw) * 10, drag * 0.5], handR: [66 - sw * 26, -46 - Math.abs(sw) * 10, drag * 0.5],
      look: [0.8, 0], ear: 0.12 + 0.16 * (1 + Math.sin(beat - 1.9)), mouth: 'smile',
      eye: 1
    });
  }

  function hold(t, o) { // a moving hold: breathing, blinking, never frozen
    o = o || {};
    var b = Math.sin(t * 2.4), blink = (t % 3.7) > 3.58 || (t % 5.3) > 5.2;
    return pose(Object.assign({
      sq: 1 + b * 0.018, bend: Math.sin(t * 1.3) * 2.2, curl: b * 1.1, ear: 0.06 + 0.05 * Math.sin(t * 2.4 - 1),
      handL: [-80, -52 + b * 1.6, 0], handR: [80, -52 + b * 1.6, 0], eye: blink ? 0 : 1
    }, o));
  }

  // The eight drawings on the exposure sheet toy: a jump, broken down.
  var JUMP = [
    { mouth: 'smile' },
    { hip: 20, sq: 0.72, handL: [-88, -26, -0.6], handR: [88, -26, 0.6], look: [0, -0.8], mouth: 'flat', ear: 0.1, curl: 5 },
    { y: -34, hip: 54, sq: 1.26, footL: [-16, 6, 0.5], footR: [16, 6, 0.5], handL: [-74, -132, 0], handR: [74, -132, 0], gripL: 'open', gripR: 'open', look: [0, -1], mouth: 'oh', ear: 0, curl: 9, eye: 1.15 },
    { y: -98, hip: 32, sq: 0.95, footL: [-32, -10, -0.3], footR: [32, -10, 0.3], handL: [-90, -108, 0], handR: [90, -108, 0], gripL: 'open', gripR: 'open', mouth: 'grin', ear: 0.55, curl: 2, eye: 1.1 },
    { y: -40, hip: 50, sq: 1.2, footL: [-22, 2, 0.2], footR: [22, 2, -0.2], handL: [-78, -134, 0], handR: [78, -134, 0], gripL: 'open', gripR: 'open', look: [0, 1], mouth: 'oh', ear: 1, curl: -10, eye: 1.25 },
    { hip: 12, sq: 0.52, footL: [-36, 0, 0], footR: [36, 0, 0], handL: [-100, -10, -0.8], handR: [100, -10, 0.8], gripL: 'open', gripR: 'open', mouth: 'wobble', eye: 0, ear: 0.2, curl: 12 },
    { hip: 47, sq: 1.1, handL: [-86, -84, 0], handR: [86, -84, 0], gripL: 'open', gripR: 'open', mouth: 'smile', ear: 0.6, curl: -4, eye: 1.05 },
    { hip: 36, sq: 0.95, handL: [-82, -46, 0], handR: [82, -46, 0], mouth: 'grin', ear: 0.2, curl: 1 }
  ].map(pose);

  // Paper aeroplane, nose pointing along +x.
  function plane(ctx, x, y, a, s, roll, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
    var up = Math.cos(roll || 0);
    ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = INK;
    function tri(q, f) { trace(ctx, q, true); ctx.fillStyle = f; ctx.fill(); ctx.stroke(); }
    tri([[62, 0], [-48, -34 * up - 6], [-34, 0]], '#d5e4d8');
    tri([[62, 0], [-34, 0], [-30, 20]], '#b9cfbf');
    tri([[62, 0], [-50, 18 * up], [-34, 0]], color || '#ffffff');
    ctx.fillStyle = INK; // still Peg: the holes ride along on the wing
    ctx.beginPath(); ctx.ellipse(6, 2.2 * up, 5, 1.6, 0.1, 0, TAU); ctx.ellipse(-9, 3.4 * up, 2.2, 1.6, 0, 0, TAU); ctx.ellipse(-24, 4.8 * up, 5, 1.6, 0.1, 0, TAU); ctx.fill();
    ctx.restore();
  }

  root.Peg = {
    draw: draw, pose: pose, mix: mix, walk: walk, hold: hold, plane: plane, JUMP: JUMP, REST: REST,
    rng: rng, spline: spline, brush: brush, trace: trace, lerp: lerp, clamp: clamp, ease: ease, INK: INK, W: W, H: H, LEG: LEG
  };
})(window);
