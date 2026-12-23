// See the sound: the physics of a note, an echo, a storm and thinning air, with no drawing
// and no audio, so it can be tested alone. SI units everywhere (metres, seconds, Hz).
const Wave = (() => {
  'use strict';

  const C = 343;          // speed of sound in air at 20 °C, m/s
  const SLOW = 500;       // the picture runs this many times slower than the sound
  const F_MIN = 220;
  const F_MAX = 880;
  const VIEW_AMP = 0.04;  // largest drawn wobble, m (far bigger than real, so it can be seen)

  // One octave of white keys. n counts semitones from A4 (440 Hz).
  const KEYS = [['c4', 'C', -9], ['d4', 'D', -7], ['e4', 'E', -5], ['f4', 'F', -4],
                ['g4', 'G', -2], ['a4', 'A', 0], ['b4', 'B', 2], ['c5', 'C', 3]]
    .map(([id, letter, n]) => ({ id, letter, n, f: 440 * 2 ** (n / 12) }));

  const wavelength = (f) => C / f;
  const echoTime = (d) => 2 * d / C;      // there and back
  const thunderTime = (d) => d / C;       // one way
  // Three answers, shortest first. 'way' is the tempting mistake: one way only. The order (0, 1
  // or 2) is the place of the right answer, so that it isn't always the same button.
  const ECHO_ORDERS = [
    [['right', 1], ['long', 2], ['longer', 3]],
    [['way', 0.5], ['right', 1], ['long', 2]],
    [['short', 0.25], ['way', 0.5], ['right', 1]],
  ];
  const echoChoices = (d, order) => ECHO_ORDERS[order].map(([id, part]) => ({ id, s: part * echoTime(d) }));
  // Never the same order twice in a row.
  const newOrder = (last, rng = Math.random) => (last + 1 + Math.min(1, Math.floor(rng() * 2))) % 3;

  // ---------- Thinning air ----------

  const clamp01 = (x) => (x > 0 ? Math.min(x, 1) : 0);   // also turns NaN into 0

  // For the same loudspeaker movement, the pressure of the sound goes with the air's density.
  const airGain = (air) => clamp01(air);
  const airDb = (air) => 20 * Math.log10(airGain(air));  // -Infinity with no air

  // A pump takes the same share of what is left each time, so the slider is logarithmic:
  // six powers of ten, then really nothing.
  const DECADES = 6;
  function pumpAir(position) {
    const p = clamp01(position);
    return p >= 1 ? 0 : 10 ** (-DECADES * p);
  }
  function pumpPosition(air) {
    const a = clamp01(air);
    return a === 0 ? 1 : Math.min(1, -Math.log10(a) / DECADES) + 0;  // + 0: no "-0"
  }

  // ---------- Storm ----------

  const STORM_MIN = 700, STORM_MAX = 3500, STORM_STEP = 100;

  // A distance in m, never the same as the last one.
  function newStorm(rng = Math.random, last) {
    const all = [];
    for (let d = STORM_MIN; d <= STORM_MAX; d += STORM_STEP) if (d !== last) all.push(d);
    return all[Math.min(all.length - 1, Math.floor(rng() * all.length))];
  }

  // Three distances in km, smallest first: the right one, the mistake "1 second = 1 km",
  // and one about half or about 1.7 times the right one.
  function stormChoices(d, rng = Math.random) {
    const tenth = (x) => Math.round(x * 10) / 10;
    const km = d / 1000;
    const other = km * (rng() < 0.5 ? 0.5 : 1.7);
    return [tenth(km), tenth(thunderTime(d)), tenth(other)].sort((a, b) => a - b);
  }

  // ---------- The loudspeaker and the air in front of it ----------

  const DT = 20e-6;       // step, s of SOUND time
  const REACH = 2.2;      // longest tube, m
  const EASE = 0.15;      // the loudspeaker starts and stops softly: time constant, s of PICTURE time
  const STILL = 1e-4;     // an amplitude this small is no movement at all

  // Every bit of air repeats what the loudspeaker did x/C seconds earlier. So it is enough to
  // remember the loudspeaker's last few milliseconds: that is a real travelling wave.
  function createSource() {
    const N = Math.ceil(REACH / C / DT) + 4;
    const sh = new Float64Array(N), ph = new Float64Array(N);   // displacement and pressure history
    const k = 1 - Math.exp(-DT * SLOW / EASE);
    let head = 0;          // newest sample
    let left = 0;          // sound time not yet used up by a whole step
    let phase = 0;
    let level = 0;         // present amplitude
    let freq = 440, amp = 1, running = false;
    let still = N;         // how many of the newest samples are exactly at rest

    function step() {
      phase = (phase + 2 * Math.PI * freq * DT) % (2 * Math.PI);
      const target = running ? amp : 0;
      level += (target - level) * k;
      if (target === 0 && level < STILL) level = 0;
      head = (head + 1) % N;
      sh[head] = level * Math.sin(phase);   // positive = away from the loudspeaker
      ph[head] = level * Math.cos(phase);   // highest where the air is most crowded (-ds/dx)
      still = level === 0 ? Math.min(N, still + 1) : 0;
    }

    function advance(pictureSeconds) {
      if (!(pictureSeconds > 0)) return;
      left += pictureSeconds / SLOW;
      while (left >= DT) { left -= DT; step(); }
    }

    // How many steps ago the air at x copies. Reading between two steps, one step behind,
    // makes the motion smooth and the same at any frame rate.
    const stepsAgo = (x) => Math.min(Math.max(x, 0), REACH) / C / DT + 1 - left / DT;

    function read(history, x) {
      const back = stepsAgo(x);
      const i = Math.floor(back), f = back - i;
      return history[(head - i + N) % N] * (1 - f) + history[(head - i - 1 + N) % N] * f;
    }

    const sAt = (x) => read(sh, x);
    const pAt = (x) => read(ph, x);

    return {
      setFreq(f) { if (f > 0 && Number.isFinite(f)) freq = f; },
      setAmp(a) { amp = clamp01(a); },
      on() { running = true; },
      off() { running = false; },
      get running() { return running; },
      reset() {
        sh.fill(0); ph.fill(0);
        head = 0; left = 0; phase = 0; level = 0; still = N;
        running = false;
      },
      advance,
      at: (x) => ({ s: sAt(x), p: pAt(x) }),
      sAt,
      pAt,
      get coneS() { return sAt(0); },
      quiet(xMax = REACH) {
        if (running && amp > 0) return false;   // about to move, even before the first step
        const oldest = Math.floor(stepsAgo(xMax)) + 1;
        return level === 0 && still > oldest;
      },
    };
  }

  return {
    C, SLOW, F_MIN, F_MAX, VIEW_AMP, KEYS,
    wavelength, echoTime, thunderTime, echoChoices, newOrder,
    airGain, airDb, pumpAir, pumpPosition,
    newStorm, stormChoices, createSource,
  };
})();
