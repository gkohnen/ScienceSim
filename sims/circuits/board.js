// The building grid, with no drawing: 5 x 4 points, with pieces lying in the gaps
// between neighbouring points. It turns a board into a circuit for Solver and
// hands back currents, powers and how brightly each bulb shines.
// A board is a plain object { gapKey: piece }. Point number = y * 5 + x.
const Board = (() => {
  'use strict';

  const NX = 5, NY = 4;
  const EMF = 1.5;          // one battery, V
  const R_IN = 0.2;         // resistance inside a battery, ohms
  const R_BULB = 10;        // ohms
  const R_WIRE = 0.001;     // also a closed switch and a meter
  const R_FUSE = 0.1;
  const FUSE_MAX = 1;       // A
  const CAPACITY = 2.5;     // Ah, about one AA cell
  const ONE = (EMF / (R_BULB + R_IN)) ** 2 * R_BULB; // power of one bulb alone, W
  const SHORT = 2;          // A through a battery: that is a short circuit
  const TINY = 1e-9;        // smaller currents are rounding noise, A

  const key = (x, y, d) => x + ',' + y + ',' + d;
  function parse(k) {
    const [x, y, d] = k.split(',');
    return { x: Number(x), y: Number(y), d };
  }
  // Point numbers [a, b]: a is the left or top end.
  function ends(k) {
    const { x, y, d } = parse(k);
    const a = y * NX + x;
    return [a, d === 'h' ? a + 1 : a + NX];
  }
  const point = (node) => ({ x: node % NX, y: Math.floor(node / NX) });

  const GAPS = [];
  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < NX; x++) {
      if (x < NX - 1) GAPS.push(key(x, y, 'h'));
      if (y < NY - 1) GAPS.push(key(x, y, 'v'));
    }
  }

  const clone = (board) => JSON.parse(JSON.stringify(board));

  function place(board, k, piece) {
    const next = clone(board);
    if (GAPS.includes(k)) next[k] = Object.assign({}, piece);
    return next;
  }
  function remove(board, k) {
    const next = clone(board);
    delete next[k];
    return next;
  }
  // Turns a battery round. Other pieces look the same either way.
  function turned(board, k) {
    const next = clone(board);
    if (next[k] && next[k].t === 'battery') next[k].f = next[k].f ? 0 : 1;
    return next;
  }

  // Resistance and push of one piece. R = Infinity means no current can pass.
  function element(piece, opts) {
    switch (piece.t) {
      case 'wire':
      case 'meter': return { R: R_WIRE };
      case 'switch': return { R: piece.on ? R_WIRE : Infinity };
      case 'fuse': return { R: piece.melted ? Infinity : R_FUSE };
      case 'bulb': return { R: R_BULB };
      // f = 0: plus end at point b, so the push goes from a to b.
      case 'battery': return { R: R_IN, E: opts.dead ? 0 : (piece.f ? -EMF : EMF) };
      case 'object': return { R: opts.resist ? opts.resist(piece.obj) : Infinity };
      default: return { R: Infinity };
    }
  }

  function solve(board, opts = {}) {
    const n = NX * NY + (opts.nodes || 0);
    const edges = [];
    for (const k of GAPS) {
      if (!board[k]) continue;
      const [a, b] = ends(k);
      const { R, E = 0 } = element(board[k], opts);
      edges.push({ id: k, a, b, R, E });
    }
    for (const e of opts.edges || []) edges.push({ id: e.id, a: e.a, b: e.b, R: e.R, E: 0 });

    const sol = Solver.solve(n, edges);
    const I = {}, P = {}, live = {};
    edges.forEach((e, i) => {
      const current = Math.abs(sol.I[i]) < TINY ? 0 : sol.I[i];
      I[e.id] = current;
      P[e.id] = current ? current * current * e.R : 0;
      if (!current) return;
      // Lowest and highest voltage among the points that carry current, per part.
      const p = sol.part[e.a];
      const range = live[p] || (live[p] = { lo: Infinity, hi: -Infinity });
      range.lo = Math.min(range.lo, sol.V[e.a], sol.V[e.b]);
      range.hi = Math.max(range.hi, sol.V[e.a], sol.V[e.b]);
    });

    const bulbs = [], overFuses = [];
    let battery = 0;
    for (const k of GAPS) {
      const piece = board[k];
      if (!piece) continue;
      if (piece.t === 'bulb') bulbs.push({ key: k, power: P[k], share: P[k] / ONE });
      if (piece.t === 'battery') battery = Math.max(battery, Math.abs(I[k]));
      if (piece.t === 'fuse' && Math.abs(I[k]) > FUSE_MAX) overFuses.push(k);
    }

    // How full of energy a moving dot is at this point, 0 to 1.
    function level(node) {
      const range = live[sol.part[node]];
      if (!range) return 0;
      const full = (sol.V[node] - range.lo) / Math.max(range.hi - range.lo, EMF);
      return Math.min(1, Math.max(0, full));
    }

    return {
      V: sol.V, I, P, bulbs, battery,
      hours: battery > 0 ? CAPACITY / battery : Infinity,
      shorted: battery > SHORT,
      overFuses, level,
    };
  }

  return {
    NX, NY, EMF, R_IN, R_BULB, R_WIRE, R_FUSE, FUSE_MAX, CAPACITY, ONE,
    GAPS, key, parse, ends, point, clone, place, remove, turned, solve,
  };
})();
