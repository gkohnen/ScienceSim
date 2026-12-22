// Rabbits and foxes: the meadow, with no drawing.
// A grid of grass cells with rabbits and foxes on it. Time moves in steps.
// The edges wrap round: walk off one side and you come back on the other.
// Every random choice comes from a seed, so the same seed gives the same story.
const Ecosystem = (() => {
  'use strict';

  const DEFAULTS = Object.freeze({
    // The meadow
    W: 60,                     // cells across
    H: 35,                     // cells down
    grassStart: 0.6,           // grass in every cell at the start (0 = bare, 1 = full)
    grassGrowth: 0.12,         // regrowth per step, fastest when a cell is half full
    grassReseed: 0.0018,       // a little regrowth even on bare ground (seeds blow in)

    // Rabbits
    rabbits: 120,              // how many at the start
    rabbitStartEnergy: 4,      // about this much each, give or take half
    rabbitLooks: 2,            // nearby cells a rabbit looks at before moving
    rabbitRestless: 0.05,      // its own cell seems this much less green than it is
    rabbitBite: 0.9,           // most grass eaten in one step
    rabbitBiteShare: 0.6,      // never more than this share of the grass in the cell
    rabbitEnergyPerGrass: 4,
    rabbitEnergyPerStep: 0.9,  // used up by living; at zero the rabbit starves
    rabbitMaxEnergy: 20,
    rabbitBirthEnergy: 3,      // needs more than this to have a baby
    rabbitBirthChance: 0.068,  // per step; parent and baby share the energy

    // Foxes
    foxes: 40,
    foxStartEnergy: 18,        // about this much each, give or take half
    foxStride: 2,              // cells a fox can wander each way in one step
    foxCatchChance: 0.6,       // chance of catching a rabbit in the same cell
    foxEnergyPerRabbit: 27,
    foxEnergyPerStep: 1.1,
    foxMaxEnergy: 80,
    foxBirthEnergy: 4,
    foxBirthChance: 0.03,
    addedFoxEnergy: 20,        // energy of foxes brought in by addFoxes

    // Dry summer
    drySteps: 48,              // how long it lasts
    dryGrowth: 0.5,            // grass grows at this share of its usual speed
  });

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

  // A new animal. px, py is where it was before the last step (for smooth drawing).
  const animal = (world, x, y, e) => ({ id: world.nextId++, x, y, px: x, py: y, e });

  function randomAnimal(world, energy) {
    const x = world.random() * world.W | 0;
    const y = world.random() * world.H | 0;
    return animal(world, x, y, energy);
  }

  const noEvents = () => ({ eaten: [], starved: [], foxesStarved: [] });

  function create(seed, options) {
    const p = Object.assign({}, DEFAULTS, options);
    const world = {
      p,
      random: generator(seed),
      nextId: 1,
      W: p.W,
      H: p.H,
      t: 0,
      grass: new Float64Array(p.W * p.H).fill(p.grassStart),
      rabbits: [],
      foxes: [],
      eaten: 0,
      starved: 0,
      foxesStarved: 0,
      dry: 0,
      last: noEvents(),
    };
    // Starting animals get uneven energy, so they don't all starve or breed together.
    const uneven = (energy) => energy * (0.5 + world.random());
    for (let i = 0; i < p.rabbits; i++) {
      const a = randomAnimal(world, 0);
      a.e = uneven(p.rabbitStartEnergy);
      world.rabbits.push(a);
    }
    for (let i = 0; i < p.foxes; i++) {
      const f = randomAnimal(world, 0);
      f.e = uneven(p.foxStartEnergy);
      world.foxes.push(f);
    }
    return world;
  }

  function growGrass(world) {
    const { p, grass } = world;
    let speed = 1;
    if (world.dry > 0) {
      world.dry--;
      speed = p.dryGrowth;
    }
    for (let i = 0; i < grass.length; i++) {
      const g = grass[i];
      grass[i] = g + speed * (p.grassGrowth * g * (1 - g) + p.grassReseed * (1 - g));
    }
  }

  // Each rabbit moves to the greenest cell it looks at, eats, and may starve or breed.
  function moveRabbits(world) {
    const { p, W, H, grass, random } = world;
    const alive = [];
    for (const a of world.rabbits) {
      a.px = a.x;
      a.py = a.y;
      let bestX = a.x, bestY = a.y;
      let best = grass[a.y * W + a.x] - p.rabbitRestless;
      for (let k = 0; k < p.rabbitLooks; k++) {
        const x = (a.x + (random() * 3 | 0) - 1 + W) % W;
        const y = (a.y + (random() * 3 | 0) - 1 + H) % H;
        if (grass[y * W + x] > best) {
          best = grass[y * W + x];
          bestX = x;
          bestY = y;
        }
      }
      a.x = bestX;
      a.y = bestY;

      const i = a.y * W + a.x;
      const bite = Math.min(p.rabbitBite,
        (p.rabbitMaxEnergy - a.e) / p.rabbitEnergyPerGrass,
        grass[i] * p.rabbitBiteShare);
      if (bite > 0) {
        grass[i] -= bite;
        a.e += bite * p.rabbitEnergyPerGrass;
      }

      a.e -= p.rabbitEnergyPerStep;
      if (a.e <= 0) {
        world.starved++;
        world.last.starved.push({ x: a.x, y: a.y });
        continue;
      }
      alive.push(a);
      if (a.e > p.rabbitBirthEnergy && random() < p.rabbitBirthChance) {
        a.e /= 2;
        alive.push(animal(world, a.x, a.y, a.e));
      }
    }
    world.rabbits = alive;
  }

  // A fox with a rabbit in its cell stays there; otherwise it wanders.
  // Then it tries to catch a rabbit where it is, and may starve or breed.
  function moveFoxes(world) {
    const { p, W, H, random } = world;

    const inCell = new Map(); // cell number -> rabbits there
    for (const a of world.rabbits) {
      const i = a.y * W + a.x;
      const list = inCell.get(i);
      if (list) list.push(a); else inCell.set(i, [a]);
    }

    const stride = () => (random() * (2 * p.foxStride + 1) | 0) - p.foxStride;
    const caught = new Set();
    const alive = [];
    for (const f of world.foxes) {
      f.px = f.x;
      f.py = f.y;
      const here = inCell.get(f.y * W + f.x);
      if (!here || !here.length) {
        f.x = (f.x + stride() + W) % W;
        f.y = (f.y + stride() + H) % H;
      }

      const prey = inCell.get(f.y * W + f.x);
      if (prey && prey.length && random() < p.foxCatchChance) {
        const a = prey.pop();
        caught.add(a);
        world.eaten++;
        world.last.eaten.push({ x: a.x, y: a.y });
        f.e = Math.min(p.foxMaxEnergy, f.e + p.foxEnergyPerRabbit);
      }

      f.e -= p.foxEnergyPerStep;
      if (f.e <= 0) {
        world.foxesStarved++;
        world.last.foxesStarved.push({ x: f.x, y: f.y });
        continue;
      }
      alive.push(f);
      if (f.e > p.foxBirthEnergy && random() < p.foxBirthChance) {
        f.e /= 2;
        alive.push(animal(world, f.x, f.y, f.e));
      }
    }
    world.foxes = alive;
    if (caught.size) world.rabbits = world.rabbits.filter((a) => !caught.has(a));
  }

  // One step of time: grass grows, then rabbits move, then foxes.
  function step(world) {
    world.last = noEvents();
    growGrass(world);
    moveRabbits(world);
    moveFoxes(world);
    world.t++;
  }

  function removeFoxes(world) {
    world.foxes = [];
  }

  function addFoxes(world, n = 20) {
    for (let i = 0; i < n; i++) world.foxes.push(randomAnimal(world, world.p.addedFoxEnergy));
  }

  function drySummer(world) {
    world.dry = world.p.drySteps;
  }

  // How green the whole meadow is, 0 to 1.
  function grassMean(world) {
    let sum = 0;
    for (const g of world.grass) sum += g;
    return sum / world.grass.length;
  }

  // ---------- Finding the ups and downs in a population series ----------

  // Moving average over halfWidth steps each side (shorter at the two ends).
  function smooth(series, halfWidth) {
    return series.map((_, i) => {
      const from = Math.max(0, i - halfWidth);
      const to = Math.min(series.length - 1, i + halfWidth);
      let sum = 0;
      for (let j = from; j <= to; j++) sum += series[j];
      return sum / (to - from + 1);
    });
  }

  // Indexes of the peaks. A high point counts only once the series has then
  // fallen by the share `drop` of it (0.25 = a quarter), so small wiggles don't.
  function peaks(series, drop) {
    const found = [];
    let climbing = true;
    let best = series[0], at = 0; // highest (or lowest) value of this stretch
    for (let i = 1; i < series.length; i++) {
      const v = series[i];
      if (climbing) {
        if (v > best) {
          best = v;
          at = i;
        } else if (v < best * (1 - drop)) {
          found.push(at);
          climbing = false;
          best = v;
        }
      } else if (v < best) {
        best = v;
      } else if (v > best / (1 - drop)) {
        climbing = true;
        best = v;
        at = i;
      }
    }
    return found;
  }

  return { DEFAULTS, create, step, removeFoxes, addFoxes, drySummer, grassMean, smooth, peaks };
})();
