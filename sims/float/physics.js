// Float or sink: the physics, with no drawing. SI units everywhere (m, kg, s).
// A block (cube) or ball dropped in a tank, a boat made from a lump of steel,
// and the mean density of a planet.
const FloatPhysics = (() => {
  'use strict';

  const MATERIALS = [
    { id: 'cork',    name: 'Cork',      rho: 200,   color: '#c99a62' },
    { id: 'pine',    name: 'Pine',      rho: 500,   color: '#e3b878' },
    { id: 'ice',     name: 'Ice',       rho: 917,   color: '#cfeeff' },
    { id: 'brick',   name: 'Toy brick', rho: 1050,  color: '#e0483a' },
    { id: 'granite', name: 'Granite',   rho: 2700,  color: '#8f8b90' },
    { id: 'steel',   name: 'Steel',     rho: 7850,  color: '#9aa7b8' },
    { id: 'gold',    name: 'Gold',      rho: 19300, color: '#f2c14e' },
  ];
  const LIQUIDS = [
    { id: 'fresh', name: 'Fresh water',      rho: 1000, color: '#3d8fe0' },
    { id: 'salt',  name: 'Very salty water', rho: 1240, color: '#2fa89a' },
    { id: 'oil',   name: 'Baby oil',         rho: 840,  color: '#e8d27a' },
  ];

  const TANK = { w: 0.60, d: 0.30, h: 0.45, fill: 0.30 }; // fill = liquid depth with nothing in it
  const G = 6.6743e-11;       // gravitational constant, m³/(kg·s²)
  const STEP = 0.0005;        // largest physics sub-step, s
  const CD = 1;               // drag coefficient
  const ADDED = 0.5;          // added mass, as a share of the liquid pushed aside
  const DAMPING = 0.4;       // damping ratio of the bobbing
  const STEEL_LUMP = 1;       // kg
  const STEEL_RHO = 7850;
  const MIN_WALL = 0.001;     // thinnest boat wall, m

  // Mean density of a body from the shared BODIES table: GM in km³/s², R in km.
  function meanDensity(body) {
    const mass = body.GM * 1e9 / G;
    const r = body.R * 1000;
    return mass / (4 / 3 * Math.PI * r * r * r);
  }

  // Find x between lo and hi where the rising function f crosses zero.
  function bisect(f, lo, hi) {
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) > 0) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2;
  }

  const expectedFraction = (rho, liquidRho) => Math.min(1, rho / liquidRho);

  // Submerged depth / diameter of a ball with this share of its volume under.
  function ballDepth(fraction) {
    if (fraction <= 0) return 0;
    if (fraction >= 1) return 1;
    return bisect((x) => x * x * (3 - 2 * x) - fraction, 0, 1);
  }

  // ---------- Blocks and balls ----------

  // Share of the volume under the surface when x of the height is under.
  const share = (shape, x) => (shape === 'ball' ? x * x * (3 - 2 * x) : x);

  // How deep the body is when its bottom is at height y. The level rises as the
  // body goes in, so depth = fill + (volume under)/area - y.
  function depthAt(b, y) {
    const s = b.size;
    const under = b.fill - y;         // depth if the level did not rise
    if (under <= 0) return 0;
    if (under >= s - b.volume / b.area) return s;
    if (b.shape === 'block') return under / (1 - s * s / b.area);
    return bisect((d) => d - b.volume * share('ball', d / s) / b.area - under, 0, s);
  }

  function createBody({ shape, size, rho, liquidRho, g, area, fill, startGap = 0.05 }) {
    const volume = shape === 'ball' ? Math.PI * size * size * size / 6 : size * size * size;
    return {
      shape, size, rho, liquidRho, g, area, fill,
      volume,
      mass: rho * volume,
      y: fill + startGap,   // height of the bottom above the tank floor
      v: 0,                 // upward speed
      t: 0,
      phase: 'ready',
    };
  }

  function release(b) {
    if (b.phase === 'ready') b.phase = 'moving';
  }

  // Where a floater comes to rest. Gravity does not appear: it cancels.
  function restState(b) {
    const s = b.size;
    const f = b.rho / b.liquidRho;
    const x = b.shape === 'ball' ? ballDepth(f) : f;
    const y = b.fill + b.volume * f / b.area - x * s;
    // Area of the body at the waterline: it sets how fast the body bobs.
    const waterplane = b.shape === 'ball' ? Math.PI * s * s * x * (1 - x) : s * s;
    return { f, y, waterplane };
  }

  // Forces, then semi-implicit Euler. rest is null for a sinker.
  function subStep(b, h, rest) {
    const { size: s, liquidRho: rl, g, volume, mass } = b;
    const vSub = volume * share(b.shape, depthAt(b, b.y) / s);
    const wet = vSub / volume;
    const M = mass + ADDED * rl * vSub;
    const front = b.shape === 'ball' ? Math.PI * s * s / 4 : s * s;

    let force = rl * g * vSub - mass * g;
    force -= 0.5 * CD * rl * front * wet * b.v * Math.abs(b.v);

    // Extra water friction that calms the bobbing. Its strength follows the
    // bobbing frequency (which grows with g), so every planet sees as many bobs.
    // Sinkers don't bob, and it would make them crawl on small planets.
    let omega = 0;
    if (rest) {
      const stiffness = rl * g * rest.waterplane / (1 - rest.waterplane / b.area);
      const restMass = mass + ADDED * rl * volume * rest.f;
      omega = Math.sqrt(stiffness / restMass);
      force -= 2 * DAMPING * omega * restMass * Math.min(1, wet / rest.f) * b.v;
    }

    b.v += force / M * h;
    // Exactly as dense as the liquid: it still counts as sinking, so let it creep down.
    if (b.rho === rl && wet === 1) b.v = Math.min(b.v, -0.05);
    b.y += b.v * h;
    b.t += h;

    if (b.y <= 0) {
      b.y = 0;
      b.v = 0;
      if (!rest) b.phase = 'sunk';
    }
    if (rest && Math.abs(b.y - rest.y) < 0.001 * s && Math.abs(b.v) < 0.001 * s * omega) {
      b.y = Math.max(0, rest.y);
      b.v = 0;
      b.phase = 'floating';
    }
  }

  function step(b, dt) {
    if (b.phase !== 'moving' || !(dt > 0)) return;
    const n = Math.ceil(dt / STEP);
    const rest = b.rho < b.liquidRho ? restState(b) : null;
    for (let i = 0; i < n && b.phase === 'moving'; i++) subStep(b, dt / n, rest);
  }

  // Weight and upthrust both change with g, so a resting body stays where it is.
  function setGravity(b, g) {
    b.g = g;
  }

  function look(b) {
    const depth = depthAt(b, b.y);
    const fraction = share(b.shape, depth / b.size);
    const subVolume = b.volume * fraction;
    return {
      level: b.fill + subVolume / b.area,
      depth,
      subVolume,
      fraction,
      weight: b.mass * b.g,
      upthrust: b.liquidRho * b.g * subVolume,
      displacedMass: b.liquidRho * subVolume,
    };
  }

  // ---------- Boats ----------

  // An open box made from the steel lump: length L, beam L/2, wall height H,
  // walls and floor all t thick. If t would be under MIN_WALL, the walls are lower.
  function boatShape(L, H) {
    const B = L / 2;
    const V = STEEL_LUMP / STEEL_RHO;
    const steel = (t) => L * B * H - (L - 2 * t) * (B - 2 * t) * (H - t);
    let t, limited = false;
    if (steel(MIN_WALL) > V) {
      const inside = (L - 2 * MIN_WALL) * (B - 2 * MIN_WALL);
      H = (V - inside * MIN_WALL) / (L * B - inside);
      t = MIN_WALL;
      limited = true;
    } else {
      t = bisect((x) => steel(x) - V, MIN_WALL, Math.min(B / 2, H));
    }
    const outer = L * B * H;
    return { L, B, H, t, outer, capacity: (liquidRho) => liquidRho * outer, limited };
  }

  // A boat at rest, cargo lowered gently (steel cargo). Gravity plays no part.
  function boatState({ L, H, cargo, liquidRho, area, fill }) {
    const shape = boatShape(L, H);
    const mass = STEEL_LUMP + cargo;
    const floats = mass <= shape.capacity(liquidRho);
    const draught = floats ? mass / (liquidRho * shape.L * shape.B) : shape.H;
    // Sunk, it only pushes aside the room its own material takes up.
    const sunkLevel = fill + (STEEL_LUMP + cargo) / STEEL_RHO / area;
    return {
      shape,
      mass,
      floats,
      draught,
      freeboard: shape.H - draught,
      level: floats ? fill + mass / liquidRho / area : sunkLevel,
      sunkLevel,
    };
  }

  return {
    MATERIALS, LIQUIDS, TANK, G, STEEL_LUMP, MIN_WALL,
    meanDensity, createBody, release, step, setGravity, look,
    expectedFraction, ballDepth, boatShape, boatState,
  };
})();
