// Camera scanner for the Rubik's cube page. The player shows the faces to the camera one by
// one; we read N×N colours per face (9 triangles on a Pyraminx), sort all the stickers into
// the colours (the same number each), calibrated on stickers we already know: the fixed
// centres of a 3×3 or 5×5, or the white-blue-red corner a 2×2 or 4×4 is held by.
// People don't always hold the puzzle as asked, so we also try other ways of holding it
// (holds.js) before we believe a colour was read wrongly. Then rubik.js gets the puzzle.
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
      text: 'Turn the whole cube a quarter turn, so that the face you just showed slides to the <strong>{left}</strong> of your screen: now <strong>orange</strong> faces the camera. Yellow stays on top.' },
    { color: 3, n: [0, 0, -1], up: [0, 1, 0], right: [-1, 0, 0],
      text: 'Turn it a quarter turn the same way again: <strong>blue</strong> faces the camera.' },
    { color: 5, n: [-1, 0, 0], up: [0, 1, 0], right: [0, 0, 1],
      text: 'And once more the same way: <strong>red</strong> faces the camera.' },
    { color: 0, n: [0, 1, 0], up: [0, 0, -1], right: [1, 0, 0],
      text: 'Turn back to green, then tip the top towards the camera: <strong>yellow</strong> faces the camera, with green at the bottom.' },
    { color: 1, n: [0, -1, 0], up: [0, 0, 1], right: [1, 0, 0],
      text: 'Now tip it the other way: <strong>white</strong> faces the camera, with green at the top.' },
  ];

  // The same turns for a 2×2, held by its white-blue-red corner (no centres to name faces).
  const TEXT2 = [
    'Find the corner with <strong>white, blue and red</strong>. Hold it at the bottom, with white facing down, at the back (away from the camera) and on the <strong>{left}</strong> of your screen. Show the front to the camera.',
    'Turn the whole cube a quarter turn, so that the face you just showed slides to the <strong>{left}</strong> of your screen: now the next side faces the camera. Keep the same side on top.',
    'Turn it a quarter turn the same way again. The white, blue and red corner now shows <strong>blue</strong> at the bottom <strong>{right}</strong> of your screen.',
    'And once more the same way. The white, blue and red corner now shows <strong>red</strong> at the bottom <strong>{left}</strong> of your screen.',
    'Turn back to the start, then tip the top towards the camera: the top faces the camera.',
    'Now tip it the other way: the bottom faces the camera. The white, blue and red corner shows <strong>white</strong> at the bottom <strong>{left}</strong> of your screen.',
  ];
  // The words above are for a rear camera: player and camera look at the same side. With a
  // webcam or a front camera (scan.mirror) the player sits opposite it and sees the sides it
  // does not: then we say what is in front of the player, as for a 3×3 (or 5×5) here, a 2×2
  // (or 4×4) below and the Pyraminx further down. The cube is turned the same way in both.
  const YOUR_TEXT = [
    'Hold the cube with <strong>yellow on top</strong> and <strong>blue facing you</strong>. The camera sees green.',
    'Turn the whole cube a quarter turn, so that <strong>red faces you</strong>. Yellow stays on top. The camera sees orange.',
    'Turn it the same way again: <strong>green faces you</strong>. The camera sees blue.',
    'And once more the same way: <strong>orange faces you</strong>. The camera sees red.',
    'And once more: <strong>blue faces you</strong> again. Now tip the top away from you, until <strong>white faces you</strong>. The camera sees yellow.',
    'Tip it back, and then tip the top <strong>towards you</strong>, until <strong>yellow faces you</strong>. The camera sees white.',
  ];
  const YOUR_TEXT2 = [
    'Find the corner with <strong>white, blue and red</strong>. Hold it at the <strong>bottom right, close to you</strong>: white faces the floor, <strong>blue faces you</strong> and red faces right. The camera looks at the side you can\'t see.',
    'Turn the whole cube a quarter turn, so that <strong>red faces you</strong>. The corner is now at the bottom left. White still faces the floor.',
    'Turn it the same way again. The corner goes to the back: now the camera sees <strong>blue</strong>, at the bottom left of your screen.',
    'And once more the same way. Now the camera sees <strong>red</strong>, at the bottom right of your screen.',
    'And once more: <strong>blue faces you</strong> again, as at the start. Now tip the top away from you, until <strong>white faces you</strong>, at the top right.',
    'Tip it back, and then tip the top <strong>towards you</strong>. Now the camera sees <strong>white</strong>, at the bottom right of your screen.',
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
    if (s < 0.18 && v > 0.15) return 1;                  // white in a dim room is grey, not blue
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

  // faces[i][cell] = [r, g, b] → the ways these stickers fall into the colours, with colors to
  // use, per = stickers of each, and known = stickers whose colour we are sure of or assume.
  // Each colour gets exactly `per` stickers, matched to the known ones seen in the same light.
  // Returns runs: { colours (per picture), refs, stickers (with distances, for repair), spread }.
  function sortColours(faces, { colors, per, known }) {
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
    return starts.map((refs0) => {
      let refs = refs0, assign = [];
      for (let iter = 0; iter < 4 && items.length; iter++) {
        const cost = items.map((it) => owner.map((k) => dist(it.lab, refs[k])));
        assign = hungarian(cost).map((j) => owner[j]);
        refs = refs.map((r, k) => (colors.includes(k) ? mean(items.filter((_, x) => assign[x] === k).map((it) => it.lab).concat(seen(k))) : r));
      }
      const colours = faces.map((f, i) => f.map((_, cell) => { const k = isKnown(i, cell); return k ? k.color : null; }));
      items.forEach((it, x) => { colours[it.i][it.cell] = assign[x]; });
      const stickers = items.map((it) => ({ i: it.i, cell: it.cell, d: refs.map((r) => (r ? dist(it.lab, r) : 1e9)) }));
      const spread = items.reduce((sum, it, x) => sum + dist(it.lab, refs[assign[x]]), 0);
      return { colours, refs, stickers, spread };
    });
  }

  // How far the stickers lie from the middle of their own colour (smaller = better groups).
  // Always measured on the pictures as they are, so that all colourings can be compared.
  function tightness(raw, colours) {
    const sum = [], n = [];
    colours.forEach((f, i) => f.forEach((k, cell) => {
      if (!sum[k]) { sum[k] = [0, 0, 0]; n[k] = 0; }
      for (let d = 0; d < 3; d++) sum[k][d] += raw[i][cell][d];
      n[k]++;
    }));
    const mid = sum.map((s, k) => s.map((x) => x / n[k]));
    let total = 0, count = 0;
    colours.forEach((f, i) => f.forEach((k, cell) => { total += dist(raw[i][cell], mid[k]); count++; }));
    return total / count;
  }

  // Which usual colour is each group? Returns { map: old name → new name, cost, own }: cost is
  // how far the best naming is from the usual colours, own how far the present names are.
  // On a cube one group is white, so we let each group in turn balance the light.
  function nameGroups(faces, colours, colors) {
    const groups = colors.map((k) => {
      const s = [0, 0, 0];
      let n = 0;
      colours.forEach((f, i) => f.forEach((c, cell) => { if (c === k) { for (let d = 0; d < 3; d++) s[d] += faces[i][cell][d]; n++; } }));
      return s.map((x) => x / n);
    });
    const pal = colors.map((k) => lab(hex(PALETTE[k])));
    const whites = colors.includes(1) ? groups : [null];
    let best = null, own = 0;
    whites.forEach((white, wi) => {
      const gain = white ? white.map((c) => Math.max(0.4, Math.min(4, 235 / Math.max(1, c)))) : [1, 1, 1];
      const balanced = groups.map((g) => lab(g.map((c, d) => Math.min(255, c * gain[d]))));
      if (!white || colors[wi] === 1) own = balanced.reduce((sum, q, x) => sum + dist(q, pal[x]), 0);
      const cost = balanced.map((q, x) => pal.map((r, y) => (white && (x === wi) !== (colors[y] === 1) ? 1e6 : dist(q, r))));
      const order = hungarian(cost);
      const total = order.reduce((sum, y, x) => sum + cost[x][y], 0);
      if (!best || total < best.cost) best = { cost: total, map: colors.reduce((m, k, x) => { m[k] = colors[order[x]]; return m; }, {}) };
    });
    return { ...best, own };
  }

  // The same groups under new names (map: old colour → new colour).
  const renamed = (run, map, colors) => ({
    ...run,
    colours: run.colours.map((f) => f.map((k) => map[k])),
    stickers: run.stickers.map((s) => { const d = s.d.slice(); for (const k of colors) d[map[k]] = s.d[k]; return { ...s, d }; }),
  });

  const LOOSE = 1.35;      // colourings this much looser than the best one are not believed
  // A naming is believed only if it is at most this much (Lab distance, summed over the groups)
  // further from the usual colours than the best naming of the same groups.
  const WRONG_NAMES = 20;
  const AS_TIGHT = 1.03;   // how close to the tightest still counts as just as tight

  // list: all the colourings worth believing, best first, each { colours, stickers, dirs, tight }.
  // It is empty if no names look right; fill is then only good for showing what was seen.
  function colourings(pictures, puzzle, corrections) {
    const { colors, per, assumed, fixed, fits } = puzzle;
    // Corrections by hand are certain. If they can't all be true, forget them.
    let sure = [...new Map(corrections.map((c) => [c.i + ':' + c.cell, c])).values()]
      .filter((c) => pictures[c.i] && pictures[c.i][c.cell] && colors.includes(c.color));
    if (colors.some((k) => sure.filter((c) => c.color === k).length > per)) sure = [];
    const raw = pictures.map((f) => f.map(lab));
    const out = [];
    for (const { known, dirs, names } of assumed) {
      // The player's word beats what we assumed about centres and corners.
      const rest = known.filter((a) => !sure.some((c) => (c.i === a.i && c.cell === a.cell) ||
        (fixed(c) && c.color === a.color)));
      const all = sure.concat(rest.filter((a) => sure.filter((c) => c.color === a.color).length +
        rest.filter((x) => x.color === a.color).length <= per));
      const add = (run, dirs, corner, tight) => {
        const { own: usual, cost, map } = nameGroups(pictures, run.colours, colors);   // own: how far from the usual colours
        out.push({ ...run, dirs: dirs.slice(), usual, cost, corner, tight });
        return map;
      };
      for (let run of sortColours(pictures, { colors, per, known: all })) {
        if (names && !sure.length) {               // nothing assumed: name the groups afresh
          run = renamed(run, nameGroups(pictures, run.colours, colors).map, colors);
        }
        const tight = tightness(raw, run.colours);
        const map = add(run, dirs, !names, tight);
        // A corner colouring can group the stickers rightly and still name the groups wrongly
        // (red for orange): then also offer the names that look right.
        if (!names && puzzle.freeNames && colors.some((k) => map[k] !== k) && sure.every((c) => map[c.color] === c.color)) {
          add(renamed(run, map, colors), [1, -1], false, tight);
        }
      }
    }
    // Names that look clearly wrong (red called orange) are not believed; this is also how a
    // mirrored camera can be told from a swap, and a cube held with white on top.
    const sound = out.filter((c) => c.usual - c.cost <= WRONG_NAMES);
    const groupsOf = (c) => {
      const first = new Map();
      return c.colours.map((f) => f.map((k) => { if (!first.has(k)) first.set(k, first.size); return first.get(k); })).join();
    };
    // One colouring per naming. With free names (2×2, 4×4, Pyraminx) one per grouping:
    // the corner's if its cube fits as asked, else the names nearest the usual colours.
    const kept = new Map();
    for (const c of sound.length ? sound : out) {
      const key = puzzle.freeNames ? groupsOf(c) : c.colours.join(), old = kept.get(key);
      if (!old) { kept.set(key, c); continue; }
      const asAsked = (x) => x.corner && fits(x.colours, Holds.asked(pictures.length));
      const better = asAsked(c) || (!asAsked(old) && c.usual < old.usual) ? c : old;
      better.dirs = [...new Set(old.dirs.concat(c.dirs))];
      kept.set(key, better);
    }
    // Tightest first, but a corner or centre colouring that is practically as tight goes
    // before one that assumed nothing. Equal groups: the names that look right first.
    const all = [...kept.values()], best = Math.min(...all.map((c) => c.tight));
    const trusted = (c) => (c.corner && c.tight <= best * AS_TIGHT ? 0 : 1);
    all.sort((a, b) => trusted(a) - trusted(b) || (Math.abs(a.tight - b.tight) > 1e-6 ? a.tight - b.tight : a.usual - b.usual));
    const list = all.filter((c) => c.tight <= best * LOOSE + 0.5);
    // For repair: held as asked, the closest fit to the stickers we assumed we knew.
    const assumedBest = sound.filter((c) => c.corner && c.dirs.includes(1)).sort((a, b) => a.spread - b.spread)[0];
    return { list: sound.length ? list : [], fill: list[0], assumedBest };
  }

  // If the colours make an impossible cube, a few stickers were probably mixed up (in dim
  // light, red and orange or white and yellow can look alike). Try swapping the stickers we
  // were least sure about, cheapest first, and keep the first change that gives a real cube.
  // Returns { colours, cost }, or null if nothing cheaper than `limit` works.
  function repair(colours, stickers, valid, limit = Infinity) {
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
      if (tr.cost >= limit) break;
      const cols = colours.map((f) => f.slice());
      const set = (s, v) => { cols[s.i][s.cell] = v; };
      if (tr.cycle) {
        const [A, B, C] = tr.cycle.map((k) => doubt[k]);
        set(A, col(C)); set(B, col(A)); set(C, col(B));
      } else for (const [a, b] of tr.moves) { set(doubt[a], col(doubt[b])); set(doubt[b], col(doubt[a])); }
      if (valid(cols)) return { colours: cols, cost: tr.cost };
    }
    return null;         // no luck: the player fixes it by painting
  }

  // A 3×3 or 5×5 held with white on top (green still in front) is the usual way turned half a
  // turn round the front: left and right change places, top and bottom too, and every face is
  // upside down. Turns anything given per step and cell back to the usual position.
  const UPRIGHT = [0, 3, 2, 1, 5, 4];
  const upright = (faces) => UPRIGHT.map((i) => faces[i].slice().reverse());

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
    'Find the corner with <strong>no yellow</strong> and point it up. Turn the Pyraminx until the bottom corner with <strong>no green</strong> is at the back, away from the camera. Show the front face to the camera.',
    'Turn the whole Pyraminx a third of a turn, so that the face you just showed slides to the <strong>{left}</strong> of your screen: the next face looks at the camera. The same corner stays on top.',
    'Another third of a turn the same way: the last side face looks at the camera.',
    'Turn back to the start, then tip the top away from the camera: the bottom faces the camera.',
  ];
  // The same for a player who sits opposite the camera (see YOUR_TEXT).
  const YOUR_PTEXT = [
    'Find the corner with <strong>no yellow</strong> and point it up. Turn the Pyraminx until the bottom corner with <strong>no green</strong> points <strong>at you</strong>. The camera looks at the side you can\'t see.',
    'Turn the whole Pyraminx a third of a turn, so that the bottom corner on your <strong>right</strong> now points <strong>at you</strong>. The same corner stays on top.',
    'Another third of a turn the same way: again, the corner on your right comes to point at you.',
    'And once more: the corner with <strong>no green</strong> points at you again. Now tip the top <strong>towards you</strong>: the camera sees the bottom.',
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
  function classifyPyra(faces) { return readScan(faces, 'pyra').colours; }

  // ---------- From pictures to a puzzle ----------

  // What we know about one kind of puzzle.
  function puzzleOf(N) {
    if (N === 'pyra') {
      const geo = { PSTEPS };
      const real = (colours) => {
        const cube = buildPyra(colours);
        return pyraOK(cube) ? { cube, key: Pyra.normalize(cube).join() } : null;
      };
      return { geo, real, build: buildPyra, colors: Pyra.COLORS, per: 9, freeNames: true, fixed: () => false,
        assumed: [{ known: [], dirs: [1, -1], names: true }] };
    }
    const mid = (N * N - 1) / 2;
    const real = (colours) => {
      if (!Holds.piecesOK(colours, N)) return null;      // quick: most wrong holds stop here
      // The returned cube of a 3×3 or 5×5 always has yellow up and green in front.
      const whiteUp = !held(N) && colours[4][mid] === 1;
      if (whiteUp) colours = upright(colours);
      if (!held(N) && STEPS.some((s, i) => colours[i][mid] !== s.color)) return null;
      const cube = buildCube(colours, N);
      if (checkCube(cube, N).length) return null;
      // A 2×2 or 4×4 turned as a whole is still the same puzzle.
      const key = !held(N) ? colours.join() : Cube.serialize(N === 2 ? Cube.normalize2(cube).filter((c) => c.s.length === 3) : Big.normalize(cube, N));
      return { cube, key, colours, whiteUp };
    };
    const known = knownCells(N);
    const assumed = held(N)
      ? [{ known, dirs: [1] }, { known: [], dirs: [1, -1], names: true }]
      // Pictures 2 and 4 show orange and red, 5 and 6 yellow and white: we don't know in which
      // order (turned the other way, white on top, bottom shown first), so we try all four.
      : [[1, 3], [3, 1]].flatMap((sides) => [[4, 5], [5, 4]].map((ends) => {
        const view = [0, sides[0], 2, sides[1], ends[0], ends[1]];
        return { known: known.map((k) => ({ ...k, color: STEPS[view[k.i]].color })), dirs: [1, -1] };
      }));
    return { geo: { N }, real, build: (c) => buildCube(c, N), colors: [0, 1, 2, 3, 4, 5], per: N * N,
      freeNames: held(N), fixed: (c) => !held(N) && c.cell === mid, assumed };
  }

  // pictures[i][cell] = [r, g, b] as taken; N = 2…5 or 'pyra'; corrections = stickers the
  // player fixed by hand, { i, cell, color } in picture order.
  // Returns { status, cube, colours, hold, doubt, options }:
  //   'ok'        one real puzzle fits
  //   'several'   more than one does: options lists up to 4 of them, cube is the first
  //   'repaired'  we had to change the colours in doubt
  //   'bad'       no real puzzle: doubt lists the stickers we were least sure about
  // colours, and doubt's { step, cell }, are in the order the scanner asks for, and describe
  // the returned cube (also when it was held with white on top: hold.whiteUp).
  function readScan(pictures, N, corrections = []) {
    let read = readOnce(pictures, N, corrections);
    // A correction by the player can be wrong too. If the pictures without it make a real
    // puzzle, believe them, and ask to check the stickers that were corrected.
    if (corrections.length && !['ok', 'several'].includes(read.result.status)) {
      const plain = readOnce(pictures, N, []);
      if (plain.result.status === 'ok') {
        read = plain;
        const { result } = plain;
        const wrong = plain.places(corrections.map((c) => c.i + ':' + c.cell))
          .filter(({ step, cell, id }) => corrections.some((c) => c.i + ':' + c.cell === id && c.color !== result.colours[step][cell]));
        if (wrong.length) {
          result.status = 'repaired';
          const also = result.doubt.filter((d) => !wrong.some((w) => w.step === d.step && w.cell === d.cell));
          result.doubt = wrong.map(({ step, cell }) => ({ step, cell })).concat(also);
        }
      }
    }
    // The colours as sorted and as finally read, both per picture (for the test mode).
    if (dbg) dbg.sorted(read.before, read.after);
    return read.result;
  }

  function readOnce(pictures, N, corrections) {
    const puzzle = puzzleOf(N);
    const { geo, real } = puzzle;
    const arranged = (colours, hold) => Holds.arrange(colours, hold, geo);
    const test = (colours, hold) => {
      const a = arranged(colours, hold), r = real(a);
      return r ? { colours: a, ...r } : null;
    };
    puzzle.fits = (colours, hold) => !!test(colours, hold);
    const { list, fill, assumedBest } = colourings(pictures, puzzle, corrections);

    // Where stickers of the pictures (ids "picture:cell") end up, to say which ones to look at.
    const places = (hold, stickers) => {
      let at = arranged(pictures.map((f, i) => f.map((_, cell) => i + ':' + cell)), hold);
      if (hold.whiteUp) at = upright(at);
      const out = [];
      at.forEach((f, step) => f.forEach((id, cell) => { const x = stickers.indexOf(id); if (x >= 0) out.push({ x, step, cell, id }); }));
      return out.sort((a, b) => a.x - b.x);
    };
    const spots = (hold, stickers) => places(hold, stickers).map(({ step, cell }) => ({ step, cell }));
    const done = (result, before, after) => ({ result, before, after, places: (stickers) => places(result.hold, stickers) });
    // How much nearer a sticker is to its own colour than to the next one (below 0: it isn't).
    const margin = (c, s) => { const own = c.colours[s.i][s.cell]; return Math.min(...s.d.filter((_, k) => k !== own)) - s.d[own]; };

    const found = Holds.find(list, geo, test);
    if (found.length) {
      const options = found.slice(0, 4).map(({ cube, colours, hold, whiteUp }) => ({ cube, colours, hold: whiteUp ? { ...hold, whiteUp } : hold }));
      const used = found[0].from;
      // Two centre stickers of a 4×4 or 5×5 mixed up still make a possible cube, so no check
      // can notice: ask the player to look at the ones that didn't really fit their colour.
      let doubt = [];
      if (found.length === 1 && N > 3) {
        const centre = ({ cell }) => [Math.floor(cell / N), cell % N].every((k) => k > 0 && k < N - 1);
        doubt = spots(options[0].hold, used.stickers.filter((s) => centre(s) && margin(used, s) < 0).map((s) => s.i + ':' + s.cell));
      }
      return done({ status: found.length > 1 ? 'several' : 'ok', ...options[0], doubt, options: found.length > 1 ? options : [] },
        used.colours, used.colours);
    }

    // Only now suspect the colours: held as asked, or turned the other way.
    let best = null;
    const count = pictures.length;
    const suspects = list.slice(0, 2);
    if (assumedBest && !suspects.some((c) => c.colours.join() === assumedBest.colours.join())) suspects.unshift(assumedBest);
    for (const c of suspects) for (const dir of c.dirs) {
      const hold = Holds.asked(count, dir);
      const fix = repair(c.colours, c.stickers, (x) => puzzle.fits(x, hold), best ? best.cost : Infinity);
      if (fix) best = { ...fix, hold, from: c };
    }
    if (best) {
      const { colours, cube, whiteUp } = test(best.colours, best.hold);
      const hold = whiteUp ? { ...best.hold, whiteUp } : best.hold;
      const changed = [];
      best.colours.forEach((f, i) => f.forEach((k, cell) => { if (k !== best.from.colours[i][cell]) changed.push(i + ':' + cell); }));
      return done({ status: 'repaired', cube, colours, hold, doubt: spots(hold, changed), options: [] },
        best.from.colours, best.colours);
    }

    const c = list[0] || fill, hold = Holds.asked(count, c.dirs.includes(1) ? 1 : -1);
    const unsure = c.stickers.slice().sort((a, b) => margin(c, a) - margin(c, b)).slice(0, 6).map((s) => s.i + ':' + s.cell);
    const colours = arranged(c.colours, hold);
    return done({ status: 'bad', cube: puzzle.build(colours), colours, hold, doubt: spots(hold, unsure), options: [] }, c.colours, c.colours);
  }

  // faces[i][cell] = [r, g, b] for the 6 scan steps → colour index for every sticker.
  function classify(faces, N = grid()) { return readScan(faces, N).colours; }

  // ---------- Camera and screen ----------

  const video = $('scan-video');
  const view = $('scan-view');
  const vctx = view.getContext('2d');
  const work = document.createElement('canvas');
  work.width = work.height = SIZE;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  const turnCanvas = $('scan-turn');
  const turnBox = $('scan-turn-box');                    // the drawing with its two labels
  const turn = window.TurnShow ? TurnShow.create(turnCanvas) : null;

  // Each picture is taken in two presses: first "Got it!" (live camera), then the player
  // looks at what was read (review) and goes on. step = the picture we are busy with.
  const scan = {
    on: false, stream: null, step: 0, review: false, faces: [], fixes: [], shots: [], mirror: true,
    warned: null, selected: null, turnKey: null, error: '', reading: false, choosing: false,
    preview: null, lastSample: 0, devices: [], deviceIndex: -1, testCanvas: null, run: 0,
  };

  async function start() {
    if (scan.on) return;
    window.RubikPage.stopAll();
    const run = ++scan.run;
    scan.on = true;
    scan.reading = false; scan.choosing = false; scan.review = false;
    scan.step = 0; scan.faces = []; scan.fixes = []; scan.shots = [];
    scan.warned = null; scan.selected = null; scan.turnKey = null; scan.error = '';
    scan.preview = null; scan.pose = null;
    scan.N = grid();
    scan.pyra = scan.N === 'pyra';
    scan.total = scan.pyra ? 4 : 6;
    wctx.clearRect(0, 0, SIZE, SIZE);
    if (dbg) dbg.start(scan.N, SIZE);
    $('scan-box').hidden = false;
    document.querySelector('.stage .canvas-wrap').hidden = true;
    render();
    try {
      if (!await openCamera(run)) return;      // cancelled while the browser was asking
    } catch (err) {
      if (!scan.on || scan.run !== run) return;
      const name = err && err.name;
      scan.error = name === 'NotAllowedError' || name === 'SecurityError'
        ? t('The camera is blocked. Allow the camera for this page in your browser, then try again.')
        : name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NoCamera'
          ? t('No camera was found on this device. You can still paint the colours by hand.')
          : t('The camera could not start. You can still paint the colours by hand.');
      render();
      return;
    }
    render();                                  // now we know whether the preview is mirrored
    requestAnimationFrame((now) => loop(now, run));
  }

  // False if the scan was cancelled meanwhile: then the camera is switched off again.
  async function openCamera(run, deviceId) {
    stopStream();
    const gone = () => !scan.on || scan.run !== run;
    let stream, mirror = false;
    if (scan.testCanvas) {                     // test mode: a drawn picture stands in for the camera
      stream = scan.testCanvas.captureStream(15);
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NoCamera' });
      const constraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
      stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
    }
    const drop = () => { for (const tr of stream.getTracks()) tr.stop(); return false; };
    if (gone()) return drop();
    stopStream();
    scan.stream = stream;
    if (!scan.testCanvas) {
      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings ? track.getSettings() : {};
      mirror = settings.facingMode !== 'environment';   // selfie cameras feel natural mirrored
      try {
        const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        if (gone()) return drop();
        scan.devices = devices;
        scan.deviceIndex = Math.max(0, devices.findIndex((d) => d.deviceId === settings.deviceId));
      } catch (e) { scan.devices = []; }
    }
    scan.mirror = mirror;
    video.srcObject = stream;
    await video.play().catch(() => {});
    if (gone()) return drop();
    if (dbg) dbg.camera(video, stream, scan.mirror);
    return true;
  }

  function stopStream() {
    if (scan.stream) for (const tr of scan.stream.getTracks()) tr.stop();
    scan.stream = null;
    video.srcObject = null;
  }

  function stop() {
    scan.on = false;
    scan.choosing = false;
    scan.shots = [];                           // the pictures are not kept
    stopStream();
    wctx.clearRect(0, 0, SIZE, SIZE);          // also not on the screen
    vctx.setTransform(1, 0, 0, 1, 0, 0);
    vctx.clearRect(0, 0, view.width, view.height);
    if (turn) turn.stop();
    scan.turnKey = null;
    $('scan-choose').hidden = true;
    $('scan-choices').innerHTML = '';
    view.hidden = false;
    document.querySelector('#scan-box .scan-side').hidden = false;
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

  function loop(now, run) {
    if (!scan.on || scan.run !== run || scan.choosing) return;
    const data = scan.review ? null : grabFrame();
    if (data && now - scan.lastSample > 200) {
      if (scan.pyra) {
        const step = PSTEPS[Math.min(scan.step, 3)];
        scan.pose = locateTri(data, SIZE, step);
        const samples = sampleTri(data, SIZE, scan.pose, step);
        scan.preview = readIn(samples, liveLight(samples), true);
      } else {
        scan.pose = locate(data, SIZE, scan.N);
        const samples = sampleFace(data, SIZE, scan.pose, SAMPLE, scan.N);
        scan.preview = readIn(samples, liveLight(samples), false);
        // The right face is there now: the warning has done its work.
        if (scan.warned !== null) {
          const want = wantedMiddle();
          if (!clash(quickClass(samples[want.cell]), want.color)) { scan.warned = null; showMsg(); }
        }
      }
      scan.lastSample = now;
    }
    drawView();
    requestAnimationFrame((n) => loop(n, run));
  }

  // ---------- What was read ----------

  // Lamps can make white or yellow look orange, and red and orange look alike: only a clear
  // mix-up counts.
  const family = (c) => (c === 2 || c === 3 ? c : c === 5 || c === 4 ? 'redish' : 'light');
  const clash = (seen, want) => family(seen) !== family(want) && !(family(want) === 'light' && seen === 4);

  // Turned the other way, pictures 2 and 4 show each other's side.
  const sideOf = (i, dir) => (dir < 0 && (i === 1 || i === 3) ? 4 - i : i);

  // Do the pictures contradict the white-blue-red corner of a 2×2 or 4×4?
  function cornerBroken(pictures, N, dir = 1) {
    return held(N) && knownCells(N).some((k) => {
      const pic = pictures[sideOf(k.i, dir)];
      return !!pic && clash(pic[k.cell], k.color);
    });
  }

  // The lamp as guessed from the pictures taken and the one in front of the camera now.
  const liveLight = (samples) => lampLight(scan.faces.slice(0, scan.step).concat([samples]), scan.N);

  // The middle sticker of picture i of a 3×3 or 5×5, as far as the pictures show it for sure:
  // green, then blue; of pictures 2 and 4 the one with more green for its red is orange; of
  // pictures 5 and 6 the one with the larger share of blue is white (a child may hold the cube
  // with white on top). null while the other picture of the pair is missing.
  function middleColour(pictures, i) {
    if (i === 0 || i === 2) return STEPS[i].color;
    const j = i < 4 ? 4 - i : 9 - i;
    if (!pictures[i] || !pictures[j]) return null;
    const measure = (k) => {
      const [r, g, b] = pictures[k][(pictures[k].length - 1) / 2];
      return i < 4 ? g / Math.max(1, r) : b / Math.max(1, r + g + b);
    };
    const more = measure(i) > measure(j);
    return i < 4 ? (more ? 4 : 5) : (more ? 1 : 0);
  }

  // 1 or -1: which way the cube is being turned, as far as the pictures behind us tell.
  function turnDir() {
    if (scan.pyra || scan.step < 3) return 1;
    return knownTurn() < 0 ? -1 : 1;
  }
  function knownTurn() {
    if (scan.pyra || scan.step < 3) return 0;
    // Read without knowing the direction: that is what we are looking for.
    const pics = scan.faces.slice(0, Math.min(4, scan.step)).map((_, i) => readColours(i));
    return Holds.turnSoFar(pics.slice(0, 3), scan.N) || Holds.turnSoFar(pics, scan.N);
  }

  // ---------- The colour of the lamp ----------
  // Under a warm lamp white and yellow look orange. For what we show while scanning (not for
  // the final sorting) we guess the lamp from all pictures so far and divide its colour out:
  // of a row of lamps from bluish to very warm, the one that brings the stickers closest to
  // the usual colours.
  const LAMPS = Array.from({ length: 18 }, (_, i) => {
    const t = (i - 5) / 10;
    return { t, rgb: [Math.exp(0.12 * t), Math.exp(-0.12 * t), Math.exp(-0.6 * t)] };
  });
  const NEUTRAL = 5;
  const WORTH = 2;           // a lamp must fit this much better than neutral light to be believed
  const BACK = 1;            // and then we take the one nearest neutral that is about as good
  const USUAL = PALETTE.slice(0, 6).map((c) => lab(hex(c)));
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const inLight = (rgb, lamp) => rgb.map((v, i) => Math.min(255, v / lamp.rgb[i]));

  // How far a sample seen under a lamp is from the nearest of these colours, brightness aside.
  function lampCost(rgb, lamp, colors) {
    const seen = rgb.map((v, i) => v / lamp.rgb[i]), light = lum(seen);
    let best = Infinity;
    for (const k of colors) {
      const gain = Math.min(3, Math.max(0.6, lum(hex(PALETTE[k])) / Math.max(4, light)));
      const q = lab(seen.map((v) => Math.min(255, v * gain))), u = USUAL[k];
      // A very dark sticker is hardly a white one.
      const d = Math.hypot(q[1] - u[1], q[2] - u[2], 0.3 * (q[0] - u[0])) + (k === 1 && light < 40 ? 10 : 0);
      best = Math.min(best, d);
    }
    return best;
  }

  const costs = new WeakMap();             // per picture, so that each is worked out once
  function pictureCosts(samples, colors) {
    if (!costs.has(samples)) {
      costs.set(samples, LAMPS.map((lamp) => samples.reduce((s, rgb) => s + Math.min(40, lampCost(rgb, lamp, colors)), 0)));
    }
    return costs.get(samples);
  }

  // pictures: samples per step. The middle stickers of a 3×3 or 5×5 that we are sure of count
  // extra.
  function lampLight(pictures, N) {
    const pyra = N === 'pyra', colors = pyra ? Pyra.COLORS : [0, 1, 2, 3, 4, 5];
    const total = LAMPS.map(() => 0);
    let weight = 0;
    pictures.forEach((samples, i) => {
      pictureCosts(samples, colors).forEach((c, l) => { total[l] += c; });
      weight += samples.length;
      const color = pyra || held(N) ? null : middleColour(pictures, i);
      if (color === null) return;
      const middle = samples[(N * N - 1) / 2];
      LAMPS.forEach((lamp, l) => { total[l] += 1.5 * lampCost(middle, lamp, [color]); });
      weight += 1.5;
    });
    if (!weight) return LAMPS[NEUTRAL];
    const mean = total.map((s) => s / weight), least = Math.min(...mean);
    let best = mean.indexOf(least);
    if (mean[NEUTRAL] - least < WORTH) return LAMPS[NEUTRAL];
    const step = best > NEUTRAL ? -1 : 1;
    while (best !== NEUTRAL && mean[best + step] - least < BACK) best += step;
    return LAMPS[best];
  }

  // The quick guess for every sticker of a picture, seen under that lamp.
  const readIn = (samples, lamp, pyra) => samples.map((rgb) => (pyra ? quickPyra : quickClass)(inLight(rgb, lamp)));

  // The quick reading of picture i with the player's corrections (cells as in the picture).
  function readColours(i) {
    const out = readIn(scan.faces[i], lampLight(scan.faces, scan.N), scan.pyra);
    if (scan.fixes[i]) for (const [cell, color] of scan.fixes[i]) out[cell] = color;
    return out;
  }
  // The same, with the middle sticker of a 3×3 or 5×5 as it really is.
  function pictureColours(i, turned = knownTurn()) {
    const out = readColours(i), N = scan.N;
    if (scan.pyra || held(N)) return out;
    const mid = (N * N - 1) / 2, sure = middleColour(scan.faces, i);
    // With only one picture of a pair we go by the quick reading, as far as it makes sense.
    if (sure !== null) out[mid] = sure;
    else if (i >= 4) out[mid] = out[mid] === 1 ? 1 : 0;
    else if (family(out[mid]) !== 'redish') out[mid] = STEPS[sideOf(i, turned)].color;
    return out;
  }
  const committed = () => {
    const turned = knownTurn();
    return scan.faces.slice(0, scan.step).map((_, i) => pictureColours(i, turned));
  };

  // The middle sticker this picture of a 3×3 or 5×5 should have.
  function wantedMiddle() {
    const k = knownCells(scan.N).find((x) => x.i === scan.step);
    return { cell: k.cell, color: STEPS[sideOf(scan.step, turnDir())].color };
  }

  // ---------- The stickers of the frozen picture ----------

  // Each sticker's place in the picture: its corners and its middle.
  function patches() {
    const { pose: p } = scan.shots[scan.step];
    const mid = (pts) => pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]);
    if (scan.pyra) {
      const step = PSTEPS[scan.step], P = triCorners(p, step.down);
      return step.bary.map((b) => {
        // A small triangle points the same way as the face, or the other way round.
        const way = Math.abs((b[0] * 3) % 1 - 1 / 3) < 0.05 ? 1 : -1;
        const pts = [0, 1, 2].map((k) => atBary(P, b.map((v, j) => v + way * 0.74 * (j === k ? 2 / 9 : -1 / 9))));
        return { pts, c: atBary(P, b), r: p.side * 0.17 };
      });
    }
    const N = scan.N, cell = p.side / N, h = (N - 1) / 2, co = Math.cos(p.ang), si = Math.sin(p.ang);
    const at = (u, v) => [p.cx + co * u - si * v, p.cy + si * u + co * v];
    return Array.from({ length: N * N }, (_, q) => {
      const u = (q % N - h) * cell, v = (Math.floor(q / N) - h) * cell, k = cell * 0.38;
      const pts = [at(u - k, v - k), at(u + k, v - k), at(u + k, v + k), at(u - k, v + k)];
      return { pts, c: mid(pts), r: cell * 0.6 };
    });
  }
  // The middle stickers of a 3×3 or 5×5 are known: they can't be changed.
  const fixedCell = (cell) => !scan.pyra && !held(scan.N) && cell === (scan.N * scan.N - 1) / 2;

  // The frozen picture is shown the right way round, not mirrored like the live one.
  function drawReview(s) {
    const shot = scan.shots[scan.step], k = s / SIZE, colours = pictureColours(scan.step);
    vctx.save();
    vctx.drawImage(shot.canvas, 0, 0, s, s);
    vctx.fillStyle = 'rgba(0,0,0,0.45)';
    vctx.fillRect(0, 0, s, s);
    vctx.lineJoin = 'round';
    const all = patches();
    const path = (pts) => {
      vctx.beginPath();
      pts.forEach(([x, y], i) => (i ? vctx.lineTo(x * k, y * k) : vctx.moveTo(x * k, y * k)));
      vctx.closePath();
    };
    all.forEach((q, cell) => {
      path(q.pts);
      vctx.fillStyle = PALETTE[colours[cell]];
      vctx.fill();
      vctx.strokeStyle = '#000';
      vctx.lineWidth = 2;
      vctx.stroke();
    });
    // The chosen one gets a double ring, visible on every colour.
    if (scan.selected != null) {
      path(all[scan.selected].pts);
      for (const [style, width] of [['#000', 9], ['#fff', 5], ['#e8590c', 2]]) {
        vctx.strokeStyle = style; vctx.lineWidth = width; vctx.stroke();
      }
    }
    vctx.restore();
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
    if (scan.review) { drawReview(s); return; }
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

  // For the {left} and {right} in the words for a rear camera.
  const sides = () => ({ left: t('left'), right: t('right') });

  // What to do before the next picture: in the player's own terms when they sit opposite the
  // camera (scan.mirror), else in terms of what the camera sees.
  function instruction(i) {
    const N = scan.N;
    if (scan.pyra) return t((scan.mirror ? YOUR_PTEXT : PTEXT)[i], sides());
    const dir = turnDir();
    if (dir < 0 && i === 3) {
      return held(N) ? t('Keep turning the same way: the next side faces the camera.')
        : t('Keep turning the same way: <strong>orange</strong> faces the camera.');
    }
    // No white-blue-red corner where we expect it: don't promise it any more.
    if (held(N) && cornerBroken(committed(), N, dir)) {
      if (i === 2) return t('Turn it a quarter turn the same way again.');
      if (i === 3) return t('Keep turning the same way: the next side faces the camera.');
      // Opposite the camera, the usual words for this picture point out the corner too.
      if (i === 4 && scan.mirror) return t('Turn back to the start, then tip the top towards the camera: the top faces the camera.');
      if (i === 5) return t('Now tip it the other way: the bottom faces the camera.');
    }
    if (scan.mirror) return t((held(N) ? YOUR_TEXT2 : YOUR_TEXT)[i], sides());
    return t(held(N) ? TEXT2[i] : STEPS[i].text, sides());
  }

  // The line under the instruction: trouble, waiting, a warning or a kind word.
  function showMsg() {
    const el = $('scan-msg');
    let html = scan.error, kind = '';
    if (!html && scan.reading) { html = t('Thinking…'); kind = 'note'; }
    if (!html && !scan.review && scan.warned !== null) {
      const vars = { seen: '<strong>' + t(COLOR_WORDS[scan.warned]) + '</strong>', want: '<strong>' + t(COLOR_WORDS[wantedMiddle().color]) + '</strong>' };
      html = t('The middle sticker looks {seen}, but it should be {want}. Show the {want} face, or press "Got it" again if it is right.', vars);
    }
    if (!html && !scan.review && scan.step === 3 && turnDir() < 0) {
      html = t('You turn the cube the other way. No problem: keep turning that way!');
      kind = 'note';
    }
    el.classList.toggle('note', kind === 'note');
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  function render() {
    const N = scan.N, i = Math.min(scan.step, scan.total - 1), review = scan.review;
    $('scan-title').textContent = scan.pyra ? t('Face {n} of 4', { n: i + 1 }) : t('Face {n} of 6', { n: i + 1 });
    $('scan-instr').innerHTML = review ? t('Is this right? Tap a sticker if its colour is wrong.') : instruction(i);
    $('scan-grab').textContent = !review ? t('Got it!') : scan.step === scan.total - 1 ? t('Finish') : t('Next face');
    $('scan-retake').hidden = !review;
    $('scan-back').hidden = review;            // there "Take it again" does that
    $('scan-back').disabled = scan.step === 0;
    $('scan-switch').hidden = review || scan.devices.length < 2;
    view.classList.toggle('review', review);
    if (review) view.tabIndex = 0; else view.removeAttribute('tabindex');
    renderColours();
    renderThumbs();
    showMsg();
    animate();
    if (review) drawView();
  }

  // The little drawing of how to turn the puzzle. It starts again only when something changed.
  function animate() {
    if (!turn) return;
    const on = !scan.review && !scan.reading && !scan.error;
    turnBox.hidden = !on;
    // "camera" and "you" around the drawing: only when they are on opposite sides.
    for (const el of turnBox.querySelectorAll('.scan-who')) el.hidden = !scan.mirror;
    if (!on) { turn.stop(); scan.turnKey = null; return; }
    const options = { puzzle: scan.N, step: Math.min(scan.step, scan.total - 1), opposite: scan.mirror, dir: turnDir(), pictures: committed() };
    const key = JSON.stringify(options);
    if (key === scan.turnKey) return;
    scan.turnKey = key;
    turn.play(options);
  }

  // The colour buttons for the chosen sticker (their row keeps its room, so nothing jumps).
  function renderColours() {
    const row = $('scan-colors');
    row.hidden = !scan.review;
    row.classList.toggle('empty', scan.selected == null);
    row.innerHTML = '';
    $('scan-said').textContent = '';
    if (!scan.review) return;
    const colours = scan.pyra ? Pyra.COLORS : [0, 1, 2, 3, 4, 5];
    const now = scan.selected == null ? null : pictureColours(scan.step)[scan.selected];
    for (const c of colours) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.color = c;
      b.style.background = PALETTE[c];
      b.setAttribute('aria-label', t(COLOR_WORDS[c]));
      b.setAttribute('aria-pressed', String(c === now));
      b.title = t(COLOR_WORDS[c]);
      b.addEventListener('click', (e) => fix(c, !e.detail));
      row.appendChild(b);
    }
  }

  function fix(color, byKeyboard) {
    if (!scan.review || scan.reading || scan.selected == null) return;
    const cell = scan.selected;
    scan.fixes[scan.step].set(cell, color);
    if (dbg) dbg.fix(scan.step, cell, color);
    scan.selected = null;
    render();
    tell(cell);
    if (byKeyboard) view.focus();
  }

  function select(cell) {
    scan.selected = cell;
    renderColours();
    drawView();
    if (cell != null) tell(cell);
  }

  // For screen readers only: which sticker is chosen, and its colour. A triangle's stickers are
  // counted row by row from the top, each row from left to right.
  function tell(cell) {
    const colours = pictureColours(scan.step);
    let n = cell + 1;
    if (scan.pyra) {
      const { bary, down } = PSTEPS[scan.step], at = patches();
      const row = bary.map((b) => (down ? Math.floor(b[2] * 3) : 2 - Math.floor(b[0] * 3)));
      n = at.map((_, i) => i).sort((i, j) => row[i] - row[j] || at[i].c[0] - at[j].c[0]).indexOf(cell) + 1;
    }
    $('scan-said').textContent = t('Sticker {n} of {total}: {color}', { n, total: colours.length, color: t(COLOR_WORDS[colours[cell]]) });
  }

  // A tap on the frozen picture: the nearest sticker.
  function tap(e) {
    if (!scan.on || !scan.review || scan.reading) return;
    const r = view.getBoundingClientRect(), k = SIZE / r.width;
    const x = (e.clientX - r.left) * k;
    const y = (e.clientY - r.top) * k;
    let best = null, bd = Infinity;
    patches().forEach((q, cell) => {
      const d = Math.hypot(q.c[0] - x, q.c[1] - y);
      if (d < bd && d <= q.r) { bd = d; best = cell; }
    });
    select(best != null && fixedCell(best) ? null : best);
  }

  // Arrow keys move from sticker to sticker, as seen on the screen.
  function arrows(e) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || !scan.on || !scan.review || scan.reading) return;
    e.preventDefault();
    const at = patches().map((q, cell) => ({ cell, x: q.c[0], y: q.c[1] })).filter((q) => !fixedCell(q.cell));
    const from = at.find((q) => q.cell === scan.selected);
    if (!from) { select(at[0].cell); return; }
    let best = null, bd = Infinity;
    for (const q of at) {
      const along = (q.x - from.x) * way[0] + (q.y - from.y) * way[1];
      const across = Math.abs((q.x - from.x) * way[1] - (q.y - from.y) * way[0]);
      if (along > 8 && along + 2 * across < bd) { bd = along + 2 * across; best = q.cell; }
    }
    if (best != null) select(best);
  }

  // The small pictures of what has been read so far.
  function renderThumbs() {
    const N = scan.N, thumbs = $('scan-faces');
    thumbs.innerHTML = '';
    const read = scan.step + (scan.review ? 1 : 0), turned = knownTurn();
    const colours = (k) => (k < read && scan.faces[k] ? pictureColours(k, turned) : null);
    if (scan.pyra) {
      PSTEPS.forEach((st, k) => {
        const cols = colours(k);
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
    const broken = cornerBroken(committed(), N, turnDir());
    STEPS.forEach((s, k) => {
      const d = document.createElement('div');
      d.className = 'scan-thumb' + (k === scan.step ? ' now' : '');
      d.style.gridTemplateColumns = `repeat(${N}, ${Math.round(30 / N)}px)`;
      d.style.setProperty('--cell', Math.round(30 / N) + 'px');
      const cols = colours(k);
      // Opposite the camera, the words say where the player sees the held corner; marks in these
      // camera pictures would seem to contradict them.
      const known = broken || (scan.mirror && held(N)) ? [] : knownCells(N).filter((x) => x.i === sideOf(k, turnDir()));
      for (let c = 0; c < N * N; c++) {
        const b = document.createElement('span');
        const kc = known.find((x) => x.cell === c);
        b.style.background = cols ? PALETTE[cols[c]] : (kc ? PALETTE[kc.color] : 'transparent');
        d.appendChild(b);
      }
      if (!held(N)) d.title = t(COLOR_WORDS[STEPS[sideOf(k, turnDir())].color]);
      thumbs.appendChild(d);
    });
  }

  // ---------- The buttons ----------

  // The main button: take the picture, or (after looking at it) go on.
  function grab() {
    if (!scan.on || scan.reading || scan.choosing) return;
    if (scan.review) { next(); return; }
    const data = grabFrame();
    if (!data) { if (!scan.error) $('scan-msg').textContent = t('Waiting for the camera…'); return; }
    const N = scan.N;
    let pose, samples;
    if (scan.pyra) {
      const step = PSTEPS[scan.step];
      pose = locateTri(data, SIZE, step);
      samples = sampleTri(data, SIZE, pose, step);
      if (dbg) dbg.press(scan.step, samples, pose, quickPyra, work, null, liveLight(samples));
    } else {
      pose = locate(data, SIZE, N);
      samples = sampleFace(data, SIZE, pose, SAMPLE, N);
      // A 3×3 or 5×5 shows by its middle sticker which face this is. Warn once per colour:
      // pressing again with the same one means "it is right".
      let refusal = null, seen = null;
      if (!held(N)) {
        const want = wantedMiddle();
        seen = quickClass(samples[want.cell]);
        if (clash(seen, want.color) && scan.warned !== seen) refusal = { seen: COLOR_WORDS[seen], want: COLOR_WORDS[want.color] };
      }
      if (dbg) dbg.press(scan.step, samples, pose, quickClass, work, refusal, liveLight(samples));
      if (refusal) { scan.warned = seen; showMsg(); return; }
    }
    const still = document.createElement('canvas');
    still.width = still.height = SIZE;
    still.getContext('2d').drawImage(work, 0, 0);
    scan.faces[scan.step] = samples;
    scan.fixes[scan.step] = new Map();
    scan.shots[scan.step] = { canvas: still, pose };
    scan.review = true;
    scan.warned = null;
    scan.selected = null;
    render();
  }

  function next() {
    if (scan.step === scan.total - 1) { finish(); return; }
    scan.step++;
    live();
  }
  // Back to the live camera for picture number scan.step.
  function live() {
    scan.review = false;
    scan.selected = null; scan.warned = null; scan.preview = null; scan.lastSample = 0;
    render();
  }

  // Throw away the picture being looked at, with its corrections.
  function retake() {
    if (!scan.on || !scan.review || scan.reading) return;
    if (dbg) dbg.retake(scan.step);
    for (const list of [scan.faces, scan.fixes, scan.shots]) list.length = scan.step;
    live();
  }

  function back() {
    if (scan.reading || scan.choosing || scan.review || scan.step === 0) return;
    scan.step--;                              // look at the previous picture again
    scan.review = true;
    scan.selected = null; scan.warned = null;
    render();
  }

  // All pictures taken: work out the puzzle. That can take a moment on a slow device, so say
  // so first. Meanwhile the buttons are ignored.
  function finish() {
    scan.reading = true;
    scan.selected = null;
    render();
    const run = scan.run;
    setTimeout(() => {
      if (!scan.on || scan.run !== run) return;          // cancelled in the meantime
      const corrections = scan.fixes.flatMap((map, i) => [...map].map(([cell, color]) => ({ i, cell, color })));
      const result = readScan(scan.faces, scan.N, corrections);
      if (dbg) dbg.done(result.colours, result.cube, result);
      if (result.status === 'several') { choose(result); return; }
      stop();
      window.RubikPage.useScan(result.cube, result);
    }, 50);
  }

  // More than one real puzzle fits: the player picks the one in their hands.
  function choose(result) {
    scan.reading = false;
    scan.choosing = true;
    stopStream();
    if (turn) turn.stop();
    view.hidden = true;
    document.querySelector('#scan-box .scan-side').hidden = true;
    $('scan-choose').hidden = false;
    $('scan-choose-title').textContent = scan.pyra ? t('Which one is your Pyraminx?') : t('Which one is your cube?');
    $('scan-choose-text').textContent = scan.pyra ? t('More than one real Pyraminx fits your pictures.') : t('More than one real cube fits your pictures.');
    const done = (cube, extra) => {
      stop();
      window.RubikPage.useScan(cube, { ...result, ...extra });
    };
    const list = $('scan-choices');
    list.innerHTML = '';
    result.options.slice(0, 4).forEach((option, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn scan-choice';
      b.setAttribute('aria-label', scan.pyra ? t('Pyraminx {n}', { n: n + 1 }) : t('Cube {n}', { n: n + 1 }));
      b.innerHTML = `<span class="num">${n + 1}</span><canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas>`;
      b.addEventListener('click', () => done(option.cube, { ...option, status: 'ok' }));
      list.appendChild(b);
      const cube = scan.pyra && !Pyra.placed(option.cube) ? Pyra.normalize(option.cube) : option.cube;
      if (window.TurnShow) b.querySelectorAll('canvas').forEach((c, v) => TurnShow.still(c, { puzzle: scan.N, cube, view: v ? 'back' : 'front' }));
    });
    $('scan-none').onclick = () => done(result.options[0].cube, { status: 'none', doubt: [] });
  }

  async function switchCamera() {
    if (scan.devices.length < 2 || scan.review) return;
    scan.deviceIndex = (scan.deviceIndex + 1) % scan.devices.length;
    const run = scan.run;
    try {
      if (!await openCamera(run, scan.devices[scan.deviceIndex].deviceId)) return;
      scan.warned = null;                      // a warning may belong to the other camera
      scan.error = '';
      render();
    } catch (e) {
      if (!scan.on || scan.run !== run) return;
      scan.error = t('The camera could not start. You can still paint the colours by hand.');
      render();
    }
  }

  // After a click with a mouse or a finger, let go of the button, so that Space does the main
  // action and nothing else. The second half of a double click is ignored: it would jump over
  // the picture that was just taken.
  const press = (id, fn, always) => $(id).addEventListener('click', (e) => {
    if (e.detail || always) e.currentTarget.blur();
    if (e.detail > 1) return;
    fn();
  });
  press('scan-start', start, true);
  press('scan-grab', grab);
  press('scan-retake', retake);
  press('scan-back', back);
  press('scan-cancel', stop);
  press('scan-choose-cancel', stop);
  press('scan-switch', switchCamera);
  view.addEventListener('click', tap);
  view.addEventListener('keydown', arrows);
  Site.onSpace(() => { if (scan.on) grab(); });
  window.addEventListener('pagehide', stopStream);

  // For tests: sampleFace/classify/buildCube, and a drawn canvas instead of a real camera.
  window.RubikScan = {
    STEPS, TEXT2, SIZE, GUIDE, SAMPLE, knownCells, cellPos, locate, poseScore, guidePose, sampleFace, quickClass, classify, buildCube, readScan,
    PSTEPS, PTEXT, clash, cornerBroken, lampLight, inLight, triCorners, atBary, triGuide, locateTri, sampleTri, classifyPyra, buildPyra, quickPyra,
    useTestCanvas(c) { scan.testCanvas = c; },
    state: scan,
  };
})();
