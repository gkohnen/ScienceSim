// Shortest solutions for the 2×2, where a half turn counts as one move. Pure logic, no
// drawing, no timers. Exposes the global `Two`. Load it after cube.js.
//
// A 2×2 is the 8 corners of the cube model. Holding it by the white-blue-red corner (see
// Cube.anchored) means that corner never has to move, so U, R and F turns are enough.
// The other 7 corners can be in 7! orders and 3^6 twists (the last twist follows from the
// others): 3 674 160 positions. That is few enough to visit them all once and write down how
// far each one is from solved. Solving is then just walking downhill in that table.
(function () {
  'use strict';

  const Cube = window.Cube;
  const PERMS = 5040, TWISTS = 729, POSITIONS = PERMS * TWISTS;
  const FACES = ['U', 'R', 'F'];
  const SUFFIX = ['', '2', "'"];          // one, two or three quarter turns
  const UNSEEN = 255;
  const CHUNK = 2000;                     // positions searched between two looks at the clock

  // ---------- Numbering a position ----------

  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

  // The 7 places a corner can be: every corner except the one we hold.
  const SLOTS = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    if (!same([x, y, z], Cube.ANCHOR)) SLOTS.push([x, y, z]);
  }
  const slotOf = (p) => SLOTS.findIndex((q) => same(p, q));

  // How far the piece in a corner is twisted: how many steps round the corner from the
  // top or bottom face to its yellow or white sticker. Neighbouring corners are mirror
  // images, so "round" goes the other way there (as in nextAround in cube.js). Counted like
  // this, a turn adds the same amount in a given place, whatever piece is sitting there.
  function twistAt(p, n) {
    if (n[1] !== 0) return 0;
    const steps = n[0] !== 0 ? 1 : 2;     // if x·y·z < 0 the order is y, x, z; else y, z, x
    return p[0] * p[1] * p[2] > 0 ? 3 - steps : steps;
  }

  // Which piece is in each place (perm) and how it is twisted (twist).
  function read(st) {
    const colorFace = {};                 // colour → face letter, from the (hidden) centres
    for (const f in Cube.FACE_N) colorFace[Cube.centerColor(st, f)] = f;
    const perm = [], twist = [];
    for (const c of st) {
      if (c.s.length !== 3) continue;
      const slot = slotOf(c.p);
      if (slot < 0) continue;
      const home = [0, 0, 0];
      for (const t of c.s) Cube.FACE_N[colorFace[t.c]].forEach((v, i) => { home[i] += v; });
      perm[slot] = slotOf(home);
      const ud = c.s.find((t) => colorFace[t.c] === 'U' || colorFace[t.c] === 'D');
      twist[slot] = twistAt(c.p, ud.n);
    }
    return { perm, twist };
  }

  // Order of the 7 pieces ↔ a number from 0 to 5039.
  function permIndex(perm) {
    let index = 0;
    for (let i = 0; i < 7; i++) {
      let smaller = 0;                    // pieces still unused with a lower number
      for (let j = i + 1; j < 7; j++) if (perm[j] < perm[i]) smaller++;
      index = index * (7 - i) + smaller;
    }
    return index;
  }
  function permFrom(index) {
    const digits = [];
    for (let i = 6; i >= 0; i--) { digits[i] = index % (7 - i); index = Math.floor(index / (7 - i)); }
    const free = [0, 1, 2, 3, 4, 5, 6];
    return digits.map((d) => free.splice(d, 1)[0]);
  }

  // Twists of the first 6 places ↔ a number from 0 to 728. The 7th makes the total
  // (with the held corner, which is never twisted) a multiple of 3.
  const twistIndex = (twist) => twist.slice(0, 6).reduce((n, t) => n * 3 + t, 0);
  function twistFrom(index) {
    const twist = [];
    for (let i = 5; i >= 0; i--) { twist[i] = index % 3; index = Math.floor(index / 3); }
    twist[6] = (3 - twist.reduce((a, b) => a + b, 0) % 3) % 3;
    return twist;
  }

  const codeOf = (st) => { const r = read(st); return permIndex(r.perm) * TWISTS + twistIndex(r.twist); };

  // ---------- Building the table ----------

  let permMove = null, twistMove = null;  // where a quarter turn of U, R or F leads
  let dist = null, queue = null;
  let head = 0, tail = 0;
  const counts = [];                      // counts[d] = positions that need d moves
  let done = false;

  // The two halves of a position change independently, so two small tables are enough.
  // What a turn does is read off the cube model itself: turn a solved cube and look.
  function makeMoveTables() {
    permMove = new Uint16Array(PERMS * 3);
    twistMove = new Uint16Array(TWISTS * 3);
    FACES.forEach((face, g) => {
      // from[j] = the place whose piece the turn brings to place j; add[j] = twist it gains.
      const { perm: from, twist: add } = read(Cube.apply(Cube.solved(), [face]));
      for (let i = 0; i < PERMS; i++) {
        const perm = permFrom(i);
        permMove[i * 3 + g] = permIndex(from.map((j) => perm[j]));
      }
      for (let i = 0; i < TWISTS; i++) {
        const twist = twistFrom(i);
        twistMove[i * 3 + g] = twistIndex(from.map((j, slot) => (twist[j] + add[slot]) % 3));
      }
    });
  }

  function startSearch() {
    makeMoveTables();
    dist = new Uint8Array(POSITIONS).fill(UNSEEN);
    queue = new Uint32Array(POSITIONS);
    const start = codeOf(Cube.solved());
    dist[start] = 0;
    queue[0] = start;
    tail = 1;
    counts[0] = 1;
  }

  // Breadth-first search: all positions 1 move from solved, then all 2 moves away, and so on.
  function searchSome(n) {
    for (const end = Math.min(head + n, tail); head < end; head++) {
      const code = queue[head];
      const d = dist[code] + 1;
      const perm = Math.floor(code / TWISTS), twist = code - perm * TWISTS;
      for (let g = 0; g < 3; g++) {
        let p = perm, t = twist;
        for (let k = 0; k < 3; k++) {     // quarter, half, three quarters
          p = permMove[p * 3 + g];
          t = twistMove[t * 3 + g];
          const next = p * TWISTS + t;
          if (dist[next] !== UNSEEN) continue;
          dist[next] = d;
          queue[tail++] = next;
          counts[d] = (counts[d] || 0) + 1;
        }
      }
    }
  }

  // Works for about `ms` milliseconds; true once the table is complete. Call it again and
  // again (the page does this in small slices, so it never freezes).
  function work(ms) {
    if (done) return true;
    const stop = Date.now() + ms;
    if (!dist) startSearch();
    while (head < tail && Date.now() < stop) searchSome(CHUNK);
    if (head === tail) { done = true; queue = null; }
    return done;
  }
  const ready = () => done;
  const finish = () => { while (!work(1000)); };

  // ---------- Solving ----------

  // Same answer shape as Cube.solve(st, 2). Does not change st.
  function solve(st) {
    const problems = Cube.check(st, 2);
    if (problems.length) return { problems };
    if (!Cube.anchored(st)) return { problems: [{ code: 'anchor' }] };
    finish();
    const code = codeOf(st);
    let perm = Math.floor(code / TWISTS), twist = code % TWISTS;
    const moves = [];
    // Each time, take any turn that leads one step closer to solved.
    for (let d = dist[code]; d > 0; d--) {
      let found = false;
      for (let g = 0; g < 3 && !found; g++) {
        let p = perm, t = twist;
        for (let k = 0; k < 3 && !found; k++) {
          p = permMove[p * 3 + g];
          t = twistMove[t * 3 + g];
          if (dist[p * TWISTS + t] !== d - 1) continue;
          moves.push(FACES[g] + SUFFIX[k]);
          perm = p;
          twist = t;
          found = true;
        }
      }
      if (!found) throw new Error('2×2 solver failed');
    }
    if (!Cube.cornersHome(Cube.apply(Cube.clone(st), moves))) throw new Error('2×2 solver failed');
    return { steps: moves.length ? [{ stage: 1, front: 'F', moves, abs: moves }] : [] };
  }

  function stats() {
    finish();
    return { positions: tail, max: counts.length - 1, counts: counts.slice() };
  }

  window.Two = { work, ready, solve, stats };
})();
