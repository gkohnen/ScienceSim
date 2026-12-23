// Hide and survive: the beetles, with no drawing.
// Each beetle has one feature, its shade: 0 is darkest, 1 is lightest.
// A shade never changes. A bird catches some beetles, and the survivors have
// young that look almost like them.
// Every random choice comes from a seed, so the same seed gives the same story.
const Beetles = (() => {
  'use strict';

  const DEFAULTS = Object.freeze({
    count: 40,        // beetles at the start of every round
    autoCatch: 20,    // how many the automatic bird takes in one round
    minLeft: 10,      // no more can be caught once only this many are left
    mutation: 0.05,   // typical difference between a young one and its parent
    edge: 0.3,        // near the darkest and lightest shade it shrinks, but never below this share
    floor: 0.02,      // even a perfectly hidden beetle can be found
    power: 2,         // how quickly standing out makes a beetle easier to find
    sameShade: 0.5,   // everyone's shade when all start identical
  });

  // Shade of each background. Moss is deliberately not 0.5: the starting average
  // is 0.5, so there would be nothing for the group to move towards.
  const BACKGROUNDS = Object.freeze({ bark: 0.18, moss: 0.38, sand: 0.82 });

  // Small seeded random number generator (mulberry32): numbers from 0 to 1.
  function generator(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const beetle = (world, shade, parent) => ({ id: world.nextId++, shade, parent });

  // options.start: 'different' (default) or 'same'. Other options replace DEFAULTS.
  function create(seed, options) {
    const p = Object.assign({}, DEFAULTS, options);
    const world = { p, random: generator(seed), nextId: 1, generation: 0, beetles: [], caught: [] };
    for (let i = 0; i < p.count; i++) {
      // 'different': spread evenly from dark to light, with a little jitter.
      const shade = p.start === 'same' ? p.sameShade : (i + world.random()) / p.count;
      world.beetles.push(beetle(world, shade, null));
    }
    return world;
  }

  // How much a beetle stands out from the background.
  const contrast = (shade, background) => Math.abs(shade - background);

  // The beetle the automatic bird catches next (it stays until take() is called).
  // A blind bird finds them all equally easily.
  function pick(world, background, blind) {
    const { beetles, p, random } = world;
    if (!beetles.length) return null;
    if (blind) return beetles[random() * beetles.length | 0];
    const weights = beetles.map((b) => p.floor + contrast(b.shade, background) ** p.power);
    let r = random() * weights.reduce((sum, w) => sum + w, 0);
    for (let i = 0; i < beetles.length; i++) {
      r -= weights[i];
      if (r < 0) return beetles[i];
    }
    return beetles[beetles.length - 1];
  }

  // Catch one beetle. False if it isn't there, or too few are left.
  function take(world, id) {
    if (world.beetles.length <= world.p.minLeft) return false;
    const i = world.beetles.findIndex((b) => b.id === id);
    if (i < 0) return false;
    world.caught.push(world.beetles.splice(i, 1)[0]);
    return true;
  }

  // One round of the automatic bird. Returns the beetles it caught.
  function autoRound(world, background, blind) {
    const taken = [];
    for (let i = 0; i < world.p.autoCatch; i++) {
      const b = pick(world, background, blind);
      if (!b || !take(world, b.id)) break;
      taken.push(b);
    }
    return taken;
  }

  // A normal (bell curve) random number, clipped to -3 ... 3.
  function normal(random) {
    const g = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return Math.max(-3, Math.min(3, g));
  }

  // The shade of a young beetle. exact: a perfect copy of the parent.
  // Nothing is darker than 0 or lighter than 1. Steps that bounce off the ends at
  // full size would push dark families lighter even with a blind bird, so near the
  // ends the steps shrink. If they shrank to nothing, the group could get stuck
  // there for ever. With edge = 0.3 neither happens (tested both ways).
  function inherit(world, shade, exact) {
    const m = world.p.mutation;
    if (exact || !m) return shade;
    const room = Math.min(shade, 1 - shade); // to the nearest end
    const step = m * Math.max(world.p.edge, Math.min(1, room / (3 * m)));
    const next = shade + step * normal(world.random);
    return next < 0 ? -next : next > 1 ? 2 - next : next;
  }

  // The survivors have young, which replace them. Each survivor has the same
  // number; the places still missing are shared out by lot, at most one extra each.
  function breed(world, exact) {
    const parents = world.beetles;
    if (!parents.length) return [];
    const each = Math.floor(world.p.count / parents.length);
    let extra = world.p.count - each * parents.length;
    const young = [];
    for (let i = 0; i < parents.length; i++) {
      // Drawing lots: this gives exactly `extra` winners, each equally likely.
      const lucky = world.random() * (parents.length - i) < extra;
      if (lucky) extra--;
      for (let k = each + (lucky ? 1 : 0); k > 0; k--) {
        young.push(beetle(world, inherit(world, parents[i].shade, exact), parents[i].id));
      }
    }
    world.beetles = young;
    world.caught = [];
    world.generation++;
    return young;
  }

  // Average shade. Measured from the first one, so identical shades give exactly that shade.
  function mean(list) {
    if (!list.length) return NaN;
    const first = list[0].shade;
    return first + list.reduce((sum, b) => sum + (b.shade - first), 0) / list.length;
  }

  // How different the shades are (sample standard deviation).
  function spread(list) {
    if (list.length < 2) return 0;
    const m = mean(list);
    return Math.sqrt(list.reduce((sum, b) => sum + (b.shade - m) ** 2, 0) / (list.length - 1));
  }

  // How many beetles fall in each of `bins` equal steps from dark to light.
  function histogram(list, bins) {
    const counts = new Array(bins).fill(0);
    for (const b of list) counts[Math.min(bins - 1, Math.floor(b.shade * bins))]++;
    return counts;
  }

  // n beetles evenly spaced from the darkest to the lightest.
  function sample(list, n) {
    const sorted = list.slice().sort((a, b) => a.shade - b.shade);
    if (sorted.length <= n) return sorted;
    if (n < 2) return n === 1 ? [sorted[sorted.length >> 1]] : [];
    return Array.from({ length: n }, (_, i) => sorted[Math.round(i * (sorted.length - 1) / (n - 1))]);
  }

  // ---------- Colours ----------

  // Colours are worked out in CIE L*a*b* (white point D65), where L* is how light
  // a colour looks. Lightness rises evenly with the shade, so shades differ even
  // for someone who doesn't see the hues.
  const WHITE = [0.95047, 1, 1.08883];

  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fInverse = (v) => (v ** 3 > 216 / 24389 ? v ** 3 : (116 * v - 16) * 27 / 24389);

  function lab(rgb) {
    const [r, g, b] = rgb.map((c) => linear(c / 255));
    const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / WHITE[0]);
    const y = f((0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / WHITE[1]);
    const z = f((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / WHITE[2]);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  // [shade, a*, b*] at a few points; in between, a* and b* change steadily.
  const ANCHORS = [[0, '#2b2320'], [0.18, '#574235'], [0.38, '#5f7238'], [0.82, '#dcc697'], [1, '#f8f0dd']]
    .map(([shade, hex]) => {
      const [, a, b] = lab([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
      return [shade, a, b];
    });

  // The colour of a shade as [r, g, b], each 0 to 255.
  function color(shade) {
    const s = Math.max(0, Math.min(1, shade));
    let i = 1;
    while (i < ANCHORS.length - 1 && s > ANCHORS[i][0]) i++;
    const [s0, a0, b0] = ANCHORS[i - 1];
    const [s1, a1, b1] = ANCHORS[i];
    const k = (s - s0) / (s1 - s0);
    const fy = (15 + 80 * s + 16) / 116;
    const x = WHITE[0] * fInverse(fy + (a0 + k * (a1 - a0)) / 500);
    const y = WHITE[1] * fInverse(fy);
    const z = WHITE[2] * fInverse(fy - (b0 + k * (b1 - b0)) / 200);
    return [
      3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
      -0.9692660 * x + 1.8760108 * y + 0.0415560 * z,
      0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
    ].map((c) => Math.round(255 * gamma(Math.max(0, Math.min(1, c)))));
  }

  // L* of an [r, g, b] colour.
  const lightness = (rgb) => lab(rgb)[0];

  return {
    DEFAULTS, BACKGROUNDS, create, contrast, pick, take, autoRound, inherit, breed,
    mean, spread, histogram, sample, color, lightness,
  };
})();
