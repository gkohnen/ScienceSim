// How was the puzzle held in front of the camera? The scanner asks for one way, but people
// turn it the other way round, hold the top a quarter turn off, or have a camera that sends
// mirrored pictures. A "hold" says what really happened:
//   { dir: 1 or -1, flip: true/false, swap: true/false, rot: [turns for each picture] }
// Pictures are always numbered as they were TAKEN. rot[i] = clockwise quarter turns (thirds
// for a Pyraminx) that picture i needs to look as asked. dir -1 = turned the other way, so
// pictures 2 and 4 change places (Pyraminx: 2 and 3). flip = the camera sent mirrored pictures.
// swap = the bottom was shown before the top, so pictures 5 and 6 change places (3×3 and 5×5).
// Pure logic, no drawing. Exposes the global `Holds`.
(function () {
  'use strict';

  // The same six views as STEPS in scan.js: face normal, picture up, picture right.
  const FRAMES = [
    [[0, 0, 1], [0, 1, 0], [1, 0, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 0, -1], [0, 1, 0], [-1, 0, 0]], [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [0, 0, -1], [1, 0, 0]], [[0, -1, 0], [0, 0, 1], [1, 0, 0]],
  ];
  const HOME = [2, 4, 3, 5, 0, 1];                  // the face colour of each view on a solved cube
  const OTHER_WAY = [0, 3, 2, 1, 4, 5];             // which view picture i shows when turned the other way

  const asked = (count, dir = 1) => ({ dir, flip: false, swap: false, rot: new Array(count).fill(0) });

  // ---------- Putting pictures the right way ----------

  // Where each cell of an arranged picture comes from, for one mirroring and turn.
  const cache = {};
  function squareFrom(N, flip, turns) {
    const key = N + ':' + flip + turns;
    if (cache[key]) return cache[key];
    const out = [];
    for (let cell = 0; cell < N * N; cell++) {
      let r = Math.floor(cell / N), c = cell % N;
      for (let k = 0; k < turns; k++) [r, c] = [N - 1 - c, r];   // undo one clockwise turn
      if (flip) c = N - 1 - c;
      out.push(r * N + c);
    }
    return (cache[key] = out);
  }
  // A triangle's cells are listed in no particular picture order: we find them by their place,
  // given as shares of the picture's three corners (top, left, right; or left, right, bottom).
  function triFrom(step, flip, turns) {
    const next = step.down ? [1, 2, 0] : [2, 0, 1];      // clockwise: corner k moves to next[k]
    const mirror = step.down ? [1, 0, 2] : [0, 2, 1];
    return step.bary.map((b) => {
      let w = b;
      for (let k = 0; k < turns; k++) w = [0, 1, 2].map((i) => w[next[i]]);
      if (flip) w = [0, 1, 2].map((i) => w[mirror[i]]);
      return step.bary.findIndex((q) => q.every((x, i) => Math.abs(x - w[i]) < 0.01));
    });
  }

  // pictures (as taken, any values per cell) → what the scanner expects per step.
  // geo: { N } for a cube, { PSTEPS } for a Pyraminx.
  function arrange(pictures, hold, geo) {
    const pyra = !!geo.PSTEPS;
    const out = pictures.map((pic, i) => {
      const turns = hold.rot[i] || 0;
      if (!hold.flip && !turns) return pic.slice();
      const from = pyra ? triFrom(geo.PSTEPS[i], hold.flip, turns) : squareFrom(geo.N, hold.flip, turns);
      // A Pyraminx picture keeps its own shape while we turn it (all sides are triangles).
      return from.map((j) => pic[j]);
    });
    if (hold.dir < 0) {
      const [a, b] = pyra ? [1, 2] : [1, 3];
      // Pyraminx: each step lists its cells in its own order, so move them by place.
      const move = (pic, from, to) => (pyra ? geo.PSTEPS[to].bary.map((w) =>
        pic[geo.PSTEPS[from].bary.findIndex((q) => q.every((x, i) => Math.abs(x - w[i]) < 0.01))]) : pic);
      [out[a], out[b]] = [move(out[b], b, a), move(out[a], a, b)];
    }
    if (hold.swap) [out[4], out[5]] = [out[5], out[4]];
    return out;
  }

  // ---------- Which holds to try, the most likely first ----------

  function tiers(geo) {
    const pyra = !!geo.PSTEPS, count = pyra ? 4 : 6, turns = pyra ? 3 : 4;
    const hold = (dir, flip, changes = {}) => {
      const h = asked(count, dir);
      h.flip = flip;
      for (const i in changes) h.rot[i] = changes[i];
      return h;
    };
    const t0 = [hold(1, false)];
    const t1 = [hold(-1, false), hold(1, true), hold(-1, true)];
    const t2 = [], t3 = [];
    for (const dir of [1, -1]) {
      if (pyra) for (let d = 1; d < turns; d++) t2.push(hold(dir, false, { 3: d }));
      else for (let a = 0; a < turns; a++) for (let b = 0; b < turns; b++) if (a || b) t2.push(hold(dir, false, { 4: a, 5: b }));
      if (geo.N === 3 || geo.N === 5) for (const half of [0, 2]) t2.push({ ...hold(dir, false, { 4: half, 5: half }), swap: true });
    }
    for (const dir of [1, -1]) for (let i = 0; i < (pyra ? 3 : 4); i++)
      for (let k = 1; k < turns; k++) t3.push(hold(dir, false, { [i]: k }));
    return [t0, t1, t2, t3];
  }

  // colourings: [{ colours, dirs }] from the best to the worst. test(colours, hold) returns
  // null, or { key, ... } where key says which real puzzle it is. Returns the different
  // puzzles of the first tier and colouring that has any (simplest hold first), each with its
  // hold and, as from, the colouring; or [].
  function find(colourings, geo, test) {
    const all = tiers(geo);
    for (let t = 0; t < all.length; t++) for (const c of colourings) {
      const found = new Map();
      const look = (tier) => {
        for (const hold of tier) {
          if (!c.dirs.includes(hold.dir)) continue;
          const r = test(c.colours, hold);
          if (r && !found.has(r.key)) found.set(r.key, { ...r, hold, from: c });
        }
      };
      look(all[t]);
      // A nearly solved puzzle can fit held the other way and with a turned top or bottom:
      // then give both, and the player picks.
      if (t === 1 && found.size) look(all[2]);
      if (found.size) return [...found.values()];
    }
    return [];
  }

  // ---------- Quick looks at the pieces ----------

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Every piece of an N×N cube as a list of its stickers [view, cell]; corner stickers are
  // listed going round the same way for every corner.
  const PIECES = {};
  function pieces(N) {
    if (PIECES[N]) return PIECES[N];
    const h = (N - 1) / 2, by = new Map(), centres = new Map();
    FRAMES.forEach(([n, up, right], view) => {
      for (let cell = 0; cell < N * N; cell++) {
        const r = Math.floor(cell / N) - h, c = (cell % N) - h;
        const p = [0, 1, 2].map((a) => n[a] * h + right[a] * c - up[a] * r);
        const key = p.join();
        if (!by.has(key)) by.set(key, { p, s: [] });
        by.get(key).s.push({ n, view, cell });
        const inside = Math.max(Math.abs(r), Math.abs(c));
        if (inside < h && inside > 0) {                  // centre stickers that can move
          const orbit = [Math.abs(r), Math.abs(c)].sort().join();
          if (!centres.has(orbit)) centres.set(orbit, []);
          centres.get(orbit).push([view, cell]);
        }
      }
    });
    const corners = [], edges = [], wings = [];
    for (const { p, s } of by.values()) {
      if (s.length === 3) {
        const [a, b, c] = s.map((x) => x.n);
        const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        if (dot(cross, c) < 0) [s[1], s[2]] = [s[2], s[1]];
        corners.push(s.map((x) => [x.view, x.cell]));
      } else if (s.length === 2) (p.includes(0) ? edges : wings).push(s.map((x) => [x.view, x.cell]));
    }
    return (PIECES[N] = { corners, edges, wings, centres: [...centres.values()] });
  }

  // The real pieces, read off a solved cube. CORNER[a*36+b*6+c] = which corner (-1: none).
  const CORNER = new Int8Array(216).fill(-1), TWIST = [], EDGE = new Int8Array(36).fill(-1);
  {
    const { corners, edges } = pieces(3);
    corners.forEach((s, id) => {
      const [a, b, c] = s.map(([view]) => HOME[view]);
      const ways = [[a, b, c], [b, c, a], [c, a, b]];
      TWIST.push(ways);
      for (const [x, y, z] of ways) CORNER[x * 36 + y * 6 + z] = id;
    });
    edges.forEach((s, id) => {
      const [a, b] = s.map(([view]) => HOME[view]);
      EDGE[a * 6 + b] = EDGE[b * 6 + a] = id;
    });
  }

  // Very fast: are the 8 corners all real ones, their colours the right way round, no two alike?
  function cornersOK(colours, N) {
    let used = 0;
    for (const s of pieces(N).corners) {
      const id = CORNER[colours[s[0][0]][s[0][1]] * 36 + colours[s[1][0]][s[1][1]] * 6 + colours[s[2][0]][s[2][1]]];
      if (!(id >= 0) || used & (1 << id)) return false;
      used |= 1 << id;
    }
    return true;
  }
  // The other pieces, still much faster than the full check (which also knows the hidden rules).
  function piecesOK(colours, N) {
    if (!cornersOK(colours, N)) return false;
    const { edges, wings, centres } = pieces(N);
    for (const [list, most] of [[edges, 1], [wings, 2]]) {
      const n = new Array(12).fill(0);
      for (const [a, b] of list) {
        const id = EDGE[colours[a[0]][a[1]] * 6 + colours[b[0]][b[1]]];
        if (!(id >= 0) || ++n[id] > most) return false;
      }
    }
    for (const orbit of centres) {
      const n = [0, 0, 0, 0, 0, 0];
      for (const [v, c] of orbit) if (++n[colours[v][c]] > 4) return false;
    }
    return true;
  }

  // ---------- Which way is the player turning? ----------

  // pictures: the colour numbers of the first 3 or 4 side pictures. Can the 8 real corners be
  // placed so that every corner sticker seen matches, if view[i] is what picture i shows?
  function cornersFit(pictures, N, view) {
    const places = pieces(N).corners.map((s) => {
      const seen = [];
      s.forEach(([v, cell], k) => {
        const i = view.indexOf(v);
        if (i >= 0 && i < pictures.length) seen.push([k, pictures[i][cell]]);
      });
      const can = [];
      TWIST.forEach((ways, id) => { if (ways.some((w) => seen.every(([k, c]) => w[k] === c))) can.push(id); });
      return can;
    });
    places.sort((a, b) => a.length - b.length);
    const place = (i, used) => i === places.length || places[i].some((id) => !(used & (1 << id)) && place(i + 1, used | (1 << id)));
    return place(0, 0);
  }
  // 1: turned as asked. -1: the other way. 0: can't tell (both fit, or neither).
  function turnSoFar(pictures, N) {
    if (pictures.length < 3) return 0;
    const sides = pictures.slice(0, 4);
    const same = cornersFit(sides, N, [0, 1, 2, 3, 4, 5]), other = cornersFit(sides, N, OTHER_WAY);
    return same === other ? 0 : same ? 1 : -1;
  }

  window.Holds = { asked, arrange, tiers, find, cornersOK, piecesOK, turnSoFar };
})();
