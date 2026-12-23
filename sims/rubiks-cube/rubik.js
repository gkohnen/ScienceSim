// The Rubik's cube page: drawing and turning the puzzle, the solving helper, painting a
// real one, the hidden rules, the repeat experiment and the counting section.
// Five puzzles: the 2×2, 3×3 (cube.js), 4×4 and 5×5 (big.js), and the Pyraminx (pyra.js).
// The 2×2's helper has two ways: the beginner's method (cube.js) or a shortest solution
// (two.js), whose table is built in the background while the 2×2 is chosen.
(() => {
  'use strict';

  const t = Site.t;
  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  const PALETTE = ['#ffd500', '#ffffff', '#009b48', '#0046ad', '#ff5800', '#c41e3a', '#8a8f98'];
  const COLOR_WORDS = ['yellow', 'white', 'green', 'blue', 'orange', 'red', 'grey'];
  const FACE_WORDS = { U: 'Up', D: 'Down', F: 'Front', B: 'Back', L: 'Left', R: 'Right' };
  const CORNER_WORDS = { U: 'Top', L: 'Left', R: 'Right', B: 'Back' };
  const STAGES = ['White cross', 'White corners', 'Middle layer', 'Yellow cross', 'Yellow edges',
    'Yellow corners in place', 'Turn the yellow corners'];
  const STAGE_TIPS = [
    'Bring each white edge down to the bottom, next to the centre of its colour.',
    'Bring each white corner above its spot, then repeat the recipe until it drops in.',
    'Move the edges without yellow from the top into the middle layer.',
    'Make a yellow cross on top.',
    'Turn the top edges so that each one matches the centre below it.',
    'Move the yellow corners to their right spots. They may still be twisted.',
    'Twist each yellow corner until yellow is on top. The bottom comes back at the end!',
  ];
  const BIG_STAGES = ['Build the centres', 'Pair the edges'];
  const BIG_TIPS = [
    'Make the middle of each face one colour. A small letter turns the layer just inside that face.',
    'Bring the edge pieces together so that each edge is one piece of colour. The centres stay in place.',
  ];
  const PYRA_STAGES = ['Turn the tips', 'Turn the corners', 'Put the edges in place'];
  const PYRA_TIPS = [
    'Turn each little tip until its colours match the corner piece just below it.',
    'Turn each corner (with its tip) until its colours match the faces: green in front, yellow at the bottom.',
    'Move the edges into place. The corners turn away and come back.',
  ];
  const DEG = Math.PI / 180;
  const FRONT_YAW = { F: -35, R: -125, B: 145, L: 55 };
  const PITCH = 28;
  const DIST = 11;                       // camera distance, in piece widths (3×3)
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const SIZES = [2, 3, 4, 5, 'pyra'];

  const S = {
    cube: Cube.solved(),
    base: Cube.solved(),       // the starting position ("put it back together" replays from here)
    history: [],               // { type: 'move', m } or { type: 'tamper', kind }
    queue: [],                 // moves waiting to be animated
    anim: null,
    speed: 0.28,
    front: 'F',                // which side is held in front (yellow always on top)
    yaw: FRONT_YAW.F * DEG, pitch: PITCH * DEG, yawTarget: null, pitchTarget: null,
    labels: true,
    paint: null,               // selected colour while painting, else null
    paintBackup: null,
    help: null,
    repeat: null,
    size: 3,                   // 2, 3, 4, 5 (cubes) or 'pyra'
    marks: new Set(),          // stickers with a "?": the scanner wasn't sure of them
    dirty: true,
  };
  const two = () => S.size === 2;
  const isPyra = () => S.size === 'pyra';
  const isBig = () => S.size === 4 || S.size === 5;
  const N = () => (isPyra() ? 3 : S.size);
  // A 2×2 is drawn from the 3×3 model's corners, pulled in to touch each other.
  const shown = (c) => !two() || c.s.length === 3;
  const posOf = (c) => (two() ? vmul(c.p, 0.5) : c.p);
  // The centres that never move (3×3, 5×5) can't be painted.
  const fixedCentre = (c) => c.s.length === 1 && c.p.filter((v) => v === 0).length === 2;

  // Everything that depends on the puzzle.
  const P = {
    solved: () => (isPyra() ? Pyra.solved() : isBig() ? Big.solved(S.size) : Cube.solved()),
    clone: (st) => (isPyra() ? st.slice() : Cube.clone(st)),
    apply: (st, moves) => (isPyra() ? Pyra.apply(st, moves) : isBig() ? Big.apply(st, moves, S.size) : Cube.apply(st, moves)),
    invert: (m) => (isPyra() ? Pyra.invertMove(m) : isBig() ? Big.invertMove(m) : Cube.invertMove(m)),
    toAbs: (front, m) => (isPyra() ? m : isBig() ? Big.toAbs(front, m) : Cube.toAbs(front, m)),
    parseMove: (m) => (isBig() ? Big.parseMove(m) : Cube.parseMove(m)),
    moveAxis: (m) => (isBig() ? Big.moveAxis(m, S.size) : Cube.moveAxis(m)),
    scramble: () => (isPyra() ? Pyra.scramble(11) : isBig() ? Big.scramble(S.size === 4 ? 40 : 60, S.size)
      : two() ? Cube.scramble(15, 2) : Cube.scramble(25)),
    isSolved: (st) => (isPyra() ? Pyra.isSolved(st) : isBig() ? Big.isSolved(st) : Cube.isSolved(st, S.size)),
    check: (st) => (isPyra() ? Pyra.check(st) : isBig() ? Big.check(st, S.size) : Cube.check(st, S.size)),
    solve: (st) => (isPyra() ? Pyra.solve(st) : isBig() ? Big.solve(st, S.size) : Cube.solve(st, S.size)),
    order: (seq) => (isPyra() ? Pyra.order(seq) : isBig() ? Big.order(seq, S.size) : Cube.order(seq, S.size)),
    parseSeq: (str) => (isPyra() ? Pyra.parseSeq(str) : isBig() ? Big.parseSeq(str) : Cube.parseSeq(str)),
    center: (st, f) => (isBig() ? Big.centerColor(st, f, S.size) : Cube.centerColor(st, f)),
  };

  // ---------- Small vector helpers ----------

  const vadd = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const vmul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const veq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  function rotF(v, axis, a) {
    const c = Math.cos(a), s = Math.sin(a);
    const [x, y, z] = v;
    if (axis === 0) return [x, y * c - z * s, y * s + z * c];
    if (axis === 1) return [z * s + x * c, y, z * c - x * s];
    return [x * c - y * s, x * s + y * c, z];
  }
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  const faceOfNormal = (n) => Object.keys(Cube.FACE_N).find((f) => veq(Cube.FACE_N[f], n));
  // Letter a face has when S.front is held in front.
  const relLetter = (abs) => Object.keys(Cube.VIEW[S.front]).find((r) => Cube.VIEW[S.front][r] === abs);
  const colorWord = (i) => t(COLOR_WORDS[i]);

  // ---------- Canvas ----------

  let dpr = 1, polys = [];
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    draw();
  }
  new ResizeObserver(resize).observe(canvas);

  // The helper's next move, if it is waiting for one.
  function nextHelpMove() {
    const H = S.help;
    return H && !S.anim && !S.queue.length && H.pos < H.flat.length ? H.flat[H.pos].abs : null;
  }

  function draw() {
    S.dirty = false;
    const w = canvas.width / dpr, h = canvas.height / dpr;
    if (!w || !h) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a3550');
    bg.addColorStop(1, '#111624');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    polys = [];
    if (isPyra()) drawPyra(w, h); else drawCube(w, h);

    // Caption
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText(S.paint != null ? t('Click a sticker to paint it') : isPyra() ? t('Drag to look around the Pyraminx') : t('Drag to look around the cube'), 12, h - 12);
  }

  function drawCube(w, h) {
    const n = N();
    const f = Math.min(w, h) * (two() ? 0.19 : 0.405 / n);
    const D = DIST * Math.max(3, n) / 3;
    const cx = w / 2, cy = h / 2 + h * 0.02;
    const view = (v) => rotF(rotF(v, 1, S.yaw), 0, S.pitch);
    const proj = (v) => { const k = f * D / (D - v[2]); return [cx + v[0] * k, cy - v[1] * k]; };
    const facing = (c, nV) => dot(nV, [-c[0], -c[1], D - c[2]]) > 0;
    const light = [-0.35, 0.65, 0.68];

    const A = S.anim;
    const angle = A ? A.quarter * Math.PI / 2 * ease(Math.min(1, A.t)) : 0;
    const next = nextHelpMove();
    const hl = next ? P.moveAxis(next) : null;           // the layer the helper turns next
    const items = S.cube.filter(shown).map((c) => {
      const moving = A && c.p[A.axis] === A.layer;
      const tr = moving ? (v) => rotF(v, A.axis, angle) : (v) => v;
      return { c, tr, at: posOf(c), z: view(tr(posOf(c)))[2], lit: hl && c.p[hl.axis] === hl.layer };
    });
    items.sort((a, b) => a.z - b.z);

    for (const it of items) {
      for (const d of DIRS) {
        const nV = view(it.tr(d));
        if (!facing(view(it.tr(vadd(it.at, vmul(d, 0.5)))), nV)) continue;
        const u = d[0] ? [0, 1, 0] : [1, 0, 0];
        const v = cross(d, u);
        const quad = (hs, off) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
          proj(view(it.tr(vadd(it.at, vmul(d, off), vmul(u, a * hs), vmul(v, b * hs))))));
        const body = quad(0.5, 0.5);
        path(body);
        ctx.fillStyle = '#0c0e13';
        ctx.fill();
        ctx.strokeStyle = '#05060a';
        ctx.lineWidth = 1;
        ctx.stroke();
        const st = it.c.s.find((s) => veq(s.n, d));
        if (!st) { polys.push({ pts: body, set: null }); continue; }
        const k = 0.7 + 0.3 * Math.max(0, dot(nV, light));
        const sq = quad(0.4, 0.502);
        path(sq);
        ctx.fillStyle = shade(PALETTE[st.c], k);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = f * 0.07;
        ctx.fill();
        ctx.stroke();
        if (it.lit) { ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = Math.max(1.5, f * 0.05); path(quad(0.47, 0.503)); ctx.stroke(); }
        const mark = markKey(it.c.p, d);
        if (S.marks.has(mark)) question(sq, st.c);
        polys.push({ pts: body, mark, set: fixedCentre(it.c) ? 'fixed' : (c) => { st.c = c; } });
        if (S.labels && fixedCentre(it.c)) {
          const [lx, ly] = proj(view(it.tr(vadd(it.at, vmul(d, 0.5)))));
          ctx.font = `700 ${Math.round(f * 0.42)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = st.c === 1 || st.c === 0 ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.85)';
          ctx.fillText(relLetter(faceOfNormal(d)), lx, ly + 1);
        }
      }
    }

    // Even cubes have no middle sticker to carry the face letter: write it in a circle. Not
    // while there are question marks: the circle would cover some of them.
    if (!(n % 2) && S.labels && !S.marks.size) {
      ctx.font = `700 ${Math.round(Math.min(w, h) * 0.08)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const d of DIRS) {
        const c = view(vmul(d, n / 2 + 0.01)), nV = view(d);
        if (!facing(c, nV)) continue;
        const [lx, ly] = proj(c);
        ctx.beginPath();
        ctx.arc(lx, ly, Math.min(w, h) * 0.051, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(12,14,19,0.78)';
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(relLetter(faceOfNormal(d)), lx, ly + 1);
      }
    }

    if (next) {
      const mv = P.parseMove(next);
      const a = Arrows.cube(hl, n, eyeAt(D));
      // The turning face's letter, as the move list writes it from this side.
      const face = relLetter(mv.up || mv.face);
      drawArrow(a, mv.inner, mv.k === 2, mv.inner ? face.toLowerCase() : face, (p) => proj(view(p)), w, h);
    }
  }

  function path(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  // A "?" on a sticker the camera scanner wasn't sure of.
  const markKey = (p, n) => p.join() + '|' + n.join();
  function question(pts, colour) {
    let area = 0, x = 0, y = 0;
    pts.forEach(([px, py], i) => {
      const [qx, qy] = pts[(i + 1) % pts.length];
      area += px * qy - qx * py;
      x += px / pts.length; y += py / pts.length;
    });
    const size = Math.sqrt(Math.abs(area) / 2) * (pts.length === 3 ? 0.85 : 0.8);
    if (size < 7) return;                              // seen almost edge on
    const light = colour === 0 || colour === 1 || colour === 4 || colour === 6;
    ctx.font = `800 ${Math.round(size)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = light ? '#111624' : '#fff';
    ctx.fillText('?', x, y + size * 0.05);
  }

  // ---------- The helper's arrows ----------
  // arrows.js says where they go; here they are drawn. Their size follows the canvas, not the
  // little cubes, so that they look the same on all five puzzles.

  // Where the viewer is, in puzzle coordinates: the view's two turns, undone.
  const eyeAt = (D) => rotF(rotF([0, 0, D], 0, -S.pitch), 1, -S.yaw);

  const layer = document.createElement('canvas');      // for see-through arrows
  const layerCtx = layer.getContext('2d');
  // Paint on a spare canvas, then lay it on faintly as one piece, so that overlaps don't show.
  function faded(alpha, paint) {
    if (layer.width !== canvas.width || layer.height !== canvas.height) { layer.width = canvas.width; layer.height = canvas.height; }
    layerCtx.setTransform(1, 0, 0, 1, 0, 0);
    layerCtx.clearRect(0, 0, layer.width, layer.height);
    layerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(layerCtx);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  // The point `len` pixels back from the end of a screen path, and the index just before it.
  function backFromEnd(pts, len) {
    for (let i = pts.length - 1; i > 0; i--) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d >= len && d > 0) return { i: i - 1, p: [b[0] + (a[0] - b[0]) * len / d, b[1] + (a[1] - b[1]) * len / d] };
      len -= d;
    }
    return { i: 0, p: pts[0] };
  }

  function drawArrow(a, inner, half, letter, to, w, h) {
    const size = Math.min(w, h);
    const lw = Math.max(2.5, Math.min(5.5, size * 0.01));
    const color = inner ? '#3ec9ff' : '#ffb057';
    const pts = a.pts.map(to), tip = pts[pts.length - 1];
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    // A path seen nearly end on gets a slightly smaller head, never a tiny one.
    const len = lw * Math.max(2.8, Math.min(3.75, total * 0.4 / lw)), wide = len * 0.46;
    // The head points along the last stretch of the path, not just its last two points.
    let from = backFromEnd(pts, len).p;
    for (let i = pts.length - 2; i >= 0 && Math.hypot(tip[0] - from[0], tip[1] - from[1]) < 1; i--) from = pts[i];
    const d = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1;
    const dx = (tip[0] - from[0]) / d, dy = (tip[1] - from[1]) / d;
    const base = [tip[0] - dx * len, tip[1] - dy * len];
    const head = [tip, [base[0] - dy * wide, base[1] + dx * wide], [base[0] + dy * wide, base[1] - dx * wide]];
    // The shaft stops inside the head, so that no line pokes out of the tip.
    const cut = backFromEnd(pts, len * 0.8).i;
    const shaft = pts.slice(0, cut + 1).concat([[tip[0] - dx * len * 0.8, tip[1] - dy * len * 0.8]]);

    // Parts of a Pyraminx ring that are behind the puzzle.
    const behind = (i) => !!(a.hidden && a.hidden[i]);
    const runs = [];
    let run = null;
    for (let i = 1; i < shaft.length; i++) {
      if (behind(i - 1) || behind(Math.min(i, cut))) { run = null; continue; }
      if (!run) runs.push(run = [shaft[i - 1]]);
      run.push(shaft[i]);
    }

    // A see-through arrow is dashed, so that it isn't taken for a turn of the face in front.
    // The dashes are counted from the head end, so that the last one always meets the head.
    const through = a.kind === 'through';
    const dash = lw * 1.2, period = dash + lw * 2.4 + 3;
    let shaftLen = 0;
    for (let i = 1; i < shaft.length; i++) shaftLen += Math.hypot(shaft[i][0] - shaft[i - 1][0], shaft[i][1] - shaft[i - 1][1]);

    const paint = (g, lines, withHead) => {
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const [style, extra] of [['rgba(0,0,0,0.85)', 3], [color, 0]]) {
        g.strokeStyle = style; g.fillStyle = style;
        g.lineWidth = lw + extra;
        g.setLineDash(through ? [dash, period - dash] : []);
        g.lineDashOffset = period - (((shaftLen - dash) % period) + period) % period;
        for (const line of lines) {
          g.beginPath();
          line.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
          g.stroke();
        }
        g.setLineDash([]);
        if (!withHead) continue;
        g.beginPath();
        head.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
        g.closePath();
        g.fill();
        if (extra) { g.lineWidth = extra; g.stroke(); }
      }
    };

    ctx.save();
    if (through) faded(0.75, (g) => paint(g, [shaft], true));
    else if (a.hidden && a.hidden.some(Boolean)) {
      faded(0.25, (g) => paint(g, [shaft], true));       // only the tail of a Pyraminx ring
      paint(ctx, runs, !behind(a.pts.length - 1));
    } else paint(ctx, [shaft], true);

    // A pill in the gap: the letter of what turns for a see-through arrow, ×2 for a half turn.
    const text = [through ? letter : '', half ? '×2' : ''].filter(Boolean).join(' ');
    if (text) {
      const [x, y] = to(a.label);
      const fs = Math.round(Math.max(12, Math.min(15, size * 0.032)));
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const side = Math.max(0, ctx.measureText(text).width / 2 - 1);
      ctx.beginPath();                                   // a short fat line makes the pill
      ctx.moveTo(x - side, y);
      ctx.lineTo(x + side + 0.01, y);
      ctx.lineCap = 'round';
      ctx.lineWidth = fs + 6;
      ctx.strokeStyle = 'rgba(12,14,19,0.9)';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(text, x, y + 1);
    }
    ctx.restore();
  }

  // ---------- Drawing the Pyraminx ----------

  function drawPyra(w, h) {
    const f = Math.min(w, h) * 0.36;
    const D = 6;
    const cx = w / 2, cy = h / 2 + h * 0.06;
    const view = (v) => rotF(rotF(v, 1, S.yaw), 0, S.pitch);
    const proj = (v) => { const k = f * D / (D - v[2]); return [cx + v[0] * k, cy - v[1] * k]; };
    const light = [-0.35, 0.65, 0.68];
    const A = S.anim;
    const turnInfo = A ? A.info : null;
    const ang = A ? turnInfo.angle * ease(Math.min(1, A.t)) : 0;
    const next = nextHelpMove();
    const hl = next ? Pyra.moveInfo(next) : null;
    const items = Pyra.spots.map((s, i) => {
      const moving = A && turnInfo.moving(i);
      const tr = moving ? (v) => Pyra.rotate(v, turnInfo.axis, ang) : (v) => v;
      const c = view(tr(s.c)), nV = view(tr(s.n));
      return { s, i, tr, c, nV, z: c[2] };
    }).filter((it) => dot(it.nV, [-it.c[0], -it.c[1], D - it.c[2]]) > 0);
    items.sort((a, b) => a.z - b.z);
    for (const it of items) {
      const shrink = (k) => it.s.tri.map((p) => proj(view(it.tr(vadd(it.s.c, vmul(vadd(p, vmul(it.s.c, -1)), k))))));
      const body = shrink(1.0);
      path(body);
      ctx.fillStyle = '#0c0e13'; ctx.fill();
      ctx.strokeStyle = '#05060a'; ctx.lineWidth = 1; ctx.stroke();
      const k = 0.7 + 0.3 * Math.max(0, dot(it.nV, light));
      path(shrink(0.78));
      ctx.fillStyle = shade(PALETTE[S.cube[it.i]], k);
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = f * 0.02;
      ctx.fill(); ctx.stroke();
      if (hl && hl.moving(it.i)) { ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2; path(shrink(0.9)); ctx.stroke(); }
      const i = it.i;
      if (S.marks.has(i)) question(shrink(0.78), S.cube[i]);
      polys.push({ pts: body, mark: i, set: (c) => { S.cube[i] = c; } });
    }
    // Corner letters
    if (S.labels) {
      ctx.font = `700 ${Math.round(f * 0.13)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const X of Pyra.CORNERS) {
        const c = view(vmul(Pyra.VERT[X], 1.16));
        if (c[2] < -0.35) continue;                  // hidden behind the puzzle
        const [lx, ly] = proj(c);
        ctx.beginPath(); ctx.arc(lx, ly, f * 0.085, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(12,14,19,0.8)'; ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(X, lx, ly + 1);
      }
    }
    if (next) {
      const mv = Pyra.parseMove(next);
      const a = Arrows.pyra(hl, mv.tip, eyeAt(D), Object.values(Pyra.VERT));
      drawArrow(a, mv.tip, false, mv.face, (p) => proj(view(p)), w, h);
    }
  }

  // ---------- Animation loop ----------

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    tick(dt);
    if (S.dirty) draw();
    requestAnimationFrame(frame);
  }

  function tick(dt) {
    for (const k of ['yaw', 'pitch']) {
      const target = S[k + 'Target'];
      if (target == null) continue;
      const d = wrapAngle(target - S[k]);
      if (Math.abs(d) < 0.003) { S[k] = target; S[k + 'Target'] = null; }
      else S[k] += d * Math.min(1, dt * 7);
      S.dirty = true;
    }
    if (S.anim) {
      S.anim.t += dt / S.anim.job.dur;
      if (S.anim.t >= 1) { const job = S.anim.job; S.anim = null; finish(job); startNext(); }
      S.dirty = true;
    }
    helpTick(dt);
    repeatTick(dt);
  }

  function enqueue(moves, opts = {}) {
    S.marks.clear();                     // turned: the question marks have had their time
    moves.forEach((m, i) => S.queue.push({
      m, record: opts.record !== false, dur: opts.dur != null ? opts.dur : S.speed, helper: !!opts.helper,
      done: i === moves.length - 1 ? opts.done : null,
    }));
    startNext();
  }

  function startNext() {
    while (!S.anim && S.queue.length) {
      const job = S.queue.shift();
      if (job.dur > 0) {
        S.anim = isPyra() ? { job, t: 0, info: Pyra.moveInfo(job.m) } : { job, t: 0, ...P.moveAxis(job.m) };
        S.dirty = true;
      } else finish(job);
    }
  }

  function finish(job) {
    P.apply(S.cube, [job.m]);
    if (job.record) S.history.push({ type: 'move', m: job.m });
    if (job.done) job.done();
    afterChange();
  }

  const busy = () => !!S.anim || S.queue.length > 0;

  // ---------- Player actions ----------

  function msg(text) { $('msg').innerHTML = text || ''; }

  const scanning = () => !!(window.RubikScan && RubikScan.state.on);
  // The helper and the repeat experiment wait for the camera scanner to be closed.
  function refuseWhileScanning() {
    if (!scanning()) return false;
    msg(t('First finish your scan, or press "Cancel".'));
    $('msg').scrollIntoView({ block: 'nearest' });
    return true;
  }

  // Any move the player makes stops the helper and the repeat experiment.
  function userTakesOver() {
    cancelWait();
    if (S.help) {
      stopHelp();
      msg(two() ? t('You turned the cube yourself, so the helper stopped. Press "Learn the method" or "Fastest way" to start again.')
        : t('You turned the cube yourself, so the helper stopped. Press "Solve it step by step" to start again.'));
    }
    if (S.repeat) stopRepeat();
  }

  function userMoves(relMoves, opts = {}) {
    if (S.paint != null) return;
    userTakesOver();
    enqueue(relMoves.map((m) => P.toAbs(S.front, m)), opts);
  }

  function setFront(front, resetPitch = true) {
    S.front = isPyra() ? 'F' : front;
    const yaw = isPyra() ? -42 : FRONT_YAW[S.front];
    S.yawTarget = S.yaw + wrapAngle(yaw * DEG - S.yaw);
    if (resetPitch) S.pitchTarget = (isPyra() ? 14 : PITCH) * DEG;
    updateFaceButtons();
    S.dirty = true;
  }

  function scramble() {
    if (S.paint != null) return;
    userTakesOver();
    S.queue = [];
    S.marks.clear();
    const moves = P.scramble();
    msg(t('Scramble:') + ' <code>' + moves.join(' ') + '</code>');
    enqueue(moves, { dur: S.speed ? Math.min(S.speed, isBig() ? 0.05 : 0.08) : 0 });
  }

  function undo() {
    if (S.paint != null || busy()) return;
    userTakesOver();
    const last = S.history.pop();
    if (!last) return;
    if (last.type === 'move') enqueue([P.invert(last.m)], { record: false });
    else { tamperOp(last.kind, true); afterChange(); }
  }

  function reset() {
    cancelWait(); stopHelp(); stopRepeat();
    if (S.paint != null) endPaint(false);
    S.queue = []; S.anim = null;
    S.marks.clear();
    S.cube = P.solved(); S.base = P.solved(); S.history = [];
    setFront('F');
    msg('');
    afterChange();
  }

  function resetView() { setFront(S.front); }

  // ---------- Taking it apart ----------

  function tamperOp(kind, undoing) {
    const st = S.cube;
    if (isPyra()) { if (kind === 'flip') Pyra.flipEdge(st); else Pyra.swapEdges(st); return; }
    if (isBig()) {
      const n = S.size;
      if (kind === 'twist') { Big.twistCorner(st, n); if (undoing) Big.twistCorner(st, n); }
      else if (kind === 'flip') Big.flipEdge(st, n);
      else if (kind === 'swapC') Big.swapCorners(st, n);
      else Big.swapEdges(st, n);
      return;
    }
    if (kind === 'twist') { Cube.twistCorner(st); if (undoing) Cube.twistCorner(st); }
    else if (kind === 'flip') Cube.flipEdge(st);
    else if (kind === 'swapC') Cube.swapCorners(st);
    else Cube.swapEdges(st);
  }

  function tamper(kind) {
    if (S.paint != null || busy()) return;
    userTakesOver();
    S.marks.clear();
    tamperOp(kind, false);
    S.history.push({ type: 'tamper', kind });
    const what = {
      twist: t('You twisted the top front-right corner.'),
      flip: isPyra() ? t('You flipped an edge.') : S.size === 4 ? t('You flipped one small piece of the top front edge.')
        : S.size === 5 ? t('You flipped the middle piece of the top front edge.') : t('You flipped the top front edge.'),
      swap: isPyra() ? t('You swapped two edges.') : S.size === 4 ? t('You swapped two small edge pieces.')
        : S.size === 5 ? t('You swapped the middle pieces of the top front and top right edges.') : t('You swapped the top front and top right edges.'),
      swapC: t('You swapped the two top front corners.'),
    };
    msg(what[kind]);
    afterChange();
  }

  function repair() {
    if (S.paint != null || busy()) return;
    cancelWait();
    if (!S.history.some((h) => h.type === 'tamper')) { msg(t('Nothing to fix: every piece was put back properly.')); return; }
    userTakesOver();
    S.marks.clear();
    S.history = S.history.filter((h) => h.type === 'move');
    S.cube = P.apply(P.clone(S.base), S.history.map((h) => h.m));
    msg(t('Fixed! The cube now has all its pieces the right way round, as if you had only turned it.'));
    afterChange();
  }

  // ---------- The helper ----------

  // "Fastest way" pressed before its table is ready: we wait for it. Anything else the
  // player does calls cancelWait(), so that no help pops up later.
  let waiting = false;
  function cancelWait() {
    if (!waiting) return;
    waiting = false;
    msg('');                             // takes "Thinking…" off the screen
  }

  // The 2×2's table is built a little at a time, so that the page never freezes. There is
  // only ever one such loop; it rests when another puzzle is chosen.
  let building = false;
  function buildTable() {
    if (building || Two.ready()) return;
    building = true;
    const slice = () => {
      if (!two()) { building = false; return; }
      if (!Two.work(12)) { setTimeout(slice, 8); return; }
      building = false;
      if (waiting) { waiting = false; startHelp(true); }
    };
    setTimeout(slice, 0);
  }

  // fast: a shortest solution instead of the beginner's method (2×2 only).
  function startHelp(fast) {
    if (refuseWhileScanning()) return;
    if (S.paint != null) return;
    cancelWait();
    if (S.repeat) stopRepeat();
    if (busy()) return;
    if (P.isSolved(S.cube)) { msg(t('It is already solved! Scramble it first, or paint your own cube.')); return; }
    if (P.check(S.cube).length) {
      msg(t('This cube can never be solved by turning: a piece was put back wrong. Press "Put it back together properly" first.'));
      return;
    }
    stopHelp();
    S.marks.clear();
    S.dirty = true;
    fast = fast && two();
    if (fast && !Two.ready()) {
      msg(t('Thinking…'));
      waiting = true;
      buildTable();
      return;
    }
    // Puzzles with nothing fixed to hold on to (2×2, 4×4, Pyraminx) are first turned whole,
    // so they are held the way the helper expects.
    let turned = null;
    if (two() && !Cube.anchored(S.cube)) { S.cube = Cube.normalize2(S.cube); turned = 'corner'; }
    else if (S.size === 4 && !Big.anchored(S.cube, 4)) { S.cube = Big.normalize(S.cube, 4); turned = 'corner'; }
    else if (isPyra() && !Pyra.placed(S.cube)) { S.cube = Pyra.normalize(S.cube); turned = 'pyra'; }
    if (turned) { S.base = P.clone(S.cube); S.history = []; afterChange(); }
    const slow = isBig() || isPyra();
    if (slow) msg(t('Thinking…'));
    setTimeout(() => {
      if (scanning()) return;            // a scan was started meanwhile
      let res;
      try { res = fast ? Two.solve(S.cube) : P.solve(S.cube); } catch (e) { msg(t('Sorry, the helper got stuck on this one.')); return; }
      if (res.problems) {
        msg(t('This cube can never be solved by turning: a piece was put back wrong. Press "Put it back together properly" first.'));
        return;
      }
      const flat = [];
      res.steps.forEach((s, chunk) => s.moves.forEach((rel, i) => flat.push({ chunk, i, rel, abs: s.abs[i], front: s.front, stage: s.stage })));
      S.help = { steps: res.steps, flat, fast, pos: 0, playing: false, wait: 0, stopAt: null };
      msg(turned === 'corner'
        ? t('First, turn the whole cube in your hands so that the white, blue and red corner is at the bottom back left, with white facing down. The screen cube did the same.')
        : turned === 'pyra'
          ? t('First, turn the whole Pyraminx in your hands: the corner with no yellow points up, and the corner with no green is at the back. The screen Pyraminx did the same.')
          : '');
      setFront(flat[0].front);
      renderHelp();
      S.dirty = true;
    }, slow ? 30 : 0);
  }

  function stopHelp() {
    if (!S.help) return;
    S.help = null;
    S.queue = S.queue.filter((j) => !j.helper);
    renderHelp();
    S.dirty = true;
  }

  function helpNext() {
    const H = S.help;
    if (!H || busy()) return;
    const item = H.flat[H.pos];
    if (!item) return;
    if (item.front !== S.front) setFront(item.front, false);
    enqueue([item.abs], { done: () => {
      if (S.help !== H) return;          // stopped while this move was still turning
      H.pos++;
      const nxt = H.flat[H.pos];
      if (nxt && nxt.chunk !== item.chunk) H.wait = 0.9;
      if (H.stopAt != null && (!nxt || nxt.chunk !== item.chunk)) { H.playing = false; H.stopAt = null; }
      // Turn the cube at once if the next recipe is read from another side, so that the
      // letters on screen match the text.
      if (nxt && nxt.front !== S.front) setFront(nxt.front, false);
      if (!nxt) finishHelp();
      renderHelp();
    }, helper: true });
  }

  function finishHelp() {
    const n = S.help.flat.length, fast = S.help.fast;
    S.help = null;
    renderHelp();
    msg(isPyra() ? t('Solved in {n} moves! Now try it on a real Pyraminx.', { n })
      : fast ? (n === 1 ? t('Solved in one move, and there is no shorter way! Now try it on a real cube.')
        : t('Solved in {n} moves, and there is no shorter way! Now try it on a real cube.', { n }))
        // The big cubes don't use only the beginner's method.
        : isBig() ? t('Solved in {n} moves! Now try it on a real cube.', { n })
          : t('Solved in {n} moves with the beginner\'s method! Now try it on a real cube.', { n }));
  }

  function helpTick(dt) {
    const H = S.help;
    if (!H || !H.playing || busy()) return;
    if (H.wait > 0) { H.wait -= dt; return; }
    helpNext();
  }

  function togglePlay() {
    const H = S.help;
    if (!H) return;
    H.playing = !H.playing;
    H.stopAt = null;
    if (H.playing) helpNext();
    renderHelp();
  }

  function cornerHold() {
    // Where the white-blue-red corner (bottom, at the L and B sides) is, seen from this front.
    const where = { BL: 'back left', LB: 'back left', BR: 'back right', RB: 'back right', FR: 'front right', RF: 'front right', FL: 'front left', LF: 'front left' }[relLetter('L') + relLetter('B')];
    return `<span class="face-dot" style="background:${PALETTE[Cube.HOME_COLOR.D]}"></span>` +
      '<span>' + t('Hold the cube so that the white, blue and red corner is at the bottom {where}.', { where: '<strong>' + t(where) + '</strong>' }) + '</span>';
  }

  function renderHelp() {
    const H = S.help, box = $('help-box');
    box.hidden = !H;
    if (!H) return;
    const item = H.flat[Math.min(H.pos, H.flat.length - 1)];
    const step = H.steps[item.chunk];
    const st = step.stage;
    let name, tip, title;
    if (H.fast) {
      title = t('Fastest way'); tip = t('There is no shorter way: the computer has looked at every position.');
    } else if (isPyra()) {
      name = t(PYRA_STAGES[st - 1]); tip = t(PYRA_TIPS[st - 1]);
      title = t('Step {n} of 3: {name}', { n: st, name });
    } else if (isBig()) {
      name = t(st <= 2 ? BIG_STAGES[st - 1] : STAGES[st - 3]); tip = t(st <= 2 ? BIG_TIPS[st - 1] : STAGE_TIPS[st - 3]);
      title = t('Step {n} of 9: {name}', { n: st, name });
    } else if (two()) {
      name = t(STAGES[st - 1]); tip = t(STAGE_TIPS[st - 1]);
      title = t('Step {n} of 3: {name}', { n: { 2: 1, 6: 2, 7: 3 }[st], name });
    } else {
      name = t(STAGES[st - 1]); tip = t(STAGE_TIPS[st - 1]);
      title = t('Step {n} of 7: {name}', { n: st, name });
    }
    $('help-stage').textContent = title;
    if (isPyra()) {
      $('help-hold').innerHTML = `<span class="face-dot" style="background:${PALETTE[2]}"></span>` +
        '<span>' + t('Hold the Pyraminx with yellow at the bottom and green facing you.') + '</span>';
    } else if (two() || (S.size === 4 && st === 1)) {
      $('help-hold').innerHTML = cornerHold();
    } else {
      const fc = P.center(S.cube, step.front);
      $('help-hold').innerHTML = `<span class="face-dot" style="background:${PALETTE[fc]}"></span>` +
        '<span>' + t('Hold the cube with yellow on top and {color} in front.', { color: '<strong>' + colorWord(fc) + '</strong>' }) + '</span>';
    }
    $('help-tip').textContent = tip;
    $('help-moves').innerHTML = step.moves.map((m, i) => {
      const cls = i < item.i || (H.pos >= H.flat.length) ? 'done' : i === item.i ? 'now' : '';
      return `<span class="${cls}">${m}</span>`;
    }).join('');
    $('help-progress').textContent = t('Move {a} of {b}', { a: Math.min(H.pos + 1, H.flat.length), b: H.flat.length });
    $('help-play').textContent = H.playing ? t('Pause') : t('Play');
    $('help-step').hidden = !!H.fast;     // the fastest way has no steps
  }

  // ---------- Painting a real cube ----------

  function startPaint() {
    if (scanning()) $('scan-cancel').click();      // painting takes the scanner's place
    if (S.paint != null) { endPaint(false); return; }
    cancelWait(); stopHelp(); stopRepeat();
    if (busy()) return;
    S.paintBackup = { cube: P.clone(S.cube), base: P.clone(S.base), history: S.history.slice(), marks: new Set(S.marks) };
    S.paint = isPyra() ? 2 : 0;
    setFront('F');
    $('paint-box').hidden = false;
    $('paint').textContent = t('Stop painting');
    canvas.classList.add('painting');
    $('paint-problems').innerHTML = '';
    msg('');
    afterChange();
  }

  function endPaint(keep) {
    if (!keep && S.paintBackup) {
      S.cube = S.paintBackup.cube; S.base = S.paintBackup.base; S.history = S.paintBackup.history;
      S.marks = S.paintBackup.marks;
    }
    S.paint = null;
    S.paintBackup = null;
    $('paint-box').hidden = true;
    $('paint-scan').hidden = true;
    $('paint').textContent = t('Paint the colours');
    canvas.classList.remove('painting');
    afterChange();
  }

  function problemText(p) {
    const colors = (cs) => cs.map(colorWord).join(' + ');
    switch (p.code) {
      case 'grey': return t('There are still {n} grey stickers to paint.', { n: p.n });
      case 'count': return p.per === 4
        ? t('There are {n} {color} stickers, but there should be 4.', { n: p.n, color: colorWord(p.color) })
        : p.per === 9 ? t('There are {n} {color} stickers, but there should be 9.', { n: p.n, color: colorWord(p.color) })
          : t('There are {n} {color} stickers, but there should be {per}.', { n: p.n, color: colorWord(p.color), per: p.per });
      case 'badPiece': return t('A piece has colours that can never be together: {colors}.', { colors: colors(p.colors) });
      case 'duplicate': return t('Two pieces have the same colours: {colors}.', { colors: colors(p.colors) });
      case 'mirror': return t('The corner {colors} has its colours in an impossible order.', { colors: colors(p.colors) });
      case 'centres': return t('The centre stickers are mixed up in an impossible way: each colour needs 4 pieces of each kind of centre.');
      case 'wingFlip': return t('A small edge piece is the wrong way round. On a big cube they can never flip on their own. Check your colours!');
      case 'twist': return t('One corner is twisted. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
      case 'flip': return t('One edge is flipped. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
      default: return t('Two pieces are swapped. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
    }
  }

  function showPaintProblems(problems) {
    $('paint-problems').innerHTML = problems.map((p) => `<li>${problemText(p)}</li>`).join('');
  }

  function paintDone() {
    const problems = P.check(S.cube);
    if (problems.length) { showPaintProblems(problems); return; }
    S.base = P.clone(S.cube);
    S.history = [];
    S.marks.clear();
    endPaint(true);
    msg(two() ? t('Your cube is ready! Press "Learn the method" or "Fastest way" and follow along.')
      : t('Your cube is ready! Press "Solve it step by step" and follow along.'));
  }

  // A puzzle read by the camera scanner (scan.js). result says how sure it is and how the
  // puzzle was held: see readScan().
  function useScan(cube, result = {}) {
    S.queue = []; S.anim = null;
    stopAll();                                 // nothing from before the scan goes on
    S.marks.clear();
    // The stickers the scanner wasn't sure of, as places on the screen puzzle.
    const doubt = result.doubt || [];
    let marks = doubt.map(({ step, cell }) => {
      if (isPyra()) return RubikScan.PSTEPS[step].spots[cell];
      const side = RubikScan.STEPS[step];
      return markKey(RubikScan.cellPos(side, cell, S.size), side.n);
    });
    if (isPyra() && !Pyra.placed(cube)) {      // held another way round
      // Every sticker gets its own number object, so that the marks can follow it.
      const own = cube.map((c) => new Number(c));
      const turned = Pyra.normalize(own);
      marks = marks.map((i) => turned.indexOf(own[i]));
      cube = turned.map(Number);
    }
    // Turns the puzzle to show the question marks. Returns what to add to the message.
    const showMarks = (keepUsual) => {
      const v = markView(S.marks, keepUsual);
      S.yawTarget = S.yaw + wrapAngle(v.yaw - S.yaw);
      S.pitchTarget = v.pitch;
      if (!v.hidden) return '';
      return ' ' + (isPyra() ? t('Drag the Pyraminx to see all the question marks.') : t('Drag the cube to see all the question marks.'));
    };
    const problems = P.check(cube);
    if (!problems.length && result.status !== 'bad' && result.status !== 'none') {
      S.cube = cube; S.base = P.clone(cube); S.history = [];
      S.marks = new Set(marks);
      setFront('F');
      afterChange();
      const ending = isPyra() ? t('Check that the screen Pyraminx looks like yours, then press "Solve it step by step".')
        : two() ? t('Check that the screen cube looks like yours, then press "Learn the method" or "Fastest way".')
          : t('Check that the screen cube looks like yours, then press "Solve it step by step".');
      // With white on top the player is asked to turn their cube to match the usual view.
      const more = showMarks(!!(result.hold && result.hold.whiteUp));
      msg(scanOpening(result) + more + ' ' + ending);
      return;
    }
    startPaint();                       // Cancel goes back to the cube from before the scan
    S.cube = cube;
    S.marks = new Set(marks);
    $('paint-scan').hidden = false;
    showPaintProblems(problems);
    const more = showMarks(false);
    msg((result.status === 'none' ? t('Tap the stickers that differ from your cube to fix them, then press "Check my cube".')
      : isPyra() ? t('These four pictures don\'t make a real Pyraminx. Compare the stickers with your Pyraminx, above all the ones with a question mark. Tap to fix them, then press "Check my cube".')
        : t('These six pictures don\'t make a real cube. Compare the stickers with your cube, above all the ones with a question mark. Tap to fix them, then press "Check my cube".')) + more);
    afterChange();
  }

  // The view that shows the most question marks: { yaw, pitch } in radians, and how many marks
  // stay hidden in it. A tie goes to the usual view, then to the smallest turn from it.
  function markView(marks, keepUsual) {
    const pyra = isPyra();
    const usual = { yaw: (pyra ? -42 : FRONT_YAW.F) * DEG, pitch: (pyra ? 14 : PITCH) * DEG };
    // A cube's mark is a markKey (position|direction), a Pyraminx's is a sticker number.
    const normals = [...marks].map((m) => (pyra ? Pyra.spots[m].n : m.split('|')[1].split(',').map(Number)));
    const views = [usual];
    if (!keepUsual) {
      const yaws = pyra ? Array.from({ length: 12 }, (_, i) => -42 + 30 * i) : Object.values(FRONT_YAW);
      for (const yaw of yaws) {
        for (const pitch of pyra ? [14, -35] : [PITCH, -PITCH]) views.push({ yaw: yaw * DEG, pitch: pitch * DEG });
      }
    }
    const turn = (v) => Math.abs(wrapAngle(v.yaw - usual.yaw)) + Math.abs(v.pitch - usual.pitch);
    let best = null;
    for (const v of views) {
      const seen = normals.filter((n) => rotF(rotF(n, 1, v.yaw), 0, v.pitch)[2] > 0.3).length;
      if (!best || seen > best.seen || (seen === best.seen && turn(v) < turn(best.v))) best = { v, seen };
    }
    return { yaw: best.v.yaw, pitch: best.v.pitch, hidden: normals.length - best.seen };
  }

  // What really happened during the scan.
  function scanOpening({ status, doubt = [], hold }) {
    if (status === 'repaired' || doubt.length) {
      const guess = doubt.length === 1 ? t('Scanned! I had to guess 1 sticker. It has a question mark: check it.')
        : t('Scanned! I had to guess {n} stickers. They have a question mark: check them.', { n: doubt.length });
      // To check them, the cube must be held the way the screen shows it.
      return hold && hold.whiteUp ? guess + ' ' + t('Now hold your cube with yellow on top and green in front, like on the screen.') : guess;
    }
    if (!hold) return t('Scanned!');
    if (hold.whiteUp) return t('Scanned! You held the cube with white on top. No problem: now hold it with yellow on top and green in front, like on the screen.');
    if (hold.flip) return t('Scanned! Your camera shows everything mirrored. No problem: I worked it out.');
    const turned = hold.rot.map((r, i) => (r ? i + 1 : 0)).filter(Boolean);
    if (turned.length === 1) return t('Scanned! Picture {n} was turned. No problem: I turned it back.', { n: turned[0] });
    if (turned.length) return t('Scanned! Some pictures were turned. No problem: I turned them back.');
    if (hold.dir < 0) {
      return isPyra() ? t('Scanned! You turned the Pyraminx the other way. No problem: I worked it out.')
        : t('Scanned! You turned the cube the other way. No problem: I worked it out.');
    }
    if (hold.swap) return t('Scanned! You showed the bottom before the top. No problem: I worked it out.');
    return t('Scanned!');
  }

  function stopAll() {
    cancelWait(); stopHelp(); stopRepeat();
    if (S.paint != null) endPaint(false);
    msg('');
  }

  function paintGrey() {
    if (isPyra()) S.cube = S.cube.map(() => Cube.GREY);
    else for (const c of S.cube) if (shown(c) && !fixedCentre(c)) for (const s of c.s) s.c = Cube.GREY;
    S.marks.clear();
    afterChange();
  }

  function paintAt(x, y) {
    for (let i = polys.length - 1; i >= 0; i--) {
      const p = polys[i];
      if (!inside(p.pts, x, y)) continue;
      if (!p.set) return;
      if (p.set === 'fixed') { msg(t("The centres can't be painted: they never move. Turn your cube so it matches them.")); return; }
      p.set(S.paint);
      S.marks.delete(p.mark);
      msg('');
      afterChange();
      return;
    }
  }

  function inside(pts, x, y) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  function buildPalette() {
    const pal = $('palette');
    pal.innerHTML = '';
    PALETTE.forEach((col, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.background = col;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', colorWord(i));
      b.title = colorWord(i);
      b.dataset.color = i;
      b.innerHTML = '<span class="cnt"></span>';
      b.addEventListener('click', () => { S.paint = i; updatePalette(); });
      pal.appendChild(b);
    });
  }

  function updatePalette() {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    if (isPyra()) for (const c of S.cube) counts[c]++;
    else for (const c of S.cube) if (shown(c)) for (const s of c.s) counts[s.c]++;
    const per = isPyra() ? 9 : S.size * S.size;
    for (const b of $('palette').children) {
      const i = +b.dataset.color;
      b.hidden = isPyra() && (i === 1 || i === 4);
      b.setAttribute('aria-checked', String(S.paint === i));
      b.querySelector('.cnt').textContent = i === Cube.GREY ? (counts[i] || '') : counts[i] + '/' + per;
    }
  }

  // ---------- Repeat experiment ----------

  function startRepeat() {
    if (refuseWhileScanning()) return;
    if (S.paint != null) return;
    cancelWait();
    const seq = P.parseSeq($('rep-seq').value);
    if (!seq || !seq.length) {
      $('rep-out').textContent = isPyra() ? t("Use the letters U L R B (u l r b for the tips), with ' for backwards.")
        : isBig() ? t("Use the letters U D L R F B (u d l r f b for the layers just inside), with ' for backwards and 2 for a half turn.")
          : t("Use the letters U D L R F B, with ' for backwards and 2 for a half turn.");
      return;
    }
    stopHelp();
    if (busy()) return;
    setFront('F', false);
    const order = P.order(seq);
    S.repeat = { seq, order, rep: 0, paused: false, acc: 0, fast: order > 12 };
    $('rep-stop').disabled = false;
    renderRepeat();
  }

  function stopRepeat() {
    if (!S.repeat) return;
    S.repeat = null;
    $('rep-stop').disabled = true;
    $('rep-go').textContent = t('Repeat!');
  }

  function repeatTick(dt) {
    const R = S.repeat;
    if (!R || R.paused || busy()) return;
    if (R.order == null || R.rep >= R.order) {
      const n = R.order, moves = R.order * R.seq.length;
      stopRepeat();
      $('rep-out').innerHTML = n == null ? t('That takes too long: more than 5000 repeats!')
        : t('Back to the start after <strong>{n}</strong> repeats ({m} moves)!', { n: Site.num(n, 0), m: Site.num(moves, 0) });
      return;
    }
    if (!R.fast || R.rep < 2) {
      enqueue(R.seq, { dur: S.speed ? Math.min(S.speed, 0.2) : 0, done: () => { R.rep++; renderRepeat(); } });
      return;
    }
    // Speed up: show many repeats per second, finishing in a few seconds.
    const left = R.order - R.rep;
    const rate = Math.max(3, (R.order - 2) / Math.min(8, Math.max(2, (R.order - 2) * 0.3)));
    R.acc += dt * rate;
    const k = Math.min(left, Math.floor(R.acc));
    if (!k) return;
    R.acc -= k;
    for (let i = 0; i < k; i++) {
      P.apply(S.cube, R.seq);
      for (const m of R.seq) S.history.push({ type: 'move', m });
    }
    R.rep += k;
    renderRepeat();
    afterChange();
  }

  function renderRepeat() {
    const R = S.repeat;
    if (!R) return;
    $('rep-out').innerHTML = t('Repeats so far: <strong>{n}</strong>', { n: Site.num(R.rep, 0) }) +
      (R.fast && R.rep >= 2 ? ' · ' + t('fast forward…') : '');
    $('rep-go').textContent = R.paused ? t('Resume') : t('Pause');
  }

  function repeatButton() {
    const R = S.repeat;
    if (!R) { startRepeat(); return; }
    R.paused = !R.paused;
    renderRepeat();
  }

  // ---------- Readouts ----------

  function updateFaceButtons() {
    if (isPyra()) return;
    for (const row of document.querySelectorAll('.face-name')) {
      const abs = Cube.VIEW[S.front][row.dataset.face];
      row.querySelector('.face-dot').style.background = PALETTE[P.center(S.cube, abs)];
    }
  }

  function rulesList() {
    const ok = (b) => `<span class="${b ? 'ok' : 'bad'}">${b ? '✓' : '✗'}</span> `;
    const word = (p) => p ? t('odd') : t('even');
    if (isPyra()) {
      const inv = Pyra.invariants(S.cube);
      return [
        ok(!inv.flip) + (inv.flip ? t('One edge is flipped on its own') : t('Flipped edges come in pairs')),
        ok(!inv.edgeParity) + (inv.edgeParity ? t('Two edges are swapped on their own') : t('Edges are only moved three at a time')),
        ok(true) + t('Tips and corners can be turned any way'),
      ];
    }
    const inv = isBig() ? Big.invariants(S.cube, S.size) : Cube.invariants(S.cube);
    const twist = ok(!inv.twist) + (inv.twist === 1 ? t('Corner twists: one third of a turn left over') : inv.twist === 2 ? t('Corner twists: two thirds of a turn left over') : t('Corner twists add up to whole turns'));
    const wings = () => ok(inv.wingsOK) + (inv.wingsOK ? t('Small edge pieces never flip on their own') : t('A small edge piece is flipped on its own'));
    if (two()) return [twist, ok(true) + t('No edges, so any two corners can be swapped')];
    if (S.size === 4) return [twist, wings(), ok(true) + t('Any two pieces can be swapped: the inner layers make up for it')];
    const flip = ok(!inv.flip) + (S.size === 5
      ? (inv.flip ? t('One middle edge is flipped on its own') : t('Flipped middle edges come in pairs'))
      : (inv.flip ? t('One edge is flipped on its own') : t('Flipped edges come in pairs')));
    const swaps = ok(inv.cornerParity === inv.edgeParity) + (S.size === 5
      ? t('Swaps: corners {a}, middle edges {b}', { a: word(inv.cornerParity), b: word(inv.edgeParity) })
      : t('Swaps: corners {a}, edges {b}', { a: word(inv.cornerParity), b: word(inv.edgeParity) }));
    return S.size === 5 ? [twist, flip, swaps, wings()] : [twist, flip, swaps];
  }

  function afterChange() {
    const moves = S.history.filter((h) => h.type === 'move');
    $('r-moves').textContent = Site.num(moves.length, 0);
    const last = moves.slice(-30).map((h) => h.m);
    $('history').textContent = last.length ? (moves.length > 30 ? '… ' : '') + last.join(' ') : t('No moves yet.');

    const painting = S.paint != null;
    const problems = painting ? null : P.check(S.cube);
    const solved = !painting && P.isSolved(S.cube);
    $('r-status').textContent = painting ? t('Painting…') : solved ? t('Solved!') : problems.length ? t('Impossible!') : t('Mixed up');

    // Hidden rules
    const rules = $('rules');
    if (painting || problems.some((p) => !['twist', 'flip', 'parity', 'wingFlip'].includes(p.code))) {
      rules.innerHTML = `<li>${t('Finish painting to see the hidden rules.')}</li>`;
      $('verdict').textContent = '';
      $('r-rules').textContent = '–';
    } else {
      rules.innerHTML = rulesList().map((x) => `<li>${x}</li>`).join('');
      const good = !problems.length;
      $('verdict').textContent = good ? t('This cube can be solved.') : t('This cube can never be solved by turning!');
      $('r-rules').innerHTML = good ? `<span class="ok-mark">✓</span> ${t('kept')}` : `✗ ${t('broken')}`;
    }
    if (painting) updatePalette();
    updateFaceButtons();
    S.dirty = true;
    if (!S.anim) draw();
  }

  // ---------- Controls ----------

  function buildFaceButtons() {
    const grid = $('face-buttons');
    grid.innerHTML = '';
    const row = (key, label, dot, moves) => {
      const name = document.createElement('div');
      name.className = 'face-name';
      name.dataset.face = key;
      name.innerHTML = (dot ? '<span class="face-dot"></span>' : '') + t(label);
      grid.appendChild(name);
      for (const m of moves) {
        const b = document.createElement('button');
        b.className = 'btn' + (m[0] !== m[0].toUpperCase() ? ' inner' : '');
        b.textContent = m;
        b.addEventListener('click', () => userMoves([m]));
        grid.appendChild(b);
      }
    };
    if (isPyra()) {
      grid.style.gridTemplateColumns = 'auto repeat(4, minmax(0, 1fr))';
      for (const X of Pyra.CORNERS) { const x = X.toLowerCase(); row(X, CORNER_WORDS[X], false, [X, X + "'", x, x + "'"]); }
      return;
    }
    grid.style.gridTemplateColumns = isBig() ? 'auto repeat(6, minmax(0, 1fr))' : '';
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) {
      const x = f.toLowerCase();
      row(f, FACE_WORDS[f], true, isBig() ? [f, f + "'", f + '2', x, x + "'", x + '2'] : [f, f + "'", f + '2']);
    }
  }

  // ---------- Counting ----------

  const F = (n) => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return r; };
  const COUNT = (() => {
    const corners = [
      { math: '8 × 7 × 6 × 5 × 4 × 3 × 2 × 1', f: 40320n },
      { math: '3 × 3 × 3 × 3 × 3 × 3 × 3', f: 2187n },
    ];
    const centres = { math: '24! ÷ (4! × 4! × 4! × 4! × 4! × 4!)', f: F(24) / 24n ** 6n };
    return {
      2: { list: 'count-steps-2', ids: 'cm2-', rows: [...corners, { math: '÷ 24', div: 24n }] },
      3: { list: 'count-steps', ids: 'cm-', rows: [...corners, { math: '12 × 11 × 10 × … × 2 × 1', f: 479001600n },
        { math: '2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2', f: 2048n }, { math: '÷ 2', div: 2n }] },
      4: { list: 'count-steps-4', ids: 'cm4-', rows: [...corners, { math: '24 × 23 × 22 × … × 2 × 1', f: F(24) }, centres, { math: '÷ 24', div: 24n }] },
      5: { list: 'count-steps-5', ids: 'cm5-', rows: [{ math: '43 252 003 274 489 856 000', f: 43252003274489856000n },
        { math: '24 × 23 × 22 × … × 2 × 1', f: F(24) }, centres, centres] },
      pyra: { list: 'count-steps-p', ids: 'cmp-', rows: [{ math: '3 × 3 × 3 × 3', f: 81n }, { math: '3 × 3 × 3 × 3', f: 81n },
        { math: '6 × 5 × 4 × 3 × 2 × 1 ÷ 2', f: 360n }, { math: '2 × 2 × 2 × 2 × 2', f: 32n }] },
    };
  })();
  const totalOf = (k) => COUNT[k].rows.reduce((tot, r) => (r.f ? tot * r.f : tot / r.div), 1n);

  function initCount() {
    const fmt = (n) => BigInt(n).toLocaleString(Site.locale);
    for (const k in COUNT) {
      let total = 1n;
      COUNT[k].rows.forEach((r, i) => {
        total = r.f ? total * r.f : total / r.div;
        const lead = r.f ? r.math + ' = ' + fmt(r.f) : r.math;
        const el = $(COUNT[k].ids + i);
        if (el) el.innerHTML = `${lead}<br>${t('Total so far:')} <span class="total">${fmt(total)}</span>`;
      });
    }
    const N3 = Number(totalOf(3)), N2 = Number(totalOf(2)), N4 = Number(totalOf(4)), N5 = Number(totalOf(5)), NP = Number(totalOf('pyra'));
    const years = N3 / 31557600;
    const cube = 0.057, earth = 5.1e14;
    const compare = {
      3: [
        t('Showing one position every second would take about {y} billion years: around {k} times the age of the Universe.', { y: Site.num(years / 1e9, 0), k: Site.num(years / 13.8e9, 0) }),
        t('One real cube for every position (5.7 cm each) would cover the whole Earth in a layer {d} m deep.', { d: Site.num(N3 * cube * cube / earth * cube, 0) }),
        t('Lined up in a row, those cubes would stretch {ly} light-years: far past the nearest stars.', { ly: Site.num(N3 * cube / 9.4607e15, 0) }),
      ],
      2: [
        t('Showing one position every second would take about {d} days, day and night.', { d: Site.num(N2 / 86400, 0) }),
        t('One 2×2 cube for every position (5 cm each), stacked in a tower, would reach {km} km high: higher than where space begins (100 km)!', { km: Site.num(N2 * 0.05 / 1000, 0) }),
        t('The big cube has about {k} million million times more positions.', { k: Site.num(N3 / N2 / 1e12, 0) }),
      ],
      4: [
        t('That is about {k} million times more than the 3×3’s number multiplied by itself!', { k: Site.num(N4 / N3 / N3 / 1e6, 0) }),
        t('If all 8 billion people on Earth each showed one new position every second, it would still take about {y} billion billion billion years.', { y: Site.num(N4 / 8e9 / 31557600 / 1e27, 0) }),
      ],
      5: [
        t('That is more than the number of atoms in a million billion billion planets like the Earth.'),
        t('It has about {k} billion billion billion times more positions than a 4×4.', { k: Site.num(N5 / N4 / 1e27, 0) }),
      ],
      pyra: [
        t('Showing one position every second would take about {d} days: well over two years.', { d: Site.num(NP / 86400, 0) }),
        t('Without the tips there are only {n} positions, and none needs more than 11 big turns. The helper looks at all of them to find the shortest way!', { n: fmt(NP / 81) }),
        t('The 3×3 has about {k} billion times more positions.', { k: Site.num(N3 / NP / 1e9, 0) }),
      ],
    };

    let count = 1;
    const list = () => [...document.querySelectorAll('#' + COUNT[S.size].list + ' li')];
    renderCount = (restart) => {
      const items = list();
      if (restart) count = 1;
      $('big-number').textContent = fmt(totalOf(S.size));
      $('compare').innerHTML = compare[S.size].map((x) => `<li>${x}</li>`).join('');
      items.forEach((li, i) => li.classList.toggle('hidden', i >= count));
      $('count-result').hidden = count < items.length;
      $('count-next').disabled = count >= items.length;
    };
    $('count-next').addEventListener('click', () => { count = Math.min(list().length, count + 1); renderCount(); });
    $('count-all').addEventListener('click', () => { count = list().length; renderCount(); });
    renderCount();
  }
  let renderCount = () => {};

  // ---------- Which puzzle ----------

  // Parts of the page that belong to some puzzles only: data-only="3 5 pyra".
  function showOnly() {
    const k = String(S.size);
    for (const el of document.querySelectorAll('[data-only]')) {
      const on = el.dataset.only.split(' ').includes(k);
      el.classList.toggle('off', !on);
      if (el.tagName === 'OPTION') el.disabled = !on;
    }
    // Repeat presets: keep only those for this puzzle.
    const sel = $('rep-preset');
    if (!sel._all) sel._all = [...sel.options];
    sel.innerHTML = '';
    for (const o of sel._all) if (!o.dataset.only || o.dataset.only.split(' ').includes(k)) sel.appendChild(o);
    sel.selectedIndex = 0;
    $('rep-seq').value = sel.value;
  }

  function setSize(n, quiet) {
    n = n === 'pyra' ? 'pyra' : SIZES.includes(+n) ? +n : 3;
    if (scanning()) $('scan-cancel').click();
    cancelWait(); stopHelp(); stopRepeat();
    if (S.paint != null) endPaint(false);
    S.size = n;
    document.documentElement.dataset.cube = String(n);
    for (const b of document.querySelectorAll('[data-size]')) {
      const on = b.dataset.size === String(n);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    try { localStorage.setItem('rub.size', String(n)); } catch (e) { /* private mode */ }
    S.queue = []; S.anim = null;
    S.cube = P.solved(); S.base = P.solved(); S.history = [];
    S.marks.clear();
    buildFaceButtons();
    showOnly();
    setFront('F');
    if (!quiet) msg('');
    $('rep-out').textContent = '';
    renderCount(true);
    afterChange();
    // Get the solver's tables ready while the player looks around.
    setTimeout(() => {
      if (S.size !== n) return;
      if (two()) buildTable();
      else if (isPyra()) Pyra.table();
      else if (isBig()) { for (const k of (n === 5 ? ['pc', 'xc', 'wing'] : ['xc', 'wing'])) Big.cycles(n, k); }
    }, 400);
  }

  // Pointer: drag to turn the view, click to paint.
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved < 4) return;
    S.yawTarget = S.pitchTarget = null;
    S.yaw += dx * 0.009;
    S.pitch = Math.max(-1.45, Math.min(1.45, S.pitch + dy * 0.009));
    S.dirty = true;
  });
  const endDrag = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.moved < 6 && S.paint != null) {
      const r = canvas.getBoundingClientRect();
      paintAt(e.clientX - r.left, e.clientY - r.top);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });

  document.addEventListener('keydown', (e) => {
    const el = e.target, tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = e.key.toUpperCase();
    if ((isPyra() ? 'ULRB' : 'UDLRFB').includes(f) && f.length === 1) {
      e.preventDefault();
      userMoves([e.shiftKey ? f + "'" : f]);
    }
  });
  Site.onSpace(() => {
    if (S.help) togglePlay();
    else if (S.repeat) repeatButton();
  });

  $('scramble').addEventListener('click', scramble);
  $('undo').addEventListener('click', undo);
  $('reset').addEventListener('click', reset);
  $('view-reset').addEventListener('click', resetView);
  $('labels').addEventListener('change', (e) => { S.labels = e.target.checked; S.dirty = true; draw(); });
  $('speed').addEventListener('change', (e) => { S.speed = +e.target.value; });
  $('solve').addEventListener('click', () => startHelp(false));
  $('solve-learn').addEventListener('click', () => startHelp(false));
  $('solve-fast').addEventListener('click', () => startHelp(true));
  $('help-next').addEventListener('click', () => { if (S.help) { S.help.playing = false; S.help.stopAt = null; helpNext(); renderHelp(); } });
  $('help-play').addEventListener('click', togglePlay);
  $('help-step').addEventListener('click', () => { if (S.help && !busy()) { S.help.playing = true; S.help.stopAt = S.help.pos; S.help.wait = 0; renderHelp(); } });
  $('help-stop').addEventListener('click', () => { stopHelp(); setFront('F'); });
  $('paint').addEventListener('click', startPaint);
  // A cancelled scan takes "First finish your scan" with it. startPaint() and setSize() cancel
  // by clicking too, and write their own messages afterwards.
  for (const id of ['scan-cancel', 'scan-choose-cancel']) $(id).addEventListener('click', () => msg(''));
  $('paint-done').addEventListener('click', paintDone);
  $('paint-grey').addEventListener('click', paintGrey);
  $('paint-cancel').addEventListener('click', () => endPaint(false));
  $('paint-scan').addEventListener('click', () => { $('scan-start').click(); $('scan-box').scrollIntoView({ block: 'nearest' }); });
  $('t-twist').addEventListener('click', () => tamper('twist'));
  $('t-flip').addEventListener('click', () => tamper('flip'));
  $('t-swap').addEventListener('click', () => tamper('swap'));
  $('t-swapc').addEventListener('click', () => tamper('swapC'));
  for (const b of document.querySelectorAll('[data-size]')) b.addEventListener('click', () => { if (b.dataset.size !== String(S.size)) setSize(b.dataset.size); });
  $('repair').addEventListener('click', repair);
  $('rep-preset').addEventListener('change', (e) => {
    if (e.target.value) $('rep-seq').value = e.target.value;
    else { $('rep-seq').value = ''; $('rep-seq').focus(); }
  });
  $('rep-seq').addEventListener('input', () => { $('rep-preset').value = ''; });
  $('rep-seq').addEventListener('keydown', (e) => { if (e.key === 'Enter') { stopRepeat(); startRepeat(); } });
  $('rep-go').addEventListener('click', repeatButton);
  $('rep-stop').addEventListener('click', () => { stopRepeat(); $('rep-out').textContent = ''; });
  for (const b of document.querySelectorAll('[data-alg]')) {
    b.addEventListener('click', () => {
      if (S.paint != null) return;
      setFront('F', false);
      userMoves(b.dataset.alg.split(' '));
      msg(t('Recipe:') + ' <code>' + b.dataset.alg + '</code>');
      $('scene').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  // Redraw straight away after any control change (the animation loop may be paused in background tabs).
  document.addEventListener('input', () => { if (S.dirty) draw(); });
  document.addEventListener('click', () => { if (S.dirty) draw(); });

  window.RubikPage = { useScan, stopAll, size: () => S.size, setSize, state: S };
  buildPalette();
  initCount();
  let start = '3';
  const q = new URLSearchParams(location.search).get('cube');
  try { start = q || localStorage.getItem('rub.size') || '3'; } catch (e) { start = q || '3'; }
  setSize(start, true);
  requestAnimationFrame(frame);
})();
