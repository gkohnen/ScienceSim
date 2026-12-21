// The Pyraminx (a tetrahedron puzzle): geometry, turns, the hidden rules and a solver.
// Pure logic, no drawing. Exposes the global `Pyra`.
//
// Held with one face to the front (green), yellow at the bottom. Its four corners are
// U (top), L and R (front left and right) and B (back). Big turns U L R B turn a corner
// with its two layers; small turns u l r b turn only the tip. Clockwise = as seen looking
// at that corner from outside.
//
// The puzzle is 36 stickers ("spots"); a state is an array of 36 colours. Colours use the
// cube page's palette numbers: 0 yellow, 2 green, 3 blue, 5 red.
(function () {
  'use strict';

  const r2 = Math.SQRT2, r3 = Math.sqrt(3);
  const VERT = {
    U: [0, 1, 0],
    L: [-Math.sqrt(2 / 3), -1 / 3, r2 / 3],
    R: [Math.sqrt(2 / 3), -1 / 3, r2 / 3],
    B: [0, -1 / 3, -2 * r2 / 3],
  };
  const CORNERS = ['U', 'L', 'R', 'B'];
  // Faces, named for where they are, each opposite one corner.
  const FACES = {
    F: { opp: 'B', color: 2, name: 'front' },
    L: { opp: 'R', color: 5, name: 'left' },
    R: { opp: 'L', color: 3, name: 'right' },
    D: { opp: 'U', color: 0, name: 'bottom' },
  };
  const FACE_IDS = ['F', 'L', 'R', 'D'];
  const COLORS = [2, 5, 3, 0];

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;

  // Rotate v about unit axis k by angle a (right-hand rule).
  function rotate(v, k, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
  }

  // ---------- The 36 stickers ----------

  const spots = [];
  for (const f of FACE_IDS) {
    let [A, B, C] = CORNERS.filter((x) => x !== FACES[f].opp).map((x) => VERT[x]);
    const n0 = cross(sub(B, A), sub(C, A));
    if (dot(n0, add(add(A, B), C)) < 0) [B, C] = [C, B];        // outward, counterclockwise
    const n = (() => { const m = cross(sub(B, A), sub(C, A)); const l = Math.hypot(...m); return mul(m, 1 / l); })();
    const P = (i, j) => add(A, add(mul(sub(B, A), i / 3), mul(sub(C, A), j / 3)));
    const tris = [];
    for (let i = 0; i <= 2; i++) for (let j = 0; i + j <= 2; j++) tris.push([P(i, j), P(i + 1, j), P(i, j + 1)]);
    for (let i = 0; i <= 1; i++) for (let j = 0; i + j <= 1; j++) tris.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
    for (const tri of tris) {
      const c = mul(add(add(tri[0], tri[1]), tri[2]), 1 / 3);
      const layers = CORNERS.filter((x) => dot(c, VERT[x]) > 1 / 9);
      const tip = CORNERS.find((x) => dot(c, VERT[x]) > 5 / 9);
      const kind = tip ? 'tip' : layers.length === 1 ? 'axial' : 'edge';
      spots.push({ face: f, tri, c, n, home: FACES[f].color, kind, piece: tip ? 't' + tip : kind === 'axial' ? 'a' + layers[0] : 'e' + layers.sort().join('') });
    }
  }
  const NS = spots.length;
  const spotAt = (p) => spots.findIndex((s) => near(s.c, p));

  // ---------- Turns ----------

  function parseMove(m) {
    const up = m[0].toUpperCase();
    if (!VERT[up]) return null;
    const rest = m.slice(1);
    const k = rest === '' ? 1 : rest === "'" ? -1 : 0;
    return k ? { face: m[0], up, tip: m[0] !== up, k } : null;
  }
  function parseSeq(str) {
    const s = String(str).replace(/[’′`´‘]/g, "'");
    const re = /[ULRBulrb]'?/g;
    const out = s.match(re) || [];
    if (s.replace(re, '').replace(/[\s,]/g, '')) return null;
    return out;
  }
  // Axis, angle and which stickers turn (for drawing the turn).
  function moveInfo(m) {
    const mv = parseMove(m), axis = VERT[mv.up];
    const lim = mv.tip ? 5 / 9 : 1 / 9;
    return { axis, angle: -mv.k * 2 * Math.PI / 3, moving: (i) => dot(spots[i].c, axis) > lim };
  }
  const PERM = {};
  function perm(m) {
    if (PERM[m]) return PERM[m];
    const { axis, angle, moving } = moveInfo(m);
    const P = spots.map((s, i) => (moving(i) ? spotAt(rotate(s.c, axis, angle)) : i));
    return (PERM[m] = P);
  }
  function apply(st, moves) {
    for (const m of moves) {
      const P = perm(m), old = st.slice();
      for (let i = 0; i < NS; i++) st[P[i]] = old[i];
    }
    return st;
  }
  const solved = () => spots.map((s) => s.home);
  const clone = (st) => st.slice();
  const invertMove = (m) => (m.endsWith("'") ? m[0] : m + "'");
  function simplify(moves) {
    const out = [];
    for (const m of moves) {
      const { face, k } = parseMove(m), last = out[out.length - 1];
      if (last && last.face === face) { last.q = (last.q + k + 3) % 3; if (!last.q) out.pop(); }
      else out.push({ face, q: (k + 3) % 3 });
    }
    return out.map(({ face, q }) => face + (q === 1 ? '' : "'"));
  }
  function scramble(n = 11) {
    const out = [];
    let last = null;
    while (out.length < n) {
      const f = CORNERS[Math.floor(Math.random() * 4)];
      if (f === last) continue;
      out.push(f + (Math.random() < 0.5 ? '' : "'"));
      last = f;
    }
    for (const t of 'ulrb') { const r = Math.floor(Math.random() * 3); if (r) out.push(t + (r === 1 ? '' : "'")); }
    return out;
  }

  // ---------- Pieces ----------

  // Each corner piece (tip or the axial piece under it): its 3 spots, going round clockwise.
  function ring(kind, X) {
    const P = perm(kind === 'tip' ? X.toLowerCase() : X);
    const a0 = spots.findIndex((s) => s.piece === (kind === 'tip' ? 't' : 'a') + X);
    return [a0, P[a0], P[P[a0]]];
  }
  const RINGS = {};
  for (const X of CORNERS) { RINGS['t' + X] = ring('tip', X); RINGS['a' + X] = ring('axial', X); }
  // Edge slots: their two spots, in an order chosen so that every turn flips an even number of
  // edges (so "flips come in pairs" is a rule we can check).
  const EDGE_IDS = [...new Set(spots.filter((s) => s.kind === 'edge').map((s) => s.piece))];
  let EDGES = EDGE_IDS.map((id) => spots.map((s, i) => [s, i]).filter(([s]) => s.piece === id).map(([, i]) => i));
  {
    const bigMoves = CORNERS.flatMap((x) => [x, x + "'"]);
    for (let mask = 0; mask < 64; mask++) {
      const E = EDGES.map((e, i) => (mask >> i & 1 ? [e[1], e[0]] : e));
      const ok = bigMoves.every((m) => {
        const P = perm(m);
        let flips = 0;
        for (const [a] of E) { const j = E.findIndex((e) => e.includes(P[a])); if (E[j][1] === P[a]) flips++; }
        return flips % 2 === 0;
      });
      if (ok) { EDGES = E; break; }
    }
  }
  const twistOf = (st, ringIds, homeC) => ringIds.findIndex((i) => st[i] === homeC);

  function isSolved(st) {
    for (const f of FACE_IDS) {
      const c = spots.map((s, i) => (s.face === f ? st[i] : -1)).filter((x) => x >= 0);
      if (c.some((x) => x !== c[0])) return false;
    }
    return true;
  }

  // ---------- Checking ----------

  const GREY = 6;
  const sameCycle = (a, b) => [0, 1, 2].some((k) => a.every((x, i) => x === b[(i + k) % 3]));

  function check(st) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const c of st) counts[c]++;
    if (counts[GREY]) return [{ code: 'grey', n: counts[GREY] }];
    const problems = [];
    for (const c of COLORS) if (counts[c] !== 9) problems.push({ code: 'count', color: c, n: counts[c], per: 9 });
    if (problems.length) return problems;
    // Tips and corner pieces sit in fixed places: each must have its own three colours,
    // in the right order round the corner.
    for (const id in RINGS) {
      const r = RINGS[id], have = r.map((i) => st[i]), home = r.map((i) => spots[i].home);
      if (have.slice().sort().join() !== home.slice().sort().join()) problems.push({ code: 'badPiece', colors: have });
      else if (!sameCycle(have, home)) problems.push({ code: 'mirror', colors: have });
    }
    const homeSets = EDGES.map((e) => e.map((i) => spots[i].home).sort().join());
    const seen = new Set();
    for (const e of EDGES) {
      const colors = e.map((i) => st[i]), k = colors.slice().sort().join();
      if (!homeSets.includes(k)) problems.push({ code: 'badPiece', colors });
      else if (seen.has(k)) problems.push({ code: 'duplicate', colors });
      seen.add(k);
    }
    if (problems.length) return problems;
    const inv = invariants(st);
    if (inv.flip) problems.push({ code: 'flip' });
    if (inv.edgeParity) problems.push({ code: 'parity' });
    return problems;
  }

  // Edge flips (0 or 1, in pairs on a real puzzle) and edge swaps (even on a real puzzle).
  function invariants(st) {
    const homeOf = EDGES.map((e) => e.map((i) => spots[i].home));
    let flip = 0;
    const perm = EDGES.map((e) => {
      const c = e.map((i) => st[i]);
      const j = homeOf.findIndex((h) => h.slice().sort().join() === c.slice().sort().join());
      if (j >= 0 && homeOf[j][0] !== c[0]) flip++;
      return j;
    });
    let parity = 0;
    const seenP = [];
    for (let i = 0; i < 6; i++) {
      let len = 0;
      for (let j = i; j >= 0 && !seenP[j]; j = perm[j]) { seenP[j] = true; len++; }
      if (len) parity += len - 1;
    }
    return { flip: flip % 2, edgeParity: parity % 2 };
  }

  // ---------- "Taking it apart" ----------

  function flipEdge(st) { const [a, b] = EDGES[0]; [st[a], st[b]] = [st[b], st[a]]; }
  function swapEdges(st) {
    const [a, b] = EDGES[0], [c, d] = EDGES[1];
    [st[a], st[c]] = [st[c], st[a]]; [st[b], st[d]] = [st[d], st[b]];
  }

  // ---------- Holding it the right way ----------
  // Turning the whole puzzle in your hands: the 12 ways. normalize() picks the one where
  // each corner piece sits at the corner its colours belong to (yellow at the bottom, …).
  const WHOLE = (() => {
    const gens = [
      spots.map((s) => spotAt(rotate(s.c, VERT.U, 2 * Math.PI / 3))),
      spots.map((s) => spotAt(rotate(s.c, VERT.L, 2 * Math.PI / 3))),
    ];
    const id = spots.map((_, i) => i), out = [id], keys = new Set([id.join()]);
    for (let k = 0; k < out.length; k++) for (const g of gens) {
      const P = out[k].map((x) => g[x]);
      if (!keys.has(P.join())) { keys.add(P.join()); out.push(P); }
    }
    return out;
  })();
  function placed(st) {
    return CORNERS.every((X) => {
      const r = RINGS['a' + X];
      return r.map((i) => st[i]).sort().join() === r.map((i) => spots[i].home).sort().join();
    });
  }
  function normalize(st) {
    for (const P of WHOLE) {
      const s2 = new Array(NS);
      for (let i = 0; i < NS; i++) s2[P[i]] = st[i];
      if (placed(s2)) return s2;
    }
    return st.slice();
  }

  function order(moves, limit = 5000) {
    const st = solved();
    for (let n = 1; n <= limit; n++) { apply(st, moves); if (isSolved(st)) return n; }
    return null;
  }

  // ---------- Solver ----------
  // 1. Turn each tip to match its corner piece. 2. Turn each corner piece to match the faces.
  // 3. The edges: the shortest way, found by searching every position once (933 120 of them).

  const BIG = CORNERS.flatMap((x) => [x, x + "'"]);
  let TABLE = null;
  function edgeCode(st) {
    const homeOf = EDGES.map((e) => e.map((i) => spots[i].home));
    let p = 0, o = 0;
    const used = [];
    EDGES.forEach((e, slot) => {
      const c = e.map((i) => st[i]);
      const j = homeOf.findIndex((h) => h.slice().sort().join() === c.slice().sort().join());
      let smaller = 0;
      for (let k = 0; k < j; k++) if (!used[k]) smaller++;
      used[j] = true;
      p = p * (6 - slot) + smaller;
      if (homeOf[j][0] !== c[0]) o |= 1 << slot;
    });
    return p * 64 + o;
  }
  const axialCode = (st) => CORNERS.reduce((a, X) => a * 3 + twistOf(st, RINGS['a' + X], spots[RINGS['a' + X][0]].home), 0);
  const code = (st) => edgeCode(st) * 81 + axialCode(st);
  function decodeState(c) {
    // only edges and axial pieces; tips stay solved
    const st = solved(), homeOf = EDGES.map((e) => e.map((i) => spots[i].home));
    let a = c % 81, e = Math.floor(c / 81);
    const o = e % 64; let p = Math.floor(e / 64);
    const digits = [];
    for (let slot = 5; slot >= 0; slot--) { digits[slot] = p % (6 - slot); p = Math.floor(p / (6 - slot)); }
    const free = [0, 1, 2, 3, 4, 5];
    EDGES.forEach((ed, slot) => {
      const j = free.splice(digits[slot], 1)[0];
      const cols = (o >> slot & 1) ? homeOf[j].slice().reverse() : homeOf[j];
      ed.forEach((i, k) => { st[i] = cols[k]; });
    });
    for (let k = 3; k >= 0; k--) {
      const X = CORNERS[k], t = a % 3; a = Math.floor(a / 3);
      const r = RINGS['a' + X], home = r.map((i) => spots[i].home);
      r.forEach((i, q) => { st[r[(q + t) % 3]] = home[q]; });
    }
    return st;
  }
  // Distance to solved for every edge + corner-piece position (tips ignored).
  function table() {
    if (TABLE) return TABLE;
    const SIZE = 720 * 64 * 81;
    const dist = new Uint8Array(SIZE).fill(255);
    // Move tables for the two parts, so each step of the search is just two lookups.
    const eMove = new Int32Array(720 * 64 * 8).fill(-1), aMove = new Int32Array(81 * 8);
    for (let a = 0; a < 81; a++) BIG.forEach((m, k) => { aMove[a * 8 + k] = axialCode(apply(decodeState(a), [m])); });
    const start = code(solved());
    dist[start] = 0;
    let frontier = [start];
    for (let d = 0; frontier.length; d++) {
      const next = [];
      for (const c of frontier) {
        const e = Math.floor(c / 81), a = c % 81;
        for (let k = 0; k < 8; k++) {
          let e2 = eMove[e * 8 + k];
          if (e2 < 0) {
            const s = apply(decodeState(e * 81), [BIG[k]]);
            e2 = eMove[e * 8 + k] = edgeCode(s);
          }
          const c2 = e2 * 81 + aMove[a * 8 + k];
          if (dist[c2] === 255) { dist[c2] = d + 1; next.push(c2); }
        }
      }
      frontier = next;
    }
    return (TABLE = { dist, eMove, aMove });
  }

  function solve(start) {
    const problems = check(start);
    if (problems.length) return { problems };
    if (!placed(start)) return { problems: [{ code: 'anchor' }] };
    const st = start.slice();
    const steps = [];
    const run = (stage, moves) => { if (moves.length) { apply(st, moves); steps.push({ stage, front: 'F', moves, abs: moves }); } };
    // 1. Tips: each turned to match the corner piece under it.
    const tw = (id) => twistOf(st, RINGS[id], spots[RINGS[id][0]].home);
    for (const X of CORNERS) {
      const d = (tw('a' + X) - tw('t' + X) + 3) % 3;
      if (d) run(1, [X.toLowerCase() + (d === 1 ? '' : "'")]);
    }
    // 2. Corner pieces
    for (const X of CORNERS) {
      const r = RINGS['a' + X], t = twistOf(st, r, spots[r[0]].home);
      if (t) run(2, [X + (t === 1 ? "'" : '')]);
    }
    // 3. Edges, the shortest way
    const { dist } = table();
    const moves = [];
    let c = code(st);
    for (let guard = 0; dist[c] > 0 && guard < 20; guard++) {
      const m = BIG.find((mv) => { const s = apply(st.slice(), [mv]); return dist[code(s)] === dist[c] - 1; });
      apply(st, [m]); moves.push(m); c = code(st);
    }
    if (moves.length) steps.push({ stage: 3, front: 'F', moves, abs: moves });
    if (!isSolved(st)) throw new Error('Pyraminx solver failed');
    return { steps };
  }

  window.Pyra = {
    VERT, CORNERS, FACES, FACE_IDS, COLORS, spots, NS, rotate, parseMove, parseSeq, moveInfo, perm, apply, solved,
    clone, invertMove, simplify, scramble, isSolved, check, invariants, flipEdge, swapEdges, normalize, placed,
    order, solve, table, RINGS, EDGES,
  };
})();
