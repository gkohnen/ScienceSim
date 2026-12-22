// The helper's "turn this way next" arrows: only the geometry, no drawing, so it can be tested
// alone. Everything is in puzzle coordinates (before the view turns it); `eye` is where the
// viewer is in those coordinates. Points always run the way the pieces really move: the
// direction comes from the same axis and signed turn that the animation uses.
// Exposes the global `Arrows`.
(function () {
  'use strict';

  const DEG = Math.PI / 180;
  const LIFT = 0.03;          // how far a cube arrow floats above the stickers
  const GRAZING = 0.12;       // a face seen flatter than this is too thin to carry an arrow

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
  const unit = (v) => mul(v, 1 / Math.hypot(v[0], v[1], v[2]));
  const axisVec = (i) => [0, 1, 2].map((j) => (i % 3 === j ? 1 : 0));

  // A point of the circle round `c` in the plane of u, v; a growing angle turns from u to v.
  const onCircle = (c, u, v, r, a) => add(c, mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)));
  function arc(c, u, v, r, from, sweep) {
    const pts = [];
    for (let i = 0; i <= 48; i++) pts.push(onCircle(c, u, v, r, from + sweep * i / 48));
    return pts;
  }

  // ---------- Cubes ----------

  // How squarely the viewer sees the cube face with outward normal N: above 0 = it looks at us.
  function view(N, half, eye) {
    const to = add(eye, mul(N, -half));
    return dot(N, to) / Math.hypot(...to);
  }

  // A round arrow about the turning axis, in the plane at `height` along it.
  function roundArrow(kind, axis, sign, n, height) {
    const c = mul(axisVec(axis), height);
    const u = axisVec(axis + 1), v = axisVec(axis + 2);        // u → v turns positively about the axis
    const r = 0.31 * n * (n > 3 ? 0.85 : 1);
    // The gap is at the top of a side face, and at the back of the top one.
    const gap = axis === 0 ? 0 : axis === 1 ? (height > 0 ? Math.PI : 0) : Math.PI / 2;
    return {
      kind,
      pts: arc(c, u, v, r, gap + sign * 50 * DEG, sign * 260 * DEG),
      label: onCircle(c, u, v, r, gap),
    };
  }

  // An arrow along the side faces of the turning layer. Null if none of them can be seen well.
  function edgeArrow(axis, sign, n, row, eye) {
    const half = n / 2, h = half + LIFT;
    // The four side faces, in the order a positive turn carries a sticker round.
    const b = axisVec(axis + 1), c = axisVec(axis + 2);
    const ring = [b, c, mul(b, -1), mul(c, -1)];
    const seen = ring.map((N) => view(N, half, eye) > GRAZING);
    let first = [0, 1, 2, 3].find((i) => seen[i] && seen[(i + 1) % 4]), last;
    if (first != null) last = (first + 1) % 4;
    else first = last = seen.indexOf(true);
    if (first < 0) return null;
    // t runs across face i in the direction of a positive turn, from −h to h.
    const at = (i, t) => add(mul(axisVec(axis), row), mul(ring[i], h), mul(ring[(i + 1) % 4], t));
    const pts = [];
    const line = (i, from, to) => {
      for (let k = pts.length ? 1 : 0; k <= 12; k++) pts.push(at(i, from + (to - from) * k / 12));
    };
    const end = 0.3 * n;                      // 20 % in from a face's side edge
    if (first === last) line(first, -end, end);
    else { line(first, -end, h); line(last, -h, end); }
    if (sign < 0) pts.reverse();
    return { kind: 'edge', pts, label: sign > 0 ? at(first, -0.4 * n) : at(last, 0.4 * n) };
  }

  // info: Cube.moveAxis / Big.moveAxis of the move; n: stickers along an edge (2–5).
  function cube(info, n, eye) {
    const { axis, layer, quarter } = info;
    const sign = Math.sign(quarter), side = Math.sign(layer);
    const centre = n === 2 ? layer / 2 : layer;       // the 2×2 is the 3×3's corners pulled in
    const inner = Math.abs(centre) < (n - 1) / 2;
    const facePlane = side * (n / 2 + LIFT);
    const looks = inner ? -1 : view(mul(axisVec(axis), side), n / 2, eye);
    // Only the outer face turns as a whole, so only it can carry a round arrow in plain sight.
    if (looks > GRAZING) return roundArrow('face', axis, sign, n, facePlane);
    // On a 4×4 the inner rows pass by the face letter in the middle: keep a little clear of it.
    const row = n === 4 && inner ? centre + side * 0.12 : centre;
    const along = edgeArrow(axis, sign, n, row, eye);
    if (along) return along;
    // No side face in sight (looking straight at the opposite face): show it through the cube.
    if (looks > 0) return roundArrow('face', axis, sign, n, facePlane);
    return roundArrow('through', axis, sign, n, inner ? centre : facePlane);
  }

  // ---------- Pyraminx ----------

  // Is point p behind the solid tetrahedron? Clip the line from the eye to p by its 4 face planes
  // (each face is opposite one corner X: outward normal −X, at distance 1/3).
  function behind(eye, p, corners) {
    let from = 0, to = 1 - 1e-4;
    for (const X of corners) {
      const a = -dot(X, eye) - 1 / 3, d = -dot(X, add(p, mul(eye, -1)));
      if (Math.abs(d) < 1e-12) { if (a > 0) return false; }
      else if (d < 0) from = Math.max(from, -a / d);
      else to = Math.min(to, -a / d);
    }
    return to - from > 1e-4;
  }

  // info: Pyra.moveInfo of the move; tip: only the little tip turns; corners: Pyra.VERT's points.
  function pyra(info, tip, eye, corners) {
    const axis = unit(info.axis), sign = Math.sign(info.angle);
    // A ring just outside the turning pieces (the puzzle is 0.707 × (1 − height) wide there).
    const height = tip ? 0.7 : 0.42, r = tip ? 0.27 : 0.46;
    const c = mul(axis, height);
    const flat = (v) => add(v, mul(axis, -dot(v, axis)));       // the part at right angles to the axis
    const u = unit(flat(Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]));
    const v = cross(axis, u);
    // `mid` is the viewer's side. The small extra settles it when looking down the axis.
    const to = add(flat(eye), mul(u, 0.3));
    const mid = Math.atan2(dot(to, v), dot(to, u));
    // From here on angles are in degrees from `mid`, growing the way the pieces move.
    const angle = (s) => mid + sign * s * DEG;
    const hides = (s) => behind(eye, onCircle(c, u, v, r, angle(s)), corners);
    const arrow = (kind, start, sweep) => {
      const pts = arc(c, u, v, r, angle(start), sign * sweep * DEG);
      const a = { kind, pts, label: onCircle(c, u, v, r, angle(start + sweep / 2 + 180)) };
      if (kind === 'face') a.hidden = pts.map((p) => behind(eye, p, corners));
      return a;
    };
    const span = visibleStretch(hides);
    if (!span) return arrow('face', -100, 200);                 // nothing hidden at all
    const [from, end] = span, seen = end - from;
    // Too little of the ring in sight for a head and a bit of shaft: show it through the puzzle.
    if (seen < 60) return arrow('through', -100, 200);
    // Room to spare: as near the viewer's side as the stretch allows.
    if (seen >= 200) return arrow('face', Math.max(from, Math.min(end - 200, -100)), 200);
    // Otherwise the head stays at the end of the stretch and only the tail runs on behind.
    const sweep = Math.min(200, seen + 40);
    return arrow('face', end - 0.5 - sweep, sweep);
  }

  // The longest unbroken stretch of the ring that is in sight, as [from, to] in degrees with its
  // middle within half a turn of 0. Null if all of the ring is in sight.
  function visibleStretch(hides) {
    const STEP = 2.5, N = 360 / STEP;
    const flags = Array.from({ length: N }, (_, i) => hides(i * STEP));
    const first = flags.indexOf(true);
    if (first < 0) return null;
    let best = [0, 0], start = null;
    for (let k = 1; k <= N; k++) {
      const s = (first + k) * STEP;
      if (flags[(first + k) % N]) start = null;
      else {
        if (start == null) start = s;
        if (s - start >= best[1] - best[0]) best = [start, s];
      }
    }
    // Find the two ends more exactly, so that the arrow glides while the view is dragged.
    const sharpen = (inSight, outOfSight) => {
      for (let i = 0; i < 10; i++) {
        const m = (inSight + outOfSight) / 2;
        if (hides(m)) outOfSight = m; else inSight = m;
      }
      return inSight;
    };
    if (best[1] === 0) return [0, 0];
    const from = sharpen(best[0], best[0] - STEP), to = sharpen(best[1], best[1] + STEP);
    const turns = 360 * Math.round((from + to) / 720);
    return [from - turns, to - turns];
  }

  window.Arrows = { cube, pyra };
})();
