// Gear workshop: rows of wheels, the bike, the clock and the very slow chain, with no drawing.
// SI units everywhere. No friction. Teeth passed is the master variable: every angle follows
// from it, so nothing accumulates rounding errors.
const Trains = (() => {
  'use strict';

  const G = 9.81;                            // m/s²

  const BIKE = {
    mass: 40,                                // child and bike, kg
    slope: 0.1,                              // 1 m up per 10 m of road
    wheel: 2.0,                              // m around
    arm: 0.15,                               // pedal arm, m
    road: 100,                               // m
    fronts: [32, 48],                        // teeth
    backs: [16, 24, 32],
    speed: 2,                                // m/s
    childMass: 30,                           // kg
  };

  const ROW_SIZES = [8, 10, 16, 24];
  const MAX_ROW = 5;
  const CLOCK_SIZES = [8, 10, 16, 24, 30, 32, 48];
  const CLOCK_EACH = 2;                      // of each size in the box
  const YEAR = 365.25 * 86400;               // s
  const UNIVERSE = 13.8e9;                   // its age, years
  const PAIR = { small: 8, big: 80 };        // each pair is 10 times slower
  const MAX_PAIRS = 18;

  // ---------- Wheels ----------

  // Wheels in a row, each meshing with the next. Speed and moment are compared with the first.
  function row(teeth) {
    return teeth.map((n, i) => ({
      teeth: n,
      dir: i % 2 === 0 ? 1 : -1,
      speed: teeth[0] / n,                   // turns per turn of the first wheel
      moment: n / teeth[0],
    }));
  }

  // Teeth that must pass for the slowest (biggest) wheel to turn exactly once.
  const slowestTurn = (teeth) => Math.max(...teeth);

  const ratio = (driving, driven) => driven / driving;

  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));

  // When are the painted teeth of two meshing wheels side by side again?
  function meetAgain(a, b) {
    const teeth = a * b / gcd(a, b);
    return { teeth, turnsA: teeth / a, turnsB: teeth / b };
  }

  // ---------- The bike ----------

  // ratio: back wheel turns per pedal turn. force: average along the pedal circle, N.
  function bike({ front, back, hill }) {
    const gear = front / back;
    const wheelTurns = BIKE.road / BIKE.wheel;
    const pedalTurns = wheelTurns * back / front;
    const circle = 2 * Math.PI * BIKE.arm;   // one turn of the pedal, m
    const weight = BIKE.mass * G;
    const roadForce = hill ? weight * BIKE.slope : 0;
    // Balance of the two moments: what the road asks for during one pedal turn.
    const force = roadForce * (gear * BIKE.wheel) / circle;
    const pedalPath = pedalTurns * circle;
    const rise = hill ? BIKE.road * BIKE.slope : 0;
    return {
      ratio: gear,
      pedalTurns,
      wheelTurns,
      roadForce,
      force,
      pedalPath,
      rise,
      workIn: force * pedalPath,
      workOut: weight * rise,
      seconds: BIKE.road / BIKE.speed,
      standing: 2 * BIKE.childMass * G / Math.PI, // most a child averages by standing on the pedals
    };
  }

  // ---------- The clock ----------

  // a (on the minute hand) drives b; c sits on b's axle and drives d (on the hour hand).
  function clock([a, b, c, d]) {
    const slower = (b / a) * (d / c);
    return {
      total: a + b + c + d,
      ratio: slower,
      hourTurns: 12 / slower,                // while the minute hand turns 12 times
      works: b * d === 12 * a * c,           // whole numbers, so exact
      sameCentre: a + b === c + d,           // hour wheel on the minute hand's axle
      sameDirection: true,                   // two meshes: turned round twice
    };
  }

  const clockAllowed = (sizes) =>
    sizes.every((n) => sizes.filter((m) => m === n).length <= CLOCK_EACH);

  // Every working [a, b, c, d] the box allows, fewest teeth first.
  function clockSolutions() {
    const found = [];
    for (const a of CLOCK_SIZES) {
      for (const b of CLOCK_SIZES) {
        for (const c of CLOCK_SIZES) {
          for (const d of CLOCK_SIZES) {
            const set = [a, b, c, d];
            if (clockAllowed(set) && clock(set).works) found.push(set);
          }
        }
      }
    }
    return found.sort((p, q) => clock(p).total - clock(q).total);
  }

  const fewest = () => clock(clockSolutions()[0]).total;

  // ---------- The very slow chain ----------

  // The first wheel turns once a second: how long until the last one has turned once?
  function slow(pairs) {
    const seconds = 10 ** pairs;
    const years = seconds / YEAR;
    return { seconds, years, beatsUniverse: years > UNIVERSE };
  }

  function firstBeyondUniverse() {
    let pairs = 0;
    while (!slow(pairs).beatsUniverse) pairs++;
    return pairs;
  }

  const slowTurned = (pairs, elapsedSeconds) => elapsedSeconds / 10 ** pairs;

  return {
    G, BIKE, ROW_SIZES, MAX_ROW, CLOCK_SIZES, CLOCK_EACH, YEAR, UNIVERSE, PAIR, MAX_PAIRS,
    row, slowestTurn, ratio, meetAgain, bike, clock, clockAllowed, clockSolutions, fewest,
    slow, firstBeyondUniverse, slowTurned,
  };
})();
