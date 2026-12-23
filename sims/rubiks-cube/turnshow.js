// A small drawing that shows how to turn the real puzzle between two camera pictures.
// The turns are worked out as the camera sees the puzzle (x: picture right, y: picture up,
// z: to the camera). It is drawn from where the player looks, a little from above and from the
// side: from the camera's side with a rear camera, and turned half round when the player sits
// opposite the camera (`opposite`). Never mirrored, so it can be compared with the real puzzle.
// Exposes the global `TurnShow`.
(() => {
  'use strict';

  const PALETTE = ['#ffd500', '#ffffff', '#009b48', '#0046ad', '#ff5800', '#c41e3a', '#8a8f98'];
  const GREY = 6;
  const LIGHT = [-0.35, 0.65, 0.68];
  const EYE = 8;                       // distance to the eye (the cube is 2 wide)
  const STILL = 0.7, QUARTER = 1.1, PAUSE = 0.35, END = 1.4, CUT = 2;   // seconds

  // ---------- Vectors and rotations (a matrix is its three rows) ----------

  const add = (...v) => v.reduce((s, a) => [s[0] + a[0], s[1] + a[1], s[2] + a[2]], [0, 0, 0]);
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const apply = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
  const transpose = (M) => [0, 1, 2].map((i) => [M[0][i], M[1][i], M[2][i]]);
  const matmul = (A, B) => { const T = transpose(B); return A.map((r) => T.map((c) => dot(r, c))); };

  // Turn by angle a about the unit axis k (right-hand rule).
  function turn(k, a) {
    const c = Math.cos(a), s = Math.sin(a);
    const cols = I.map((v) => add(mul(v, c), mul(cross(k, v), s), mul(k, dot(k, v) * (1 - c))));
    return transpose(cols);
  }
  // The single turn (axis, angle below 180°) that takes orientation A to orientation B.
  function between(A, B) {
    const D = matmul(B, transpose(A));
    const angle = Math.acos(Math.max(-1, Math.min(1, (D[0][0] + D[1][1] + D[2][2] - 1) / 2)));
    const axis = unit([D[2][1] - D[1][2], D[0][2] - D[2][0], D[1][0] - D[0][1]]);
    return { axis, angle };
  }
  // The viewer's own angle: yaw > 0 shows the puzzle's left side, pitch > 0 its top.
  const viewer = (yaw, pitch) => matmul(turn([1, 0, 0], pitch), turn([0, 1, 0], yaw));

  // ---------- How the puzzle is held for each picture ----------

  // With dir −1 the player turns the other way, so two side pictures change places.
  const sideOf = (puzzle, i, dir) => {
    if (dir >= 0) return i;
    const [a, b] = puzzle === 'pyra' ? [1, 2] : [1, 3];
    return i === a ? b : i === b ? a : i;
  };

  // Orientation that shows the side of scan step s to the camera.
  function holding(puzzle, s) {
    if (puzzle !== 'pyra') {
      const st = window.RubikScan.STEPS[s];
      return [st.right, st.up, st.n];
    }
    const st = window.RubikScan.PSTEPS[s], n = window.Pyra.spots[st.spots[0]].n;
    // Side faces: the same corner stays on top, so only turn about the vertical.
    if (st.face !== 'D') return turn([0, 1, 0], -Math.atan2(n[0], n[2]));
    // Bottom: the front of the puzzle appears at the top of the picture.
    const up = [0, 0, 1];
    return [cross(up, n), up, n];
  }

  // Where the puzzle is looked at from while scanning.
  function lookFrom(pyra, step, d, opposite) {
    if (!opposite) return viewer(step === 0 ? (pyra ? -0.8 : 0.55) : (pyra ? 0.8 : 0.5) * d, 0.45);
    // Keep the held corner of a cube in sight. On a Pyraminx show the near corner and both side
    // faces, turned to the side the next corner comes from.
    const yaw = pyra ? (step === 1 || step === 2 ? -0.3 : -0.2)
      : step === 1 || step === 2 ? 0.55 * d : step === 3 ? -0.55 * d : -0.55;
    return matmul(viewer(yaw, 0.45), turn([0, 1, 0], Math.PI));
  }

  // ---------- The animation ----------

  // { view, frames: [{ M, axis, angle, dur }], start, end }
  function plan({ puzzle, step, dir = 1, opposite = false }) {
    const pyra = puzzle === 'pyra';
    const d = dir < 0 ? -1 : 1;
    const anchored = puzzle === 2 || puzzle === 4;
    const view = lookFrom(pyra, step, d, opposite);
    const at = (i) => holding(puzzle, sideOf(puzzle, i, d));
    const frames = [];
    let M = I;
    const hold = (dur) => frames.push({ M, axis: [0, 1, 0], angle: 0, dur });
    const move = (axis, angle) => {
      frames.push({ M, axis, angle, dur: Math.max(0.6, QUARTER * Math.abs(angle) / (Math.PI / 2)) });
      M = matmul(turn(axis, angle), M);
    };
    const to = (next) => { const r = between(M, next); move(r.axis, r.angle); M = next; };

    if (step === 0 && anchored) {
      // Start with the white-blue-red corner looking straight at the viewer.
      const corner = unit([-1, -1, -1]), eye = apply(transpose(view), [0, 0, 1]);
      M = turn(unit(cross(corner, eye)), Math.acos(dot(corner, eye)));
      hold(STILL * 1.5);
      to(I);
    } else if (step === 0) {
      const a = pyra ? 0.6 : Math.PI / 2;
      hold(STILL);
      move([0, 1, 0], -a);
      hold(PAUSE);
      to(I);
    } else {
      M = at(step - 1);
      hold(STILL);
      if (step < (pyra ? 3 : 4)) to(at(step));
      else if (pyra || step === 4) { to(at(0)); hold(PAUSE); to(at(step)); }
      else { to(at(0)); to(at(step)); }
    }
    hold(END);
    return { view, frames, start: frames[0].M, end: M };
  }

  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const length = (p) => p.frames.reduce((s, f) => s + f.dur, 0);
  function poseAt(p, t) {
    for (const f of p.frames) {
      if (t < f.dur) return f.angle ? matmul(turn(f.axis, f.angle * ease(t / f.dur)), f.M) : f.M;
      t -= f.dur;
    }
    return p.end;
  }

  // ---------- The stickers ----------

  // Each sticker: n its face's direction, body the dark plastic, pts the sticker, c colour.
  function cubeSticker(N, n, centre, c) {
    const u = 2 / N;
    const a = n[0] ? [0, 1, 0] : [1, 0, 0], b = cross(n, a);
    const quad = (h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(centre, mul(a, i * h), mul(b, j * h)));
    return { n, body: quad(u / 2), pts: quad(u * 0.4), c, mark: false, line: 0.07 * u };
  }

  function pyraSticker(i, c) {
    const s = window.Pyra.spots[i];
    const shrink = (k) => s.tri.map((p) => add(s.c, mul(add(p, mul(s.c, -1)), k)));
    return { n: s.n, body: s.tri, pts: shrink(0.78), c, mark: false, line: 0.02 };
  }

  // The puzzle while scanning: grey, except what is known or already read.
  function scanStickers(puzzle, dir, pictures) {
    const Scan = window.RubikScan;
    if (puzzle === 'pyra') {
      const colours = new Array(window.Pyra.spots.length).fill(GREY);
      Scan.PSTEPS.forEach((_, i) => {
        const pic = pictures[i];
        if (pic) Scan.PSTEPS[sideOf(puzzle, i, dir)].spots.forEach((spot, j) => { colours[spot] = pic[j]; });
      });
      return colours.map((c, i) => pyraSticker(i, c));
    }
    const N = puzzle, h = (N - 1) / 2, known = Scan.knownCells(N), out = [];
    // A picture that shows something else where the held corner should be: then the cube is
    // held another way, so we mark no corner and assume no colours.
    const broken = Scan.cornerBroken(pictures, N, dir);
    Scan.STEPS.forEach((s, side) => {
      const pic = pictures[sideOf(puzzle, side, dir)];
      for (let cell = 0; cell < N * N; cell++) {
        const col = cell % N, row = Math.floor(cell / N);
        const centre = add(s.n, mul(s.right, (col - h) * 2 / N), mul(s.up, (h - row) * 2 / N));
        const k = known.find((x) => x.i === side && x.cell === cell);
        const st = cubeSticker(N, s.n, centre, pic ? pic[cell] : k && !broken ? k.color : GREY);
        st.mark = !!k && !broken && (N === 2 || N === 4);
        out.push(st);
      }
    });
    return out;
  }

  // A finished state: cube pieces {p, s: [{n, c}]}, or the Pyraminx's 36 colours.
  function stateStickers(puzzle, cube) {
    if (puzzle === 'pyra') return cube.map((c, i) => pyraSticker(i, c));
    const N = puzzle, out = [];
    for (const piece of cube) {
      if (N === 2 && piece.p.some((v) => !v)) continue;    // a 2×2 is the corners of a 3×3
      for (const s of piece.s) {
        const centre = N === 2 ? mul(add(piece.p, s.n), 0.5) : mul(add(piece.p, mul(s.n, 0.5)), 2 / N);
        out.push(cubeSticker(N, s.n, centre, s.c));
      }
    }
    return out;
  }

  // ---------- Drawing ----------

  const project = (v) => { const k = EYE / (EYE - v[2]); return [v[0] * k, -v[1] * k]; };

  // Scale and centre that keep every pose of these orientations inside the canvas.
  function fit(stickers, poses) {
    const points = new Map();
    for (const s of stickers) for (const p of s.body) points.set(p.map((v) => v.toFixed(3)).join(), p);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const T of poses) for (const p of points.values()) {
      const [x, y] = project(apply(T, p));
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  // Makes the canvas as sharp as the screen. Returns its CSS size, or null while hidden.
  function size(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    return { w, h, dpr };
  }

  // The puzzle is convex: the stickers facing the eye never cover each other.
  function paint(canvas, box, stickers, T, frame) {
    const g = canvas.getContext('2d');
    const { w, h, dpr } = box;
    const f = Math.min((w - 6) / frame.w, (h - 6) / frame.h);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineJoin = 'round';
    const screen = (p) => {
      const [x, y] = project(apply(T, p));
      return [w / 2 + (x - frame.x) * f, h / 2 + (y - frame.y) * f];
    };
    const path = (pts) => {
      g.beginPath();
      pts.forEach((p, i) => { const [x, y] = screen(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
    };
    const seen = stickers.filter((s) => {
      const n = apply(T, s.n), c = apply(T, s.body[0]);
      return dot(n, [-c[0], -c[1], EYE - c[2]]) > 0;
    });
    for (const s of seen) {
      path(s.body);
      g.fillStyle = '#0c0e13'; g.fill();
      g.strokeStyle = '#05060a'; g.lineWidth = 1; g.stroke();
    }
    for (const s of seen) {
      const k = 0.7 + 0.3 * Math.max(0, dot(apply(T, s.n), LIGHT));
      path(s.pts);
      g.fillStyle = g.strokeStyle = shade(PALETTE[s.c], k);
      g.lineWidth = f * s.line;
      g.fill(); g.stroke();
    }
    // The corner the puzzle is held by gets a bright rim.
    for (const s of seen) {
      if (!s.mark) continue;
      const mid = mul(add(...s.body), 1 / s.body.length);
      path(s.body.map((p) => add(mid, mul(add(p, mul(mid, -1)), 0.94))));
      g.strokeStyle = '#05060a'; g.lineWidth = 4; g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    }
  }

  // ---------- One player per canvas ----------

  const players = new WeakMap();
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  function player(canvas) {
    let P = players.get(canvas);
    if (P) return P;
    let raf = 0, job = null, t0 = null, drawn = '';

    const pause = () => { cancelAnimationFrame(raf); raf = 0; };
    const wake = () => { if (job && !raf) { drawn = ''; raf = requestAnimationFrame(tick); } };

    function tick(now) {
      raf = 0;
      if (!job) return;
      const box = canvas.isConnected && size(canvas);
      if (!box) return;                              // hidden or removed: the observers wake us
      if (t0 === null) t0 = now;
      const t = Math.max(0, now - t0) / 1000;
      let T = null, key;
      if (job.still) key = 'still';
      else if (calm.matches) {
        const late = Math.floor(t / CUT) % 2;
        T = late ? job.plan.end : job.plan.start;
        key = 'cut' + late;
      } else {
        T = poseAt(job.plan, t % job.total);
        key = T.join();
      }
      const full = `${key} ${box.w} ${box.h} ${box.dpr}`;
      if (full !== drawn) {
        drawn = full;
        paint(canvas, box, job.stickers, T ? matmul(job.plan.view, T) : job.T, job.frame);
      }
      if (!job.still) raf = requestAnimationFrame(tick);
    }

    new IntersectionObserver((list) => {
      if (list[list.length - 1].isIntersecting) wake(); else pause();
    }).observe(canvas);
    new ResizeObserver(wake).observe(canvas);

    P = {
      set(next) { pause(); job = next; t0 = null; drawn = ''; if (job) raf = requestAnimationFrame(tick); },
    };
    players.set(canvas, P);
    return P;
  }

  function create(canvas) {
    const P = player(canvas);
    return {
      play({ puzzle, step, opposite = false, dir = 1, pictures = [] }) {
        const p = plan({ puzzle, step, dir, opposite });
        const stickers = scanStickers(puzzle, dir, pictures);
        const total = length(p);
        const poses = [];
        for (let i = 0; i <= 48; i++) poses.push(matmul(p.view, poseAt(p, total * i / 48)));
        P.set({ plan: p, total, stickers, frame: fit(stickers, poses) });
      },
      stop() { P.set(null); },
    };
  }

  // Front: front, right side and top. Back: turned half round and seen from below, so that
  // the two drawings together show every sticker.
  function still(canvas, { puzzle, cube, view = 'front' }) {
    const pyra = puzzle === 'pyra';
    const T = view === 'back'
      ? viewer(Math.PI - 0.6, pyra ? -0.45 : -0.5)
      : viewer(pyra ? -0.8 : -0.6, pyra ? 0.45 : 0.5);
    const stickers = stateStickers(puzzle, cube);
    player(canvas).set({ still: true, T, stickers, frame: fit(stickers, [T]) });
  }

  // _plan is for tests.
  window.TurnShow = { create, still, _plan: plan };
})();
