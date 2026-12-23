// Lift an elephant: the physics of three simple machines, with no drawing.
// SI units everywhere. A slow lift, no friction, weightless beam, ropes and pulleys.
// Needs BODIES (assets/js/bodies.js).
const Machines = (() => {
  'use strict';

  const CHILD = 30;                          // kg
  const LOADS = { baby: 100, adult: 5000 };  // elephants, kg
  const PUSH = CHILD * BODIES.earth.g;       // the child's muscle force, N: the same on every planet
  const HEIGHT = 1;                          // pulleys and ramp lift by this, m
  const SEAT_TRAVEL = 1.5;                   // most a seesaw end moves up or down, m
  const MAX_TILT = 20;                       // seesaw, degrees
  const TOL = 0.0003;                        // seesaw: turning effects this close are balanced (166.7 m, not 166.6 m)
  const PITCH = 105;                         // football pitch, m
  const G = 6.6743e-11;                      // gravitational constant, m³/(kg·s²)
  const LIGHT_YEAR = 9.4607e15;              // m
  const EPS = 1e-9;                          // rounding noise only

  // What the page offers. Lengths are on a 0.1 m grid.
  const SETTINGS = {
    seesaw: {
      // a: elephant to pivot, s: elephant to child, b = s - a: child to pivot
      baby: {
        a: { min: 0.5, max: 2, step: 0.1, start: 2 },
        s: { min: 1.5, max: 6, step: 0.1, start: 4 },
        minB: 0.5,
      },
      adult: { a: 1, b: { min: 5, max: 200, step: 1, fine: 0.1, start: 10 } },
    },
    pulleys: {
      baby: { ropes: [1, 2, 4, 6], start: 1 },
      adult: { ropes: [1, 2, 4, 6], extra: 167, start: 1 },
    },
    ramp: {
      baby: { min: 1.5, max: 10, step: 0.1, start: 2 },
      adult: { min: 10, max: 200, step: 1, fine: 0.1, start: 20 },
    },
  };

  const tenth = (x) => Math.round(x * 10) / 10;

  // ---------- The machines ----------

  function seesaw({ mass, a, b, g }) {
    const load = mass * g;
    const force = CHILD * g;
    const r = (CHILD * b) / (mass * a); // child's turning effect / elephant's
    let outcome = r > 1 ? 'child-down' : 'elephant-down';
    if (Math.abs(r - 1) <= TOL + EPS) outcome = 'balanced';

    // The end that moves furthest stops at SEAT_TRAVEL or at MAX_TILT.
    const childDist = Math.min(SEAT_TRAVEL, b * Math.sin(MAX_TILT * Math.PI / 180), SEAT_TRAVEL * b / a);
    const loadDist = childDist * a / b;

    const childFalls = outcome !== 'elephant-down';
    const workIn = childFalls ? force * childDist : load * loadDist;
    const workLift = childFalls ? load * loadDist : force * childDist;
    const speed = outcome === 'balanced' ? 0 : workIn - workLift;

    // A balanced beam a hair short of enough reads 'balanced' but does not count as working.
    return { works: r >= 1 - EPS, outcome, load, force, childDist, loadDist, workIn, workLift, speed };
  }

  // Pulleys and ramp: the child's end moves `path` while the elephant rises HEIGHT.
  function pushed(load, force, path) {
    const works = force <= PUSH * (1 + EPS);
    const childDist = works ? path : 0;
    const loadDist = works ? HEIGHT : 0;
    return {
      works,
      outcome: works ? 'lifts' : 'stuck',
      load,
      force,
      childDist,
      loadDist,
      workIn: force * childDist,
      workLift: load * loadDist,
      speed: 0,
    };
  }

  function pulleys({ mass, ropes, g }) {
    return pushed(mass * g, mass * g / ropes, ropes * HEIGHT);
  }

  function ramp({ mass, length, g }) {
    return pushed(mass * g, mass * g * HEIGHT / length, length);
  }

  // ---------- Questions about the machines ----------

  // First value on the 0.1 grid from min to max that passes, or null.
  function firstTenth(min, max, ok) {
    for (let i = Math.round(min * 10); i <= Math.round(max * 10); i++) {
      if (ok(i / 10)) return i / 10;
    }
    return null;
  }

  // Smallest offered setting that lifts: {a, b, s}, {ropes} or {length}; null if none does.
  function shortest({ machine, load, g }) {
    const mass = LOADS[load];
    const set = SETTINGS[machine][load];

    if (machine === 'pulleys') {
      const offered = set.extra ? [...set.ropes, set.extra] : set.ropes;
      const ropes = offered.find((n) => pulleys({ mass, ropes: n, g }).works);
      return ropes === undefined ? null : { ropes };
    }
    if (machine === 'ramp') {
      const length = firstTenth(set.min, set.max, (x) => ramp({ mass, length: x, g }).works);
      return length === null ? null : { length };
    }
    if (load === 'adult') {
      const b = firstTenth(set.b.min, set.b.max, (x) => seesaw({ mass, a: set.a, b: x, g }).works);
      return b === null ? null : { a: set.a, b, s: tenth(set.a + b) };
    }
    let found = null;
    firstTenth(set.s.min, set.s.max, (s) => {
      const a = firstTenth(set.a.min, Math.min(set.a.max, tenth(s - set.minB)),
        (x) => seesaw({ mass, a: x, b: tenth(s - x), g }).works);
      if (a === null) return false;
      found = { a, b: tenth(s - a), s };
      return true;
    });
    return found;
  }

  // The exact answer, not limited to what the page offers:
  // ropes (whole number), ramp length (m), or the child's arm b (m) with the elephant 1 m out.
  function needed({ machine, load, g }) {
    const mass = LOADS[load];
    if (machine === 'pulleys') return Math.ceil(mass * g / PUSH - EPS);
    if (machine === 'ramp') return mass * g * HEIGHT / PUSH;
    return mass / CHILD; // seesaw: gravity cancels
  }

  // A thought experiment: a lever that lifts the Earth's mass, as if it were a weight here.
  function archimedes({ person = 60, lift = 0.001 } = {}) {
    const earthMass = BODIES.earth.GM * 1e9 / G; // GM is in km³/s²
    const distance = earthMass * lift / person;
    return { earthMass, distance, lightYears: distance / LIGHT_YEAR };
  }

  return {
    CHILD, LOADS, PUSH, HEIGHT, SEAT_TRAVEL, MAX_TILT, TOL, PITCH, G, LIGHT_YEAR, SETTINGS,
    tenth, seesaw, pulleys, ramp, shortest, needed, archimedes,
  };
})();
