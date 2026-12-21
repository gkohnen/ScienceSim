// Rubik's cube model: pieces, face turns, the hidden rules, and a beginner's
// layer-by-layer solver. Pure logic, no drawing. Exposes the global `Cube`.
//
// Axes: x → right (R), y → up (U), z → front (F). Piece centres sit at −1, 0 or 1.
// Each piece ("cubie") has a position p and stickers s: { n: outward normal, c: colour }.
(function () {
  'use strict';

  const COLOR_NAMES = ['yellow', 'white', 'green', 'blue', 'orange', 'red', 'grey'];
  const GREY = 6;
  const FACE_N = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
  const HOME_COLOR = { U: 0, D: 1, F: 2, B: 3, R: 4, L: 5 };   // yellow top, white bottom, green front
  const AXIS = { U: [1, 1], D: [1, -1], R: [0, 1], L: [0, -1], F: [2, 1], B: [2, -1] };
  const SIDES = ['F', 'R', 'B', 'L'];
  const RIGHT_OF = { F: 'R', R: 'B', B: 'L', L: 'F' };

  // How to read face letters when a different side is held in front (yellow stays on top).
  const VIEW = {
    F: { U: 'U', D: 'D', F: 'F', R: 'R', B: 'B', L: 'L' },
    R: { U: 'U', D: 'D', F: 'R', R: 'B', B: 'L', L: 'F' },
    B: { U: 'U', D: 'D', F: 'B', R: 'L', B: 'F', L: 'R' },
    L: { U: 'U', D: 'D', F: 'L', R: 'F', B: 'R', L: 'B' },
  };

  const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const add = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const key = (v) => v.join(',');
  const faceOfNormal = (n) => Object.keys(FACE_N).find((f) => eq(FACE_N[f], n));

  // ---------- Building and turning ----------

  function solved() {
    const cubies = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const p = [x, y, z];
      const s = [];
      for (const f in FACE_N) {
        const n = FACE_N[f];
        const ax = n.findIndex((v) => v !== 0);
        if (p[ax] === n[ax]) s.push({ n: n.slice(), c: HOME_COLOR[f] });
      }
      cubies.push({ id: cubies.length, p, s });
    }
    return cubies;
  }

  const clone = (st) => st.map((c) => ({ id: c.id, p: c.p.slice(), s: c.s.map((t) => ({ n: t.n.slice(), c: t.c })) }));

  // Quarter turns q (counterclockwise, right-hand rule) about axis 0 = x, 1 = y, 2 = z.
  function rot(v, axis, q) {
    q = ((q % 4) + 4) % 4;
    let [x, y, z] = v;
    for (let i = 0; i < q; i++) {
      if (axis === 0) [y, z] = [-z, y];
      else if (axis === 1) [z, x] = [-x, z];
      else [x, y] = [-y, x];
    }
    return [x, y, z];
  }

  // "R" → { face: 'R', k: 1 }, "R'" → k = −1, "R2" → k = 2.
  function parseMove(m) {
    const face = m[0];
    if (!AXIS[face]) return null;
    const rest = m.slice(1);
    const k = rest === '' ? 1 : rest === "'" ? -1 : (rest === '2' || rest === "2'" || rest === "'2") ? 2 : 0;
    return k ? { face, k } : null;
  }

  // Reads text like "R U R' U'" (spaces optional). Returns an array of moves, or null if invalid.
  function parseSeq(str) {
    const s = String(str).replace(/[’′`´‘]/g, "'").toUpperCase();
    const out = s.match(/[UDLRFB](?:2'|'2|2|')?/g) || [];
    const leftover = s.replace(/[UDLRFB](?:2'|'2|2|')?/g, '').replace(/[\s,]/g, '');
    if (leftover) return null;
    return out.map((m) => (m === "'2" || m.endsWith("2'")) ? m[0] + '2' : m);
  }

  // Turn one face, clockwise as seen when looking straight at that face (k = 1, 2 or −1).
  function turn(st, face, k) {
    const [ax, layer] = AXIS[face];
    const q = -layer * k;
    for (const c of st) {
      if (c.p[ax] !== layer) continue;
      c.p = rot(c.p, ax, q);
      for (const t of c.s) t.n = rot(t.n, ax, q);
    }
  }

  function apply(st, moves) {
    for (const m of moves) { const mv = parseMove(m); turn(st, mv.face, mv.k); }
    return st;
  }

  function moveAxis(m) { const mv = parseMove(m); const [axis, layer] = AXIS[mv.face]; return { axis, layer, quarter: -layer * mv.k }; }

  const invertMove = (m) => { const { face, k } = parseMove(m); return k === 2 ? face + '2' : k === 1 ? face + "'" : face; };
  const toAbs = (front, m) => VIEW[front][m[0]] + m.slice(1);

  // Merge neighbouring turns of the same face: U U → U2, R R' → nothing.
  function simplify(moves) {
    const out = [];
    for (const m of moves) {
      const { face, k } = parseMove(m);
      const last = out[out.length - 1];
      if (last && last.face === face) {
        last.q = (last.q + k + 8) % 4;
        if (last.q === 0) out.pop();
      } else out.push({ face, q: (k + 4) % 4 });
    }
    return out.map(({ face, q }) => face + (q === 1 ? '' : q === 2 ? '2' : "'"));
  }

  // A 2×2 scramble only turns U, R and F, so the bottom-back-left corner stays put.
  function scramble(n = 25, size = 3) {
    const faces = size === 2 ? 'URF' : 'UDLRFB';
    const axisOf = { U: 1, D: 1, L: 0, R: 0, F: 2, B: 2 };
    const out = [];
    let last = null, prev = null;
    while (out.length < n) {
      const f = faces[Math.floor(Math.random() * faces.length)];
      if (f === last) continue;
      if (last && prev && axisOf[f] === axisOf[last] && axisOf[f] === axisOf[prev]) continue;
      out.push(f + ['', "'", '2'][Math.floor(Math.random() * 3)]);
      prev = last; last = f;
    }
    return out;
  }

  // ---------- Looking at the cube ----------

  const at = (st, p) => st.find((c) => eq(c.p, p));
  const stickerAt = (c, n) => c.s.find((t) => eq(t.n, n));
  const centerColor = (st, f) => stickerAt(at(st, FACE_N[f]), FACE_N[f]).c;

  function colorFaces(st) {             // colour → face letter, read from the centres
    const m = {};
    for (const f in FACE_N) m[centerColor(st, f)] = f;
    return m;
  }

  // Solved = every face one colour. A 2×2 has only corners (and may be solved while held
  // another way round); a 3×3 is checked against its centres.
  function isSolved(st, size = 3) {
    if (size === 2) {
      const face = {};
      for (const c of st) if (c.s.length === 3) for (const t of c.s) {
        const k = key(t.n);
        if (face[k] == null) face[k] = t.c; else if (face[k] !== t.c) return false;
      }
      return true;
    }
    const cc = {};
    for (const f in FACE_N) cc[key(FACE_N[f])] = centerColor(st, f);
    return st.every((c) => c.s.every((t) => t.c === cc[key(t.n)]));
  }

  // Corners in their home spots, matching the (hidden, for a 2×2) centres.
  function cornersHome(st) {
    return st.every((c) => c.s.length !== 3 || c.s.every((t) => t.c === stickerAt(at(st, t.n), t.n).c));
  }

  // A text fingerprint of every sticker, for "is this the same position?".
  function serialize(st) {
    const parts = [];
    for (const c of st) for (const t of c.s) parts.push(key(c.p) + '|' + key(t.n) + '=' + t.c);
    return parts.sort().join(';');
  }

  // Where a piece belongs (from its colours), or null if no real piece has these colours.
  function homeOf(c, cf) {
    let h = [0, 0, 0];
    const axes = new Set();
    for (const t of c.s) {
      const f = cf[t.c];
      if (!f) return null;
      const n = FACE_N[f];
      const ax = n.findIndex((v) => v !== 0);
      if (axes.has(ax)) return null;     // two colours from the same or opposite faces
      axes.add(ax);
      h = add(h, n);
    }
    return h;
  }

  // The next face around a corner, turning +120° about the corner's diagonal.
  function nextAround(p, n) {
    const a = [p[0], 0, 0], b = [0, p[1], 0], c = [0, 0, p[2]];
    const order = p[0] * p[1] * p[2] > 0 ? [a, b, c] : [a, c, b];
    const i = order.findIndex((v) => eq(v, n));
    return order[(i + 1) % 3];
  }

  const isUD = (cf, color) => cf[color] === 'U' || cf[color] === 'D';
  const isFB = (cf, color) => cf[color] === 'F' || cf[color] === 'B';

  function cornerChiralOK(st, c, h, cf) {
    const start = c.s.find((t) => isUD(cf, t.c)).n;
    const piece = [], home = [];
    let n = start;
    for (let i = 0; i < 3; i++) { piece.push(stickerAt(c, n).c); n = nextAround(c.p, n); }
    n = [0, h[1], 0];
    for (let i = 0; i < 3; i++) { home.push(centerColor(st, faceOfNormal(n))); n = nextAround(h, n); }
    return piece.every((x, i) => x === home[i]);
  }

  function permParity(pieces, cf) {
    const idx = new Map(pieces.map((c, i) => [key(c.p), i]));
    const perm = pieces.map((c) => idx.get(key(homeOf(c, cf))));
    const seen = [];
    let parity = 0;
    for (let i = 0; i < perm.length; i++) {
      let len = 0;
      for (let j = i; !seen[j]; j = perm[j]) { seen[j] = true; len++; }
      if (len) parity += len - 1;
    }
    return parity % 2;
  }

  // The three hidden rules. On any real cube: twist = 0, flip = 0, cornerParity = edgeParity.
  function invariants(st) {
    const cf = colorFaces(st);
    const corners = st.filter((c) => c.s.length === 3);
    const edges = st.filter((c) => c.s.length === 2);
    let twist = 0, flip = 0;
    for (const c of corners) {
      const target = c.s.find((t) => isUD(cf, t.c)).n;
      let n = [0, c.p[1], 0], k = 0;
      while (!eq(n, target) && k < 3) { n = nextAround(c.p, n); k++; }
      twist += k;
    }
    for (const e of edges) {
      const ref = e.s.find((t) => isUD(cf, t.c)) || e.s.find((t) => isFB(cf, t.c));
      const refN = e.p[1] !== 0 ? [0, e.p[1], 0] : [0, 0, e.p[2]];
      if (!eq(ref.n, refN)) flip++;
    }
    return { twist: twist % 3, flip: flip % 2, cornerParity: permParity(corners, cf), edgeParity: permParity(edges, cf) };
  }

  // Checks a (possibly hand-painted) cube. Returns a list of problems; empty means solvable.
  // A 2×2 is checked on its corners only: it has no edges, so swaps are always allowed.
  function check(st, size = 3) {
    const problems = [];
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const pieces = size === 2 ? st.filter((c) => c.s.length === 3) : st;
    const per = size === 2 ? 4 : 9;
    for (const c of pieces) for (const t of c.s) counts[t.c]++;
    if (counts[GREY]) problems.push({ code: 'grey', n: counts[GREY] });
    else for (let i = 0; i < 6; i++) if (counts[i] !== per) problems.push({ code: 'count', color: i, n: counts[i], per });
    if (problems.length) return problems;
    const cf = colorFaces(st);
    const seen = new Set();
    for (const c of pieces) {
      if (c.s.length < 2) continue;
      const colors = c.s.map((t) => t.c);
      const h = homeOf(c, cf);
      if (!h) { problems.push({ code: 'badPiece', colors }); continue; }
      if (seen.has(key(h))) { problems.push({ code: 'duplicate', colors }); continue; }
      seen.add(key(h));
      if (c.s.length === 3 && !cornerChiralOK(st, c, h, cf)) problems.push({ code: 'mirror', colors });
    }
    if (problems.length) return problems;
    const inv = invariants(st);
    if (inv.twist) problems.push({ code: 'twist' });
    if (size === 2) return problems;
    if (inv.flip) problems.push({ code: 'flip' });
    if (inv.cornerParity !== inv.edgeParity) problems.push({ code: 'parity' });
    return problems;
  }

  // ---------- "Taking it apart": changes no real turn can make ----------

  function twistCorner(st, p = [1, 1, 1]) {
    const c = at(st, p);
    const n0 = [0, p[1], 0], n1 = nextAround(p, n0), n2 = nextAround(p, n1);
    const t0 = stickerAt(c, n0), t1 = stickerAt(c, n1), t2 = stickerAt(c, n2);
    [t0.c, t1.c, t2.c] = [t2.c, t0.c, t1.c];
  }
  function flipEdge(st, p = [0, 1, 1]) {
    const c = at(st, p);
    [c.s[0].c, c.s[1].c] = [c.s[1].c, c.s[0].c];
  }
  function swapEdges(st, p1 = [0, 1, 1], p2 = [1, 1, 0]) {
    const a = at(st, p1), b = at(st, p2);
    const up = (c) => c.s.find((t) => t.n[1] === 1), side = (c) => c.s.find((t) => t.n[1] !== 1);
    [up(a).c, up(b).c] = [up(b).c, up(a).c];
    [side(a).c, side(b).c] = [side(b).c, side(a).c];
  }

  // Swap two top corners (keeping which colour faces up). Impossible on a 3×3, fine on a 2×2.
  function swapCorners(st, p1 = [1, 1, 1], p2 = [-1, 1, 1]) {
    const a = at(st, p1), b = at(st, p2);
    const up = (c) => c.s.find((t) => t.n[1] === 1).c;
    const ring = (c) => { const n0 = [0, c.p[1], 0], n1 = nextAround(c.p, n0); return [stickerAt(c, n0), stickerAt(c, n1), stickerAt(c, nextAround(c.p, n1))]; };
    const ca = ring(a).map((t) => t.c), cb = ring(b).map((t) => t.c);
    ring(a).forEach((t, i) => { t.c = cb[i]; });
    ring(b).forEach((t, i) => { t.c = ca[i]; });
    return up;
  }

  // 2×2: turn the whole cube (corners only) so the white-blue-red corner sits at the
  // bottom back left with white facing down. Returns a new state.
  const ANCHOR = [-1, -1, -1];
  function anchored(st) {
    const c = at(st, ANCHOR);
    return c.s.every((t) => t.c === stickerAt(at(st, t.n), t.n).c);
  }
  function normalize2(st) {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let z = 0; z < 4; z++) {
      const s2 = clone(st);
      for (const c of s2) {
        if (c.s.length !== 3) continue;
        const r = (v) => rot(rot(rot(v, 0, a), 1, b), 2, z);
        c.p = r(c.p);
        for (const t of c.s) t.n = r(t.n);
      }
      if (anchored(s2)) return s2;
    }
    return clone(st);
  }

  // How many times must a sequence be repeated to come back to the start?
  function order(moves, size = 3, limit = 5000) {
    const st = solved();
    for (let n = 1; n <= limit; n++) {
      apply(st, moves);
      if (size === 2 ? cornersHome(st) : isSolved(st)) return n;
    }
    return null;
  }

  // ---------- Beginner's method solver ----------
  // Returns { steps: [{ stage, front, moves }] } where moves are read with `front` held in
  // front and yellow on top, or { problems } if the cube cannot be solved.

  const ALG = {
    crossUp: 'F2',
    crossSide: "U' R' F R",
    liftEdge: "R U R'",
    corner: "R U R' U'",
    edgeRight: "U R U' R' U' F' U F",
    edgeLeft: "U' L' U L U F U' F'",
    yellowCross: "F R U R' U' F'",
    yellowEdges: "R U R' U R U2 R' U",
    yellowCorners: "U R U' L' U R' U' L",
    twist: "R' D' R D",
  };

  // size 2: the same corner steps (2, 6 and 7) on a cube with no edges, held by its
  // white-blue-red corner (call normalize2 first).
  function solve(start, size = 3) {
    const problems = check(start, size);
    if (problems.length) return { problems };
    if (size === 2 && !anchored(start)) return { problems: [{ code: 'anchor' }] };
    const two = size === 2;
    const st = clone(start);
    const cf = colorFaces(st);
    const col = (f) => centerColor(st, f);
    const W = col('D'), Y = col('U');
    const steps = [];
    let stage = 0;

    function record(front, rel) {
      if (!rel.length) return;
      const last = steps[steps.length - 1];
      if (last && last.stage === stage && last.front === front) last.moves.push(...rel);
      else steps.push({ stage, front, moves: rel.slice() });
    }
    function run(front, seq) {
      const rel = seq.split(' ');
      apply(st, rel.map((m) => toAbs(front, m)));
      record(front, rel);
    }
    // Turn the top until test() is true. Returns false if no top turn works.
    function alignU(front, test) {
      let k = 0;
      while (k < 4 && !test()) { turn(st, 'U', 1); k++; }
      if (k === 4) return false;
      if (k) record(front, [['', 'U', 'U2', "U'"][k]]);
      return true;
    }
    const find = (colors) => st.find((c) => c.s.length === colors.length && colors.every((x) => c.s.some((t) => t.c === x)));
    const nOf = (c, color) => c.s.find((t) => t.c === color).n;
    const flat = (p) => [p[0], 0, p[2]];
    const frontAt = (p) => SIDES.find((f) => eq(add(FACE_N[f], FACE_N[RIGHT_OF[f]]), flat(p)));
    const fail = (what) => { throw new Error('Solver got stuck at ' + what); };

    // 1. White cross
    stage = 1;
    for (const C of two ? [] : SIDES) {
      const cc = col(C), cN = FACE_N[C];
      const ok = () => { const e = find([W, cc]); return eq(e.p, add(FACE_N.D, cN)) && eq(nOf(e, W), FACE_N.D); };
      if (ok()) continue;
      let e = find([W, cc]);
      if (e.p[1] === -1) run(faceOfNormal(flat(e.p)), ALG.crossUp);
      else if (e.p[1] === 0) run(frontAt(e.p), ALG.liftEdge);
      alignU(C, () => eq(flat(find([W, cc]).p), cN));
      e = find([W, cc]);
      run(C, eq(nOf(e, W), FACE_N.U) ? ALG.crossUp : ALG.crossSide);
      if (!ok()) fail('cross');
    }

    // 2. White corners
    stage = 2;
    for (const A of SIDES) {
      const B = RIGHT_OF[A], ca = col(A), cb = col(B);
      const target = add(FACE_N.D, FACE_N[A], FACE_N[B]);
      const ok = () => { const c = find([W, ca, cb]); return eq(c.p, target) && eq(nOf(c, W), FACE_N.D) && eq(nOf(c, ca), FACE_N[A]); };
      if (ok()) continue;
      const c = find([W, ca, cb]);
      if (c.p[1] === -1) run(frontAt(c.p), ALG.corner);
      alignU(A, () => eq(find([W, ca, cb]).p, add(FACE_N.U, FACE_N[A], FACE_N[B])));
      for (let n = 0; !ok(); n++) { if (n > 6) fail('corners'); run(A, ALG.corner); }
    }

    if (!two) {
    // 3. Middle layer
    stage = 3;
    const midOk = (A) => {
      const B = RIGHT_OF[A], e = find([col(A), col(B)]);
      return eq(e.p, add(FACE_N[A], FACE_N[B])) && eq(nOf(e, col(A)), FACE_N[A]);
    };
    for (let g = 0; !SIDES.every(midOk); g++) {
      if (g > 12) fail('middle layer');
      let piece = null;
      for (const A of SIDES) {
        if (midOk(A)) continue;
        const e = find([col(A), col(RIGHT_OF[A])]);
        if (e.p[1] === 1) { piece = e; break; }
      }
      if (piece) {
        const side = piece.s.find((t) => t.n[1] === 0).c;
        const up = piece.s.find((t) => t.n[1] === 1).c;
        const X = cf[side];
        alignU(X, () => eq(nOf(piece, side), FACE_N[X]));
        run(X, cf[up] === RIGHT_OF[X] ? ALG.edgeRight : ALG.edgeLeft);
      } else {
        run(SIDES.find((A) => !midOk(A)), ALG.edgeRight);   // pop a wrong piece out to the top
      }
    }

    // 4. Yellow cross on top
    stage = 4;
    const opp = { F: 'B', B: 'F', R: 'L', L: 'R' };
    const leftOf = { F: 'L', R: 'F', B: 'R', L: 'B' };
    const yUp = (f) => stickerAt(at(st, add(FACE_N.U, FACE_N[f])), FACE_N.U).c === Y;
    for (let g = 0; ; g++) {
      const ups = SIDES.filter(yUp);
      if (ups.length === 4) break;
      if (g > 5) fail('yellow cross');
      let front = 'F';
      if (ups.length === 2) {
        if (ups.includes('F') && ups.includes('B')) front = 'R';
        else if (!(ups.includes('L') && ups.includes('R'))) front = SIDES.find((f) => ups.includes(opp[f]) && ups.includes(leftOf[f]));
      }
      run(front, ALG.yellowCross);
    }

    // 5. Yellow edges match the side centres
    stage = 5;
    const matchCount = (s) => SIDES.filter((f) => stickerAt(at(s, add(FACE_N.U, FACE_N[f])), FACE_N[f]).c === centerColor(s, f)).length;
    const bestAfterU = (s) => { let best = 0; const s2 = clone(s); for (let k = 0; k < 4; k++) { best = Math.max(best, matchCount(s2)); turn(s2, 'U', 1); } return best; };
    for (let g = 0; ; g++) {
      const best = bestAfterU(st);
      alignU('F', () => matchCount(st) === best);
      if (best === 4) break;
      if (g > 5) fail('yellow edges');
      let pick = 'F', score = -1;
      for (const f of SIDES) {
        const s2 = clone(st);
        apply(s2, ALG.yellowEdges.split(' ').map((m) => toAbs(f, m)));
        const b = bestAfterU(s2);
        if (b > score) { score = b; pick = f; }
      }
      run(pick, ALG.yellowEdges);
    }

    }

    // 6. Yellow corners in the right places
    stage = 6;
    if (two) {
      // No edges: first turn the top so the corners can be sorted by 3-cycles (even swaps).
      let pick = 0, most = -1;
      for (let k = 0; k < 4; k++) {
        const s2 = clone(st);
        for (let i = 0; i < k; i++) turn(s2, 'U', 1);
        if (invariants(s2).cornerParity) continue;
        const n = SIDES.filter((f) => {
          const c = at(s2, add(FACE_N.U, FACE_N[f], FACE_N[RIGHT_OF[f]]));
          return [Y, col(f), col(RIGHT_OF[f])].every((x) => c.s.some((t) => t.c === x));
        }).length;
        if (n > most) { most = n; pick = k; }
      }
      if (pick) { for (let i = 0; i < pick; i++) turn(st, 'U', 1); record('F', [['', 'U', 'U2', "U'"][pick]]); }
    }
    const placed = (f) => {
      const c = at(st, add(FACE_N.U, FACE_N[f], FACE_N[RIGHT_OF[f]]));
      return [Y, col(f), col(RIGHT_OF[f])].every((x) => c.s.some((t) => t.c === x));
    };
    for (let g = 0; ; g++) {
      const good = SIDES.filter(placed);
      if (good.length === 4) break;
      if (g > 6) fail('yellow corners');
      run(good[0] || 'F', ALG.yellowCorners);
    }

    // 7. Turn the yellow corners
    stage = 7;
    const UFR = [1, 1, 1];
    const yellowUp = (p) => { const t = at(st, p).s.find((x) => x.c === Y); return !!t && t.n[1] === 1; };
    const topCorners = () => st.filter((c) => c.s.length === 3 && c.p[1] === 1);
    for (let g = 0; topCorners().some((c) => !yellowUp(c.p)); g++) {
      if (g > 4) fail('turning corners');
      alignU('F', () => !yellowUp(UFR));
      for (let n = 0; !yellowUp(UFR); n++) { if (n > 6) fail('turning corners'); run('F', ALG.twist); }
    }
    if (!alignU('F', () => (two ? cornersHome(st) : isSolved(st)))) fail('last turn');

    // Tidy up: top-only turns join the next step, and neighbouring turns merge.
    const tidy = [];
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], nxt = steps[i + 1];
      if (s.moves.every((m) => m[0] === 'U') && nxt && nxt.stage === s.stage) { nxt.moves.unshift(...s.moves); continue; }
      s.moves = simplify(s.moves);
      if (s.moves.length) tidy.push(s);
    }
    for (const s of tidy) s.abs = s.moves.map((m) => toAbs(s.front, m));
    return { steps: tidy };
  }

  window.Cube = {
    COLOR_NAMES, GREY, FACE_N, HOME_COLOR, SIDES, VIEW, ALG,
    solved, clone, rot, turn, apply, parseMove, parseSeq, moveAxis, invertMove, toAbs, simplify, scramble,
    at, stickerAt, centerColor, isSolved, serialize, invariants, check,
    twistCorner, flipEdge, swapEdges, swapCorners, normalize2, anchored, cornersHome, ANCHOR, order, solve,
  };
})();
