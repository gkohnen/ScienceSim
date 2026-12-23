// Gear workshop: the shape of the teeth and how wheels fit together, with no drawing.
// Unit: module 1, so a wheel's pitch radius is teeth / 2. Angles in radians, x right, y down
// (as on a canvas), so positive angles go clockwise on screen. Tooth 0 is the painted one.
const Teeth = (() => {
  'use strict';

  const PRESSURE = 25 * Math.PI / 180;       // pressure angle of the involute flanks
  const ADDENDUM = 0.7;                      // tooth above the pitch circle
  const DEDENDUM = 0.95;                     // gap below it
  const GAP = 0.06;                          // total backlash along the pitch circle
  const TAU = 2 * Math.PI;

  const inv = (a) => Math.tan(a) - a;
  const wheels = new Map();
  const outlines = new Map();

  // half(R): half the angle a tooth covers at radius R. Below the base circle the flank is radial.
  function wheel(N) {
    let w = wheels.get(N);
    if (w) return w;
    const r = N / 2;
    const base = r * Math.cos(PRESSURE);
    const atBase = Math.PI / (2 * N) - GAP / (2 * r) + inv(PRESSURE);
    w = {
      teeth: N,
      r,
      tip: r + ADDENDUM,
      root: r - DEDENDUM,
      base,
      half: (R) => atBase - inv(Math.acos(base / Math.max(R, base))),
    };
    wheels.set(N, w);
    return w;
  }

  // Closed outline [[x, y]...] of a wheel centred on 0, tooth 0 pointing along +x.
  // detail: steps along each flank and arc.
  function outline(N, detail = 6) {
    const key = N + ':' + detail;
    let points = outlines.get(key);
    if (points) return points;
    const w = wheel(N);
    const pitch = TAU / N;
    const low = Math.max(w.root, w.base);    // where the curved flank starts
    const atLow = w.half(low), atTip = w.half(w.tip);
    points = [];
    const add = (R, a) => points.push([R * Math.cos(a), R * Math.sin(a)]);
    for (let k = 0; k < N; k++) {
      const c = k * pitch;
      // flank going up
      if (w.root < low) {
        for (let i = 0; i < detail; i++) add(w.root + (low - w.root) * i / detail, c - atLow);
      }
      for (let i = 0; i < detail; i++) {
        const R = low + (w.tip - low) * i / detail;
        add(R, c - w.half(R));
      }
      // tip arc
      for (let i = 0; i < detail; i++) add(w.tip, c - atTip + 2 * atTip * i / detail);
      // flank going down
      for (let i = 0; i < detail; i++) {
        const R = w.tip - (w.tip - low) * i / detail;
        add(R, c + w.half(R));
      }
      if (w.root < low) {
        for (let i = 0; i < detail; i++) add(low - (low - w.root) * i / detail, c + atLow);
      }
      // root arc to the next tooth
      const from = c + w.half(low), to = c + pitch - w.half(low);
      for (let i = 0; i < detail; i++) add(w.root, from + (to - from) * i / detail);
    }
    outlines.set(key, points);
    return points;
  }

  // Angle of wheel 2 so that it meshes with wheel 1. dir: from centre 1 to centre 2.
  function partner(N1, angle1, N2, dir) {
    let u = (dir - angle1) * N1 / TAU;       // wheel 1's teeth, counted at the contact
    u -= Math.round(u);                      // only the place within one tooth matters
    return dir + Math.PI + (u + 0.5) * TAU / N2;
  }

  // The meshing angle of wheel 2 that puts its painted tooth nearest the contact. When wheel 1
  // has a tooth exactly at the contact, two places are equally near: always take the same one.
  function start(N1, angle1, N2, dir) {
    const angle = partner(N1, angle1, N2, dir);
    const k = Math.round((dir + Math.PI - angle) * N2 / TAU - 1e-9);
    return angle + k * TAU / N2;
  }

  // Where a wheel is after teethPassed teeth. % is exact, so this stays right after many turns.
  function turned(N, startAngle, dirSign, teethPassed) {
    return startAngle + dirSign * TAU * ((teethPassed % N) / N);
  }

  // How deep the point (x, y), relative to the wheel's centre, is inside the wheel. 0 outside,
  // 1 anywhere inside the root circle.
  function inside(N, angle, x, y) {
    const w = wheel(N);
    const R = Math.hypot(x, y);
    if (R >= w.tip) return 0;
    if (R <= w.root) return 1;
    const pitch = TAU / N;
    let d = Math.atan2(y, x) - angle;
    d -= pitch * Math.round(d / pitch);      // from the middle of the nearest tooth
    const edge = w.half(R) - Math.abs(d);
    return edge > 0 ? Math.min(edge * R, w.tip - R) : 0;
  }

  // Largest penetration of one wheel's outline into the other, both ways. w: {teeth, angle, x, y}.
  function overlap(w1, w2) {
    let worst = 0;
    for (const [a, b] of [[w1, w2], [w2, w1]]) {
      const tip = wheel(b.teeth).tip;
      const cos = Math.cos(a.angle), sin = Math.sin(a.angle);
      for (const [px, py] of outline(a.teeth, 24)) {
        const x = a.x + px * cos - py * sin - b.x;
        const y = a.y + px * sin + py * cos - b.y;
        if (x * x + y * y >= tip * tip) continue;
        worst = Math.max(worst, inside(b.teeth, b.angle, x, y));
      }
    }
    return worst;
  }

  // Three wheels that all touch: n1 at the origin, n2 to its right, n3 above. They fit together
  // only at special angles (and then cannot turn).
  function trio(n1, n2, n3) {
    const d12 = (n1 + n2) / 2, d13 = (n1 + n3) / 2, d23 = (n2 + n3) / 2;
    const x = (d12 * d12 + d13 * d13 - d23 * d23) / (2 * d12);
    const y = -Math.sqrt(d13 * d13 - x * x);
    // With q = angle / tooth pitch, wheels i and j mesh when q_i + q_j = c (whole teeth apart).
    const need = (ni, nj, dir) => (dir * ni + (dir + Math.PI) * nj) / TAU - 0.5;
    const c12 = need(n1, n2, 0);
    const c13 = need(n1, n3, Math.atan2(y, x));
    const c23 = need(n2, n3, Math.atan2(y, x - d12));
    const frac = (q) => q - Math.floor(q);
    // Adding the first two and taking away the third leaves 2 q1.
    const q1 = frac(c12 + c13 - c23) / 2;
    const at = (n, q, cx, cy) => ({ teeth: n, x: cx, y: cy, angle: frac(q) * TAU / n });
    return [at(n1, q1, 0, 0), at(n2, c12 - q1, d12, 0), at(n3, c13 - q1, x, y)];
  }

  return {
    PRESSURE, ADDENDUM, DEDENDUM, GAP,
    wheel, outline, partner, start, turned, inside, overlap, trio,
  };
})();
