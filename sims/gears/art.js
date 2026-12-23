// Drawing for "Gear workshop". Canvas only: no state, no DOM, no text.
const GearArt = (() => {
  'use strict';

  const TAU = Math.PI * 2;
  const PAINT = '#ffd43b', PAINT_EDGE = '#ff7a00', HOLE = 'rgba(8,12,24,0.45)';
  const paths = new Map();

  function path(points) {
    const p = new Path2D();
    points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.closePath();
    return p;
  }

  // The toothed outline in module units.
  function outlinePath(N, detail) {
    const key = N + ':' + detail;
    if (!paths.has(key)) paths.set(key, path(Teeth.outline(N, detail)));
    return paths.get(key);
  }

  // Tooth 0, painted from its tip well into the wheel. half: half width of the stripe, modules.
  function paintPath(N, detail, inner, half) {
    const all = Teeth.outline(N, detail);
    const tooth = all.slice(0, all.length / N - detail);   // without the gap after it
    return path([...tooth, [inner, half], [inner, -half]]);
  }

  function disc(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // A wheel centred on (x, y), m pixels per module. blur: the teeth pass too fast to draw them.
  // alpha: how see-through the body is (the painted tooth stays solid).
  function wheel(ctx, x, y, m, o) {
    const { teeth: N, angle, color, blur = false, alpha = 1, detail = 6, holes = true, wedge = 0 } = o;
    const w = Teeth.wheel(N);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(m, m);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1 / m;
    ctx.lineJoin = 'round';
    if (blur) {
      disc(ctx, 0, 0, w.root, color);
      ctx.globalAlpha = alpha * 0.45;
      ctx.beginPath();
      ctx.arc(0, 0, w.tip, 0, TAU);
      ctx.arc(0, 0, w.root, 0, TAU, true);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = alpha;
    } else {
      const p = outlinePath(N, detail);
      ctx.fill(p);
      ctx.stroke(p);
    }
    const hub = Math.max(Math.min(w.r * 0.22, 3), Math.min(3 / m, w.r * 0.3));
    if (holes && w.r * m > 24) {
      const n = N > 16 ? 5 : 4;
      const at = w.root * 0.6, size = Math.min(w.root * 0.22, at * Math.sin(Math.PI / n) * 0.75);
      if (blur) {                             // holes would seem to turn backwards too
        ctx.strokeStyle = 'rgba(8,12,24,0.25)';
        ctx.lineWidth = 2 * size;
        ctx.beginPath();
        ctx.arc(0, 0, at, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1 / m;
      } else {
        for (let i = 0; i < n; i++) {
          const a = TAU * (i + 0.5) / n;
          disc(ctx, at * Math.cos(a), at * Math.sin(a), size, HOLE);
        }
      }
    }
    ctx.globalAlpha = 1;
    if (wedge) {                              // a painted slice, half angle in radians
      ctx.fillStyle = 'rgba(255,212,59,0.75)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w.root, -wedge, wedge);
      ctx.fill();
    }
    const inner = w.root * 0.55;           // not to the axle: it must not look like a hand
    const half = Math.min(1.4, Math.max(0.6, 1.8 / m));
    const paint = paintPath(N, detail, inner, half);
    ctx.fillStyle = PAINT;
    ctx.fill(paint);
    ctx.strokeStyle = PAINT_EDGE;
    ctx.stroke(paint);
    disc(ctx, 0, 0, hub, '#1b2236');
    disc(ctx, 0, 0, hub * 0.4, '#cdd5e4');
    ctx.restore();
  }

  function head(ctx, x, y, angle, size, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
    ctx.lineTo(x + Math.cos(angle + 2.4) * size, y + Math.sin(angle + 2.4) * size);
    ctx.lineTo(x + Math.cos(angle - 2.4) * size, y + Math.sin(angle - 2.4) * size);
    ctx.fill();
  }

  // A curved arrow from angle `from` over `span` radians. dir 1: clockwise on screen.
  function turnArrow(ctx, x, y, R, mid, span, dir, color) {
    const from = mid - dir * span / 2, to = mid + dir * span / 2;
    ctx.lineCap = 'round';
    for (const [c, w] of [['rgba(0,0,0,0.6)', 5], [color, 2.5]]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(x, y, R, from, to, dir < 0);
      ctx.stroke();
    }
    head(ctx, x + R * Math.cos(to), y + R * Math.sin(to), to + dir * Math.PI / 2, 7, color);
  }

  // A straight force arrow from (x, y).
  function arrow(ctx, x, y, angle, length, color) {
    const size = Math.min(8, Math.max(4.5, length * 0.3));
    const ex = x + Math.cos(angle) * (length - size), ey = y + Math.sin(angle) * (length - size);
    ctx.lineCap = 'round';
    for (const [c, w] of [['rgba(0,0,0,0.7)', 6], [color, 3.5]]) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    head(ctx, ex, ey, angle, size, color);
  }

  function line(ctx, points, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }

  function dial(ctx, x, y, R) {
    ctx.strokeStyle = 'rgba(232,236,248,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = TAU * i / 12, in_ = i ? 0.88 : 0.78;
      line(ctx, [[x + R * in_ * Math.cos(a - Math.PI / 2), y + R * in_ * Math.sin(a - Math.PI / 2)],
        [x + R * Math.cos(a - Math.PI / 2), y + R * Math.sin(a - Math.PI / 2)]], 'rgba(232,236,248,0.8)', i ? 1.5 : 3);
    }
  }

  // A clock hand; turns 0 points at 12.
  function hand(ctx, x, y, length, turns, color, width) {
    const a = TAU * (turns % 1) - Math.PI / 2;
    const tip = [x + length * Math.cos(a), y + length * Math.sin(a)];
    line(ctx, [[x, y], tip], 'rgba(0,0,0,0.75)', width + 3);
    line(ctx, [[x, y], tip], color, width);
    disc(ctx, x, y, width, color);
  }

  // ---------- The bike's drive ----------

  // The chain: rollers at the given points, joined by links. blur: it moves too fast for that.
  function chain(ctx, rollers, pitch, blur) {
    const loop = [...rollers, rollers[0]];
    if (blur) {
      line(ctx, loop, 'rgba(160,170,195,0.55)', Math.max(3, pitch * 0.6));
      return;
    }
    line(ctx, loop, '#8b95b0', Math.max(1.5, pitch * 0.25));
    for (const [x, y] of rollers) disc(ctx, x, y, Math.max(1.5, pitch * 0.28), '#c9d0e2');
  }

  // Spokes fading away from the hub of a wheel too big to show.
  function spokes(ctx, x, y, R, turns, blur) {
    const fade = ctx.createRadialGradient(x, y, R * 0.2, x, y, R);
    fade.addColorStop(0, 'rgba(170,180,205,0.6)');
    fade.addColorStop(1, 'rgba(170,180,205,0)');
    if (blur) {
      ctx.globalAlpha = 0.4;
      disc(ctx, x, y, R, fade);
      ctx.globalAlpha = 1;
      return;
    }
    for (let i = 0; i < 12; i++) {
      const a = TAU * (i / 12 + turns % 1);
      line(ctx, [[x, y], [x + R * Math.cos(a), y + R * Math.sin(a)]], fade, 2);
    }
  }

  // A pedal arm and pedal; returns where the pedal is.
  function pedal(ctx, x, y, arm, angle, s, near) {
    const px = x + arm * Math.cos(angle), py = y + arm * Math.sin(angle);
    line(ctx, [[x, y], [px, py]], near ? '#e3e8f5' : '#6c7590', Math.max(3, 18 * s));
    line(ctx, [[px - 35 * s, py], [px + 35 * s, py]], near ? '#ff9f0a' : '#8a6a3a', Math.max(4, 22 * s));
    return [px, py];
  }

  // ---------- The landscape and the child on the bike ----------

  // Knee of a leg from hip to foot, bending forward. Metres, y down.
  function knee([hx, hy], [fx, fy], l1, l2) {
    const d = Math.min(l1 + l2 - 0.001, Math.hypot(fx - hx, fy - hy));
    const a = Math.atan2(fy - hy, fx - hx) - Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
    return [hx + l1 * Math.cos(a), hy + l1 * Math.sin(a)];
  }

  function bikeWheel(ctx, x, y, R, turns, blur) {
    if (blur) disc(ctx, x, y, R, 'rgba(180,190,215,0.22)');
    else {
      for (let i = 0; i < 8; i++) {
        const a = TAU * (i / 8 + turns % 1);
        line(ctx, [[x, y], [x + R * Math.cos(a), y + R * Math.sin(a)]], '#8b95b0', 0.012);
      }
    }
    ctx.strokeStyle = '#0b0e17';
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.arc(x, y, R - 0.027, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#aab4d0';
    ctx.lineWidth = 0.015;
    ctx.beginPath();
    ctx.arc(x, y, R - 0.06, 0, TAU);
    ctx.stroke();
  }

  // Facing right; (x, y) is the road below the pedal axle, s pixels per metre, slope in radians.
  // R: wheel radius (m), arm: pedal arm (m), pedalAngle and wheelTurns as they are now.
  function rider(ctx, x, y, s, { slope, R, arm, pedalAngle, wheelTurns, blur }) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-slope);
    ctx.scale(s, s);
    const rear = [-0.45, -R], front = [0.55, -R], axle = [0, -0.3];
    const seat = [-0.17, -0.72], bar = [0.4, -0.85], hip = [-0.15, -0.79], shoulder = [0.1, -1.14];
    const foot = (a) => [axle[0] + arm * Math.cos(a), axle[1] + arm * Math.sin(a)];
    const leg = (a, color, shoe) => {
      const f = foot(a);
      line(ctx, [axle, f], '#aab4d0', 0.025);
      line(ctx, [hip, knee(hip, f, 0.37, 0.37), f], color, 0.09);
      line(ctx, [[f[0] - 0.04, f[1]], [f[0] + 0.08, f[1]]], shoe, 0.07);
    };
    bikeWheel(ctx, rear[0], rear[1], R, wheelTurns, blur);
    bikeWheel(ctx, front[0], front[1], R, wheelTurns, blur);
    leg(pedalAngle + Math.PI, '#4670bd', '#d3ac22');
    const red = '#e0503c';
    line(ctx, [rear, axle, [0.36, -0.7], [-0.13, -0.66], rear], red, 0.04);
    line(ctx, [axle, seat], red, 0.04);
    line(ctx, [front, bar, [0.32, -0.88]], red, 0.04);
    line(ctx, [[-0.26, -0.73], [-0.08, -0.73]], '#0b0e17', 0.06);
    disc(ctx, axle[0], axle[1], 0.07, '#cdd5e4');
    line(ctx, [hip, shoulder], '#f4691c', 0.17);
    leg(pedalAngle, '#5d8fe6', '#ffd43b');
    line(ctx, [shoulder, [0.22, -0.92], bar], '#e9b184', 0.065);
    disc(ctx, 0.19, -1.34, 0.14, '#e9b184');
    ctx.fillStyle = '#2ee6c8';   // helmet
    ctx.beginPath();
    ctx.arc(0.18, -1.37, 0.155, Math.PI * 0.95, Math.PI * 1.98);
    ctx.fill();
    disc(ctx, 0.27, -1.34, 0.018, '#10233a');
    ctx.restore();
  }

  function tree(ctx, x, y, h) {
    line(ctx, [[x, y], [x, y - h * 0.5]], '#6e4522', h * 0.09);
    disc(ctx, x, y - h * 0.68, h * 0.3, '#2c6b45');
    disc(ctx, x - h * 0.14, y - h * 0.52, h * 0.2, '#2c6b45');
    disc(ctx, x + h * 0.14, y - h * 0.54, h * 0.2, '#35784f');
  }

  return { wheel, turnArrow, arrow, line, disc, dial, hand, chain, spokes, pedal, rider, tree };
})();
