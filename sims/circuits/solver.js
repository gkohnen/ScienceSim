// Circuit solver, with no drawing and no knowledge of the grid. It works out the
// voltage at every node and the current in every edge (Kirchhoff's laws, by nodal
// analysis), for any layout. An edge {a, b, R, E} joins nodes a and b: R is in
// ohms, E (volts) pushes current from a to b. Currents are positive from a to b.
const Solver = (() => {
  'use strict';

  // Edges that cannot carry current: same node at both ends, or no sensible R.
  const usable = (e) => e.a !== e.b && e.R > 0 && Number.isFinite(e.R);
  const emf = (e) => (Number.isFinite(e.E) ? e.E : 0);

  // Which separate part of the circuit each node belongs to (a node number).
  function parts(n, edges) {
    const up = Array.from({ length: n }, (_, i) => i);
    const root = (i) => {
      while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; }
      return i;
    };
    for (const e of edges) if (usable(e)) up[root(e.a)] = root(e.b);
    return up.map((_, i) => root(i));
  }

  // Gaussian elimination with row swaps. M has one extra column: the right side.
  function eliminate(M, n) {
    for (let c = 0; c < n; c++) {
      let q = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[q][c])) q = r;
      [M[c], M[q]] = [M[q], M[c]];
      for (let r = c + 1; r < n; r++) {
        const k = M[r][c] / M[c][c];
        if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }

  function solve(n, edges) {
    const part = parts(n, edges);
    const M = Array.from({ length: n }, () => new Array(n + 1).fill(0));
    for (const e of edges) {
      if (!usable(e)) continue;
      const { a, b } = e, g = 1 / e.R, push = emf(e) * g;
      M[a][a] += g;
      M[b][b] += g;
      M[a][b] -= g;
      M[b][a] -= g;
      M[a][n] -= push;
      M[b][n] += push;
    }
    // Only voltage differences matter, so each separate part gets one node at 0 V.
    for (let i = 0; i < n; i++) {
      if (part[i] !== i) continue;
      M[i].fill(0);
      for (let k = 0; k < n; k++) M[k][i] = 0;
      M[i][i] = 1;
    }
    const V = eliminate(M, n);
    const I = edges.map((e) => (usable(e) ? (V[e.a] - V[e.b] + emf(e)) / e.R : 0));
    return { V, I, part };
  }

  // The two laws to check: current in = current out, power supplied = power used.
  function audit(n, edges, sol) {
    const net = new Array(n).fill(0);
    let supplied = 0, used = 0;
    edges.forEach((e, i) => {
      const I = sol.I[i];
      if (!I) return;
      net[e.a] -= I;
      net[e.b] += I;
      supplied += emf(e) * I;
      used += I * I * e.R;
    });
    return { junction: net.reduce((m, x) => Math.max(m, Math.abs(x)), 0), supplied, used };
  }

  return { solve, audit };
})();
