// 4×4 and 5×5 cubes: pieces, turns (outer layers U D L R F B and the layers just inside
// them, u d l r f b), the hidden rules, and a solver by "reduction": build the centres,
// pair the edges, then solve it like a 3×3 (with the 3×3 solver in cube.js).
// Pure logic, no drawing. Exposes the global `Big`. Needs cube.js.
//
// Same axes as cube.js, but pieces sit at −h … h with h = (N − 1) / 2 (half-integers on a 4×4).
(function () {
  'use strict';

  const { FACE_N, HOME_COLOR, VIEW, rot } = Cube;
  const AXIS = { U: [1, 1], D: [1, -1], R: [0, 1], L: [0, -1], F: [2, 1], B: [2, -1] };
  const GREY = 6;
  const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  const key = (v) => v.join(',');
  const faceOfNormal = (n) => Object.keys(FACE_N).find((f) => eq(FACE_N[f], n));
  const H = (N) => (N - 1) / 2;

  // ---------- Building and turning ----------

  function solved(N) {
    const h = H(N), out = [];
    for (let x = -h; x <= h; x++) for (let y = -h; y <= h; y++) for (let z = -h; z <= h; z++) {
      const p = [x, y, z];
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== h) continue;
      const s = [];
      for (const f in FACE_N) {
        const n = FACE_N[f], ax = n.findIndex((v) => v !== 0);
        if (p[ax] === n[ax] * h) s.push({ n: n.slice(), c: HOME_COLOR[f] });
      }
      out.push({ id: out.length, p, s });
    }
    return out;
  }
  const clone = Cube.clone;

  // "r'" → { face: 'r', up: 'R', inner: true, k: −1 }
  function parseMove(m) {
    const up = m[0].toUpperCase();
    if (!AXIS[up]) return null;
    const rest = m.slice(1);
    const k = rest === '' ? 1 : rest === "'" ? -1 : rest === '2' ? 2 : 0;
    return k ? { face: m[0], up, inner: m[0] !== up, k } : null;
  }

  function parseSeq(str) {
    const s = String(str).replace(/[’′`´‘]/g, "'").replace(/'2|2'/g, '2');
    const re = /[UDLRFBudlrfb](?:2|')?/g;
    const out = s.match(re) || [];
    if (s.replace(re, '').replace(/[\s,]/g, '')) return null;
    return out;
  }

  // Which layer a move turns: the axis, the layer's coordinate, and quarter turns about the axis.
  function moveAxis(m, N) {
    const mv = parseMove(m), [axis, sign] = AXIS[mv.up], h = H(N);
    return { axis, layer: sign * (mv.inner ? h - 1 : h), quarter: -sign * mv.k };
  }

  function turn(st, m, N) {
    const { axis, layer, quarter } = moveAxis(m, N);
    for (const c of st) {
      if (c.p[axis] !== layer) continue;
      c.p = rot(c.p, axis, quarter);
      for (const t of c.s) t.n = rot(t.n, axis, quarter);
    }
  }
  function apply(st, moves, N) { for (const m of moves) turn(st, m, N); return st; }

  const invertMove = (m) => { const { face, k } = parseMove(m); return k === 2 ? face + '2' : k === 1 ? face + "'" : face; };
  function toAbs(front, m) {
    const up = VIEW[front][m[0].toUpperCase()];
    return (m[0] === m[0].toUpperCase() ? up : up.toLowerCase()) + m.slice(1);
  }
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

  function scramble(n, N) {
    const faces = 'UDLRFBudlrfb';
    const out = [];
    let last = null;
    while (out.length < n) {
      const f = faces[Math.floor(Math.random() * faces.length)];
      if (f === last) continue;
      out.push(f + ['', "'", '2'][Math.floor(Math.random() * 3)]);
      last = f;
    }
    return out;
  }

  // ---------- Looking at the cube ----------

  const at = (st, p) => st.find((c) => eq(c.p, p));
  const stickerAt = (c, n) => c.s.find((t) => eq(t.n, n));

  // The colour of a face's middle: the fixed centre of a 5×5; on a 4×4 the scheme it is solved to.
  function centerColor(st, f, N) {
    if (N % 2) { const n = FACE_N[f]; return stickerAt(at(st, n.map((v) => v * H(N))), n).c; }
    return HOME_COLOR[f];
  }

  function isSolved(st) {
    const face = {};
    for (const c of st) for (const t of c.s) {
      const k = key(t.n);
      if (face[k] == null) face[k] = t.c; else if (face[k] !== t.c) return false;
    }
    return true;
  }

  // A 3×3 made of the big cube's corners, middle edges (5×5) or one edge piece of each
  // pair (4×4), and its centres. After the centres and edges are done, the big cube turns
  // (outer layers only) exactly like this 3×3.
  function virtual3(st, N) {
    const h = H(N), v = Cube.solved();
    const map = (q) => q.map((x) => (x ? x * h : (N % 2 ? 0 : 0.5)));
    for (const c of v) {
      const big = at(st, map(c.p));
      for (const t of c.s) t.c = c.s.length === 1 ? centerColor(st, faceOfNormal(t.n), N) : stickerAt(big, t.n).c;
    }
    return v;
  }

  // ---------- Stickers as numbers, for the solver ----------
  // Each sticker spot gets an index; a move is a permutation of the spots.

  const ENG = {};
  function engine(N) {
    if (ENG[N]) return ENG[N];
    const h = H(N), st = solved(N);
    const spots = [], idx = new Map();
    for (const c of st) for (const t of c.s) {
      idx.set(key(c.p) + '|' + key(t.n), spots.length);
      spots.push({ p: c.p, n: t.n, home: t.c, face: faceOfNormal(t.n), kind: kindOf(c.p, t.n, c.s.length, h) });
    }
    const S = spots.length;
    const permCache = new Map();
    function perm(m) {
      if (permCache.has(m)) return permCache.get(m);
      const { axis, layer, quarter } = moveAxis(m, N);
      const P = new Int16Array(S);
      spots.forEach((s, i) => {
        P[i] = s.p[axis] === layer ? idx.get(key(rot(s.p, axis, quarter)) + '|' + key(rot(s.n, axis, quarter))) : i;
      });
      permCache.set(m, P);
      return P;
    }
    const ident = () => { const P = new Int16Array(S); for (let i = 0; i < S; i++) P[i] = i; return P; };
    // P then Q
    const then = (P, Q) => { const R = new Int16Array(S); for (let i = 0; i < S; i++) R[i] = Q[P[i]]; return R; };
    const inv = (P) => { const R = new Int16Array(S); for (let i = 0; i < S; i++) R[P[i]] = i; return R; };
    const seqPerm = (moves) => moves.reduce((P, m) => then(P, perm(m)), ident());
    const move = (col, P) => { const out = new Uint8Array(S); for (let i = 0; i < S; i++) out[P[i]] = col[i]; return out; };
    const read = (cubies) => {
      const col = new Uint8Array(S);
      for (const c of cubies) for (const t of c.s) col[idx.get(key(c.p) + '|' + key(t.n))] = t.c;
      return col;
    };
    // Edge pieces as pairs of spots, each pair in a fixed order that turning keeps.
    const wingSlots = [], slotOf = new Map();
    const first = spots.findIndex((s) => s.kind === 'wing');
    if (first >= 0) {
      const partner = (i) => spots.findIndex((s, j) => j !== i && key(s.p) === key(spots[i].p));
      const todo = [[first, partner(first)]];
      slotOf.set(first, 0); wingSlots.push(todo[0]);
      const moves = 'UDLRFBudlrfb'.split('');
      while (todo.length) {
        const [a, b] = todo.pop();
        for (const m of moves) {
          const P = perm(m), a2 = P[a], b2 = P[b];
          if (slotOf.has(a2)) continue;
          slotOf.set(a2, wingSlots.length); slotOf.set(b2, wingSlots.length);
          wingSlots.push([a2, b2]); todo.push([a2, b2]);
        }
      }
    }
    // The middle edge spot next to each edge spot (5×5), sharing its face.
    const midgeOf = spots.map((s) => {
      if (s.kind !== 'wing' || !(N % 2)) return -1;
      const p = s.p.map((v) => (Math.abs(v) === h ? v : 0));
      return idx.get(key(p) + '|' + key(s.n));
    });
    return (ENG[N] = { N, h, spots, idx, S, perm, ident, then, inv, seqPerm, move, read, wingSlots, slotOf, midgeOf });
  }

  function kindOf(p, n, count, h) {
    if (count === 3) return 'corner';
    if (count === 2) return p.some((v) => v === 0) ? 'midge' : 'wing';
    const ax = n.findIndex((v) => v !== 0);
    const [a, b] = p.filter((_, i) => i !== ax).map(Math.abs);
    if (a === 0 && b === 0) return 'fixed';
    return a === b ? 'xc' : 'pc';
  }

  // ---------- Checking a (painted or scanned) cube ----------

  // Pieces of one kind (corners, middle edges) must each be a real piece, and all different.
  function pieceProblems(st, N, count, isKind) {
    const homes = new Set(solved(N).filter((c) => c.s.length === count && isKind(c.p)).map((c) => c.s.map((t) => t.c).sort().join()));
    const seen = new Set(), out = [];
    for (const c of st) {
      if (c.s.length !== count || !isKind(c.p)) continue;
      const colors = c.s.map((t) => t.c), k = colors.slice().sort().join();
      if (!homes.has(k)) out.push({ code: 'badPiece', colors });
      else if (seen.has(k)) out.push({ code: 'duplicate', colors });
      seen.add(k);
    }
    return out;
  }

  // The colours of each edge piece, in the order its slot keeps while turning.
  function wingPairs(col, E) { return E.wingSlots.map(([a, b]) => col[a] * 8 + col[b]); }
  const HOME_PAIRS = {};
  function homePairs(E) {
    return HOME_PAIRS[E.N] || (HOME_PAIRS[E.N] = wingPairs(E.read(solved(E.N)), E));
  }

  function check(st, N) {
    const problems = [];
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const c of st) for (const t of c.s) counts[t.c]++;
    if (counts[GREY]) return [{ code: 'grey', n: counts[GREY] }];
    for (let i = 0; i < 6; i++) if (counts[i] !== N * N) problems.push({ code: 'count', color: i, n: counts[i], per: N * N });
    if (problems.length) return problems;
    const E = engine(N), col = E.read(st);
    // Centre pieces of each kind: 4 of every colour.
    for (const kind of ['xc', 'pc']) {
      const k = [0, 0, 0, 0, 0, 0];
      E.spots.forEach((s, i) => { if (s.kind === kind) k[col[i]]++; });
      if (E.spots.some((s) => s.kind === kind) && k.some((x) => x !== 4)) { problems.push({ code: 'centres' }); break; }
    }
    problems.push(...pieceProblems(st, N, 3, () => true));
    if (N % 2) problems.push(...pieceProblems(st, N, 2, (p) => p.includes(0)));
    // Edge pieces: each a real one, the right way round, and no two alike.
    const pairs = wingPairs(col, E), home = homePairs(E);
    const homeSets = new Set(home.map((x) => [x >> 3, x & 7].sort().join()));
    const seen = new Set();
    let flipped = false;
    for (const x of pairs) {
      const colors = [x >> 3, x & 7];
      if (!homeSets.has(colors.slice().sort().join())) problems.push({ code: 'badPiece', colors });
      else if (seen.has(x)) { if (!home.includes(x)) flipped = true; else problems.push({ code: 'duplicate', colors }); }
      else if (!home.includes(x)) flipped = true;
      seen.add(x);
    }
    if (flipped) problems.push({ code: 'wingFlip' });
    if (problems.length) return problems;
    // Corners (and the middle edges of a 5×5) behave like a 2×2 (or a 3×3).
    const v = virtual3(st, N);
    if (!(N % 2)) {
      const sv = Cube.solved();
      for (const c of v) if (c.s.length === 2) c.s.forEach((t) => { t.c = Cube.stickerAt(Cube.at(sv, c.p), t.n).c; });
    }
    for (const p of Cube.check(v, N % 2 ? 3 : 2)) if (p.code !== 'count') problems.push(p);
    return problems;
  }

  // The hidden rules, for the readout.
  function invariants(st, N) {
    const E = engine(N), pairs = wingPairs(E.read(st), E), home = homePairs(E);
    const wingsOK = pairs.every((x) => home.includes(x));
    const v = virtual3(st, N);
    const sv = Cube.solved();
    if (!(N % 2)) for (const c of v) if (c.s.length === 2) c.s.forEach((t) => { t.c = Cube.stickerAt(Cube.at(sv, c.p), t.n).c; });
    let inv;
    try { inv = Cube.invariants(v); } catch (e) { inv = { twist: 0, flip: 0, cornerParity: 0, edgeParity: 0 }; }
    return { ...inv, wingsOK };
  }

  // ---------- "Taking it apart" ----------

  const sgn = (v) => v.map(Math.sign);
  function ring(st, p) {
    const c = at(st, p), s = sgn(p);
    const a = [s[0], 0, 0], b = [0, s[1], 0], d = [0, 0, s[2]];
    const order = s[0] * s[1] * s[2] > 0 ? [b, d, a] : [b, a, d];
    return order.map((n) => stickerAt(c, n));
  }
  function twistCorner(st, N) {
    const h = H(N), [t0, t1, t2] = ring(st, [h, h, h]);
    [t0.c, t1.c, t2.c] = [t2.c, t0.c, t1.c];
  }
  function flipEdge(st, N) {
    const h = H(N), c = at(st, [N % 2 ? 0 : 0.5, h, h]);
    [c.s[0].c, c.s[1].c] = [c.s[1].c, c.s[0].c];
  }
  // Swap two top edge pieces, keeping which colour faces up.
  function swapEdges(st, N) {
    const h = H(N), e = N % 2 ? 0 : 0.5;
    const a = at(st, [e, h, h]), b = at(st, [h, h, -e]);
    const up = (c) => c.s.find((t) => t.n[1] === 1), side = (c) => c.s.find((t) => t.n[1] !== 1);
    [up(a).c, up(b).c] = [up(b).c, up(a).c];
    [side(a).c, side(b).c] = [side(b).c, side(a).c];
  }
  function swapCorners(st, N) {
    const h = H(N), ra = ring(st, [h, h, h]), rb = ring(st, [-h, h, h]);
    const ca = ra.map((t) => t.c), cb = rb.map((t) => t.c);
    ra.forEach((t, i) => { t.c = cb[i]; });
    rb.forEach((t, i) => { t.c = ca[i]; });
  }

  // ---------- Holding a 4×4 ----------
  // A 4×4 has no fixed centres, so (like a 2×2) it is held by its white-blue-red corner:
  // bottom back left, white down. The solver then never turns the L, D or B outer layers.

  function anchored(st, N) {
    const h = H(N), c = at(st, [-h, -h, -h]);
    return c.s.every((t) => t.c === HOME_COLOR[faceOfNormal(t.n)]);
  }
  function normalize(st, N) {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let z = 0; z < 4; z++) {
      const s2 = clone(st);
      for (const c of s2) {
        const r = (v) => rot(rot(rot(v, 0, a), 1, b), 2, z);
        c.p = r(c.p);
        for (const t of c.s) t.n = r(t.n);
      }
      if (anchored(s2, N)) return s2;
    }
    return clone(st);
  }

  function order(moves, N, limit = 5000) {
    const E = engine(N), P = E.seqPerm(moves);
    const home = E.read(solved(N));
    let col = home;
    const same = (a) => {
      // every face one colour
      const face = {};
      for (let i = 0; i < E.S; i++) { const f = E.spots[i].face; if (face[f] == null) face[f] = a[i]; else if (face[f] !== a[i]) return false; }
      return true;
    };
    for (let n = 1; n <= limit; n++) { col = E.move(col, P); if (same(col)) return n; }
    return null;
  }

  // ---------- The solver ----------

  // Short "recipes" that move exactly three pieces of one kind and leave the finished parts
  // alone (found by a computer search). [orbit] → list of move sequences.
  const BASE = {
    '4xc': "u l F2 l' u' l F2 l',l u' R u l' u' R' u,r U l2 U' r' U l2 U',u F' d2 F u' F' d2 F,r U' l U r' U' l' U,d R u R' d' R u' R',u2 R u F' u2 F u' R',d2 f U' f' d2 f U f',d2 f' U f d2 f' U' f,u2 R' u F u2 F' u' R,l F' r F l' F' r' F,u f' U' f u' f' U f,d R' u R d' R' u' R,l2 b R' b' l2 b R b',l2 U l F' l2 F l' U',l U r2 U' l' U r2 U',u2 f U f' u2 f U' f',u2 l' U' l u2 l' U l,l2 F' l' U l2 U' l F,u R d2 R' u' R d2 R',r f' R2 f r' f' R2 f,d2 F u' F' d2 F u F',l2 f' R f l2 f' R' f,d2 F' u F d2 F' u' F,u b R2 b' u' b R2 b',d F r2 F' d' F r2 F',r F l F' r' F l' F',d F' u F d' F' u' F,d2 b' U2 b d2 b' U2 b,r F' l F r' F' l' F,l f' R f l' f' R' f,l U' r2 U l' U' r2 U,l2 F r F' l2 F r' F',u2 R d2 R' u2 R d2 R',u2 F' d2 F u2 F' d2 F,d F u2 F' d' F u2 F',l u R2 u' l' u R2 u',u2 R' b R u2 R' b' R,l2 U' r2 U l2 U' r2 U,d' f R2 f' d f R2 f',u2 R d' R' u2 R d R',r b' U b r' b' U' b,d2 b' U b d2 b' U' b,r f U2 f' r' f U2 f',d l' U2 l d' l' U2 l,d2 F r F' d2 F r' F',l2 b R2 b' l2 b R2 b',u R f2 R' u' R f2 R',u2 R f2 R' u2 R f2 R',u F' d F u' F' d' F,u l' U' l u' l' U l,l f R2 f' l' f R2 f',r u R u' r' u R' u',l' F r2 F' l F r2 F',u R f R' u' R f' R',u l U2 l' u' l U2 l',d' r F2 r' d r F2 r',d2 r' U2 r d2 r' U2 r,l2 f' R2 f l2 f' R2 f",
    '4wing': "u R U2 R' u' R U2 R',d' R U2 R' d R U2 R',l2 F' R F l2 F' R' F,r2 F' R F r2 F' R' F,f2 U' F U f2 U' F' U,r2 U R' U' r2 U R U',u' F U F' u F U' F',d F U F' d' F U' F',d2 F' U' F d2 F' U F,d2 R' U2 R d2 R' U2 R,f2 U F' U' f2 U F U',b2 R F' R' b2 R F R',l2 U R U' l2 U R' U',d2 F U F' d2 F U' F',r2 F R' F' r2 F R F',f' R F R' f R F' R',r F' R F r' F' R' F,l' F' R F l F' R' F,d2 R U2 R' d2 R U2 R',u2 F' U2 F u2 F' U2 F,r' U' R2 U r U' R2 U,l U' R2 U l' U' R2 U,b R F R' b' R F' R',b2 R' F R b2 R' F' R,l2 U' R2 U l2 U' R2 U,r2 U' R2 U r2 U' R2 U,d' R' U R d R' U' R,u2 R' U R u2 R' U' R,f2 U F U' f2 U F' U',f2 R' F R f2 R' F' R,b2 U F2 U' b2 U F2 U',u' F' U2 F u F' U2 F,u2 F U2 F' u2 F U2 F',f2 R F2 R' f2 R F2 R',d F' U2 F d' F' U2 F,l2 F R2 F' l2 F R2 F',r U' R' U r' U' R U,f U' F U f' U' F' U,b' U' F U b U' F' U,b2 U' F' U b2 U' F U,u R' U R u' R' U' R",
    '5pc': "u U l F u' F' l' U',d U l B d' B' l' U',l U l2 D2 l' D2 l2 U',u U u2 F2 u' F2 u2 U',d2 U f R' d2 R f' U',l D b D l' D' b' D',u2 U b R' u2 R b' U',d U2 f' L d' L' f U2,l L u2 B l' B' u2 L',d U d R' d' R d' U',l U f' U l' U' f U',d U d F d' F' d' U',u U r F' u' F r' U',l L l D' l' D l' L',u U u2 L u' L' u2 U',d2 U2 l F' d2 F l' U2,l U l' U',d2 U f L d2 L' f' U',l L l D l' D' l' L',u2 U u R' u2 R u' U',u U l' B' u' B l U',l L d F l' F' d' L',d D l B d' B' l' D',u U u2 L' u' L u2 U',d2 D r F d2 F' r' D',u2 U D B' u2 B D' U',d U2 f R' d' R f' U2,u2 D f L' u2 L f' D',l L l D2 l' D2 l' L',d2 D b R d2 R' b' D',l U b U' l' U b' U',u U f' L' u' L f U',l L l U2 l' U2 l' L',d U d F' d' F d' U',u D r' B u' B' r D',u2 U2 f R u2 R' f' U2,l D f D' l' D f' D',d2 U2 b L' d2 L b' U2,l L d' B' l' B d L',u D b R' u' R b' D',d D l' F' d' F l D',u2 U b L u2 L' b' U',u2 U D L2 u2 L2 D' U',l D b' D l' D' b D',l L u' F' l' F u L',u2 U f R u2 R' f' U',d U D R2 d' R2 D' U',u2 U D R' u2 R D' U',u2 D b R' u2 R b' D',d2 U l F' d2 F l' U',l U D' U' l' U D U',l U D2 U' l' U D2 U',l U L U l' U' L' U',d U d2 R' d' R d2 U',u2 U r B u2 B' r' U',l D l' F l' F' l D',d U d B' d' B d' U',u2 U u F' u2 F u' U',d U f R' d' R f' U',u U2 l' B' u' B l U2,d2 U D F2 d2 F2 D' U',u U f' R u' R' f U',d2 U D L d2 L' D' U',l L u B l' B' u' L',u U u2 B' u' B u2 U',l L l' D l' D' l L',l U B U' l' U B' U',l L l U l' U' l' L',l L l U' l' U l' L',l D l B2 l' B2 l' D',l D f' D' l' D f D',u2 U D R2 u2 R2 D' U',u U u B' u' B u' U',d U u' F2 d' F2 u U',l L l' U' l' U l L',d U u' B2 d' B2 u U',u U u F' u' F u' U',u U u B u' B' u' U',u U u2 R' u' R u2 U',d U d B d' B' d' U',d2 U D L' d2 L D' U',d2 U D B2 d2 B2 D' U',u U u' L2 u' L2 u U',u2 U D R u2 R' D' U',l L l' U2 l' U2 l L',l L l' D2 l' D2 l L',d U l F' d' F l' U',u2 U D L' u2 L D' U',d2 U D R d2 R' D' U',u U f R u' R' f' U',d U D L d' L' D' U',d U b R d' R' b' U',d2 U D F' d2 F D' U',l U F U' l' U F' U',u2 U D L u2 L' D' U',d2 U D R' d2 R D' U'",
    '5xc': "u L d L' u' L d' L',u L d2 L' u' L d2 L',u L b L' u' L b' L',u L b' L' u' L b L',u L b2 L' u' L b2 L',u R d R' u' R d' R',u R f R' u' R f' R',u R f' R' u' R f R',u F l F' u' F l' F',u F l' F' u' F l F',u B r B' u' B r' B',u B r' B' u' B r B',u2 L b L' u2 L b' L',u2 L b' L' u2 L b L',u2 F l F' u2 F l' F',u2 F l' F' u2 F l F',l U r2 U' l' U r2 U',l U f2 U' l' U f2 U',l2 U f U' l2 U f' U',l2 U f' U' l2 U f U',u L d' L' u' L d L',u R d' R' u' R d R',u F d' F' u' F d F',u B d' B' u' B d B',u l U' l' u' l U l',u l D l' u' l D' l',u f U' f' u' f U f',u f D f' u' f D' f',u2 L d2 L' u2 L d2 L',u2 L b2 L' u2 L b2 L',u2 F d2 F' u2 F d2 F',u2 F l2 F' u2 F l2 F',l U r' U' l' U r U',l D r' D' l' D r D',l F r' F' l' F r F',l B r' B' l' B r B',l u L' u' l' u L u',l u R u' l' u R' u',l f L' f' l' f L f',l f R f' l' f R' f',l2 U r2 U' l2 U r2 U',l2 U f2 U' l2 U f2 U'",
    '5wing': "u L U2 L' u' L U2 L',r D R2 D' r' D R2 D',l2 F L' F' l2 F L F',r2 F L2 F' r2 F L2 F',r2 U' R' U r2 U' R U,l2 U' R' U l2 U' R U,u2 F' D F u2 F' D' F,u2 L U2 L' u2 L U2 L',r U' L2 U r' U' L2 U,l2 F' R' F l2 F' R F,d2 F' D F d2 F' D' F,d F' D' F d' F' D F,u R U2 R' u' R U2 R',u2 F U F' u2 F U' F',r2 U L' U' r2 U L U',l D R D' l' D R' D',d2 L' D2 L d2 L' D2 L,d2 F U' F' d2 F U F',l2 F' L F l2 F' L' F,u L' D2 L u' L' D2 L,u2 L' U L u2 L' U' L,d B U B' d' B U' B',u2 F D' F' u2 F D F',d2 F D2 F' d2 F D2 F',l F' L' F l' F' L F,l2 U R2 U' l2 U R2 U',u2 R' D2 R u2 R' D2 R,r2 U' L U r2 U' L' U,l B R B' l' B R' B',r F R2 F' r' F R2 F',r2 U R U' r2 U R' U',r2 B R2 B' r2 B R2 B',u' B' U' B u B' U B,u' F D F' u F D' F',l2 U' R2 U l2 U' R2 U,u B U2 B' u' B U2 B',l2 F R F' l2 F R' F',l2 D' L2 D l2 D' L2 D,l2 F L F' l2 F L' F',d R D R' d' R D' R',d2 L D' L' d2 L D L'",
  };
  for (const k in BASE) BASE[k] = BASE[k].split(',');

  const FACES = (N) => (N % 2 ? 'UDLRFBudlrfb' : 'URFudlrfb');
  const allMoves = (faces) => faces.split('').flatMap((f) => [f, f + "'", f + '2']);
  const invSeq = (seq) => seq.slice().reverse().map(invertMove);

  // Every 3-cycle we can do: a base recipe, maybe with a short set-up before it (undone after).
  // Set-ups may only use turns that keep finished parts finished: for the first kind of
  // centre anything goes; afterwards only outer layers (they never move centres off a face).
  function setups(N, moves, depth) {
    const E = engine(N), out = [{ S: [], Pi: E.ident() }];
    let layer = [out[0]];
    for (let d = 0; d < depth; d++) {
      const next = [];
      for (const s of layer) for (const m of moves) {
        if (s.S.length && s.S[s.S.length - 1][0] === m[0]) continue;
        const S = s.S.concat([m]);
        next.push({ S, Pi: E.inv(E.seqPerm(S)) });
      }
      out.push(...next); layer = next;
    }
    return out;
  }
  const TABLES = {};
  function cycles(N, orbit, bases) {
    const id = N + orbit;
    if (!bases && TABLES[id]) return TABLES[id];
    const E = engine(N), wing = orbit === 'wing';
    const first = orbit === (N % 2 ? 'pc' : 'xc');
    // (A 4×4's centres are built without turning L, D or B, so its white-blue-red corner can
    // show how to hold it; once the centres are done they show that.)
    const sets = first ? setups(N, allMoves(FACES(N)), 2) : setups(N, allMoves('UDLRFB'), 3);
    const best = new Map();
    for (const text of bases || BASE[id] || []) {
      const base = text.split(' ');
      for (const C of [base, invSeq(base)]) {
        const PC = E.seqPerm(C);
        let c0;
        if (wing) {
          const w = E.wingSlots.findIndex(([a]) => PC[a] !== a);
          const nx = (x) => E.slotOf.get(PC[E.wingSlots[x][0]]);
          c0 = [w, nx(w), nx(nx(w))].map((x) => E.wingSlots[x][0]);
        } else {
          const a = E.spots.findIndex((s, i) => s.kind === orbit && PC[i] !== i);
          c0 = [a, PC[a], PC[PC[a]]];
        }
        for (const { S, Pi } of sets) {
          // S, then C, then S undone: the spots S brings onto C's three pieces are cycled.
          let c = c0.map((x) => Pi[x]);
          if (wing) c = c.map((x) => E.slotOf.get(x));
          const m = c.indexOf(Math.min(...c));
          c = [c[m], c[(m + 1) % 3], c[(m + 2) % 3]];
          const k = c.join(), len = C.length + 2 * S.length;
          if (!best.has(k) || best.get(k).len > len) best.set(k, { c, S, C, len, base: text });
        }
      }
    }
    const out = [...best.values()].map((e) => ({ c: e.c, seq: e.S.concat(e.C, invSeq(e.S)), base: e.base }));
    if (!bases) TABLES[id] = out;
    return out;
  }

  // Puts pieces in place three at a time. cur() gives the piece at each position, tgt the
  // piece that belongs there; table lists the 3-cycles we can do. Takes the cycle that fixes
  // most pieces; when none helps straight away, one that helps on the next go.
  function* byCycles(table, cur, tgt, pos, what) {
    const gain = (v, [a, b, c]) => (v[a] === tgt[b]) + (v[b] === tgt[c]) + (v[c] === tgt[a]) - (v[a] === tgt[a]) - (v[b] === tgt[b]) - (v[c] === tgt[c]);
    const after = (v, [a, b, c]) => { const w = v.slice(); w[b] = v[a]; w[c] = v[b]; w[a] = v[c]; return w; };
    const bestOf = (v) => {
      let best = null, bg = 0;
      for (const e of table) {
        const g = gain(v, e.c);
        if (g > bg || (g === bg && best && e.seq.length < best.seq.length)) { bg = g; best = e; }
      }
      return best && { e: best, g: bg };
    };
    for (let guard = 0; guard < 300; guard++) {
      const v = cur();
      if (pos.every((i) => v[i] === tgt[i])) return;
      const one = bestOf(v);
      if (one) { yield one.e.seq; continue; }
      // Two cycles together, the first may even undo a piece or two for a moment.
      let pick = null, score = -Infinity;
      for (const e of table) {
        const [a, b, c] = e.c;
        if (v[a] === tgt[a] && v[b] === tgt[b] && v[c] === tgt[c]) continue;
        const g1 = gain(v, e.c);
        if (g1 < -2) continue;
        const nx = bestOf(after(v, e.c));
        const sc = (g1 + (nx ? nx.g : 0)) * 100 - e.seq.length - (nx ? nx.e.seq.length : 0);
        if (sc > score) { score = sc; pick = e; }
      }
      if (!pick) throw new Error('Big solver got stuck: no 3-cycle helps with ' + what);
      yield pick.seq;
    }
    throw new Error('Big solver got stuck: too many 3-cycles');
  }

  function parity(perm) {
    const seen = [];
    let p = 0;
    for (let i = 0; i < perm.length; i++) {
      let len = 0;
      for (let j = i; !seen[j]; j = perm[j]) { seen[j] = true; len++; }
      if (len) p += len - 1;
    }
    return p % 2;
  }

  function solve(start, N) {
    const problems = check(start, N);
    if (problems.length) return { problems };
    if (!(N % 2) && !anchored(start, N)) return { problems: [{ code: 'anchor' }] };
    const E = engine(N);
    let col = E.read(start);
    const steps = [];
    let stage = 1;
    const run = (seq, own) => {
      if (!seq.length) return;
      col = E.move(col, E.seqPerm(seq));
      const last = steps[steps.length - 1];
      if (!own && last && last.stage === stage && !last.own) last.moves.push(...seq);
      else steps.push({ stage, front: 'F', moves: seq.slice(), own });
    };
    const fail = (what) => { throw new Error('Big solver got stuck at ' + what); };

    // Target colour of every centre spot: its face's colour.
    const faceCol = {};
    for (const f in FACE_N) faceCol[f] = centerColor(start, f, N);
    const centreKinds = ['pc', 'xc'].filter((k) => E.spots.some((s) => s.kind === k));
    const isCentre = (i) => centreKinds.includes(E.spots[i].kind);
    const T = E.spots.map((s) => faceCol[s.face]);
    const centresRight = (c) => { let n = 0; for (let i = 0; i < E.S; i++) if (isCentre(i) && c[i] === T[i]) n++; return n; };

    // 1a. Quick wins: any one or two turns that put more centre pieces in place.
    const moves = allMoves(FACES(N));
    for (let guard = 0; guard < 80; guard++) {
      const now = centresRight(col);
      let best = null, bestScore = 0;
      for (const a of moves) {
        const ca = E.move(col, E.perm(a));
        const ga = centresRight(ca) - now;
        if (ga > bestScore) { bestScore = ga; best = [a]; }
        for (const b of moves) {
          if (b[0] === a[0]) continue;
          const g = centresRight(E.move(ca, E.perm(b))) - now;
          if (g / 2 > bestScore + 0.01) { bestScore = g / 2; best = [a, b]; }
        }
      }
      if (!best) break;
      run(best, false);
    }

    // 1b. The rest of the centres, three pieces at a time.
    function finishCentres() {
      for (const kind of centreKinds) {
        const table = cycles(N, kind);
        const pos = [];
        E.spots.forEach((sp, i) => { if (sp.kind === kind) pos.push(i); });
        for (const seq of byCycles(table, () => col, T, pos, kind)) run(seq, true);
      }
    }
    finishCentres();

    // 2. Edges. Each edge piece goes next to its partner: on a 5×5 the middle edge it matches,
    // on a 4×4 straight to its home.
    stage = 2;
    const target = () => E.wingSlots.map(([a, b]) => (N % 2 ? col[E.midgeOf[a]] * 8 + col[E.midgeOf[b]] : homePairs(E)[E.wingSlots.findIndex((w) => w[0] === a)]));
    const wingPerm = () => {
      const tg = target(), pr = wingPairs(col, E);
      return pr.map((x) => tg.indexOf(x));
    };
    // An odd number of swaps can't be fixed three at a time: one inner turn changes that.
    if (parity(wingPerm())) { stage = 1; run(['r'], true); finishCentres(); stage = 2; }
    // A 4×4's corners must then be an even number of swaps from home (the 3×3 rule).
    if (!(N % 2)) {
      if (cornerParity(col, E)) run(['U'], true);
    }
    const table = cycles(N, 'wing');
    const slots = E.wingSlots.map((_, i) => i);
    for (const seq of byCycles(table, () => wingPairs(col, E), target(), slots, 'edges')) run(seq, true);

    // 3–9. Now it turns like a 3×3.
    const big = toCubies(col, E);
    const res = Cube.solve(virtual3(big, N), 3);
    if (res.problems) fail('3×3 stage');
    for (const s of res.steps) {
      steps.push({ stage: s.stage + 2, front: s.front, moves: s.moves.slice() });
      col = E.move(col, E.seqPerm(s.abs));
    }
    if (!isSolved(toCubies(col, E))) fail('the end');

    const tidy = [];
    for (const s of steps) {
      s.moves = simplify(s.moves);
      if (s.moves.length) tidy.push({ stage: s.stage, front: s.front, moves: s.moves, abs: s.moves.map((m) => toAbs(s.front, m)) });
    }
    return { steps: tidy };
  }

  function toCubies(col, E) {
    const st = solved(E.N);
    for (const c of st) for (const t of c.s) t.c = col[E.idx.get(key(c.p) + '|' + key(t.n))];
    return st;
  }

  // Corner swaps (0 even, 1 odd) from home, for a 4×4 held by its anchor corner.
  function cornerParity(col, E) {
    const v = virtual3(toCubies(col, E), E.N);
    const sv = Cube.solved();
    for (const c of v) if (c.s.length === 2) c.s.forEach((t) => { t.c = Cube.stickerAt(Cube.at(sv, c.p), t.n).c; });
    return Cube.invariants(v).cornerParity;
  }

  window.Big = {
    AXIS, solved, clone, parseMove, parseSeq, moveAxis, turn, apply, invertMove, toAbs, simplify, scramble,
    at, stickerAt, centerColor, isSolved, virtual3, engine, check, invariants,
    twistCorner, flipEdge, swapEdges, swapCorners, anchored, normalize, order, solve, cycles, BASE,
  };
})();
