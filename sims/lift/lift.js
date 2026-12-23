// Lift an elephant: the page. The physics is in machines.js, the characters in art.js.
(() => {
  'use strict';

  const { LOADS, PUSH, SETTINGS, DOOR, HEIGHT, PITCH, LIGHT_YEAR, tenth } = Machines;
  const SIZE = LiftArt.SIZE;
  const EARTH = BODIES.earth;
  const PLACES = Object.values(BODIES).filter((b) => b.id !== 'sun');
  const ORANGE = '#ff9f0a', TEAL = '#2ee6c8', WHITE = '#e8ecf8', SOFT = '#aab4d0', ROPE = '#d8c08a';
  const PIVOT_H = 1.6;                                 // seesaw, m
  const MOON_DIST = 3.844e8, SUN_DIST = 1.496e11, STAR_DIST = 4.2 * LIGHT_YEAR; // m
  const LOG_FROM = 6, LOG_TO = 20.5;                   // Archimedes' line: powers of ten of a metre

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- State ----------

  // planetAsk: on another planet, each machine first asks: easier, the same or harder?
  const tabState = (set) => ({ set, guess: null, needGuess: true, planetAsk: false, phase: 'ready', move: null, time: 0 });
  // door: which experiment, 'duel' or 'wind'. The door has no planet and no elephant choice.
  const shared = { tab: 'seesaw', load: 'baby', place: EARTH, door: 'duel', planetGuess: null, nudge: false };
  const tabs = {
    seesaw: tabState({
      baby: { a: SETTINGS.seesaw.baby.a.start, s: SETTINGS.seesaw.baby.s.start },
      adult: { b: SETTINGS.seesaw.adult.b.start },
    }),
    pulleys: tabState({ baby: { ropes: SETTINGS.pulleys.baby.start }, adult: { ropes: SETTINGS.pulleys.adult.start } }),
    ramp: tabState({ baby: { length: SETTINGS.ramp.baby.start }, adult: { length: SETTINGS.ramp.adult.start } }),
    door: tabState({
      duel: { a: SETTINGS.door.duel.a.start, b: SETTINGS.door.duel.b.start },
      wind: { b: SETTINGS.door.wind.b.start },
    }),
  };
  const arch = { on: false, guess: null, phase: 'ready', time: 0 };
  const best = new Map();   // tab.load.planet -> smallest machine that lifted; in memory only
  let sixFailed = false;    // unlocks the 167-rope chip

  const cur = () => tabs[shared.tab];
  const setting = (name = shared.tab) => tabs[name].set[name === 'door' ? shared.door : shared.load];

  // ---------- The machine as it is set now ----------

  function machine(place = shared.place) {
    const mass = LOADS[shared.load], g = place.g, set = setting();
    if (shared.tab === 'door') return shared.door === 'wind' ? Machines.doorWind(set) : Machines.doorDuel(set);
    if (shared.tab === 'pulleys') return Machines.pulleys({ mass, ropes: set.ropes, g });
    if (shared.tab === 'ramp') return Machines.ramp({ mass, length: set.length, g });
    const { a, b } = arms();
    return Machines.seesaw({ mass, a, b, g });
  }

  function arms() {
    const set = setting('seesaw');
    return shared.load === 'adult' ? { a: SETTINGS.seesaw.adult.a, b: set.b } : { a: set.a, b: tenth(set.s - set.a) };
  }

  function machineSize() {
    if (shared.tab === 'pulleys') return setting().ropes;
    if (shared.tab === 'ramp') return setting().length;
    const { a, b } = arms();
    return tenth(a + b);
  }

  // For the big elephant the seesaw is named by the child's arm: the number to compare with ropes and ramp.
  function sizeText(size) {
    if (shared.tab === 'pulleys') return ropeCount(size);
    if (shared.tab === 'seesaw' && shared.load === 'adult') return t('{n} m arm', { n: num(size - SETTINGS.seesaw.adult.a, 1) });
    return metres(size);
  }

  function shortestSize() {
    const found = Machines.shortest({ machine: shared.tab, load: shared.load, g: shared.place.g });
    if (!found) return null;
    return shared.tab === 'pulleys' ? found.ropes : shared.tab === 'ramp' ? found.length : found.s;
  }

  const bestKey = () => (shared.tab === 'door' ? 'door.wind' : `${shared.tab}.${shared.load}.${shared.place.id}`);
  // Did the child's side win: the elephant went up, or the door went shut?
  const childWins = (r) => (shared.tab === 'seesaw' ? r.outcome !== 'elephant-down' && r.works : r.works);
  function answer(r) {
    if (shared.tab === 'seesaw') return { 'child-down': 'elephant', 'elephant-down': 'child', balanced: 'nobody' }[r.outcome];
    if (shared.tab !== 'door') return r.works ? 'yes' : 'no';
    if (shared.door === 'wind') return setting().b < DOOR.handle ? 'harder' : 'same';
    return { 'child-wins': 'child', 'elephant-wins': 'elephant', balanced: 'nobody' }[r.outcome];
  }
  // Does something travel during this animation? A balanced beam and a stuck machine only wobble.
  const travels = (r, move) => r.outcome !== 'stuck' && !(r.outcome === 'balanced' && move === 'go');

  // How far along the lift is, 0..1.
  function progress() {
    const st = cur();
    if (st.phase === 'ready' || st.phase === 'held') return 0;
    if (!travels(machine(), st.move)) return 0;
    if (st.phase === 'done') return 1;
    const x = Math.min(1, st.time / duration(st));
    return x * x * (3 - 2 * x);
  }

  function wobble() {
    const st = cur();
    if (st.phase !== 'moving' || travels(machine(), st.move)) return 0;
    const x = st.time / duration(st);
    return Math.sin(x * Math.PI * 6) * (1 - x);
  }

  const duration = (st) => (travels(machine(), st.move) ? 2.2 : 0.9);

  // ---------- Text ----------

  const t = (key, vars) => Site.t(key, vars);
  const num = (x, d = 0) => Site.num(x, d);
  const tidy = (x) => num(x, Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1);
  const inN = (n) => t('{n} N', { n });
  // Next to the child's 294.3 N, a force within 1 N needs its decimal.
  const force = (x) => num(x, x !== PUSH && Math.abs(x - PUSH) < 1 ? 1 : 0);
  const joules = (x) => t('{n} J', { n: num(x, x > 0 && x < 10 ? 1 : 0) });
  const metres = (x, d = 1) => t('{n} m', { n: num(x, d) });
  const ropeCount = (n) => (n === 1 ? t('1 rope') : t('{n} ropes', { n: num(n) }));

  function len(x) {
    if (x === 0) return t('{n} cm', { n: num(0) });
    if (x >= 1) return metres(x, 2);
    if (x >= 0.01) return t('{n} cm', { n: num(x * 100) });
    return t('{n} mm', { n: num(x * 1000, 1) });
  }

  // ---------- Messages (all built here) ----------

  const verdictWord = (right) => t(right ? 'You were right!' : 'Surprise!');

  function messageLines() {
    if (arch.on) return arch.phase === 'done' ? archLines() : [];
    if (cur().planetAsk) return [];
    if (shared.planetGuess) return planetLines();
    const st = cur();
    if (st.phase === 'held') return balancedLines();
    if (st.phase === 'done') return shared.tab === 'door' ? doorLines() : resultLines();
    return [];
  }

  function headLine(sentence, right) {
    return right === null ? sentence : verdictWord(right) + ' ' + sentence;
  }

  function seesawReason() {
    const { a, b } = arms(), mass = LOADS[shared.load];
    const x = mass * a, y = Machines.CHILD * b;
    const vars = { m: num(mass), a: tidy(a), x: num(x), c: num(Machines.CHILD), b: tidy(b), y: num(y) };
    const r = machine();
    let end = 'The bigger number goes down.';
    if (r.outcome === 'balanced') {
      end = Math.abs(x - y) < 1e-6 ? 'The same number on both sides: balance!'
        : 'As good as the same number on both sides: balance!';
    }
    return [t('Elephant: {m} kg × {a} m = {x}. Child: {c} kg × {b} m = {y}.', vars), t(end)];
  }

  function balancedLines() {
    const st = cur();
    const right = st.guess ? st.guess === 'nobody' : null;
    return [headLine(t('Nobody moves: it balances!'), right), shared.tab === 'door' ? doorReason() : seesawReason().join(' ')];
  }

  function resultLines() {
    const st = cur(), r = machine();
    const nudged = st.move === 'nudge';
    const right = st.guess && !nudged ? st.guess === answer(r) : null;
    if (!childWins(r)) return failLines(r, right);
    const lines = [headLine(t('You lifted the elephant!'), right), priceLine(r)];
    if (shared.tab === 'seesaw') lines.push(seesawReason().join(' '));
    lines.push(shorterLine());
    if (r.speed > 0) lines.push(t('The striped part of the bar became speed.'));
    return lines;
  }

  function priceLine(r) {
    const k = r.load / r.force, d = r.childDist / r.loadDist;
    if (Math.abs(k - 1) < 1e-9) return t('The same force and the same distance. One rope only changes the direction of your pull.');
    if (Math.abs(d - k) < 0.05) return t('{k} times less force, but {k} times more distance.', { k: tidy(k) });
    return t("{k} times less force than the elephant's weight, but {d} times more distance.", { k: tidy(k), d: tidy(d) });
  }

  function shorterLine() {
    const min = shortestSize(), size = machineSize();
    if (size !== min) return t(shared.tab === 'pulleys' ? 'Can fewer ropes do it?' : 'Can a shorter machine do it?');
    if (shared.tab !== 'pulleys') return t('⭐ That is the shortest one that works here!');
    let line = t('⭐ Those are the fewest ropes you can choose here.');
    const need = Machines.needed({ machine: 'pulleys', load: shared.load, g: shared.place.g });
    if (need < size) line += ' ' + t('({n} would be enough.)', { n: num(need) });
    return line;
  }

  function failLines(r, right) {
    if (shared.tab === 'seesaw') {
      return [
        headLine(t('The child goes up!'), right),
        seesawReason().join(' '),
        t(shared.load === 'adult' ? 'Sit further from the pivot.'
          : 'Sit further from the pivot, or move the pivot closer to the elephant.'),
      ];
    }
    return [
      headLine(t('The elephant stays down.'), right),
      t(shared.tab === 'pulleys' ? 'It needs {f} N, but you can only pull with {p} N.'
        : 'It needs {f} N, but you can only push with {p} N.', { f: force(r.force), p: force(PUSH) }),
      adviceLine(),
    ];
  }

  function adviceLine() {
    const need = Machines.needed({ machine: shared.tab, load: shared.load, g: shared.place.g });
    if (shared.tab === 'ramp') {
      return shortestSize() === null
        ? t('Here the ramp would need to be {n} m long: longer than you can choose.', { n: num(Math.ceil(need * 10 - 1e-6) / 10, 1) })
        : t('Make the ramp longer.');
    }
    if (shortestSize() === null) return t('Here you would need {n} ropes: more than you can choose.', { n: num(need) });
    if (shared.load === 'adult' && setting().ropes === 6) return t('You would need {n} ropes!', { n: num(need) });
    return t('Try more ropes.');
  }

  function planetRight() {
    const harder = shared.place.g > EARTH.g ? 'harder' : 'easier';
    return shared.planetGuess === (shared.tab === 'seesaw' ? 'same' : harder);
  }

  function planetLines() {
    const head = verdictWord(planetRight());
    if (shared.tab === 'seesaw') {
      return [head, t("The same! The elephant's weight changed, but yours changed in the same way.")];
    }
    const vars = { a: force(machine().force), b: force(machine(EARTH).force) };
    return [head, t(shared.place.g < EARTH.g
      ? 'Easier! Gravity is weaker, so you need {a} N instead of {b} N. Your muscles are as strong as before.'
      : 'Harder! Gravity is stronger, so you need {a} N instead of {b} N. Your muscles are as strong as before.', vars)];
  }

  // Distances to the hinge have one decimal, or two if they need them.
  const hingeDigits = (x) => (Math.abs(x * 10 - Math.round(x * 10)) < 1e-6 ? 1 : 2);
  const hingeDist = (x) => num(x, hingeDigits(x));
  // Next to the wind's 12 N·m, a moment within 1 N·m needs its decimal.
  const momentText = (x) => t('{n} N·m', { n: num(x, x !== DOOR.wind && Math.abs(x - DOOR.wind) < 1 ? 1 : 0) });

  function doorReason() {
    const { a, b } = setting(), r = machine();
    const sums = t('You: {f} N × {b} m = {x} N·m. Elephant: {g} N × {a} m = {y} N·m.', {
      f: force(r.force), b: hingeDist(b), x: num(r.childMoment),
      g: num(r.load), a: hingeDist(a), y: num(r.loadMoment),
    });
    return sums + ' ' + t(r.outcome === 'balanced' ? 'The same moment on both sides: balance!' : 'The bigger moment wins.');
  }

  function doorLines() {
    const st = cur(), r = machine();
    const nudged = st.move === 'nudge';
    const right = st.guess && !nudged ? st.guess === answer(r) : null;
    return shared.door === 'wind' ? windLines(r, right) : duelLines(r, right, nudged);
  }

  function duelLines(r, right, nudged) {
    const { b } = setting();
    if (!r.works) {
      return [
        headLine(t('The elephant pushes the door open!'), right),
        doorReason(),
        t(b < SETTINGS.door.duel.b.max ? 'Push further from the hinge.'
          : 'You already have the best place. Move the elephant closer to the hinge.'),
      ];
    }
    const lines = [headLine(t('You pushed the door shut!'), right), doorReason()];
    if (nudged) return [...lines, t('⭐ Exactly the same moment on both sides: you found the limit!')];
    lines.push(
      t('The elephant pushes {k} times as hard as you, but much closer to the hinge.', { k: tidy(r.load / r.force) }),
      t('How far from the hinge can the elephant push before it wins?'),
    );
    if (r.speed > 0) lines.push(t('The striped part of the bar became speed.'));
    return lines;
  }

  function windLines(r, right) {
    const { b } = setting();
    const atHandle = Machines.doorWind({ b: DOOR.handle }).force;
    const handleForce = force(atHandle);
    // just inside the handle, the two forces need a decimal to differ
    const near = b < DOOR.handle && r.force - atHandle < 0.5;
    if (!r.works) {
      return [
        headLine(t('The door does not move.'), right),
        t('It needs {f} N, but you can only push with {p} N.', { f: force(r.force), p: force(PUSH) }),
        t('Push further from the hinge.'),
      ];
    }
    if (b >= DOOR.handle) {
      return [
        headLine(t('You closed the door with {h} N. The handle is the easiest place.', { h: handleForce }), right),
        t('That is why door handles are far from the hinge.'),
      ];
    }
    const k = DOOR.handle / b;
    return [
      headLine(t('It was harder: {f} N here, only {h} N at the handle.', { f: near ? num(r.force, 1) : force(r.force), h: handleForce }), right),
      t('{k} times the force, but your hand moved {k} times less: {d} instead of {e}.', {
        k: k < 1.05 ? num(k, 2) : tidy(k),
        d: len(r.childDist),
        e: len(Machines.doorWind({ b: DOOR.handle }).childDist),
      }),
      t('The energy is the same: you never get anything for free.'),
    ];
  }

  // Archimedes' numbers, rounded for reading.
  function archNumbers() {
    const a = Machines.archimedes();
    return {
      distance: a.distance,
      ly: num(Number(a.lightYears.toPrecision(3))),
      q: num(Number((a.distance / 1e18).toPrecision(2))),
    };
  }

  function archLines() {
    const { ly, q } = archNumbers();
    return [
      verdictWord(arch.guess === 'far'),
      t('About {ly} light years: roughly {q} quintillion metres!', { ly, q }),
      t('Light itself would need about {ly} years for that trip.', { ly }),
      t('It is only a thought experiment: there is no such lever, and nothing to stand it on.'),
    ];
  }

  // ---------- Questions and guesses ----------

  const TABS = {
    seesaw: {
      question: 'Who goes up?', action: 'Let go!',
      guesses: [['elephant', 'The elephant'], ['child', 'The child'], ['nobody', 'Nobody']],
      label: 'A seesaw with an elephant on one side and a child on the other. Arrows show the forces.',
    },
    pulleys: {
      question: 'Can you lift it?', action: 'Pull!',
      guesses: [['yes', 'Yes'], ['no', 'No']],
      label: 'An elephant hanging from pulleys. A child pulls the free end of the rope.',
    },
    ramp: {
      question: 'Can you push it up?', action: 'Push!',
      guesses: [['yes', 'Yes'], ['no', 'No']],
      label: 'A child pushes an elephant on a cart up a ramp 1 metre high.',
    },
  };
  const PLANET_GUESSES = [['easier', 'Easier'], ['same', 'The same'], ['harder', 'Harder']];
  // The door's two experiments.
  const DOOR_TABS = {
    duel: {
      question: 'Who wins?', action: 'Push!',
      guesses: [['child', 'You'], ['elephant', 'The elephant'], ['nobody', 'Nobody']],
      label: 'A door seen from above. A child pushes it shut, a baby elephant pushes it open.',
    },
    wind: {
      question: '{n} cm from the hinge: easier, the same or harder than at the handle?', action: 'Close it!',
      guesses: PLANET_GUESSES,
      label: 'A wide open door seen from above. The wind blows it open and a child pushes it shut.',
    },
  };
  const info = () => (shared.tab === 'door' ? DOOR_TABS[shared.door] : TABS[shared.tab]);
  const cm = (x) => Math.round(x * 100);
  const ARCH_GUESSES = [['moon', 'As far as the Moon'], ['sun', 'As far as the Sun'], ['far', 'Much, much farther']];
  const ARCH_LABEL = 'The Earth on the short end of a very long lever, with Archimedes at the other end. A line shows how far his end must move.';

  function guessView() {
    if (arch.on) return { list: ARCH_GUESSES, chosen: arch.guess, locked: arch.phase !== 'ready', long: true };
    if (cur().planetAsk) return { list: PLANET_GUESSES, chosen: null, locked: false };
    return { list: info().guesses, chosen: cur().guess, locked: cur().phase !== 'ready' };
  }

  function question() {
    if (arch.on) return t('How far must his end move?');
    if (cur().planetAsk) {
      return t('{planet}: easier, the same or harder than on Earth?', { planet: t(shared.place.name) });
    }
    return t(info().question, shared.tab === 'door' && shared.door === 'wind' ? { n: num(cm(setting().b)) } : undefined);
  }

  function choose(id) {
    if (guessView().locked) return;
    shared.nudge = false;
    if (arch.on) arch.guess = id;
    else if (cur().planetAsk) {
      cur().planetAsk = false;
      shared.planetGuess = id;
      cur().needGuess = false;
    } else {
      cur().guess = id;
      shared.planetGuess = null;
    }
    refresh();
  }

  function mainLabel() {
    if (arch.on) return t(arch.phase === 'done' ? 'Try again' : 'Move the Earth!');
    const st = cur();
    if (st.phase === 'held') return t('Give it a tiny nudge');
    return t(st.phase === 'done' ? 'Try again' : info().action);
  }

  // ---------- Actions ----------

  function mainAction() {
    const st = arch.on ? arch : cur();
    if (st.phase === 'moving') return;
    if (st.phase === 'done') {
      ready(st);
    } else if (st.phase === 'held') {
      start(st, 'nudge');
    } else if (arch.on ? !arch.guess : st.planetAsk || (st.needGuess && !st.guess)) {
      shared.nudge = true;
    } else {
      st.needGuess = false;
      shared.planetGuess = null;
      start(st, 'go');
    }
    refresh();
  }

  function start(st, move) {
    st.phase = 'moving';
    st.move = move;
    st.time = 0;
    showStage();
    if (calm.matches) finish();
  }

  function finish() {
    if (arch.on) { arch.phase = 'done'; return; }
    const st = cur(), r = machine();
    if (r.outcome === 'balanced' && st.move === 'go') { st.phase = 'held'; return; }
    st.phase = 'done';
    if (shared.tab === 'door') {
      // only the wind keeps a record: the smallest force that closed the door
      if (shared.door === 'wind' && r.works) best.set(bestKey(), Math.min(best.get(bestKey()) ?? Infinity, r.force));
    } else if (childWins(r)) best.set(bestKey(), Math.min(best.get(bestKey()) ?? Infinity, machineSize()));
    else if (shared.tab === 'pulleys' && shared.load === 'adult' && setting().ropes === 6) sixFailed = true;
  }

  function ready(st) {
    st.phase = 'ready';
    st.guess = null;
    st.time = 0;
    shared.nudge = false;
    shared.planetGuess = null;
  }

  // A new elephant or planet: every machine starts again and asks for a guess.
  function startOver() {
    for (const st of Object.values(tabs)) {
      ready(st);
      st.needGuess = true;
    }
  }

  function setTab(name) {
    if (name !== shared.tab) {
      shared.tab = name;
      ready(cur());
      cur().needGuess = true;
    }
    arch.on = false;
    refresh();
  }

  function setLoad(load) {
    if (load === shared.load) return;
    shared.load = load;
    startOver();
    refresh();
  }

  function setPlace(id) {
    shared.place = BODIES[id];
    startOver();
    for (const st of [tabs.seesaw, tabs.pulleys, tabs.ramp]) st.planetAsk = shared.place !== EARTH;
    refresh();
  }

  // The other experiment starts again and asks for a guess.
  function setDoor(kind) {
    if (kind === shared.door) return;
    shared.door = kind;
    ready(tabs.door);
    tabs.door.needGuess = true;
    refresh();
  }

  function change(values) {
    Object.assign(setting(), values);
    ready(cur());
    refresh();
  }

  // The pivot must stay at least minB from the child.
  function setBaby({ a = setting().a, s = setting().s }) {
    const rule = SETTINGS.seesaw.baby;
    change({ a: tenth(Math.min(a, s - rule.minB)), s });
  }

  const clamp = (x, range) => Math.max(range.min, Math.min(range.max, x));

  function fineStep(sign) {
    if (shared.tab === 'seesaw') {
      const range = SETTINGS.seesaw.adult.b;
      change({ b: tenth(clamp(setting().b + sign * range.fine, range)) });
    } else {
      const range = SETTINGS.ramp.adult;
      change({ length: tenth(clamp(setting().length + sign * range.fine, range)) });
    }
  }

  function openArch(on) {
    arch.on = on;
    ready(arch);
    refresh();
  }

  // On a phone the buttons are below the picture: bring the picture back.
  function showStage() {
    const r = canvas.getBoundingClientRect();
    if (r.top < -r.height / 3 || r.bottom > window.innerHeight + r.height / 3) {
      $('stage').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }

  // ---------- Controls ----------

  function makeButton(parent, className, label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.textContent = label;
    b.addEventListener('click', onClick);
    parent.appendChild(b);
    return b;
  }

  const loadChips = [['baby', 'Baby: {n} kg'], ['adult', 'Big: {n} kg']].map(([id, label]) => {
    const b = makeButton($('loads'), 'chip', t(label, { n: num(LOADS[id]) }), () => setLoad(id));
    b.dataset.load = id;
    return b;
  });

  const ropeChips = [...SETTINGS.pulleys.adult.ropes, SETTINGS.pulleys.adult.extra].map((n) => {
    const b = makeButton($('ropes'), 'chip', ropeCount(n), () => change({ ropes: n }));
    b.dataset.ropes = n;
    return b;
  });

  const doorChips = [['duel', 'A baby elephant'], ['wind', 'The wind']].map(([id, label]) => {
    const b = makeButton($('door-kinds'), 'chip', t(label), () => setDoor(id));
    b.dataset.door = id;
    return b;
  });

  function range(id, rule, onInput) {
    const input = $(id);
    input.min = rule.min;
    input.max = rule.max;
    input.step = rule.step;
    input.addEventListener('input', () => onInput(+input.value));
    return input;
  }

  range('pivot', SETTINGS.seesaw.baby.a, (a) => setBaby({ a }));
  range('seat', SETTINGS.seesaw.baby.s, (s) => setBaby({ s }));
  range('arm', SETTINGS.seesaw.adult.b, (b) => change({ b }));
  const lengthInput = range('length', SETTINGS.ramp.baby, (length) => change({ length }));

  // The door's sliders count in cm.
  const childSlider = range('door-b', SETTINGS.door.duel.b, (x) => change({ b: x / 100 }));
  range('door-a', { min: cm(SETTINGS.door.duel.a.min), max: cm(SETTINGS.door.duel.a.max), step: 1 }, (x) => change({ a: x / 100 }));

  for (const [id, sign] of [['arm-less', -1], ['arm-more', 1], ['length-less', -1], ['length-more', 1]]) {
    $(id).textContent = (sign < 0 ? '− ' : '+ ') + metres(0.1);
    $(id).addEventListener('click', () => fineStep(sign));
  }

  const planetSelect = $('planet');
  for (const b of PLACES) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = t('{name} ({g} m/s²)', { name: t(b.name), g: num(b.g, 2) });
    planetSelect.appendChild(opt);
  }
  planetSelect.value = shared.place.id;
  planetSelect.addEventListener('change', () => setPlace(planetSelect.value));

  $('main').addEventListener('click', mainAction);
  $('arch-open').addEventListener('click', () => openArch(true));
  $('arch-back').addEventListener('click', () => openArch(false));

  const modeBtns = [...document.querySelectorAll('.mode-btn')];
  modeBtns.forEach((b, i) => {
    b.addEventListener('click', () => setTab(b.dataset.mode));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = modeBtns[(i + d + modeBtns.length) % modeBtns.length];
      next.focus();
      setTab(next.dataset.mode);
    });
  });

  // After a click or tap, let go of the button, so that Space means the main action
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });

  Site.onSpace(mainAction);

  // ---------- Updating the page ----------

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== String(value)) el.setAttribute(name, value);
  }

  // The message box only changes when its text does, so it is read out once.
  let shownMessage = '';
  function showMessage() {
    const lines = messageLines();
    const key = lines.join('\n');
    if (key === shownMessage) return;
    shownMessage = key;
    $('msg').replaceChildren(...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }

  let shownGuesses = null;
  function updateGuesses() {
    const view = guessView(), box = $('guess');
    if (view.list !== shownGuesses) {
      shownGuesses = view.list;
      box.replaceChildren();
      for (const [id, label] of view.list) {
        makeButton(box, 'btn guess-btn', t(label), () => choose(id)).dataset.guess = id;
      }
    }
    box.classList.toggle('long', !!view.long);
    box.classList.toggle('nudge', shared.nudge);
    for (const b of box.children) {
      setAttr(b, 'aria-pressed', b.dataset.guess === view.chosen);
      setAttr(b, 'aria-disabled', view.locked);
    }
    setText($('guess-hint'), shared.nudge ? t('Guess first!') : '');
  }

  function updateControls() {
    for (const b of modeBtns) {
      const on = b.dataset.mode === shared.tab;
      setAttr(b, 'aria-checked', on);
      b.tabIndex = on ? 0 : -1;
    }
    setText($('question'), question());
    updateGuesses();
    setText($('main'), mainLabel());
    setAttr($('main'), 'aria-disabled', (arch.on ? arch : cur()).phase === 'moving');

    const seesaw = shared.tab === 'seesaw', adult = shared.load === 'adult';
    $('arch-intro').hidden = !arch.on;
    $('arch-back').hidden = !arch.on;
    $('arch-open').hidden = arch.on || !seesaw;
    for (const id of ['machine-controls', 'readouts', 'energy']) $(id).hidden = arch.on;
    const door = shared.tab === 'door';
    if (door) $('readouts').hidden = true;
    $('door-readouts').hidden = !door;
    $('which-load').hidden = door;
    $('which-place').hidden = door;
    $('set-door').hidden = !door;
    $('set-door-elephant').hidden = shared.door !== 'duel';
    doorChips.forEach((b) => setAttr(b, 'aria-pressed', b.dataset.door === shared.door));
    canvas.classList.toggle('door', door && !arch.on);
    $('set-seesaw-baby').hidden = !seesaw || adult;
    $('set-seesaw-adult').hidden = !seesaw || !adult;
    $('set-pulleys').hidden = shared.tab !== 'pulleys';
    $('set-ramp').hidden = shared.tab !== 'ramp';
    loadChips.forEach((b) => setAttr(b, 'aria-pressed', b.dataset.load === shared.load));
    updateSettings();
    setAttr(canvas, 'aria-label', t(arch.on ? ARCH_LABEL : info().label));
  }

  function updateDoorSettings() {
    const set = setting(), rule = SETTINGS.door[shared.door].b;
    childSlider.min = cm(rule.min);
    childSlider.max = cm(rule.max);
    childSlider.step = cm(rule.step);
    childSlider.value = cm(set.b);
    setText($('door-b-val'), t('{n} cm from the hinge', { n: num(cm(set.b)) }));
    if (shared.door === 'duel') {
      $('door-a').value = cm(set.a);
      setText($('door-a-val'), t('{n} cm from the hinge', { n: num(cm(set.a)) }));
    }
    setText($('door-hint'), t(shared.door === 'duel'
      ? 'The door is a little open. You push it shut, the baby elephant pushes it open. You always push with {f} N, the elephant with {g} N.'
      : 'The wind blows the door open. You push it shut.', { f: num(PUSH), g: num(LOADS.baby * EARTH.g) }));
  }

  function updateSettings() {
    const set = setting();
    if (shared.tab === 'door') updateDoorSettings();
    else if (shared.tab === 'seesaw' && shared.load === 'baby') {
      $('pivot').value = set.a;
      $('seat').value = set.s;
      setText($('pivot-val'), t('{n} m from the elephant', { n: num(set.a, 1) }));
      setText($('seat-val'), t('{n} m from the pivot', { n: num(arms().b, 1) }));
    } else if (shared.tab === 'seesaw') {
      $('arm').value = set.b;
      setText($('arm-val'), metres(set.b));
    } else if (shared.tab === 'ramp') {
      const rule = SETTINGS.ramp[shared.load];
      lengthInput.min = rule.min;
      lengthInput.max = rule.max;
      lengthInput.step = rule.step;
      lengthInput.value = set.length;
      setText($('length-val'), metres(set.length));
      $('length-fine').hidden = !rule.fine;
    } else {
      for (const b of ropeChips) {
        const n = +b.dataset.ropes;
        setAttr(b, 'aria-pressed', n === set.ropes);
        b.hidden = n === SETTINGS.pulleys.adult.extra && !(shared.load === 'adult' && sixFailed);
      }
    }
  }

  // Six cells that read as sums: force × distance to the hinge = moment.
  function doorCells(r, p) {
    const { a, b } = setting();
    if (shared.door === 'duel') {
      return [
        ['Your push', inN(force(r.force))], ['To the hinge', metres(b, hingeDigits(b))], ['Your moment', momentText(r.childMoment)],
        ["Elephant's push", inN(num(r.load))], ['To the hinge', metres(a, hingeDigits(a))], ['Its moment', momentText(r.loadMoment)],
      ];
    }
    const started = cur().phase !== 'ready';
    const push = r.works ? r.force : PUSH;
    const record = best.get(bestKey());
    return [
      ['Your push', started ? inN(force(push)) : '–'], ['To the hinge', metres(b, hingeDigits(b))],
      ['Your moment', started ? momentText(r.works ? r.moment : push * b) : '–'],
      ['Your hand moves', started ? len(r.childDist * p) : '–'],
      ['Least force so far', record === undefined ? '–' : inN(force(record))],
      ["Wind's moment", momentText(DOOR.wind)],
    ];
  }

  function updateDoorReadouts() {
    doorCells(machine(), progress()).forEach(([name, value], i) => {
      setText($(`d-name-${i}`), t(name));
      setText($(`d-value-${i}`), value);
    });
  }

  function updateReadouts() {
    if (shared.tab === 'door') return updateDoorReadouts();
    const st = cur(), r = machine(), p = progress();
    const started = st.phase !== 'ready';
    let mine = '–';
    if (shared.tab === 'seesaw') mine = inN(force(r.force));
    else if (started) mine = inN(force(r.works ? r.force : PUSH));
    setText($('r-force'), mine);
    setText($('r-weight'), inN(num(r.load)));
    setText($('r-you'), started ? len(r.childDist * p) : '–');
    setText($('r-load'), started ? len(r.loadDist * p) : '–');
    setText($('r-machine'), sizeText(machineSize()));
    setText($('best-label'), t(shared.tab === 'pulleys' ? 'Fewest so far' : 'Shortest so far'));
    const record = best.get(bestKey());
    setText($('r-best'), record === undefined ? '–' : sizeText(record));
  }

  function updateEnergy() {
    const st = cur(), r = machine(), p = progress();
    const falls = st.phase !== 'ready' && (r.outcome === 'elephant-down' || r.outcome === 'elephant-wins');
    const wind = shared.tab === 'door' && shared.door === 'wind';
    const moved = travels(r, st.move) && (st.phase === 'moving' || st.phase === 'done');
    const input = moved ? r.workIn * p : 0;
    // The second bar is split in two parts that add up to the first, so both are always equally long.
    const speedShare = r.workIn > 0 ? r.speed / r.workIn : 0;
    const width = moved ? p * 100 : 0;
    setText($('e-in-name'), t(falls ? 'Energy from the elephant' : 'Energy you put in'));
    setText($('e-out-name'), t(wind ? 'Energy against the wind' : falls ? 'Energy you got' : 'Energy the elephant got'));
    const output = input * (1 - speedShare);
    setText($('e-in'), joules(input));
    setText($('e-out'), joules(output));
    $('e-in-bar').style.width = width + '%';
    $('e-out-bar').style.width = width * (1 - speedShare) + '%';
    $('e-speed-bar').style.width = width * speedShare + '%';
    let note = '';
    if (st.phase === 'done' && !moved) note = t('Nothing moved, so no energy went in.');
    else if (moved && r.speed > 0) {
      // From the rounded numbers on screen, so that they add up.
      const rest = input >= 10 ? Math.round(input) - Math.round(output) : 0;
      note = t('Striped: {n} became speed.', { n: joules(rest || input - output) });
    }
    setText($('e-note'), note);
  }

  function refresh() {
    updateControls();
    if (!arch.on) {
      updateReadouts();
      updateEnergy();
    }
    showMessage();
    draw();
  }

  // ---------- Canvas helpers ----------

  let dpr = 1, W = 0, H = 0;
  const small = () => W < 500;
  const fontSize = () => (small() ? 11 : 13);

  // Text is collected and placed last, so that labels never cover each other.
  let labels = [];
  function label(str, x, y, color = WHITE, align = 'center', size = fontSize()) {
    labels.push({ str, x, y, color, align, size });
  }

  let faces = [];  // boxes {x, y, w, tall} that no label may cover

  function placeLabels() {
    const placed = faces;
    faces = [];
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    for (const l of labels) {
      ctx.font = `600 ${l.size}px system-ui, sans-serif`;
      const w = ctx.measureText(l.str).width, h = l.size + 2;
      const x = Math.max(3, Math.min(W - w - 3, l.align === 'left' ? l.x : l.align === 'right' ? l.x - w : l.x - w / 2));
      const inside = (y) => Math.max(h / 2 + 2, Math.min(H - h / 2 - 2, y));
      const free = (y) => placed.every((q) => x > q.x + q.w || x + w < q.x || Math.abs(y - q.y) >= (q.tall ? (h + q.tall) / 2 : h));
      let y = inside(l.y);
      for (let i = 1; i <= 12 && !free(y); i++) y = inside(l.y + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * h);
      placed.push({ x, y, w });
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10,14,26,0.9)';
      ctx.strokeText(l.str, x, y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.str, x, y);
    }
    labels = [];
  }

  function wrap(str, x, y, width, color) {
    ctx.font = `600 ${fontSize()}px system-ui, sans-serif`;
    let line = '';
    const lines = [];
    for (const word of str.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    lines.forEach((l, i) => label(l, x, y + i * (fontSize() + 4), color));
  }

  function line(points, color, width = 2, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function disc(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // A force arrow from (x, y). broken: a zigzag says "really much longer than this".
  function arrow(x, y, angle, length, color, broken) {
    const head = Math.min(10, Math.max(5, length * 0.45));
    const neck = Math.max(1, length - head);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const shaft = [[0, 0]];
    if (broken) shaft.push([neck * 0.35, 0], [neck * 0.45, -6], [neck * 0.55, 6], [neck * 0.65, 0]);
    shaft.push([neck, 0]);
    ctx.lineJoin = 'round';
    line(shaft, 'rgba(0,0,0,0.6)', 7);
    line(shaft, color, 4.5);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(Math.max(length, head), 0);
    ctx.lineTo(neck, -head * 0.8);
    ctx.lineTo(neck, head * 0.8);
    ctx.fill();
    ctx.restore();
  }

  // A dashed measuring line with little end stops.
  function measure(from, to, color = SOFT) {
    line([from, to], color, 1.5, [4, 3]);
    const a = Math.atan2(to[1] - from[1], to[0] - from[0]) + Math.PI / 2;
    for (const [x, y] of [from, to]) {
      line([[x - 4 * Math.cos(a), y - 4 * Math.sin(a)], [x + 4 * Math.cos(a), y + 4 * Math.sin(a)]], color, 1.5);
    }
  }

  // ---------- Scenes ----------
  // Each machine is drawn in metres through a camera, and returns where its arrows
  // and measuring lines go, so the same drawing also fills the magnifying glasses.

  const X = (cam, x) => cam.ox + x * cam.s;
  const Y = (cam, y) => cam.oy - y * cam.s;
  const kind = () => shared.load;
  const elephantSize = () => SIZE[shared.load];
  // Where the feet are, compared with the middle of the drawing (side view).
  const feetShift = () => (shared.load === 'adult' ? 0.39 : 0.1);

  function mood() {
    const st = cur();
    if (st.phase === 'moving') return 'surprised';
    return st.phase === 'done' && childWins(machine()) ? 'happy' : 'calm';
  }

  function ground(cam) {
    ctx.fillStyle = '#35543a';
    ctx.fillRect(-4000, Y(cam, 0), 8000, Math.max(3, 0.12 * cam.s));
  }

  // Half the width the elephant takes on the seesaw.
  const riderHalf = () => (shared.load === 'adult' ? elephantSize().frontW / 2 : elephantSize().w / 2);

  function tiltAngle() {
    const r = machine(), { a, b } = arms(), p = progress();
    const nudge = wobble() * 0.01;
    if (!travels(r, cur().move)) return nudge;
    return r.outcome === 'elephant-down' ? -Math.asin(r.loadDist * p / a) : Math.asin(r.childDist * p / b);
  }

  function seesawScene(cam) {
    const { a, b } = arms(), angle = tiltAngle(), s = cam.s;
    const adult = shared.load === 'adult';
    const thick = 0.12, left = a + riderHalf() + 0.2, right = b + 0.45;
    // A point on top of the beam, u metres from the pivot (child's side positive).
    const onBeam = (u, up = 0) => {
      const h = thick / 2 + up;
      return [X(cam, u * Math.cos(angle) + h * Math.sin(angle)), Y(cam, PIVOT_H - u * Math.sin(angle) + h * Math.cos(angle))];
    };
    ground(cam);
    LiftArt.pivot(ctx, X(cam, 0), Y(cam, 0), s, { h: PIVOT_H });
    ctx.save();
    ctx.translate(X(cam, 0), Y(cam, PIVOT_H));
    ctx.rotate(angle);
    ctx.fillStyle = '#c98f4e';
    ctx.fillRect(-left * s, -thick / 2 * s - 1, (left + right) * s, Math.max(3, thick * s));
    const view = adult ? 'front' : 'side';
    const shift = adult ? 0 : feetShift();
    LiftArt.elephant(ctx, (-a + shift) * s, -thick / 2 * s, s, { kind: kind(), view, face: 1, mood: mood() });
    LiftArt.child(ctx, b * s, -thick / 2 * s, s, { pose: 'sit', face: -1 });
    ctx.restore();
    return {
      weight: onBeam(-a, elephantSize().h * 0.45),
      push: onBeam(b, 0.3),
      pushAngle: Math.PI / 2,
    };
  }

  // long: the magnifying glasses already tell how far each side moves.
  function seesawNotes(cam, long) {
    const r = machine(), { a, b } = arms(), p = progress();
    const y = Y(cam, 0) + 10;
    measure([X(cam, -a), y], [X(cam, 0), y]);
    measure([X(cam, 0), y], [X(cam, b), y]);
    label(metres(a, a % 1 ? 1 : 0), X(cam, -a / 2), y + 11, SOFT);
    label(metres(b, b % 1 ? 1 : 0), X(cam, b / 2), y + 11, SOFT);
    if (p === 0 || long) return;
    const up = r.outcome === 'elephant-down' ? -1 : 1;
    const top = Y(cam, PIVOT_H);
    const xe = X(cam, -a - riderHalf()) - 5;
    const xc = X(cam, b + 0.45) + 6;
    measure([xe, top], [xe, top - up * r.loadDist * p * cam.s]);
    measure([xc, top], [xc, top + up * r.childDist * p * cam.s]);
    label(len(r.loadDist * p), xe - 4, top - up * 14, SOFT, 'right');
    label(len(r.childDist * p), xc + 4, top + up * 14, SOFT, 'left');
  }

  function pulleyLayout() {
    const adult = shared.load === 'adult';
    const deck = 0.3;
    const lower = deck + elephantSize().h + (adult ? 0.45 : 0.35);
    const top = lower + HEIGHT + 0.7;
    return {
      deck, lower, top,
      ceiling: top + 0.3,
      half: adult ? 1.6 : 0.65,               // platform
      block: adult ? 0.8 : 0.45,              // half width of the pulley blocks
      child: adult ? 3.4 : 1.35,
    };
  }

  function pulleyScene(cam) {
    const l = pulleyLayout(), s = cam.s, p = progress(), n = setting().ropes;
    const rise = p * machine().loadDist;
    const lower = l.lower + rise, deck = l.deck + rise;
    const px = (x) => X(cam, x), py = (y) => Y(cam, y);
    const half = n === 1 ? 0 : l.block;
    ground(cam);
    ctx.fillStyle = '#8a6a48';
    ctx.fillRect(px(-l.block - 0.3), py(l.ceiling + 0.15), (l.child + l.block + 0.6) * s, 0.15 * s);

    // The child's hands say where the free end comes down.
    const childX = l.child + wobble() * 0.04;
    const hands = LiftArt.hands('pull', -1, s);
    const free = px(childX) + hands.x;

    // ropes: n pieces hold the elephant (very many are drawn as a bundle)
    const drawn = Math.min(n, 30);
    for (let i = 0; i < drawn; i++) {
      const x = n === 1 ? 0 : -l.block + 2 * l.block * i / (drawn - 1);
      line([[px(x), py(l.top)], [px(x), py(lower)]], ROPE, n > 30 ? 1 : 2);
    }
    line([[px(half), py(l.top + 0.14)], [free, py(l.top + 0.14)], [free, py(0) + hands.y]], ROPE, 2);
    for (const [x, y] of [[0, l.ceiling], [(free - px(0)) / s, l.ceiling]]) line([[px(x), py(y)], [px(x), py(l.top)]], SOFT, 3);
    ctx.fillStyle = '#7d89a8';
    ctx.fillRect(px(-l.block - 0.1), py(l.top + 0.18), (2 * l.block + 0.2) * s, 0.18 * s);
    ctx.fillRect(px(-l.block - 0.1), py(lower), (2 * l.block + 0.2) * s, 0.18 * s);
    disc(free, py(l.top + 0.02), Math.max(3, 0.12 * s), SOFT);

    // sling, platform, elephant
    line([[px(-l.half), py(deck)], [px(0), py(lower - 0.15)], [px(l.half), py(deck)]], SOFT, 2);
    ctx.fillStyle = '#c98f4e';
    ctx.fillRect(px(-l.half), py(deck), 2 * l.half * s, 0.15 * s);
    LiftArt.elephant(ctx, px(feetShift()), py(deck), s, { kind: kind(), view: 'side', face: 1, mood: mood() });

    // the child, strapped to a ring on the floor, and the rope already pulled in
    const pulled = machine().childDist * p;
    const loops = Math.min(14, Math.ceil(pulled * 1.5));
    for (let i = 0; i < loops; i++) {
      ctx.strokeStyle = ROPE;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(px(childX + 0.65 + (i % 3 - 1) * 0.06), py(0.04 + i * 0.025), 0.28 * s, 0.07 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    LiftArt.child(ctx, px(childX), py(0), s, { pose: 'pull', face: -1 });
    line([[px(childX), py(0.55)], [px(childX + 0.35), py(0.03)]], '#e0503c', Math.max(2, 0.07 * s));
    ctx.strokeStyle = SOFT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(childX + 0.35), py(0.05), Math.max(3, 0.07 * s), 0, Math.PI * 2);
    ctx.stroke();

    return {
      weight: [px(feetShift() - (shared.load === 'adult' ? 0.7 : 0.15)), py(deck + elephantSize().h * 0.5)],
      push: [free - 7, py(0) + hands.y - 4],
      pushAngle: Math.PI / 2,
      pushAlign: 'right',
    };
  }

  function pulleyNotes(cam) {
    const l = pulleyLayout(), r = machine(), p = progress(), n = setting().ropes;
    if (n > 30) label(t('{n} ropes (drawn as a bundle)', { n: num(n) }), X(cam, 0), Y(cam, l.ceiling) - 16);
    else label(ropeCount(n), X(cam, -l.block) - 8, Y(cam, l.top - 0.35), SOFT, 'right');
    if (p === 0) return;
    const x = X(cam, -l.half) - 8;
    measure([x, Y(cam, l.deck)], [x, Y(cam, l.deck + r.loadDist * p)]);
    label(len(r.loadDist * p), x - 4, Y(cam, l.deck + r.loadDist * p / 2), SOFT, 'right');
    label(t('{d} of rope', { d: len(r.childDist * p) }), X(cam, l.child + 0.35), Y(cam, 0) + 12, ROPE);
  }

  function rampLayout() {
    const length = setting().length;
    const angle = Math.asin(HEIGHT / length);
    const run = length * Math.cos(angle);
    const cart = shared.load === 'adult' ? 3 : 1.1;
    // the point d metres along the path: flat ground, slope, then the flat top
    const at = (d) => {
      if (d < 0) return [d, 0];
      if (d <= length) return [d * Math.cos(angle), d * Math.sin(angle)];
      return [run + d - length, HEIGHT];
    };
    const slope = (d) => (d > 0 && d < length ? angle : 0);
    return { length, run, cart, at, slope };
  }

  // Where the cart is now: rear wheel d metres along the path.
  function cartPlace(l) {
    const d = progress() * machine().childDist + Math.max(0, wobble()) * 0.06;
    const rear = l.at(d), front = l.at(d + l.cart);
    const angle = Math.atan2(front[1] - rear[1], front[0] - rear[0]);
    return { d, angle, mid: [(rear[0] + front[0]) / 2, (rear[1] + front[1]) / 2] };
  }

  const childBehind = () => (shared.load === 'adult' ? 0.45 : 0.35);

  // A tilted elephant leans back over flat ground, so the child needs more room there.
  function childPlace(l, c) {
    const d = c.d - childBehind();
    const lean = Math.sin(c.angle - l.slope(d)) * elephantSize().h * 0.7;
    return { foot: l.at(d - lean), angle: l.slope(d - lean) };
  }

  function rampScene(cam) {
    const l = rampLayout(), c = cartPlace(l), s = cam.s;
    const px = (x) => X(cam, x), py = (y) => Y(cam, y);
    ground(cam);
    const end = l.run + l.cart + 0.4;
    ctx.fillStyle = '#8a6a48';
    ctx.beginPath();
    for (const [x, y] of [[0, 0], [l.run, HEIGHT], [end, HEIGHT], [end, 0]]) ctx.lineTo(px(x), py(y));
    ctx.fill();
    line([[px(0), py(0)], [px(l.run), py(HEIGHT)], [px(end), py(HEIGHT)]], '#d9b184', 2);

    ctx.save();
    ctx.translate(px(c.mid[0]), py(c.mid[1]));
    ctx.rotate(-c.angle);
    LiftArt.cart(ctx, 0, 0, s, { w: l.cart });
    LiftArt.elephant(ctx, feetShift() * s, -SIZE.cart.h * s, s, { kind: kind(), view: 'side', face: 1, mood: mood() });
    ctx.restore();

    const { foot, angle } = childPlace(l, c);
    ctx.save();
    ctx.translate(px(foot[0]), py(foot[1]));
    ctx.rotate(-angle);
    LiftArt.child(ctx, 0, 0, s, { pose: 'push', face: 1 });
    ctx.restore();

    const hands = LiftArt.hands('push', 1, s);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return {
      weight: [px(c.mid[0]), py(c.mid[1] + SIZE.cart.h + elephantSize().h * 0.5)],
      push: [px(foot[0]) + hands.x * cos + hands.y * sin, py(foot[1]) - hands.x * sin + hands.y * cos],
      pushAngle: -angle,
    };
  }

  function rampNotes(cam, long) {
    const l = rampLayout(), r = machine(), p = progress();
    const x = X(cam, l.run + l.cart + 0.4) + 8;
    if (!long) {
      measure([x, Y(cam, 0)], [x, Y(cam, HEIGHT)]);
      label(metres(HEIGHT, 0), x + 5, Y(cam, HEIGHT / 2), SOFT, 'left');
    }
    if (p === 0) return;
    const y = Y(cam, 0) + 12;
    measure([X(cam, 0), y], [X(cam, l.run * p), y]);
    label(t('You move {d}', { d: len(r.childDist * p) }), X(cam, l.run * p / 2), y + 12, SOFT);
  }

  // world box [x0, x1, height]; magnifiers: what each glass looks at, and how many metres across
  const SCENES = {
    seesaw: {
      scene: seesawScene,
      notes: seesawNotes,
      box() {
        const { a, b } = arms();
        return [-(a + riderHalf() + 0.9), b + 1.2, PIVOT_H + elephantSize().h + 0.5];
      },
      glasses() {
        const { a, b } = arms(), adult = shared.load === 'adult';
        const angle = tiltAngle();
        return [
          { at: [-a / 2, adult ? 2.3 : 1.5], across: adult ? 5.2 : 3.4, spot: [-a, PIVOT_H + 0.5] },
          { at: [b - 0.1, PIVOT_H + 0.15], across: 4.4, spot: [b * Math.cos(angle), PIVOT_H - b * Math.sin(angle)] },
        ];
      },
    },
    pulleys: {
      scene: pulleyScene,
      notes: pulleyNotes,
      box() {
        const l = pulleyLayout();
        return [-(l.half + 1.1), l.child + 1.3, l.ceiling + 0.2];
      },
      glasses: null, // pulleys never grow long
    },
    ramp: {
      scene: rampScene,
      notes: rampNotes,
      box() {
        const l = rampLayout();
        return [-(childBehind() + 1), l.run + l.cart + 1.2, HEIGHT + elephantSize().h + 0.7];
      },
      glasses() {
        const l = rampLayout(), c = cartPlace(l);
        const adult = shared.load === 'adult';
        const follow = [c.mid[0] - 0.2, c.mid[1] + (adult ? 1.7 : 0.8)];
        return [
          { at: follow, across: adult ? 6.4 : 2.8, spot: follow },
          { at: [l.run, 0.7], across: 2.6, spot: [l.run, HEIGHT] },
        ];
      },
    },
  };

  // ---------- Force arrows ----------

  // Arrow lengths in pixels. The baby's are in true proportion; the big elephant's can't be.
  function arrowSizes(r, base) {
    const mine = r.outcome === 'stuck' ? PUSH : r.force;
    if (shared.load === 'adult') {
      return { mine, weight: base, child: base * 0.4, broken: true, times: r.load / mine };
    }
    const perN = base / (LOADS.baby * EARTH.g);
    const weight = r.load * perN;
    return { mine, weight: Math.min(weight, base * 1.25), child: Math.max(9, mine * perN), broken: weight > base * 1.25, times: null };
  }

  // The child's force is shown when it is no secret any more.
  const forceKnown = () => shared.tab === 'seesaw' || cur().phase !== 'ready';

  function drawArrows(spots, sizes) {
    const [wx, wy] = spots.weight;
    const weight = Math.min(sizes.weight, H - 6 - wy);
    arrow(wx, wy, Math.PI / 2, weight, ORANGE, sizes.broken);
    if (forceKnown()) arrow(spots.push[0], spots.push[1], spots.pushAngle, sizes.child, TEAL, false);
    return weight;
  }

  function arrowNotes(spots, sizes, weight) {
    const r = machine();
    const [wx, wy] = spots.weight;
    // left of the arrow, unless there is no room there
    const roomy = wx > 95;
    const lx = wx + (roomy ? -10 : 10), weightAlign = roomy ? 'right' : 'left';
    label(inN(num(r.load)), lx, wy + weight * 0.7, ORANGE, weightAlign);
    if (!forceKnown()) return;
    if (sizes.times) {
      label(t('{k}× longer', { k: num(sizes.times) }), lx, wy + weight * 0.7 + fontSize() + 3, ORANGE, weightAlign);
    }
    // beside a downward arrow, above a forward one
    const [x, y] = spots.push;
    const a = spots.pushAngle, half = sizes.child / 2;
    const down = a > 1;
    const align = down ? spots.pushAlign || 'left' : 'center';
    const side = down ? (align === 'right' ? -9 : 9) : 0;
    label(inN(force(sizes.mine)), x + Math.cos(a) * half + side, y + Math.sin(a) * half - (down ? 0 : 14), TEAL, align);
  }

  // ---------- The camera ----------

  let box = null, boxFor = '';

  // Ease the framed part of the world towards the machine, so that it zooms smoothly.
  function easeBox(dt) {
    const target = SCENES[shared.tab].box();
    const key = shared.tab + shared.load;
    if (!box || boxFor !== key || calm.matches) {
      box = target;
      boxFor = key;
      return false;
    }
    if (target.every((v, i) => Math.abs(v - box[i]) < 0.01)) return false;
    const k = 1 - Math.exp(-dt * 12);
    box = box.map((v, i) => v + (target[i] - v) * k);
    return true;
  }

  function camera([x0, x1, height], top, floor) {
    const s = Math.min((W - 16) / (x1 - x0), (floor - top) / height);
    return { s, ox: W / 2 - (x0 + x1) / 2 * s, oy: floor - Math.max(0, floor - top - height * s) / 3 };
  }

  // Is the elephant too small to see? Then it gets magnifying glasses.
  const isLong = (cam) => !!SCENES[shared.tab].glasses && elephantSize().h * cam.s < Math.min(50, H * 0.14);

  function drawMachine() {
    const scene = SCENES[shared.tab];
    let cam = camera(box, 26, H * 0.82);
    if (isLong(cam)) {
      drawLong(scene, camera(box, H * 0.62, H * 0.8));
      return;
    }
    const spots = scene.scene(cam);
    const sizes = arrowSizes(machine(), 90 * H / 500);
    const weight = drawArrows(spots, sizes);
    arrowNotes(spots, sizes, weight);
    scene.notes(cam);
  }

  // What is written under each magnifying glass.
  function glassLines() {
    const r = machine(), st = cur(), p = progress();
    const started = st.phase !== 'ready';
    const weight = [t('Weight: {n} N', { n: num(r.load) }), ORANGE];
    const mine = forceKnown()
      ? [t('Your force: {n} N', { n: force(r.outcome === 'stuck' ? PUSH : r.force) }), TEAL] : null;
    const load = started ? [t('Elephant moves {d}', { d: len(r.loadDist * p) }), SOFT] : null;
    const child = started ? [t('You move {d}', { d: len(r.childDist * p) }), SOFT] : null;
    if (shared.tab === 'seesaw') return [[weight, load], [mine, child]];
    return [[weight, mine], [[t('Ramp height: {d}', { d: metres(HEIGHT, 0) }), WHITE], child, load]];
  }

  function drawLong(scene, cam) {
    const floor = Y(cam, 0);
    scene.scene(cam);
    if (PITCH * cam.s <= W - 16) {
      const w = PITCH * cam.s, x = (W - w) / 2, y = floor + 33;
      ctx.fillStyle = '#2f7a3c';
      ctx.fillRect(x, y, w, 15);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, 15);
      label(t('football pitch: {n} m', { n: num(PITCH) }), W / 2, y + 8, WHITE);
    }
    scene.notes(cam, true);

    const R = Math.min(H * 0.21, W * 0.2);
    const cy = R + 22;
    const glasses = scene.glasses();
    const lines = glassLines();
    label(t('magnified'), W / 2, 11, SOFT);
    label(t('to scale'), 6, H - 10, SOFT, 'left');
    glasses.forEach((glass, i) => {
      const cx = W * (i ? 0.75 : 0.25);
      const spot = [X(cam, glass.spot[0]), Y(cam, glass.spot[1])];
      line([[cx, cy + R], spot], 'rgba(255,255,255,0.45)', 1);
      disc(spot[0], spot[1], 2.5, WHITE);
      drawGlass(scene, glass, cx, cy, R, i);
      lines[i].filter(Boolean).forEach(([str, color], k) => {
        label(str, cx, cy + R + 12 + k * (fontSize() + 3), color);
      });
    });
  }

  function drawGlass(scene, glass, cx, cy, R, i) {
    const s = 2 * R / glass.across;
    const cam = { s, ox: cx - glass.at[0] * s, oy: cy + glass.at[1] * s };
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = '#18203a';
    ctx.fill();
    ctx.clip();
    const spots = scene.scene(cam);
    const sizes = arrowSizes(machine(), R * 0.6);
    // Each glass shows the arrows that belong to what it looks at.
    const showWeight = i === 0;
    const showPush = forceKnown() && (shared.tab === 'seesaw' ? i === 1 : i === 0);
    if (showWeight) arrow(spots.weight[0], spots.weight[1], Math.PI / 2, sizes.weight, ORANGE, sizes.broken);
    if (showPush) arrow(spots.push[0], spots.push[1], spots.pushAngle, sizes.child, TEAL, false);
    if (shared.tab === 'ramp' && i === 1) {
      const x = cx + R * 0.45;
      measure([x, Y(cam, 0)], [x, Y(cam, HEIGHT)]);
    }
    ctx.restore();
    ctx.strokeStyle = '#cdd5e4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ---------- The door, seen from above ----------
  // Metres from the hinge, x to the right along the wall, y down the screen: inside (the elephant,
  // the wind) is y < 0, outside (the child) y > 0. The door's angle a is how far it stands open.

  const DOOR_BOX = { duel: [-0.6, 1.5, -1.6, 1.15], wind: [-0.95, 1.35, -0.55, 1.3] };
  const THICK = 0.07, WALL = 0.1;
  const BODY_MIN = 0.3;      // bodies stay this far from the hinge; arms and trunk reach over
  const HINGE_RED = '#e0503c';

  function doorAngle() {
    const st = cur(), r = machine(), p = progress(), rad = Math.PI / 180;
    if (shared.door === 'wind') return (DOOR.open * (1 - p) - Math.abs(wobble()) * 1.5) * rad;
    const way = r.outcome === 'elephant-wins' ? 1 : -1;
    return (DOOR.ajar * (1 + (st.phase === 'ready' ? 0 : way * p)) + wobble() * 0.8) * rad;
  }

  function elephantMood() {
    const st = cur();
    if (st.phase === 'moving') return 'surprised';
    if (st.phase !== 'done') return 'calm';
    return machine().outcome === 'elephant-wins' ? 'happy' : 'surprised';
  }

  function doorView() {
    const [x0, x1, y0, y1] = DOOR_BOX[shared.door];
    const s = Math.min(W / (x1 - x0), H / (y1 - y0));
    const ox = W / 2 - (x0 + x1) / 2 * s, oy = H / 2 - (y0 + y1) / 2 * s;
    const px = (x, y) => [ox + x * s, oy + y * s];
    // d metres from the hinge along a door at angle a, `side` metres towards the child's face of it
    const on = (a, d, side = 0) => px(d * Math.cos(a) - side * Math.sin(a), d * Math.sin(a) + side * Math.cos(a));
    return { s, px, on };
  }

  function drawRoom({ s, px }) {
    const [left, wallTop] = px(0, -WALL / 2);
    const wallBottom = px(0, WALL / 2)[1];
    ctx.fillStyle = '#2d2a40';                  // inside
    ctx.fillRect(0, 0, W, wallTop);
    ctx.fillStyle = '#1f3629';                  // outside
    ctx.fillRect(0, wallTop, W, H - wallTop);
    ctx.fillStyle = '#b3a089';
    ctx.fillRect(0, wallTop, left, wallBottom - wallTop);
    const right = px(DOOR.width + 0.02, 0)[0];
    ctx.fillRect(right, wallTop, Math.max(0, W - right), wallBottom - wallTop);
  }

  // Light streaks blowing from inside towards the door; they flow while the door moves.
  function drawWind({ s, px }) {
    const flow = cur().phase === 'moving' ? cur().time * 1.1 : 0;
    const bottom = px(0, -0.09)[1], gap = 0.55 * s;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, bottom);
    ctx.clip();
    [-0.55, -0.2, 0.22, 0.6, 0.98, 1.22].forEach((x, i) => {
      for (let k = -1; k < bottom / gap + 1; k++) {
        const top = (k + (i * 0.37 + flow / 0.55) % 1) * gap;
        const points = [];
        for (let j = 0; j <= 6; j++) points.push([px(x, 0)[0] + Math.sin(j * 1.05) * 0.025 * s, top + j / 6 * 0.3 * s]);
        line(points, 'rgba(200,225,255,0.55)', 2);
        const [ex, ey] = points[6];
        line([[ex - 4, ey - 5], [ex, ey], [ex + 4, ey - 5]], 'rgba(200,225,255,0.55)', 2);
      }
    });
    ctx.restore();
  }

  function drawDoorLeaf({ s, on }, a) {
    ctx.lineCap = 'round';
    line([on(a, 0), on(a, DOOR.width)], '#6e4522', THICK * s + 2);
    line([on(a, 0), on(a, DOOR.width)], '#d9a05b', Math.max(3, THICK * s - 1));
    // a lever handle on each side: a stem out of the door, then a grip towards the hinge
    for (const side of [-1, 1]) {
      const out = side * (THICK / 2 + 0.045);
      line([on(a, DOOR.handle, 0), on(a, DOOR.handle, out), on(a, DOOR.handle - 0.08, out)], '#ffd43b', Math.max(3, 0.028 * s));
    }
    ctx.lineCap = 'butt';
  }

  function drawHinge({ s, px }) {
    const [x, y] = px(0, 0);
    disc(x, y, Math.max(5, 0.065 * s), '#ffb4a8');
    disc(x, y, Math.max(3.5, 0.05 * s), HINGE_RED);
    disc(x, y, Math.max(1.5, 0.018 * s), '#eef0f5');
  }

  // Keep labels off a face that is `back` metres behind the point pushed, `dx` to the side.
  function keepOff(view, [x, y], angle, dx, back, radius) {
    const fx = x + (dx * Math.cos(angle) - back * Math.sin(angle)) * view.s;
    const fy = y + (dx * Math.sin(angle) + back * Math.cos(angle)) * view.s;
    const r = radius * view.s;
    faces.push({ x: fx - r, y: fy, w: 2 * r, tall: 2 * r });
  }

  function drawChild(view, a, b) {
    const at = view.on(a, b, THICK / 2);
    const dx = Math.max(0, BODY_MIN - b);      // away from the hinge
    LiftArt.childTop(ctx, at[0], at[1], view.s, { angle: a, reach: [dx, 0] });
    keepOff(view, at, a, dx, 0.3, 0.16);
  }

  function drawElephant(view, a, d) {
    const at = view.on(a, d, -THICK / 2);
    const angle = a + Math.PI;
    // where its body is along the door: not in the wall by the hinge, nor in the wall past the doorway
    const past = (DOOR.width + 0.02 - 0.55 * Math.sin(a)) / Math.cos(a) - 0.39;
    const body = Math.min(Math.max(d, BODY_MIN), past);
    const dx = d - body;                       // turned round: positive is towards the hinge
    LiftArt.elephantTop(ctx, at[0], at[1], view.s, { angle, reach: [dx, 0], mood: elephantMood() });
    keepOff(view, at, angle, dx, 0.52, 0.2);
  }

  // The way a push point has travelled, d metres from the hinge, from angle `from` to angle `to`.
  function travelArc({ s, px }, d, from, to, color) {
    const [x, y] = px(0, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(x, y, d * s, from, to, to < from);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function doorTravel(view, a) {
    const r = machine(), p = progress(), { a: trunk, b } = setting();
    if (p === 0) return;
    if (shared.door === 'wind') {
      const from = DOOR.open * Math.PI / 180;
      line([view.on(from, 0), view.on(from, DOOR.width)], 'rgba(217,160,91,0.45)', 2, [3, 4]);
      travelArc(view, b, from, a, TEAL);
      const [x, y] = view.on(from, b);
      label(len(r.childDist * p), x - 8, Math.max(y + 10, view.px(0, 0.16)[1]), TEAL, 'right');
      return;
    }
    const from = DOOR.ajar * Math.PI / 180, mid = (from + a) / 2;
    line([view.on(from, 0), view.on(from, DOOR.width)], 'rgba(217,160,91,0.45)', 2, [3, 4]);
    travelArc(view, b, from, a, TEAL);
    travelArc(view, trunk, from, a, ORANGE);
    // Close to the hinge the arcs are too small to see, so they get no label.
    if (b >= BODY_MIN) label(len(r.childDist * p), ...view.on(mid, b + 0.3), TEAL, 'left');
    // beside the start, on the side the door has left
    if (trunk >= 0.15) label(len(r.loadDist * p), ...view.on(from + Math.sign(from - a) * 0.16, trunk + 0.05), ORANGE, 'left');
  }

  // Dashed lines from the hinge to each push point, on the far side of the door from the pusher.
  function doorMeasures(view, a) {
    const set = setting();
    const lines = [[set.b, -0.11, TEAL]];
    if (shared.door === 'duel') lines.push([set.a, 0.11, ORANGE]);
    for (const [d, side, color] of lines) {
      measure(view.on(a, 0, side), view.on(a, d, side), color);
      // the wind's label stays clear of the child's arrow, which starts at d
      const middle = shared.door === 'wind' && d < 0.2 ? d + 0.12 : d / 2;
      const [x, y] = view.on(a, middle, side * 2.1);
      label(t('{n} cm', { n: num(cm(d)) }), x, y, color);
    }
  }

  function doorArrows(view, a) {
    const r = machine(), set = setting(), duel = shared.door === 'duel';
    const up = a - Math.PI / 2;                 // the way the child pushes
    // the elephant's arrow is 0.55 m long; in the duel the child's is in true proportion
    const perN = duel ? 0.55 * view.s / r.load : 0.6 * view.s / PUSH;
    const tip = (from, angle, length) => [from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length];
    if (duel) {
      const from = view.on(a, set.a, -THICK / 2), length = r.load * perN;
      arrow(...from, up + Math.PI, length, ORANGE);
      const [x, y] = tip(from, up + Math.PI, length);
      label(inN(num(r.load)), x - 8, y - 4, ORANGE, 'right');
    }
    if (!duel && cur().phase === 'ready') return;
    const mine = r.outcome === 'stuck' ? PUSH : r.force;
    // in the wind it starts on the far side of the door, so that a small force isn't hidden
    const from = view.on(a, set.b, duel ? THICK / 2 : -THICK / 2);
    const length = Math.max(duel ? 9 : 16, mine * perN);
    arrow(...from, up, length, TEAL);
    const [x, y] = tip(from, up, length);
    label(inN(force(mine)), x + 8, y - (duel ? 2 : 10), TEAL, 'left');
  }

  function doorWords(view, a) {
    label(t('seen from above'), 8, 12, SOFT, 'left');
    label(t('hinge'), ...view.px(-0.09, -0.15), WHITE, 'right');
    const handle = view.on(a, DOOR.handle);
    if (shared.door === 'wind') {
      label(t('wind'), W - 8, 12, WHITE, 'right');
      label(t('handle'), ...view.on(a, DOOR.width + 0.17), WHITE);
    } else {
      const spot = view.px(1.02, -0.2);
      line([handle, [spot[0], spot[1] + 6]], 'rgba(232,236,248,0.6)', 1);
      label(t('handle'), ...spot, WHITE, 'left');
    }
  }

  function drawDoor() {
    const view = doorView(), a = doorAngle(), set = setting();
    drawRoom(view);
    if (shared.door === 'wind') drawWind(view);
    drawDoorLeaf(view, a);
    doorTravel(view, a);
    if (shared.door === 'duel') drawElephant(view, a, set.a);
    drawChild(view, a, set.b);
    drawHinge(view);
    doorMeasures(view, a);
    doorArrows(view, a);
    doorWords(view, a);
  }

  // ---------- Archimedes' lever ----------

  function drawArchimedes() {
    const r = Math.min(34, W * 0.065);
    const beam = H * 0.4, path = H * 0.74;
    const x0 = 24, x1 = W - 14;
    const at = (m) => x0 + (Math.log10(m) - LOG_FROM) / (LOG_TO - LOG_FROM) * (x1 - x0);
    const { distance, ly } = archNumbers();
    const x = Math.min(1, arch.time / 3);
    const p = arch.phase === 'done' ? 1 : arch.phase === 'ready' ? 0 : x * x * (3 - 2 * x);

    // The lever: Earth on the very short arm, Archimedes at the far end. The zigzag says "much longer than this".
    const gap = W * 0.55;
    line([[8, beam], [gap, beam], [gap + 6, beam - 9], [gap + 14, beam + 9], [gap + 20, beam], [x1, beam]], '#c98f4e', 5);
    LiftArt.earth(ctx, r + 6, beam - r - 3, r);
    LiftArt.pivot(ctx, 2 * r + 18, beam + 24, 20, { h: 1.1 });
    LiftArt.archimedes(ctx, x1 - 22, beam - 3, Math.min(40, H * 0.12));
    label(t('Earth'), r + 6, beam - 2 * r - 14, WHITE);

    // His end's trip, on a line of its own.
    wrap(t('The trip of his end, on a squeezed line: each step is {n} times longer.', { n: num(1000) }), W / 2, H * 0.53, W - 24, SOFT);
    line([[x0, path], [x1, path]], SOFT, 2, [6, 5]);
    line([[x0, path], [x0 + p * (at(distance) - x0), path]], TEAL, 4);
    for (let e = LOG_FROM; e <= LOG_TO; e += 3) line([[at(10 ** e), path - 6], [at(10 ** e), path + 6]], WHITE, 2);
    const marks = [
      [MOON_DIST, t('Moon'), -20], [SUN_DIST, t('Sun'), 20], [STAR_DIST, t('nearest star'), -20],
    ];
    if (arch.phase === 'done') marks.push([distance, t('{ly} light years', { ly }), 24]);
    for (const [m, name, dy] of marks) {
      disc(at(m), path, 4, m === distance ? TEAL : ORANGE);
      label(name, at(m), path + dy, m === distance ? TEAL : WHITE);
    }
    disc(x0 + p * (at(distance) - x0), path, 7, TEAL);
  }

  // ---------- Drawing ----------

  function draw() {
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b2236');
    bg.addColorStop(1, '#101523');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (arch.on) drawArchimedes();
    else if (shared.tab === 'door') drawDoor();
    else {
      easeBox(0);
      drawMachine();
    }
    placeLabels();
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    draw();
  }
  new ResizeObserver(resize).observe(canvas);

  // Redraws only while something moves.
  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    const st = arch.on ? arch : cur();
    const zooming = !arch.on && shared.tab !== 'door' && easeBox(dt);
    if (st.phase === 'moving') {
      st.time += dt;
      if (st.time >= (arch.on ? 3 : duration(st))) finish();
      refresh();
    } else if (zooming) {
      draw();
    }
    requestAnimationFrame(frame);
  }

  refresh();
  requestAnimationFrame(frame);
})();
