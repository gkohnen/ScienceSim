// The particle box: round particles that pull on each other from afar and push back when
// squeezed. This file is only the physics (no drawing), so it can be tested alone.
// Units are "reduced": particle mass = particle size (sigma) = depth of the attraction
// (epsilon) = Boltzmann's constant = 1.
const Particles = (() => {
  'use strict';

  const DT = 0.005;                 // time step: small enough that energy is kept well
  // Lennard-Jones attraction and repulsion, faded out smoothly between R_ON and RC, so that
  // energy AND force both reach zero at RC (no jump when a pair moves in or out of range).
  const R_ON = 2.0, RC = 2.5;
  const SKIN = 0.4;                 // extra reach of the neighbour list, so it lasts many steps
  const LIST_R = RC + SKIN;
  const WALL_R = 2 ** (1 / 6);      // walls only push: Lennard-Jones cut at its lowest point
  const T_FLOOR = 0.02;             // cooling stops removing energy here
  const ORDER_R = 1.5;              // neighbours counted for the order measure
  const SPACING = 1.11;             // crystal spacing, close to where the pair energy is lowest
  const T_MAX = 3;                  // heating stops here: hotter than this, energy gets inaccurate

  // The piston: the right-hand wall, free to move sideways (there is no gravity in the box).
  const ACROSS = 21, ALONG = 22;    // particles in the piston box: per column, and columns
  const GAP = 1.05;                 // gap between the starting crystal and the walls
  const PISTON_MASS = 40;
  const DAMPING = 0.995;            // piston speed kept per step (friction in its seal)
  const PRESS = 3;                  // default pressure pushing the piston
  const P_MAX = 8;                  // by hand, it can't be pushed further in above this
  const MIN_W = 14, MAX_W = 50;       // shortest and longest box
  const HAND_SPEED = 1;             // moved by hand: top speed,
  const HAND_ACCEL = 2;             // and top acceleration, so it never hits like a hammer
  const RETURN_SPEED = 0.5;         // slower still when taking the piston back to 'press'
  const SMOOTH_TIME = 2;            // time constant of the smoothed piston pressure
  const FEEL_TIME = 0.25;           // a quicker one for the hand, so it stops in time

  // Small seeded random generator (mulberry32), so that a run can be repeated exactly.
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A bell-shaped random number (Box-Muller), the shape of thermal velocities.
  function gauss(rng) {
    return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  }

  // A round piece of triangular lattice: take the N lattice points nearest to the centre.
  function crystal(w) {
    const pts = [], m = Math.ceil(Math.sqrt(w.n)) + 2;
    for (let row = -m; row <= m; row++) {
      for (let col = -2 * m; col <= 2 * m; col++) {
        const x = (col + (row & 1) * 0.5) * SPACING;
        const y = row * SPACING * Math.sqrt(3) / 2;
        // The small offset decides between points at the same distance.
        pts.push([x, y, (x - 0.01) ** 2 + (y - 0.007) ** 2]);
      }
    }
    pts.sort((p, q) => p[2] - q[2]);
    let cx = 0, cy = 0;
    for (let i = 0; i < w.n; i++) { cx += pts[i][0] / w.n; cy += pts[i][1] / w.n; }
    for (let i = 0; i < w.n; i++) {
      w.x[i] = w.W / 2 + pts[i][0] - cx;
      w.y[i] = w.H / 2 + pts[i][1] - cy;
      if (w.x[i] < WALL_R || w.x[i] > w.W - WALL_R || w.y[i] < WALL_R || w.y[i] > w.H - WALL_R) {
        throw new Error('The box is too small for this many particles');
      }
    }
  }

  // Random velocities with no overall drift and no overall spin (heating scales every
  // velocity, so it would otherwise speed up a drifting or spinning lump as a whole).
  function shake(w, rng, T0) {
    const n = w.n;
    let px = 0, py = 0;
    for (let i = 0; i < n; i++) {
      w.vx[i] = gauss(rng); w.vy[i] = gauss(rng);
      px += w.vx[i] / n; py += w.vy[i] / n;
    }
    let spin = 0, inertia = 0;
    for (let i = 0; i < n; i++) {
      w.vx[i] -= px; w.vy[i] -= py;
      const dx = w.x[i] - w.W / 2, dy = w.y[i] - w.H / 2;
      spin += dx * w.vy[i] - dy * w.vx[i];
      inertia += dx * dx + dy * dy;
    }
    const omega = spin / inertia;
    for (let i = 0; i < n; i++) {
      w.vx[i] += omega * (w.y[i] - w.H / 2);
      w.vy[i] -= omega * (w.x[i] - w.W / 2);
    }
    const s = Math.sqrt(T0 * n / kinetic(w));
    for (let i = 0; i < n; i++) { w.vx[i] *= s; w.vy[i] *= s; }
  }

  // The piston box starts as a crystal that fills it snugly, in upright columns.
  function packed(w) {
    for (let i = 0; i < w.n; i++) {
      const col = (i / ACROSS) | 0, row = i % ACROSS;
      w.x[i] = GAP + col * SPACING * Math.sqrt(3) / 2;
      w.y[i] = GAP + (row + (col & 1) * 0.5) * SPACING;
    }
  }

  // Neighbour list: sort particles into square cells at least LIST_R wide, then each one
  // only has to look in its own cell and the eight around it.
  function buildList(w) {
    const { n, x, y, head, next, start, list } = w;
    // Cell size is fixed when the box is made (for the longest box), even if W changes.
    const nx = w.cellsX, ny = w.cellsY, kx = w.kx, ky = w.ky;
    head.fill(-1, 0, nx * ny);
    for (let i = 0; i < n; i++) {
      const cx = Math.max(0, Math.min(nx - 1, (x[i] * kx) | 0));
      const cy = Math.max(0, Math.min(ny - 1, (y[i] * ky) | 0));
      w.cell[i] = cy * nx + cx;
      next[i] = head[w.cell[i]];
      head[w.cell[i]] = i;
    }
    let len = 0;
    for (let i = 0; i < n; i++) {
      start[i] = len;
      const cx = w.cell[i] % nx, cy = (w.cell[i] / nx) | 0;
      for (let b = Math.max(0, cy - 1); b <= Math.min(ny - 1, cy + 1); b++) {
        for (let a = Math.max(0, cx - 1); a <= Math.min(nx - 1, cx + 1); a++) {
          for (let j = head[b * nx + a]; j >= 0; j = next[j]) {
            if (j <= i) continue;                       // each pair once
            const dx = x[i] - x[j], dy = y[i] - y[j];
            if (dx * dx + dy * dy < LIST_R * LIST_R) list[len++] = j;
          }
        }
      }
      w.x0[i] = x[i];
      w.y0[i] = y[i];
    }
    start[n] = len;
    w.builds++;
  }

  // The list is still complete as long as nobody has moved more than half the skin.
  function listIsOld(w) {
    const limit = (SKIN / 2) ** 2;
    for (let i = 0; i < w.n; i++) {
      const dx = w.x[i] - w.x0[i], dy = w.y[i] - w.y0[i];
      if (dx * dx + dy * dy > limit) return true;
    }
    return false;
  }

  // Forces and potential energy. Each force is exactly minus the slope of the energy.
  function forces(w) {
    const { n, x, y, fx, fy, start, list } = w;
    fx.fill(0); fy.fill(0);
    let u = 0;
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i];
      let fxi = 0, fyi = 0;
      for (let k = start[i]; k < start[i + 1]; k++) {
        const j = list[k];
        const dx = xi - x[j], dy = yi - y[j];
        const r2 = dx * dx + dy * dy;
        if (r2 >= RC * RC) continue;
        const i2 = 1 / r2, i6 = i2 * i2 * i2;
        let e = 4 * i6 * (i6 - 1);                  // 4 (r^-12 - r^-6)
        let f = 24 * i2 * i6 * (2 * i6 - 1);        // force divided by r
        if (r2 > R_ON * R_ON) {
          // Switch S goes from 1 at R_ON to 0 at RC. Energy is e*S, so the force gets
          // an extra term from the slope of S (product rule).
          const r = Math.sqrt(r2), s = (r - R_ON) / (RC - R_ON);
          const S = 1 - s * s * s * (10 - 15 * s + 6 * s * s);
          const dS = -30 * s * s * (1 - s) * (1 - s) / (RC - R_ON);
          f = f * S - e * dS / r;
          e *= S;
        }
        u += e;
        fxi += f * dx; fyi += f * dy;
        fx[j] -= f * dx; fy[j] -= f * dy;           // equal and opposite
      }
      fx[i] += fxi; fy[i] += fyi;
    }

    // Soft walls at 0 and W, 0 and H. Their energy is counted too, so nothing is lost.
    let push = 0, face = 0;
    for (let i = 0; i < n; i++) {
      for (let side = 0; side < 4; side++) {
        const d = side === 0 ? x[i] : side === 1 ? w.W - x[i] : side === 2 ? y[i] : w.H - y[i];
        if (d >= WALL_R) continue;
        const i2 = 1 / (d * d), i6 = i2 * i2 * i2;
        u += 4 * i6 * (i6 - 1) + 1;                 // +1: zero where the wall starts
        const f = 24 * i6 * (2 * i6 - 1) / d;
        push += f;
        if (side === 0) fx[i] += f;
        else if (side === 1) { fx[i] -= f; face += f; }       // the piston's face
        else if (side === 2) fy[i] += f;
        else fy[i] -= f;
      }
    }
    w.u = u;
    w.push = push;
    w.face = face;
  }

  function create(seed = 1, options = {}) {
    const boxed = !!options.piston;
    const n = boxed ? ACROSS * ALONG : options.n ?? 450;
    const W = boxed ? 2 * GAP + (ALONG - 1) * SPACING * Math.sqrt(3) / 2 : options.W ?? 34;
    const H = boxed ? 2 * GAP + (ACROSS - 0.5) * SPACING : options.H ?? 34;
    const maxW = boxed ? options.maxW ?? MAX_W : W;
    const cellsX = Math.max(1, Math.floor(maxW / LIST_R)), cellsY = Math.max(1, Math.floor(H / LIST_R));
    const array = () => new Float64Array(n);
    const w = {
      n, W, H, t: 0, heat: 0, power: 0, work: 0, friction: 0,
      tMax: options.tMax ?? T_MAX, capped: false,
      piston: boxed ? { mode: 'press', P: PRESS, v: 0, mass: PISTON_MASS, target: W,
        speed: HAND_SPEED, stuck: false, minW: MIN_W, maxW, home: W } : null,
      x: array(), y: array(), vx: array(), vy: array(), fx: array(), fy: array(),
      x0: array(), y0: array(),
      cellsX, cellsY, kx: cellsX / maxW, ky: cellsY / H,
      head: new Int32Array(cellsX * cellsY), next: new Int32Array(n), cell: new Int32Array(n),
      // Room for every possible pair, so the list can never overflow.
      start: new Int32Array(n + 1), list: new Int32Array(n * (n - 1) / 2),
      re: array(), im: array(), near: new Int32Array(n),
      u: 0, push: 0, face: 0, smooth: 0, feel: 0, pushSum: 0, pushSteps: 0, builds: 0,
    };
    if (boxed) packed(w);
    else crystal(w);
    shake(w, random(seed), options.T0 ?? 0.1);
    buildList(w);
    forces(w);
    w.smooth = w.feel = w.face / w.H;
    return w;
  }

  // One step of velocity Verlet: half a kick, move, new forces, half a kick.
  function step(w) {
    const { n, x, y, vx, vy, fx, fy, piston } = w;
    const h = DT / 2;
    const W0 = w.W, face0 = w.face;
    if (piston) steer(w);
    for (let i = 0; i < n; i++) {
      vx[i] += h * fx[i]; vy[i] += h * fy[i];
      x[i] += DT * vx[i]; y[i] += DT * vy[i];
    }
    if (piston) movePiston(w);
    if (listIsOld(w)) buildList(w);
    forces(w);
    for (let i = 0; i < n; i++) { vx[i] += h * fx[i]; vy[i] += h * fy[i]; }
    if (piston) finishPiston(w, W0, face0);
    if (w.power !== 0) addHeat(w);
    else w.capped = false;
    w.t += DT;
    w.pushSum += w.push / (2 * (w.W + w.H));
    w.pushSteps++;
  }

  // 'press': the gas pushes out, a constant pressure P pushes in (first half kick).
  // 'hold': a hand takes the piston to `target`, gently, and then keeps it there.
  // 'return': the hand pushes it back in slowly, then lets 'press' take over.
  function steer(w) {
    const p = w.piston;
    // Hand over once the gas pushes back as hard as P, or at the starting length.
    if (p.mode === 'return' && (w.smooth >= p.P || w.W <= p.home)) p.mode = 'press';
    if (p.mode === 'press') {
      p.stuck = false;
      p.v += DT / 2 * (w.face - p.P * w.H) / p.mass;
      return;
    }
    const back = p.mode === 'return';
    const target = back ? p.home : Math.max(p.minW, Math.min(p.maxW, p.target));
    const speed = back ? RETURN_SPEED : p.speed;
    const d = target - w.W;
    // Slow down in time to arrive without overshooting.
    let want = Math.sign(d) * Math.min(speed, Math.sqrt(2 * HAND_ACCEL * Math.abs(d)), 5 * Math.abs(d));
    // The hand slows down as the pushing gets harder: a squeezed solid resists very
    // suddenly, and the pressure reading lags a little behind.
    if (want < 0) want = Math.max(want, -speed * Math.max(0.05, 1 - w.feel / P_MAX));
    // Too hard to push: don't go further in. It only gives up being stuck once the
    // pressure has clearly dropped, so it doesn't stutter.
    if (d < -0.01 && w.feel > (p.stuck ? 0.9 * P_MAX : P_MAX)) p.stuck = true;
    else p.stuck = false;
    if (p.stuck) { want = 0; p.v = Math.max(p.v, 0); }
    const dv = HAND_ACCEL * DT;
    p.v += Math.max(-dv, Math.min(dv, want - p.v));
  }

  function movePiston(w) {
    const p = w.piston;
    w.W += DT * p.v;
    if (w.W >= p.maxW) { w.W = p.maxW; p.v = Math.min(p.v, 0); }      // resting on a stop
    if (w.W <= p.minW) { w.W = p.minW; p.v = Math.max(p.v, 0); }
  }

  // Count the energy the piston gave the particles, and finish its step.
  function finishPiston(w, W0, face0) {
    const p = w.piston;
    // Work = force x distance (average force of the step). Moving in (W smaller) gives energy.
    w.work -= (face0 + w.face) / 2 * (w.W - W0);
    if (p.mode === 'press') {
      p.v += DT / 2 * (w.face - p.P * w.H) / p.mass;
      if ((w.W >= p.maxW && p.v > 0) || (w.W <= p.minW && p.v < 0)) p.v = 0;
      // Friction slows the piston; the energy it loses warms the particles.
      const lost = p.mass / 2 * p.v * p.v * (1 - DAMPING * DAMPING);
      const K = kinetic(w);
      if (K > 0) {
        p.v *= DAMPING;
        scale(w, Math.sqrt((K + lost) / K));
        w.friction += lost;
      }
    }
    w.smooth += (w.face / w.H - w.smooth) * DT / SMOOTH_TIME;
    w.feel += (w.face / w.H - w.feel) * DT / FEEL_TIME;
  }

  function scale(w, s) {
    for (let i = 0; i < w.n; i++) { w.vx[i] *= s; w.vy[i] *= s; }
  }

  // Let a new piston box come to rest, then start the clock and the energy counts.
  function settle(w, steps = 6000) {
    w.power = 0;
    run(w, steps);
    w.t = w.heat = w.work = w.friction = 0;
    if (w.piston) w.piston.home = w.W;
    resetPressure(w);
  }

  // Heating: put in a fixed amount of energy by scaling all velocities a tiny bit.
  // The temperature is never set; it is whatever the particles then do.
  function addHeat(w) {
    const K = kinetic(w);
    if (K <= 0) return;
    let K1 = K + w.n * w.power * DT;
    // When heating, stop at T_MAX (and never take some away to get there).
    if (w.power > 0) K1 = Math.min(K1, Math.max(K, w.n * w.tMax));
    w.capped = w.power > 0 && K1 < K + w.n * w.power * DT;
    // When cooling, don't take energy below the floor (and never add some to reach it).
    if (w.power < 0) K1 = Math.max(K1, Math.min(K, w.n * T_FLOOR));
    scale(w, Math.sqrt(K1 / K));
    w.heat += K1 - K;                              // only what was really moved
  }

  function run(w, steps) {
    for (let k = 0; k < steps; k++) step(w);
  }

  function kinetic(w) {
    let s = 0;
    for (let i = 0; i < w.n; i++) s += w.vx[i] * w.vx[i] + w.vy[i] * w.vy[i];
    return s / 2;
  }
  const potential = (w) => w.u;
  const energy = (w) => kinetic(w) + w.u;
  // In 2D each particle has two directions to jiggle in, so T = mean kinetic energy.
  const temperature = (w) => kinetic(w) / w.n;

  // Average force on the walls per unit of wall length, since the last reset.
  function pressure(w) {
    return w.pushSteps ? w.pushSum / w.pushSteps : 0;
  }
  // Pressure on the piston face alone: right now, and smoothed over a short while.
  const facePressure = (w) => w.face / w.H;
  const pistonPressure = (w) => w.smooth;
  function resetPressure(w) {
    w.pushSum = 0;
    w.pushSteps = 0;
  }

  // Six-fold order: 1 when every particle's neighbours sit at multiples of 60 degrees (as in
  // the crystal), lower when they are jumbled. A particle with no neighbour counts as 0.
  // Note that a particle with only one neighbour counts as 1.
  function order(w) {
    const { n, x, y, start, list, re, im, near } = w;
    re.fill(0); im.fill(0); near.fill(0);
    for (let i = 0; i < n; i++) {
      for (let k = start[i]; k < start[i + 1]; k++) {
        const j = list[k];
        const dx = x[j] - x[i], dy = y[j] - y[i];
        if (dx * dx + dy * dy >= ORDER_R * ORDER_R) continue;
        const a = 6 * Math.atan2(dy, dx);          // the same seen from i or from j
        const c = Math.cos(a), s = Math.sin(a);
        re[i] += c; im[i] += s; near[i]++;
        re[j] += c; im[j] += s; near[j]++;
      }
    }
    let sum = 0;
    for (let i = 0; i < n; i++) if (near[i]) sum += Math.hypot(re[i], im[i]) / near[i];
    return sum / n;
  }

  // What to call what is in the piston box. `prev` is the last answer: the limits move a
  // little towards it (hysteresis), so the label doesn't flicker on a boundary.
  // m: order (smoothed), density (particles per area), T, pressing, cooling.
  function classify(prev, m) {
    if (m.order > (prev === 'solid' ? 0.79 : 0.81)) return 'solid';
    const gas = prev === 'gas' || prev === 'dense';
    // A hot gas that is squeezed doesn't turn into a liquid: there is no sharp line up here.
    if (gas && m.density >= (prev === 'gas' ? 0.56 : 0.47) && m.T > 0.72) return 'dense';
    if (m.density < (prev === 'gas' ? 0.56 : prev === 'dense' ? 0.47 : 0.49) && m.T > (gas ? 0.68 : 0.72)) return 'gas';
    if (m.density < (prev === 'liquid' || prev === 'melting' ? 0.53 : 0.55)) return 'mix';
    if (m.order < (prev === 'liquid' ? 0.69 : 0.67)) return 'liquid';
    // In between. "Melting" only while the piston presses and nothing is being cooled.
    if (m.pressing && !m.cooling) return 'melting';
    return prev === 'solid' || prev === 'liquid' ? prev : 'mix';
  }

  // Best straight-line slope through points [x, y] (least squares).
  function slope(points) {
    let mx = 0, my = 0;
    for (const [x, y] of points) { mx += x / points.length; my += y / points.length; }
    let up = 0, across = 0;
    for (const [x, y] of points) { up += (x - mx) * (y - my); across += (x - mx) ** 2; }
    return across ? up / across : NaN;
  }

  return {
    classify, slope,
    DT, T_FLOOR, T_MAX, P_MAX,
    create, settle, step, run, facePressure, pistonPressure, kinetic, potential, energy, temperature, pressure, resetPressure, order,
    // For tests: recompute the list and forces after moving particles by hand.
    refresh(w) { buildList(w); forces(w); },
  };
})();
