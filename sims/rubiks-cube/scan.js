// Camera scanner for the Rubik's cube page. The player shows the faces to the camera one by
// one; we read N×N colours per face (9 triangles on a Pyraminx), sort all the stickers into
// the colours (the same number each), calibrated on stickers we already know: the fixed
// centres of a 3×3 or 5×5, or the white-blue-red corner a 2×2 or 4×4 is held by.
// Then rubik.js gets the puzzle.
// The video never leaves the device: nothing is recorded, saved or sent.
(() => {
  'use strict';

  const t = Site.t;
  const dbg = window.ScanDebug;                          // only with ?scandebug=1
  const $ = (id) => document.getElementById(id);

  const PALETTE = ['#ffd500', '#ffffff', '#009b48', '#0046ad', '#ff5800', '#c41e3a', '#8a8f98'];
  const COLOR_WORDS = ['yellow', 'white', 'green', 'blue', 'orange', 'red', 'grey'];

  // Scan order. n: the face pointing at the camera; up/right: directions on the cube that
  // appear up and right in the camera picture (the camera looks at the face from outside).
  const STEPS = [
    { color: 2, n: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0],
      text: 'Show the <strong>green</strong> face to the camera, with <strong>yellow on top</strong>.' },
    { color: 4, n: [1, 0, 0], up: [0, 1, 0], right: [0, 0, -1],
      text: 'Turn the whole cube a quarter turn to the left: now <strong>orange</strong> faces the camera. Yellow stays on top.' },
    { color: 3, n: [0, 0, -1], up: [0, 1, 0], right: [-1, 0, 0],
      text: 'Turn it a quarter turn to the left again: <strong>blue</strong> faces the camera.' },
    { color: 5, n: [-1, 0, 0], up: [0, 1, 0], right: [0, 0, 1],
      text: 'And once more to the left: <strong>red</strong> faces the camera.' },
    { color: 0, n: [0, 1, 0], up: [0, 0, -1], right: [1, 0, 0],
      text: 'Turn back to green, then tip the top towards the camera: <strong>yellow</strong> faces the camera, with green at the bottom.' },
    { color: 1, n: [0, -1, 0], up: [0, 0, 1], right: [1, 0, 0],
      text: 'Now tip it the other way: <strong>white</strong> faces the camera, with green at the top.' },
  ];

  // The same turns for a 2×2, held by its white-blue-red corner (no centres to name faces).
  const TEXT2 = [
    'Hold the corner with <strong>white, blue and red</strong> at the bottom back left, with white facing down. Show the front to the camera.',
    'Turn the whole cube a quarter turn to the left: now its right side faces the camera. Keep the same side on top.',
    'Turn it a quarter turn to the left again: the back faces the camera. The white, blue and red corner is at the bottom right.',
    'And once more to the left. The white, blue and red corner is at the bottom left.',
    'Turn back to the start, then tip the top towards the camera: the top faces the camera.',
    'Now tip it the other way: the bottom faces the camera. The white, blue and red corner is at the bottom left.',
  ];
  const grid = () => (window.RubikPage ? RubikPage.size() : 3);
  const held = (N) => N === 2 || N === 4;               // held by a corner, not by centres
  // Cube position of a cell of a scan step (cells row by row from the picture's top left).
  // A 2×2 uses the 3×3 model's corners; a 4×4 or 5×5 sits at −h … h.
  function cellPos(s, cell, N) {
    const r = Math.floor(cell / N), c = cell % N, h = (N - 1) / 2;
    const off = (k) => (N === 3 ? k - 1 : N === 2 ? 2 * k - 1 : k - h);
    const k = N > 3 ? h : 1;
    return [0, 1, 2].map((a) => s.n[a] * k + s.right[a] * off(c) - s.up[a] * off(r));
  }
  // Stickers whose colour we know before looking: fixed centres, or the anchor corner.
  function knownCells(N) {
    const out = [], h = N === 2 ? 1 : (N - 1) / 2;
    STEPS.forEach((s, i) => {
      for (let cell = 0; cell < N * N; cell++) {
        const p = cellPos(s, cell, N);
        const known = held(N) ? p.every((v) => v === -h) : cell === (N * N - 1) / 2;
        if (known) out.push({ i, cell, color: s.color });
      }
    });
    return out;
  }
  const checkCube = (st, N) => (N > 3 ? Big.check(st, N) : Cube.check(st, N));

  const SIZE = 360;          // the square crop of the camera picture we work on, in pixels
  const GUIDE = 0.62;        // guide square, as a share of the crop
  const REACH = 0.09;        // how far (share of the crop) the face may sit from the guide's centre

  // ---------- Reading colours ----------

  // Where the face is in a SIZE×SIZE image: centre, side length and tilt (radians).
  const guidePose = (size = SIZE) => ({ cx: size / 2, cy: size / 2, side: size * GUIDE, ang: 0 });

  // How much a pose looks like a 3×3 face: nine even squares with dark gaps between them.
  // Lower is better; Infinity if the grid falls outside the picture.
  function poseScore(d, size, p, N = 3) {
    const cell = p.side / N, co = Math.cos(p.ang), si = Math.sin(p.ang), h = (N - 1) / 2;
    const at = (u, v) => {
      const x = Math.round(p.cx + co * u - si * v), y = Math.round(p.cy + si * u + co * v);
      return x < 0 || y < 0 || x >= size || y >= size ? -1 : (y * size + x) * 4;
    };
    let patchLum = 0, patchStd = 0;
    for (let r = -h; r <= h; r++) for (let c = -h; c <= h; c++) {
      let s0 = 0, s1 = 0, s2 = 0, q = 0, n = 0;
      for (let a = -1.5; a <= 1.5; a++) for (let b = -1.5; b <= 1.5; b++) {
        const i = at((c + a * 0.14) * cell, (r + b * 0.14) * cell);
        if (i < 0) return Infinity;
        s0 += d[i]; s1 += d[i + 1]; s2 += d[i + 2];
        q += d[i] * d[i] + d[i + 1] * d[i + 1] + d[i + 2] * d[i + 2];
        n++;
      }
      const m0 = s0 / n, m1 = s1 / n, m2 = s2 / n;
      patchLum += (m0 + m1 + m2) / 3;
      patchStd += Math.sqrt(Math.max(0, q / n - m0 * m0 - m1 * m1 - m2 * m2) / 3);
    }
    let lineLum = 0, ln = 0;
    const lines = N === 3 ? [-1.47, -0.5, 0.5, 1.47] : N === 2 ? [-0.98, 0, 0.98]
      : [-(N / 2 - 0.03), ...Array.from({ length: N - 1 }, (_, i) => i + 1 - N / 2), N / 2 - 0.03];
    const reach = N / 2 - 0.2;
    for (const k of lines) for (let t = -reach; t <= reach + 0.01; t += reach / 4) {
      for (const [u, v] of [[k, t], [t, k]]) {
        const i = at(u * cell, v * cell);
        if (i < 0) return Infinity;
        lineLum += (d[i] + d[i + 1] + d[i + 2]) / 3;
        ln++;
      }
    }
    return (lineLum / ln + 0.8 * patchStd / (N * N)) / (patchLum / (N * N) + 10);
  }

  // Finds the face: a coarse search over position, size and tilt, then the best few
  // candidates are fine-tuned by small steps (the dark gaps are thin, so the best
  // coarse guess is not always the right one).
  // Box blur (radius r) of an RGBA image, so the coarse search can't step over thin gaps.
  function blur(d, size, r) {
    const tmp = new Float32Array(size * size * 3), out = new Uint8ClampedArray(size * size * 4);
    const w = 2 * r + 1;
    for (let y = 0; y < size; y++) for (let ch = 0; ch < 3; ch++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += d[(y * size + Math.min(size - 1, Math.max(0, x))) * 4 + ch];
      for (let x = 0; x < size; x++) {
        tmp[(y * size + x) * 3 + ch] = acc / w;
        acc += d[(y * size + Math.min(size - 1, x + r + 1)) * 4 + ch] - d[(y * size + Math.max(0, x - r)) * 4 + ch];
      }
    }
    for (let x = 0; x < size; x++) for (let ch = 0; ch < 3; ch++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[(Math.min(size - 1, Math.max(0, y)) * size + x) * 3 + ch];
      for (let y = 0; y < size; y++) {
        out[(y * size + x) * 4 + ch] = acc / w;
        acc += tmp[(Math.min(size - 1, y + r + 1) * size + x) * 3 + ch] - tmp[(Math.max(0, y - r) * size + x) * 3 + ch];
      }
    }
    return out;
  }

  function locate(d, size = SIZE, N = grid()) {
    const soft = blur(d, size, Math.round(size / 90));
    const cands = [];
    // Stay near the guide square, so the grid can never slip a whole row off the face.
    const inside = (p) => Math.abs(p.cx / size - 0.5) <= REACH && Math.abs(p.cy / size - 0.5) <= REACH &&
      p.side >= size * 0.45 && p.side <= size * 0.8 && Math.abs(p.ang) <= 0.5;
    for (let a = -28; a <= 28; a += 4) for (let f = 0.46; f <= 0.8; f += 0.04)
      for (let dx = -REACH; dx <= REACH + 1e-9; dx += REACH / 4) for (let dy = -REACH; dy <= REACH + 1e-9; dy += REACH / 4) {
        const p = { cx: size * (0.5 + dx), cy: size * (0.5 + dy), side: size * f, ang: a * Math.PI / 180 };
        p.score = poseScore(soft, size, p, N);
        if (p.score < Infinity) cands.push(p);
      }
    cands.sort((a, b) => a.score - b.score);
    // Small steps downhill: first on the blurred picture, then on the sharp one.
    const climb = (img, start, first) => {
      let p = { ...start, score: poseScore(img, size, start, N) };
      const step = { cx: size * first, cy: size * first, side: size * first, ang: first * 100 * Math.PI / 180 };
      for (let iter = 0; iter < 80; iter++) {
        let moved = false;
        for (const k of ['cx', 'cy', 'side', 'ang']) for (const sgn of [-1, 1]) {
          const q = { ...p, [k]: p[k] + sgn * step[k] };
          if (!inside(q)) continue;
          q.score = poseScore(img, size, q, N);
          if (q.score < p.score) { p = q; moved = true; }
        }
        if (!moved) {
          for (const k in step) step[k] /= 2;
          if (step.cx < 0.5) break;
        }
      }
      return p;
    };
    let best = { ...guidePose(size) };
    best.score = poseScore(d, size, best, N);
    for (const start of [guidePose(size), ...cands.slice(0, 16)]) {
      const p = climb(d, climb(soft, start, 0.03), 0.01);
      if (p.score < best.score) best = p;
    }
    return best;
  }

  // Reads the 9 sticker colours of a face at a pose (found with locate() if not given).
  // Returns [r, g, b] for each cell, row by row from the top left of the picture.
  const SAMPLE = { half: 0.25, lo: 0.15, hi: 0.6 };  // patch size; keep the pixels between the darkest 15 % and the brightest 40 %
  function sampleFace(data, size = SIZE, pose = null, opt = SAMPLE, N = grid()) {
    const p = pose || locate(data, size, N);
    const cell = p.side / N, co = Math.cos(p.ang), si = Math.sin(p.ang), h = (N - 1) / 2;
    const half = Math.max(2, Math.round(cell * opt.half));
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const u0 = (c - h) * cell, v0 = (r - h) * cell;
      const px = [];
      for (let v = -half; v <= half; v++) for (let u = -half; u <= half; u++) {
        const x = Math.round(p.cx + co * (u0 + u) - si * (v0 + v)), y = Math.round(p.cy + si * (u0 + u) + co * (v0 + v));
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const i = (y * size + x) * 4;
        px.push([data[i], data[i + 1], data[i + 2]]);
      }
      if (!px.length) { out.push([128, 128, 128]); continue; }
      // Drop the darkest bits (gaps, shadows) and the brightest (shiny reflections).
      px.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
      const keep = px.slice(Math.floor(px.length * opt.lo), Math.max(1, Math.ceil(px.length * opt.hi)));
      const med = (k) => { const v = keep.map((q) => q[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
      out.push([med(0), med(1), med(2)]);
    }
    return out;
  }

  // Rough guess for one colour, for the live preview (before we can calibrate).
  function quickClass([r, g, b]) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const v = max / 255, s = max ? (max - min) / max : 0;
    if (s < 0.3 && v > 0.35) return 1;
    let h = 0;
    if (max !== min) {
      if (max === r) h = 60 * (((g - b) / (max - min)) % 6);
      else if (max === g) h = 60 * ((b - r) / (max - min) + 2);
      else h = 60 * ((r - g) / (max - min) + 4);
    }
    if (h < 0) h += 360;
    if (h < 14 || h >= 320) return 5;
    if (h < 40) return 4;
    if (h < 75) return 0;
    if (h < 170) return 2;
    if (h < 270) return 3;
    return 5;
  }

  function lab([r, g, b]) {
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const R = lin(r), G = lin(g), B = lin(b);
    const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
    const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
    const f = (v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  }

  const hex = (h) => h.match(/\w\w/g).map((x) => parseInt(x, 16));

  // Lightness counts less than colour: shadows and lamps change it a lot.
  const dist = (p, q) => Math.sqrt(0.3 * (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);

  // Minimum-cost assignment (Hungarian method). cost: n rows × m columns, n ≤ m.
  function hungarian(a) {
    const n = a.length, m = a[0].length, INF = 1e18;
    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0);
    const p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0];
        let delta = INF, j1 = 0;
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const cur = a[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const ans = new Array(n);
    for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1;
    return ans;
  }

  // faces[i][cell] = [r, g, b] for the 6 scan steps → colour index for every sticker.
  // Each colour gets exactly N×N stickers, matched to the known stickers seen in the same light.
  function classify(faces, N = grid()) {
    return sortColours(faces, {
      colors: [0, 1, 2, 3, 4, 5], per: N * N, known: knownCells(N),
      valid: (out) => checkCube(buildCube(out, N), N).length === 0,
    });
  }
  // The same for any puzzle: colors to use, per = stickers of each, known = stickers we know,
  // valid(colours) = is that a real puzzle.
  function sortColours(faces, { colors, per, known, valid }) {
    const isKnown = (i, cell) => known.find((k) => k.i === i && k.cell === cell);
    const kw = known.find((k) => k.color === 1);                 // a white sticker balances the light
    const w = kw ? faces[kw.i][kw.cell] : [235, 235, 235];
    const gain = w.map((c) => Math.max(0.4, Math.min(4, 235 / Math.max(1, c))));
    const bal = faces.map((f) => f.map((rgb) => rgb.map((c, k) => Math.min(255, c * gain[k]))));
    const L = bal.map((f) => f.map(lab));
    const items = [];
    faces.forEach((f, i) => f.forEach((_, cell) => { if (!isKnown(i, cell)) items.push({ i, cell, lab: L[i][cell] }); }));
    const mean = (pts) => [0, 1, 2].map((d) => pts.reduce((s, p) => s + p[d], 0) / pts.length);
    const seen = (k) => known.filter((x) => x.color === k).map((x) => L[x.i][x.cell]);
    // Starting guesses: the known stickers. For colours with none (2×2) we try a few
    // guesses: by hue, the usual sticker colours, and the stickers least like the others.
    const unknown = colors.filter((k) => !seen(k).length);
    const base = [0, 1, 2, 3, 4, 5].map((k) => (colors.includes(k) && seen(k).length ? mean(seen(k)) : null));
    const pick = (k) => (k === 4 && !colors.includes(4) ? 5 : k === 1 && !colors.includes(1) ? 0 : k);
    const starts = [];
    if (!unknown.length) starts.push(base);
    else {
      starts.push(base.map((r, k) => {
        if (r) return r;
        if (!colors.includes(k)) return null;
        const guess = items.filter((it) => pick(quickClass(bal[it.i][it.cell])) === k).map((it) => it.lab);
        return guess.length ? mean(guess) : lab(hex(PALETTE[k]));
      }));
      starts.push(base.map((r, k) => r || (colors.includes(k) ? lab(hex(PALETTE[k])) : null)));
      const far = base.slice();
      if (!far.some(Boolean)) {
        // nothing known (Pyraminx): start from the most colourful sticker
        const chroma = (q) => Math.hypot(q[1], q[2]);
        far[unknown[0]] = items.reduce((b, it) => (chroma(it.lab) > chroma(b) ? it.lab : b), items[0].lab);
      }
      for (const k of unknown) {
        if (far[k]) continue;
        let best = null, bd = -1;
        for (const it of items) {
          const d = Math.min(...far.filter(Boolean).map((r) => dist(it.lab, r)));
          if (d > bd) { bd = d; best = it.lab; }
        }
        far[k] = best;
      }
      // the far-away stickers are named by their nearest usual colour
      const pal = unknown.map((k) => lab(hex(PALETTE[k])));
      const picks = unknown.map((k) => far[k]);
      const order = hungarian(picks.map((q) => pal.map((r) => dist(q, r))));
      const far2 = base.slice();
      picks.forEach((q, x) => { far2[unknown[order[x]]] = q; });
      starts.push(far2.map((r, k) => r || (colors.includes(k) ? lab(hex(PALETTE[k])) : null)));
    }
    const owner = [];
    for (const k of colors) for (let s = 0; s < per - seen(k).length; s++) owner.push(k);
    const runs = starts.map((refs0) => {
      let refs = refs0, assign = null;
      for (let iter = 0; iter < 4; iter++) {
        const cost = items.map((it) => owner.map((k) => dist(it.lab, refs[k])));
        assign = hungarian(cost).map((j) => owner[j]);
        refs = refs.map((r, k) => (colors.includes(k) ? mean(items.filter((_, x) => assign[x] === k).map((it) => it.lab).concat(seen(k))) : r));
      }
      const spread = items.reduce((sum, it, x) => sum + dist(it.lab, refs[assign[x]]), 0);
      const out = faces.map((f, i) => f.map((_, cell) => { const k = isKnown(i, cell); return k ? k.color : null; }));
      items.forEach((it, x) => { out[it.i][it.cell] = assign[x]; });
      return { out, refs, spread, ok: valid(out) };
    });
    // Prefer a real cube; then the tightest groups of colours.
    runs.sort((a, b) => (b.ok - a.ok) || (a.spread - b.spread));
    const { out, refs } = runs[0];
    const fixed = repair(out, items.map((it) => ({ i: it.i, cell: it.cell, d: refs.map((r) => (r ? dist(it.lab, r) : 1e9)) })), valid);
    if (dbg) dbg.sorted(out, fixed);
    return fixed;
  }

  // If the colours make an impossible cube, a few stickers were probably mixed up (in dim
  // light, red and orange or white and yellow can look alike). Try swapping the stickers we
  // were least sure about, cheapest first, and keep the first change that gives a real cube.
  function repair(colours, stickers, valid) {
    if (valid(colours)) return colours;
    const col = (s) => colours[s.i][s.cell];
    const margin = (s) => { const own = s.d[col(s)]; return Math.min(...s.d.filter((_, k) => k !== col(s))) - own; };
    const doubt = stickers.slice().sort((a, b) => margin(a) - margin(b)).slice(0, 12);
    const tries = [];
    const n = doubt.length;
    const swapCost = (a, b) => a.d[col(b)] + b.d[col(a)] - a.d[col(a)] - b.d[col(b)];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (col(doubt[a]) === col(doubt[b])) continue;
      tries.push({ cost: swapCost(doubt[a], doubt[b]), moves: [[a, b]] });
    }
    // three stickers passing their colours round, or two separate swaps
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) for (let c = 0; c < n; c++) {
      if (a === b || b === c || a === c) continue;
      const A = doubt[a], B = doubt[b], C = doubt[c];
      if (new Set([col(A), col(B), col(C)]).size < 3) continue;
      tries.push({ cost: A.d[col(C)] + B.d[col(A)] + C.d[col(B)] - A.d[col(A)] - B.d[col(B)] - C.d[col(C)], cycle: [a, b, c] });
    }
    const pairs = tries.filter((x) => x.moves);
    for (let x = 0; x < pairs.length; x++) for (let y = x + 1; y < pairs.length; y++) {
      const [a, b] = pairs[x].moves[0], [c, e] = pairs[y].moves[0];
      if (new Set([a, b, c, e]).size < 4) continue;
      tries.push({ cost: pairs[x].cost + pairs[y].cost, moves: [[a, b], [c, e]] });
    }
    tries.sort((p, q) => p.cost - q.cost);
    for (const tr of tries.slice(0, 4000)) {
      const cols = colours.map((f) => f.slice());
      const set = (s, v) => { cols[s.i][s.cell] = v; };
      if (tr.cycle) {
        const [A, B, C] = tr.cycle.map((k) => doubt[k]);
        set(A, col(C)); set(B, col(A)); set(C, col(B));
      } else for (const [a, b] of tr.moves) { set(doubt[a], col(doubt[b])); set(doubt[b], col(doubt[a])); }
      if (valid(cols)) return cols;
    }
    return colours;      // no luck: the player fixes it by painting
  }

  // Colours per scan step → a cube for rubik.js.
  // (A 2×2 fills only the corners; the hidden centres keep the colours of the way it is held.)
  function buildCube(colours, N = grid()) {
    const M = N > 3 ? Big : Cube;
    const st = N > 3 ? Big.solved(N) : Cube.solved();
    STEPS.forEach((s, i) => {
      for (let cell = 0; cell < N * N; cell++) M.stickerAt(M.at(st, cellPos(s, cell, N)), s.n).c = colours[i][cell];
    });
    return st;
  }

  // ---------- Pyraminx ----------
  // Four triangle faces of 9 stickers. Held with the corner that has no yellow pointing up and
  // the corner with no green at the back: front, right side, left side, then the bottom.

  const PTEXT = [
    'Find the corner with <strong>no yellow</strong> and point it up. Turn the Pyraminx until the bottom corner with <strong>no green</strong> is at the back. Show the front face to the camera.',
    'Turn the whole Pyraminx a third of a turn to the left: the next face looks at the camera. The same corner stays on top.',
    'Another third of a turn to the left: the last side face looks at the camera.',
    'Turn back to the start, then tip the top away from you: the bottom faces the camera.',
  ];
  const PGUIDE = 0.8;          // guide triangle side, as a share of the crop
  const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // For each step: the face, its corners as they appear in the picture (top, bottom left,
  // bottom right; or top left, top right, bottom when the triangle points down), and each
  // sticker's place as shares of those three corners.
  const PSTEPS = ['F', 'R', 'L', 'D'].map((f) => {
    const V = Pyra.VERT, spots = [];
    Pyra.spots.forEach((s, i) => { if (s.face === f) spots.push(i); });
    const n = Pyra.spots[spots[0]].n, down = f === 'D';
    const up = down ? [0, 0, 1] : [0, 1, 0], right = vcross(up, n);
    let vs = Pyra.CORNERS.filter((x) => x !== Pyra.FACES[f].opp);
    if (!down) vs = ['U', ...vs.filter((x) => x !== 'U').sort((a, b) => vdot(V[a], right) - vdot(V[b], right))];
    else { vs.sort((a, b) => vdot(V[b], up) - vdot(V[a], up)); vs = [...vs.slice(0, 2).sort((a, b) => vdot(V[a], right) - vdot(V[b], right)), vs[2]]; }
    const [A, B, C] = vs.map((x) => V[x]), e1 = vsub(B, A), e2 = vsub(C, A);
    const a11 = vdot(e1, e1), a12 = vdot(e1, e2), a22 = vdot(e2, e2), det = a11 * a22 - a12 * a12;
    const bary = spots.map((i) => {
      const q = vsub(Pyra.spots[i].c, A), b1 = vdot(q, e1), b2 = vdot(q, e2);
      const u = (a22 * b1 - a12 * b2) / det, v = (a11 * b2 - a12 * b1) / det;
      return [1 - u - v, u, v];
    });
    return { face: f, verts: vs, down, spots, bary };
  });
  // The picture corners of a pose.
  function triCorners(p, down) {
    const R = p.side / Math.sqrt(3), co = Math.cos(p.ang), si = Math.sin(p.ang);
    const loc = down ? [[-p.side / 2, -R / 2], [p.side / 2, -R / 2], [0, R]] : [[0, -R], [-p.side / 2, R / 2], [p.side / 2, R / 2]];
    return loc.map(([x, y]) => [p.cx + co * x - si * y, p.cy + si * x + co * y]);
  }
  const atBary = (P, [a, b, c]) => [a * P[0][0] + b * P[1][0] + c * P[2][0], a * P[0][1] + b * P[1][1] + c * P[2][1]];
  // Lines of dark plastic: between the stickers and along the border.
  const TRI_LINES = (() => {
    const pts = [];
    for (const k of [0.015, 1 / 3, 2 / 3]) for (let i = 0; i < 3; i++) for (let s = 0.08; s < 0.95; s += 0.12) {
      const b = [0, 0, 0];
      b[i] = k; b[(i + 1) % 3] = (1 - k) * s; b[(i + 2) % 3] = (1 - k) * (1 - s);
      pts.push(b);
    }
    return pts;
  })();

  function triScore(d, size, p, step) {
    const P = triCorners(p, step.down), r = p.side * 0.05;
    const px = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= size || y >= size ? -1 : (y * size + x) * 4; };
    let patchLum = 0, patchStd = 0;
    for (const b of step.bary) {
      const [cx, cy] = atBary(P, b);
      let s0 = 0, s1 = 0, s2 = 0, q = 0, n = 0;
      for (let a = -1.5; a <= 1.5; a++) for (let c = -1.5; c <= 1.5; c++) {
        const i = px(cx + a * r / 1.5, cy + c * r / 1.5);
        if (i < 0) return Infinity;
        s0 += d[i]; s1 += d[i + 1]; s2 += d[i + 2];
        q += d[i] * d[i] + d[i + 1] * d[i + 1] + d[i + 2] * d[i + 2];
        n++;
      }
      const m0 = s0 / n, m1 = s1 / n, m2 = s2 / n;
      patchLum += (m0 + m1 + m2) / 3;
      patchStd += Math.sqrt(Math.max(0, q / n - m0 * m0 - m1 * m1 - m2 * m2) / 3);
    }
    let lineLum = 0;
    for (const b of TRI_LINES) {
      const [x, y] = atBary(P, b), i = px(x, y);
      if (i < 0) return Infinity;
      lineLum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    }
    return (lineLum / TRI_LINES.length + 0.8 * patchStd / 9) / (patchLum / 9 + 10);
  }

  // The guide triangle, with its box in the middle of the picture.
  const triGuide = (size = SIZE, down = false) => ({ cx: size / 2, cy: size / 2 + (down ? -1 : 1) * size * PGUIDE / Math.sqrt(3) / 4, side: size * PGUIDE, ang: 0 });
  function locateTri(d, size, step) {
    const soft = blur(d, size, Math.round(size / 90));
    const g0 = triGuide(size, step.down);
    const inside = (p) => Math.abs(p.cx - g0.cx) <= REACH * size && Math.abs(p.cy - g0.cy) <= REACH * size &&
      p.side >= size * 0.55 && p.side <= size * 0.98 && Math.abs(p.ang) <= 0.5;
    const cands = [];
    for (let a = -28; a <= 28; a += 4) for (let f = 0.56; f <= 0.98; f += 0.06)
      for (let dx = -REACH; dx <= REACH + 1e-9; dx += REACH / 3) for (let dy = -REACH; dy <= REACH + 1e-9; dy += REACH / 3) {
        const p = { cx: g0.cx + size * dx, cy: g0.cy + size * dy, side: size * f, ang: a * Math.PI / 180 };
        p.score = triScore(soft, size, p, step);
        if (p.score < Infinity) cands.push(p);
      }
    cands.sort((a, b) => a.score - b.score);
    const climb = (img, start, first) => {
      let p = { ...start, score: triScore(img, size, start, step) };
      const st = { cx: size * first, cy: size * first, side: size * first, ang: first * 100 * Math.PI / 180 };
      for (let iter = 0; iter < 80; iter++) {
        let moved = false;
        for (const k of ['cx', 'cy', 'side', 'ang']) for (const sg of [-1, 1]) {
          const q = { ...p, [k]: p[k] + sg * st[k] };
          if (!inside(q)) continue;
          q.score = triScore(img, size, q, step);
          if (q.score < p.score) { p = q; moved = true; }
        }
        if (!moved) { for (const k in st) st[k] /= 2; if (st.cx < 0.5) break; }
      }
      return p;
    };
    let best = { ...g0 };
    best.score = triScore(d, size, best, step);
    for (const s0 of [g0, ...cands.slice(0, 12)]) {
      const p = climb(d, climb(soft, s0, 0.03), 0.01);
      if (p.score < best.score) best = p;
    }
    return best;
  }

  // The 9 colours of a face, in the order of PSTEPS[k].spots.
  function sampleTri(data, size, pose, step) {
    const P = triCorners(pose, step.down), r = Math.max(2, Math.round(pose.side * 0.045));
    return step.bary.map((b) => {
      const [cx, cy] = atBary(P, b), px = [];
      for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) {
        if (u * u + v * v > r * r) continue;
        const x = Math.round(cx + u), y = Math.round(cy + v);
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const i = (y * size + x) * 4;
        px.push([data[i], data[i + 1], data[i + 2]]);
      }
      if (!px.length) return [128, 128, 128];
      px.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
      const keep = px.slice(Math.floor(px.length * SAMPLE.lo), Math.max(1, Math.ceil(px.length * SAMPLE.hi)));
      const med = (k) => { const v = keep.map((q) => q[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
      return [med(0), med(1), med(2)];
    });
  }
  const quickPyra = (rgb) => { const c = quickClass(rgb); return c === 4 ? 5 : c === 1 ? 0 : c; };
  function buildPyra(colours) {
    const st = Pyra.solved();
    PSTEPS.forEach((s, k) => s.spots.forEach((i, j) => { st[i] = colours[k][j]; }));
    return st;
  }
  // Held another way round? Then turn it (the whole puzzle) before checking.
  const pyraOK = (st) => Pyra.check(Pyra.normalize(st)).length === 0;
  function classifyPyra(faces) {
    return sortColours(faces, { colors: Pyra.COLORS, per: 9, known: [], valid: (out) => pyraOK(buildPyra(out)) });
  }

  // ---------- Camera and screen ----------

  const video = $('scan-video');
  const view = $('scan-view');
  const vctx = view.getContext('2d');
  const work = document.createElement('canvas');
  work.width = work.height = SIZE;
  const wctx = work.getContext('2d', { willReadFrequently: true });

  const scan = {
    on: false, stream: null, step: 0, faces: [], mirror: true, confirm: false,
    preview: null, lastSample: 0, devices: [], deviceIndex: -1, testCanvas: null,
  };

  async function start() {
    if (scan.on) return;
    window.RubikPage.stopAll();
    scan.on = true;
    scan.step = 0; scan.faces = []; scan.confirm = false; scan.preview = null; scan.pose = null;
    scan.N = grid();
    scan.pyra = scan.N === 'pyra';
    scan.total = scan.pyra ? 4 : 6;
    if (dbg) dbg.start(scan.N, SIZE);
    $('scan-box').hidden = false;
    document.querySelector('.stage .canvas-wrap').hidden = true;
    $('scan-msg').textContent = '';
    render();
    try {
      await openCamera();
    } catch (err) {
      const name = err && err.name;
      $('scan-msg').textContent = name === 'NotAllowedError' || name === 'SecurityError'
        ? t('The camera is blocked. Allow the camera for this page in your browser, then try again.')
        : name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NoCamera'
          ? t('No camera was found on this device. You can still paint the colours by hand.')
          : t('The camera could not start. You can still paint the colours by hand.');
      return;
    }
    requestAnimationFrame(loop);
  }

  async function openCamera(deviceId) {
    stopStream();
    if (scan.testCanvas) {                     // test mode: a drawn picture stands in for the camera
      scan.stream = scan.testCanvas.captureStream(15);
      scan.mirror = false;
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NoCamera' });
      const constraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
      scan.stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
      const track = scan.stream.getVideoTracks()[0];
      const settings = track.getSettings ? track.getSettings() : {};
      scan.mirror = settings.facingMode !== 'environment';   // selfie cameras feel natural mirrored
      try {
        scan.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        scan.deviceIndex = Math.max(0, scan.devices.findIndex((d) => d.deviceId === settings.deviceId));
      } catch (e) { scan.devices = []; }
    }
    $('scan-switch').hidden = scan.devices.length < 2;
    video.srcObject = scan.stream;
    await video.play().catch(() => {});
    if (dbg) dbg.camera(video, scan.stream, scan.mirror);
  }

  function stopStream() {
    if (scan.stream) for (const tr of scan.stream.getTracks()) tr.stop();
    scan.stream = null;
    video.srcObject = null;
  }

  function stop() {
    scan.on = false;
    stopStream();
    $('scan-box').hidden = true;
    document.querySelector('.stage .canvas-wrap').hidden = false;
  }

  // Copies the middle square of the camera picture into the work canvas.
  function grabFrame() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const side = Math.min(vw, vh);
    wctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return wctx.getImageData(0, 0, SIZE, SIZE).data;
  }

  function loop(now) {
    if (!scan.on) return;
    const data = grabFrame();
    if (data && now - scan.lastSample > 200) {
      if (scan.pyra) {
        const step = PSTEPS[Math.min(scan.step, 3)];
        scan.pose = locateTri(data, SIZE, step);
        scan.preview = sampleTri(data, SIZE, scan.pose, step).map(quickPyra);
      } else {
        scan.pose = locate(data, SIZE, scan.N);
        scan.preview = sampleFace(data, SIZE, scan.pose, SAMPLE, scan.N).map(quickClass);
      }
      scan.lastSample = now;
    }
    drawView();
    requestAnimationFrame(loop);
  }

  function drawView() {
    const r = view.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const px = Math.max(1, Math.round(r.width * dpr));
    if (view.width !== px) { view.width = px; view.height = px; }
    const s = r.width;
    if (!s) return;
    vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    vctx.fillStyle = '#111624';
    vctx.fillRect(0, 0, s, s);
    const k = s / SIZE;
    // Picture (mirrored for selfie cameras) and everything drawn in picture coordinates.
    vctx.save();
    if (scan.mirror) { vctx.translate(s, 0); vctx.scale(-1, 1); }
    if (video.videoWidth) vctx.drawImage(work, 0, 0, s, s);
    // Darken outside the guide square (triangle for a Pyraminx).
    const g = s * GUIDE, x0 = (s - g) / 2;
    const pstep = scan.pyra ? PSTEPS[Math.min(scan.step, 3)] : null;
    const guideTri = pstep ? triCorners(triGuide(s, pstep.down), pstep.down) : null;
    const guidePath = () => {
      if (!guideTri) { vctx.rect(x0, x0, g, g); return; }
      vctx.moveTo(...guideTri[0]); vctx.lineTo(...guideTri[1]); vctx.lineTo(...guideTri[2]); vctx.closePath();
    };
    vctx.fillStyle = 'rgba(0,0,0,0.4)';
    vctx.beginPath();
    vctx.rect(0, 0, s, s);
    guidePath();
    vctx.fill('evenodd');
    vctx.strokeStyle = 'rgba(255,255,255,0.55)';
    vctx.lineWidth = 2;
    vctx.setLineDash([8, 6]);
    vctx.beginPath(); guidePath(); vctx.stroke();
    vctx.setLineDash([]);
    // The face we found, with what we think each sticker is.
    const p = scan.pose, N = scan.N;
    if (pstep && p && scan.preview && scan.preview.length === 9) {
      const P = triCorners({ ...p, cx: p.cx * k, cy: p.cy * k, side: p.side * k }, pstep.down);
      vctx.strokeStyle = '#3ddc84';
      vctx.lineWidth = 3;
      vctx.beginPath(); vctx.moveTo(...P[0]); vctx.lineTo(...P[1]); vctx.lineTo(...P[2]); vctx.closePath(); vctx.stroke();
      vctx.lineWidth = 1.5;
      for (const f of [1 / 3, 2 / 3]) for (let i = 0; i < 3; i++) {
        const a = [0, 0, 0], b = [0, 0, 0];
        a[i] = f; a[(i + 1) % 3] = 1 - f; b[i] = f; b[(i + 2) % 3] = 1 - f;
        vctx.beginPath(); vctx.moveTo(...atBary(P, a)); vctx.lineTo(...atBary(P, b)); vctx.stroke();
      }
      pstep.bary.forEach((b, q) => {
        const [x, y] = atBary(P, b);
        vctx.beginPath();
        vctx.arc(x, y, p.side * k * 0.035, 0, Math.PI * 2);
        vctx.fillStyle = PALETTE[scan.preview[q]];
        vctx.fill();
        vctx.lineWidth = 2;
        vctx.strokeStyle = '#000';
        vctx.stroke();
      });
    }
    if (!pstep && p && scan.preview && scan.preview.length === N * N) {
      vctx.save();
      vctx.translate(p.cx * k, p.cy * k);
      vctx.rotate(p.ang);
      const side = p.side * k, cell = side / N, h = (N - 1) / 2;
      vctx.strokeStyle = '#3ddc84';
      vctx.lineWidth = 3;
      vctx.strokeRect(-side / 2, -side / 2, side, side);
      vctx.lineWidth = 1.5;
      for (let i = 1; i < N; i++) {
        vctx.beginPath(); vctx.moveTo(-side / 2 + cell * i, -side / 2); vctx.lineTo(-side / 2 + cell * i, side / 2); vctx.stroke();
        vctx.beginPath(); vctx.moveTo(-side / 2, -side / 2 + cell * i); vctx.lineTo(side / 2, -side / 2 + cell * i); vctx.stroke();
      }
      for (let q = 0; q < N * N; q++) {
        const row = Math.floor(q / N), col = q % N;
        vctx.beginPath();
        vctx.arc((col - h) * cell, (row - h) * cell, cell * 0.16, 0, Math.PI * 2);
        vctx.fillStyle = PALETTE[scan.preview[q]];
        vctx.fill();
        vctx.lineWidth = 2;
        vctx.strokeStyle = '#000';
        vctx.stroke();
      }
      vctx.restore();
    }
    vctx.restore();
    vctx.font = '600 14px system-ui, sans-serif';
    vctx.textAlign = 'center';
    vctx.fillStyle = '#fff';
    vctx.fillText(pstep ? t('Fit the face inside the triangle') : t('Fit the face inside the square'), s / 2, pstep ? Math.max(16, Math.min(...guideTri.map((q) => q[1])) - 10) : Math.max(16, x0 - 10));
  }

  function render() {
    const N = scan.N;
    $('scan-back').disabled = scan.step === 0;
    const thumbs = $('scan-faces');
    thumbs.innerHTML = '';
    if (scan.pyra) {
      const i = Math.min(scan.step, 3);
      $('scan-title').textContent = t('Face {n} of 4', { n: i + 1 });
      $('scan-instr').innerHTML = t(PTEXT[i]);
      PSTEPS.forEach((st, k) => {
        const cols = scan.faces[k] ? scan.faces[k].map(quickPyra) : null;
        const P = triCorners({ cx: 18, cy: st.down ? 14 : 20, side: 34, ang: 0 }, st.down);
        const tri = (b) => atBary(P, b).map((v) => v.toFixed(1)).join(',');
        // each sticker drawn as a dot at its place
        const dots = st.bary.map((b, q) => `<circle cx="${atBary(P, b)[0].toFixed(1)}" cy="${atBary(P, b)[1].toFixed(1)}" r="3.4" fill="${cols ? PALETTE[cols[q]] : 'transparent'}" stroke="rgba(255,255,255,0.25)"/>`).join('');
        const d = document.createElement('div');
        d.className = 'scan-thumb tri' + (k === scan.step ? ' now' : '');
        d.innerHTML = `<svg width="36" height="32" viewBox="0 0 36 32" aria-hidden="true"><polygon points="${tri([1, 0, 0])} ${tri([0, 1, 0])} ${tri([0, 0, 1])}" fill="none" stroke="rgba(255,255,255,0.3)"/>${dots}</svg>`;
        thumbs.appendChild(d);
      });
      return;
    }
    const i = Math.min(scan.step, 5);
    $('scan-title').textContent = t('Face {n} of 6', { n: i + 1 });
    $('scan-instr').innerHTML = t(held(N) ? TEXT2[i] : STEPS[i].text);
    STEPS.forEach((s, k) => {
      const d = document.createElement('div');
      d.className = 'scan-thumb' + (k === scan.step ? ' now' : '');
      d.style.gridTemplateColumns = `repeat(${N}, ${Math.round(30 / N)}px)`;
      d.style.setProperty('--cell', Math.round(30 / N) + 'px');
      const cols = scan.faces[k] ? scan.faces[k].map(quickClass) : null;
      const known = knownCells(N).filter((x) => x.i === k);
      for (let c = 0; c < N * N; c++) {
        const b = document.createElement('span');
        const kc = known.find((x) => x.cell === c);
        b.style.background = cols ? PALETTE[cols[c]] : (kc ? PALETTE[kc.color] : 'transparent');
        d.appendChild(b);
      }
      if (!held(N)) d.title = t(COLOR_WORDS[s.color]);
      thumbs.appendChild(d);
    });
  }

  function grab() {
    if (!scan.on || scan.step >= scan.total) return;
    const data = grabFrame();
    if (!data) { $('scan-msg').textContent = t('Waiting for the camera…'); return; }
    const N = scan.N;
    if (scan.pyra) {
      const step = PSTEPS[scan.step];
      const pose = locateTri(data, SIZE, step);
      scan.faces[scan.step] = sampleTri(data, SIZE, pose, step);
      if (dbg) dbg.press(scan.step, scan.faces[scan.step], pose, quickPyra, work, null);
      scan.step++;
      $('scan-msg').textContent = '';
      if (scan.step < 4) { render(); return; }
      const colours = classifyPyra(scan.faces);
      const st = buildPyra(colours);
      if (dbg) dbg.done(colours, st);
      stop();
      window.RubikPage.useScan(st);
      return;
    }
    const pose = locate(data, SIZE, N);
    const samples = sampleFace(data, SIZE, pose, SAMPLE, N);
    // Check the sticker we already know (centre, or the 2×2's held corner), if this face has one.
    // Lamps can make white or yellow look orange, so only warn about clear mix-ups.
    const family = (c) => (c === 2 || c === 3 ? c : c === 5 || c === 4 ? 'redish' : 'light');
    const known = knownCells(N).find((x) => x.i === scan.step);
    const want = known ? known.color : null, seen = known ? quickClass(samples[known.cell]) : null;
    const clash = known && family(seen) !== family(want) && !(family(want) === 'light' && seen === 4);
    if (dbg) dbg.press(scan.step, samples, pose, quickClass, work, clash && !scan.confirm ? { seen: COLOR_WORDS[seen], want: COLOR_WORDS[want] } : null);
    if (clash && !scan.confirm) {
      scan.confirm = true;
      const vars = { seen: '<strong>' + t(COLOR_WORDS[seen]) + '</strong>', want: '<strong>' + t(COLOR_WORDS[want]) + '</strong>' };
      $('scan-msg').innerHTML = held(N)
        ? t('The white, blue and red corner should show {want} here, but it looks {seen}. Check how you hold the cube, or press "Got it" again if it is right.', vars)
        : t('The middle sticker looks {seen}, but it should be {want}. Show the {want} face, or press "Got it" again if it is right.', vars);
      return;
    }
    scan.confirm = false;
    scan.faces[scan.step] = samples;
    scan.step++;
    $('scan-msg').textContent = '';
    if (scan.step < 6) { render(); return; }
    const colours = classify(scan.faces, N);
    const cube = buildCube(colours, N);
    if (dbg) dbg.done(colours, cube);
    stop();
    window.RubikPage.useScan(cube);
  }

  function back() {
    if (scan.step === 0) return;
    scan.step--;
    if (dbg) dbg.back(scan.step);
    scan.confirm = false;
    $('scan-msg').textContent = '';
    render();
  }

  async function switchCamera() {
    if (scan.devices.length < 2) return;
    scan.deviceIndex = (scan.deviceIndex + 1) % scan.devices.length;
    try { await openCamera(scan.devices[scan.deviceIndex].deviceId); } catch (e) {
      $('scan-msg').textContent = t('The camera could not start. You can still paint the colours by hand.');
    }
  }

  $('scan-start').addEventListener('click', start);
  $('scan-grab').addEventListener('click', grab);
  $('scan-back').addEventListener('click', back);
  $('scan-cancel').addEventListener('click', stop);
  $('scan-switch').addEventListener('click', switchCamera);
  Site.onSpace(() => { if (scan.on) grab(); });
  window.addEventListener('pagehide', stopStream);

  // For tests: sampleFace/classify/buildCube, and a drawn canvas instead of a real camera.
  window.RubikScan = {
    STEPS, TEXT2, SIZE, GUIDE, SAMPLE, knownCells, cellPos, locate, poseScore, guidePose, sampleFace, quickClass, classify, buildCube,
    PSTEPS, PTEXT, triCorners, atBary, triGuide, locateTri, sampleTri, classifyPyra, buildPyra, quickPyra,
    useTestCanvas(c) { scan.testCanvas = c; },
    state: scan,
  };
})();
