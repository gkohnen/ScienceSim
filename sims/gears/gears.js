// Gear workshop: the page. The numbers are in trains.js, the tooth shapes in teeth.js,
// the drawing of parts in art.js.
(() => {
  'use strict';

  const { BIKE, ROW_SIZES, MAX_ROW, CLOCK_SIZES, CLOCK_EACH, PAIR, MAX_PAIRS } = Trains;
  const TAU = Math.PI * 2;
  const HOUR = '#ff5a4e';
  const ORANGE = '#ff9f0a', TEAL = '#2ee6c8', PINK = '#ff7b9c', WHITE = '#e8ecf8', SOFT = '#aab4d0';
  const ROW_COLORS = ['#4f86e8', '#2f9e77', '#9a6bd4', '#c75f7c', '#64789f'];
  const CLOCK_COLORS = ['#4f86e8', '#2f9e77', '#f79cbd', '#9a6bd4'];   // blue, green, pink, purple
  const TOOTH_RATE = 7;                        // teeth per second, two wheels
  const BIKE_SPEEDUP = 5;                      // the ride is shown this much faster
  const CLOCK_SECONDS = 10;                    // for 12 turns of the minute hand
  const SHAKE_SECONDS = 1;
  const BLUR_FROM = 0.25;                      // teeth per frame
  const PITCH_MM = 12.7, ARM_MM = BIKE.arm * 1000, AXLES_MM = 400;
  const TRIO = Teeth.trio(16, 16, 16);
  const FEWEST = Trains.fewest();
  const UNIVERSE_BILLION = Trains.UNIVERSE / 1e9;
  const START_PAIRS = 10;

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  const t = (key, vars) => Site.t(key, vars);
  const num = (x, d = 0) => Site.num(x, d);
  // Up to `d` decimals, without trailing zeros.
  const tidy = (x, d = 2) => {
    let k = 0;
    while (k < d && Math.abs(x * 10 ** k - Math.round(x * 10 ** k)) > 1e-6) k++;
    return num(x, k);
  };
  const turnsText = (x, d = 2) => (Math.abs(x - 1) < 1e-9 ? t('1 turn') : t('{n} turns', { n: num(x, d) }));
  const teethText = (n) => t('{n} teeth', { n: num(n) });
  const gearName = (front, back) => t('{f}/{b}', { f: num(front), b: num(back) });

  // ---------- State ----------

  const shared = { tab: 'two', sub: null, nudge: false };
  // phase: 'ready', 'moving' or 'done'
  const two = { teeth: [8, 24], guess: {}, phase: 'ready', passed: 0, from: 0, to: 0 };
  const bike = {
    hill: true, front: 32, back: 32, guess: null, needGuess: true, judged: null,
    phase: 'ready', time: 0, rides: { hill: new Map(), flat: new Map() },
  };
  const clock = { sizes: [8, 16, 8, 24], slot: 0, phase: 'ready', minute: 0, best: null };
  const trio = { guess: null, phase: 'ready', time: 0 };
  const slow = { guess: null, phase: 'ready', pairs: START_PAIRS, since: 0 };

  const view = () => shared.sub || shared.tab;
  const current = () => ({ two, bike, clock, trio, slow })[view()];
  const busy = () => view() !== 'slow' && current().phase === 'moving';

  // Which contacts pass their teeth too fast to draw them.
  let blur = [];

  // ---------- Times of the slow chain ----------

  function duration(s) {
    if (s < 60) return t('{n} s', { n: num(s) });
    if (s < 3600) {
      const rest = Math.round(s % 60), m = Math.floor(s / 60);
      if (s < 600 && rest) return t('{m} min {s} s', { m: num(m), s: num(rest) });
      return t('{n} min', { n: num(Math.round(s / 60)) });
    }
    if (s < 86400) return t('{n} h', { n: num(s / 3600, 1) });
    const days = s / 86400, years = s / Trains.YEAR;
    const short = (x) => num(x, x < 10 ? 1 : 0);
    if (years < 1) return t('{n} days', { n: short(days) });
    if (years < 1e4) return t('{n} years', { n: short(years) });
    if (years < 1e6) return t('{n} thousand years', { n: short(years / 1e3) });
    if (years < 1e9) return t('{n} million years', { n: short(years / 1e6) });
    return t('{n} billion years', { n: num(years / 1e9, 1) });
  }

  function lastTurned(turns) {
    if (turns >= 1) return turnsText(turns);
    if (turns >= 0.001) return t('{n} of a turn', { n: num(turns, 3) });
    if (turns >= 1e-6) return t('less than a thousandth of a turn');
    if (turns >= 1e-9) return t('less than a millionth of a turn');
    return t('less than a billionth of a turn');
  }

  const elapsed = () => (slow.phase === 'ready' ? 0 : (performance.now() - slow.since) / 1000);

  // ---------- Questions and guesses ----------

  // Each group: a caption, the choices, and where the chosen one is kept.
  const GUESSES = {
    way: { caption: 'Which way?', list: [['same', 'The same way'], ['other', 'The other way']] },
    speed: { caption: 'How fast?', list: [['faster', 'Faster'], ['equal', 'Just as fast'], ['slower', 'Slower']] },
    last: { list: [['same', 'Like the first one'], ['other', 'The other way']] },
    trio: { long: true, list: [['three', 'All three turn'], ['two', 'Only two turn'], ['stuck', 'They are stuck']] },
    slow: { long: true, list: [['day', 'After about a day'], ['year', 'After about a year'], ['years', 'After about 300 years']] },
  };
  const BIKE_GEARS = [[32, 32], [32, 16], [48, 16]];

  function guessGroups() {
    const v = view();
    if (v === 'two') {
      const locked = two.phase !== 'ready' || two.passed > 0;
      const keys = two.teeth.length === 2 ? ['way', 'speed'] : ['last'];
      return keys.map((key) => ({ key, ...GUESSES[key], chosen: two.guess[key], locked }));
    }
    if (v === 'bike') {
      if (!bike.needGuess && !bike.guess) return [];
      return [{
        key: 'gear', long: true, chosen: bike.guess, locked: !bike.needGuess || bike.phase !== 'ready',
        list: BIKE_GEARS.map(([f, b]) => [`${f}-${b}`, t('Front {f}, back {b}', { f: num(f), b: num(b) }), true]),
      }];
    }
    if (v === 'trio') return [{ key: 'trio', ...GUESSES.trio, chosen: trio.guess, locked: trio.phase !== 'ready' }];
    if (v === 'slow') return [{ key: 'slow', ...GUESSES.slow, chosen: slow.guess, locked: slow.phase !== 'ready' }];
    return [];
  }

  function choose(key, id) {
    if (guessGroups().find((g) => g.key === key)?.locked !== false) return;
    shared.nudge = false;
    if (view() === 'two') two.guess[key] = id;
    else if (view() === 'bike') {
      bike.guess = id;
      [bike.front, bike.back] = id.split('-').map(Number);
      bike.phase = 'ready';
      bike.time = 0;
    } else current().guess = id;
    refresh();
  }

  function question() {
    switch (view()) {
      case 'two': return t(two.teeth.length === 2 ? 'What will the second wheel do?' : 'Which way will the last wheel turn?');
      case 'bike':
        if (!bike.needGuess && !bike.guess) return t('Choose a gear and ride 100 m.');
        return t(bike.hill ? 'Which gear makes the hill easiest?' : 'Which gear needs the fewest pedal turns?');
      case 'clock': return t('Make the hour hand turn once while the minute hand turns 12 times.');
      case 'trio': return t('Turn the first wheel. What happens?');
      default: return t('10 pairs: when has the last wheel turned once?');
    }
  }

  function mainLabel() {
    switch (view()) {
      case 'two': return t(two.phase === 'done' || two.from > 0 ? 'Keep turning' : 'Turn!');
      case 'bike': return t(bike.phase === 'done' ? 'Ride again' : 'Ride!');
      case 'clock': return t(clock.phase === 'done' ? 'Run again' : 'Run the clock!');
      case 'trio': return t(trio.phase === 'done' ? 'Try again' : 'Turn!');
      default:
        if (slow.phase === 'ready') return t('Turn!');
        return t(slow.pairs < MAX_PAIRS ? 'Add a pair' : 'Start again');
    }
  }

  function secondLabel() {
    if (view() === 'trio') return t('Back to the wheels');
    if (view() === 'slow') return t('Back to the clock');
    if (view() === 'two' && two.phase === 'done') return t('Start again');
    return '';
  }

  // ---------- Actions ----------

  function mainAction() {
    const v = view();
    if (busy()) return;
    if (v === 'two') {
      const need = two.teeth.length === 2 ? ['way', 'speed'] : ['last'];
      if (two.passed === 0 && need.some((key) => !two.guess[key])) shared.nudge = true;
      else {
        two.from = two.passed;
        two.to = two.passed + Trains.slowestTurn(two.teeth);
        start(two);
      }
    } else if (v === 'bike') {
      if (bike.needGuess && !bike.guess) shared.nudge = true;
      else {
        bike.judged = bike.needGuess ? bike.guess : null;
        bike.needGuess = false;
        if (bike.judged === null) bike.guess = null;
        bike.time = 0;
        start(bike);
      }
    } else if (v === 'clock') {
      clock.minute = 0;
      start(clock);
    } else if (v === 'trio') {
      if (trio.phase === 'done') resetTrio();
      else if (!trio.guess) shared.nudge = true;
      else {
        trio.time = 0;
        start(trio);
      }
    } else if (slow.phase === 'ready') {
      if (!slow.guess) shared.nudge = true;
      else {
        slow.since = performance.now();
        slow.phase = 'moving';
        showStage();
      }
    } else if (slow.pairs < MAX_PAIRS) slow.pairs++;
    else resetSlow();
    refresh();
  }

  function start(st) {
    st.phase = 'moving';
    showStage();
    if (calm.matches) advance(Infinity);
  }

  // Move whatever is running on by dt seconds.
  function advance(dt) {
    if (!busy()) return false;
    const v = view();
    if (v === 'two') {
      two.passed = Math.min(two.to, two.passed + TOOTH_RATE * dt);
      if (two.passed >= two.to) two.phase = 'done';
    } else if (v === 'bike') {
      const total = Trains.bike(bike).seconds / BIKE_SPEEDUP;
      bike.time = Math.min(total, bike.time + dt);
      if (bike.time >= total) finishRide();
    } else if (v === 'clock') {
      clock.minute = Math.min(12, clock.minute + 12 * dt / CLOCK_SECONDS);
      if (clock.minute >= 12) finishClock();
    } else if (v === 'trio') {
      trio.time += dt;
      if (trio.time >= SHAKE_SECONDS) trio.phase = 'done';
    }
    return true;
  }

  function finishRide() {
    bike.phase = 'done';
    const { front, back, hill } = bike;
    const r = Trains.bike({ front, back, hill });
    bike.rides[road()].set(`${front}-${back}`, { front, back, force: r.force, turns: r.pedalTurns, ratio: r.ratio });
  }

  function finishClock() {
    clock.phase = 'done';
    const r = Trains.clock(clock.sizes);
    if (r.works) clock.best = Math.min(clock.best ?? Infinity, r.total);
  }

  const road = () => (bike.hill ? 'hill' : 'flat');

  function resetTwo() {
    Object.assign(two, { phase: 'ready', passed: 0, from: 0, to: 0, guess: {} });
    shared.nudge = false;
  }

  function resetBike() {
    bike.phase = 'ready';
    bike.time = 0;
    bike.judged = null;
    if (!bike.needGuess) bike.guess = null;
    shared.nudge = false;
  }

  function resetClock() {
    clock.phase = 'ready';
    clock.minute = 0;
  }

  function resetTrio() {
    Object.assign(trio, { guess: null, phase: 'ready', time: 0 });
  }

  function resetSlow() {
    Object.assign(slow, { guess: null, phase: 'ready', pairs: START_PAIRS });
  }

  // Leaving a scene stops what was running there.
  function go(tab, sub = null) {
    if (tab === shared.tab && sub === shared.sub) return;
    if (current().phase === 'moving') {
      ({ two: resetTwo, bike: resetBike, clock: resetClock, trio: resetTrio, slow: resetSlow })[view()]();
    }
    shared.tab = tab;
    shared.sub = sub;
    shared.nudge = false;
    if (sub === 'trio') resetTrio();
    if (sub === 'slow') resetSlow();
    blur = [];
    refresh();
  }

  function setTeeth(teeth) {
    two.teeth = teeth;
    resetTwo();
    refresh();
  }

  function setGear(values) {
    const newRoad = values.hill !== undefined && values.hill !== bike.hill;
    Object.assign(bike, values);
    if (newRoad) {
      bike.needGuess = true;
      bike.guess = null;
    }
    resetBike();
    refresh();
  }

  function setSize(n) {
    clock.sizes[clock.slot] = n;
    clock.slot = (clock.slot + 1) % 4;
    resetClock();
    refresh();
  }

  // On a phone the buttons are below the picture: bring the picture back.
  function showStage() {
    const r = canvas.getBoundingClientRect();
    if (r.top < -r.height / 3 || r.bottom > window.innerHeight + r.height / 3) {
      $('stage').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }

  // ---------- Messages ----------

  const verdict = (right) => t(right ? 'You were right!' : 'Surprise!');

  function twoLines() {
    if (two.phase !== 'done') return [];
    const teeth = two.teeth, n = teeth.length, last = teeth[n - 1];
    const k = Trains.ratio(teeth[0], last);              // above 1: slower
    const speed = k > 1 ? 'slower' : k < 1 ? 'faster' : 'equal';
    const times = tidy(k > 1 ? k : 1 / k);
    const lines = [];
    if (n === 2) {
      const way = two.guess.way === 'other', fast = two.guess.speed === speed;
      lines.push(verdict(way && fast) + ' ' + t({
        slower: 'The second wheel turns the other way, {k} times slower.',
        faster: 'The second wheel turns the other way, {k} times faster.',
        equal: 'The second wheel turns the other way, just as fast.',
      }[speed], { k: times }));
      if (way !== fast) {
        lines.push(t(way ? 'You were right about the direction, but not about the speed.'
          : 'You were right about the speed, but not about the direction.'));
      }
      lines.push(speed === 'equal' ? t('And just as strongly.') : t(speed === 'slower'
        ? 'But it turns {k} times as strongly. You never get anything for free.'
        : 'But it turns {k} times less strongly. You never get anything for free.', { k: times }));
    } else {
      const dir = Trains.row(teeth)[n - 1].dir === 1 ? 'same' : 'other';
      lines.push(verdict(two.guess.last === dir) + ' ' + t(dir === 'same'
        ? 'The last wheel turns the same way as the first one.'
        : 'The last wheel turns the other way from the first one.'));
      lines.push(t('Each wheel turns its neighbour the other way.'));
      lines.push(t('The wheels in between change the direction, not the speed: only the first and the last wheel count.'));
      lines.push(t({
        slower: 'The last wheel turns {k} times slower than the first.',
        faster: 'The last wheel turns {k} times faster than the first.',
        equal: 'The last wheel turns just as fast as the first.',
      }[speed], { k: times }));
    }
    const passed = Math.round(two.passed);
    lines.push(n === 2 ? t('{n} teeth passed on both wheels.', { n: num(passed) })
      : t('{n} teeth passed at every contact.', { n: num(passed) }));
    if (n === 2 && teeth[0] !== teeth[1]) {
      const meet = Trains.meetAgain(teeth[0], teeth[1]);
      if (passed % meet.teeth === 0) {
        const a = passed / teeth[0], b = passed / teeth[1];
        lines.push(t(a === 1
          ? 'The two painted teeth are side by side again: after 1 turn of wheel 1 and {b} of wheel 2.'
          : 'The two painted teeth are side by side again: after {a} turns of wheel 1 and {b} of wheel 2.',
        { a: num(a), b: num(b) }));
      }
    }
    return lines;
  }

  function bikeLines() {
    if (bike.phase !== 'done') return [];
    const { front, back, hill } = bike;
    const r = Trains.bike({ front, back, hill });
    const easiest = Trains.bike({ front: 32, back: 32, hill });
    const lines = [];
    if (bike.judged) {
      const best = hill ? '32-32' : '48-16';
      lines.push(verdict(bike.judged === best) + ' ' + t(hill
        ? '32/32 makes the hill easiest.' : '48/16 needs the fewest pedal turns.'));
    }
    if (!hill) {
      lines.push(t('{n} pedal turns.', { n: tidy(r.pedalTurns, 1) }));
      lines.push(t('Without friction you just roll along: no force needed in any gear. On a real road, air and tyres slow you down, so you do have to push.'));
      return lines;
    }
    lines.push(t('{f} N on the pedals, {n} pedal turns.', { f: tidy(r.force, 1), n: tidy(r.pedalTurns, 1) }));
    if (r.ratio === easiest.ratio) lines.push(t('The easiest gear, but the most pedalling. You never get anything for free.'));
    else {
      lines.push(t('Compared with 32/32: {k} times the force, {k} times fewer pedal turns. The energy is the same.',
        { k: tidy(r.ratio / easiest.ratio) }));
    }
    if (r.force > r.standing) {
      lines.push(t('That is more than you can push by just standing on the pedals (about {n} N). In real life you would probably get off and walk.',
        { n: num(r.standing) }));
    }
    const rides = bike.rides[road()];
    if (r.ratio === 2 && rides.has('32-16') && rides.has('48-24')) {
      lines.push(t('32/16 and 48/24 are different cogs, but the same gear!'));
    }
    return lines;
  }

  function clockLines() {
    if (clock.phase !== 'done') return [];
    const r = Trains.clock(clock.sizes);
    if (!r.works) {
      return [
        t('The hour hand turned {n} times. It should turn once.', { n: tidy(r.hourTurns) }),
        t(r.hourTurns > 1 ? 'Make it slower: let a small wheel drive a bigger one.'
          : 'Make it faster: let a big wheel drive a smaller one.'),
      ];
    }
    const lines = [t('It works! Both hands turn the same way: two pairs turn the direction round twice.')];
    if (r.total === FEWEST) lines.push(t('⭐ {n} teeth: nobody can do it with fewer from this box!', { n: num(r.total) }));
    else if (clock.best > FEWEST) lines.push(t('You used {n} teeth. Can you do it with fewer?', { n: num(r.total) }));
    lines.push(t(r.sameCentre ? '⭐⭐ Both hands on the same centre, like a real clock!'
      : 'Star challenge: put both hands on the same centre. Both pairs must be equally far apart.'));
    return lines;
  }

  function trioLines() {
    if (trio.phase !== 'done') return [];
    return [
      verdict(trio.guess === 'stuck') + ' ' + t('Stuck!'),
      t('Neighbours must turn opposite ways. Wheels 2 and 3 both touch wheel 1, so both must turn the other way. But they also touch each other!'),
      t('Four wheels in a ring can turn.'),
    ];
  }

  function slowLines() {
    if (slow.phase === 'ready') return [];
    const n = slow.pairs, r = Trains.slow(n);
    const lines = [];
    if (n === START_PAIRS) lines.push(verdict(slow.guess === 'years'));
    lines.push(t('{n} pairs: the last wheel has turned once after {t}.', { n: num(n), t: duration(r.seconds) }));
    if (r.beatsUniverse) {
      lines.push(t('Longer than the universe has existed!'));
      lines.push(t('The universe is about {n} billion years old.', { n: num(UNIVERSE_BILLION, 1) }));
    }
    return lines;
  }

  const LINES = { two: twoLines, bike: bikeLines, clock: clockLines, trio: trioLines, slow: slowLines };

  // ---------- Controls ----------

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function makeButton(parent, className, label, onClick) {
    const b = el('button', className, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    parent.appendChild(b);
    return b;
  }

  function setText(e, text) {
    if (e.textContent !== text) e.textContent = text;
  }
  function setAttr(e, name, value) {
    if (e.getAttribute(name) !== String(value)) e.setAttribute(name, value);
  }

  // Wheel rows are only rebuilt when their number changes, so that focus stays.
  function updateWheelRows() {
    const box = $('wheel-rows');
    if (box.children.length !== two.teeth.length) {
      box.replaceChildren();
      two.teeth.forEach((_, i) => {
        const row = el('div', 'wheel-row');
        const name = t('Wheel {n}', { n: num(i + 1) });
        row.appendChild(el('span', 'ctl-label', name));
        const chips = el('div', 'chips');
        chips.setAttribute('role', 'group');
        chips.setAttribute('aria-label', name);
        for (const n of ROW_SIZES) {
          makeButton(chips, 'chip', num(n), () => {
            if (two.teeth[i] === n) return;
            setTeeth(two.teeth.map((old, j) => (j === i ? n : old)));
          }).dataset.teeth = n;
        }
        row.appendChild(chips);
        box.appendChild(row);
      });
    }
    [...box.children].forEach((row, i) => {
      for (const b of row.lastChild.children) setAttr(b, 'aria-pressed', +b.dataset.teeth === two.teeth[i]);
    });
    $('add').disabled = two.teeth.length >= MAX_ROW;
    $('remove').disabled = two.teeth.length <= 2;
  }

  const roadChips = [[true, 'Up the hill'], [false, 'Flat road']].map(([hill, label]) =>
    [makeButton($('roads'), 'chip', t(label), () => setGear({ hill })), hill]);
  const frontChips = BIKE.fronts.map((n) => [makeButton($('fronts'), 'chip', num(n), () => setGear({ front: n })), n]);
  const backChips = BIKE.backs.map((n) => [makeButton($('backs'), 'chip', num(n), () => setGear({ back: n })), n]);

  const SLOT_NAMES = ['Minute hand', 'Green wheel', 'Pink wheel', 'Hour hand'];
  const slotButtons = SLOT_NAMES.map((name, i) => {
    const b = makeButton($('slots'), 'chip', '', () => { clock.slot = i; refresh(); });
    const swatch = el('i', 'swatch');
    swatch.style.background = CLOCK_COLORS[i];
    const title = el('span');
    title.append(swatch, t(name));
    b.append(title, el('b'));
    return b;
  });
  const boxButtons = CLOCK_SIZES.map((n) => {
    const b = makeButton($('box'), 'chip', '', () => setSize(n));
    b.append(el('b', '', num(n)), el('small'));
    return b;
  });

  function updateClockControls() {
    slotButtons.forEach((b, i) => {
      setAttr(b, 'aria-pressed', i === clock.slot);
      setText(b.lastChild, teethText(clock.sizes[i]));
    });
    boxButtons.forEach((b, i) => {
      const n = CLOCK_SIZES[i];
      const left = CLOCK_EACH - clock.sizes.filter((m) => m === n).length;
      const own = clock.sizes[clock.slot] === n;
      b.disabled = left === 0 && !own;
      setAttr(b, 'aria-pressed', own);
      setText(b.lastChild, t('{n} left', { n: num(left) }));
    });
  }

  let shownGuesses = '';
  function updateGuesses() {
    const groups = guessGroups(), box = $('guess');
    const key = groups.map((g) => g.key).join();
    if (key !== shownGuesses) {
      shownGuesses = key;
      box.replaceChildren();
      for (const g of groups) {
        if (g.caption) box.appendChild(el('p', 'guess-caption', t(g.caption)));
        const row = el('div', g.long ? 'guess long' : 'guess');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', g.caption ? t(g.caption) : t('Your guess'));
        row.dataset.key = g.key;
        for (const [id, label, ready] of g.list) {
          makeButton(row, 'btn guess-btn', ready ? label : t(label), () => choose(g.key, id)).dataset.guess = id;
        }
        box.appendChild(row);
      }
    }
    box.classList.toggle('nudge', shared.nudge);
    for (const g of groups) {
      for (const b of box.querySelector(`[data-key="${g.key}"]`).children) {
        setAttr(b, 'aria-pressed', b.dataset.guess === g.chosen);
        setAttr(b, 'aria-disabled', g.locked);
      }
    }
    setText($('guess-hint'), shared.nudge ? t('Guess first!') : '');
  }

  const LABELS = {
    two: 'A row of toothed wheels. Each has one painted tooth.',
    bike: 'A child riding a bike, and a close-up of the pedals, the chain and the two cogs.',
    clock: 'Four toothed wheels that drive the two hands of a clock.',
    trio: 'Three toothed wheels that all touch each other.',
    slow: 'A long chain of pairs of wheels, a small one driving a big one each time.',
  };

  function updateControls() {
    const v = view();
    for (const b of modeBtns) {
      const on = b.dataset.mode === shared.tab;
      setAttr(b, 'aria-checked', on);
      b.tabIndex = on ? 0 : -1;
    }
    setText($('question'), question());
    updateGuesses();
    setText($('main'), mainLabel());
    setAttr($('main'), 'aria-disabled', busy());
    const second = secondLabel();
    $('second').hidden = !second;
    setText($('second'), second);
    $('slow-intro').hidden = v !== 'slow';
    $('set-two').hidden = v !== 'two';
    $('set-bike').hidden = v !== 'bike';
    $('set-clock').hidden = v !== 'clock';
    if (v === 'two') updateWheelRows();
    if (v === 'clock') updateClockControls();
    for (const [b, hill] of roadChips) setAttr(b, 'aria-pressed', hill === bike.hill);
    for (const [b, n] of frontChips) setAttr(b, 'aria-pressed', n === bike.front);
    for (const [b, n] of backChips) setAttr(b, 'aria-pressed', n === bike.back);
    for (const name of ['bike', 'clock', 'trio', 'slow']) canvas.classList.toggle(name, v === name);
    setAttr(canvas, 'aria-label', t(LABELS[v]));
  }

  // ---------- Readouts and lists ----------

  function readoutCells() {
    const v = view();
    if (v === 'two') {
      const started = two.phase !== 'ready' || two.passed > 0;
      return Trains.row(two.teeth).map((w, i) => [
        t('Wheel {n} · {teeth} teeth', { n: num(i + 1), teeth: num(w.teeth) }),
        turnsText(two.passed / w.teeth),
        started ? t('strength × {k}', { k: tidy(w.moment) }) : t('strength × ?'),
      ]);
    }
    if (v === 'bike') {
      const r = Trains.bike(bike), p = rideProgress(), started = bike.phase !== 'ready';
      const metres = (x) => t('{n} m', { n: num(x, 1) });
      return [
        [t('Gear'), t('× {k}', { k: tidy(r.ratio) })],
        [t('Pedal turns'), started ? num(r.pedalTurns * p, 1) : '–'],
        [t('Back wheel turns'), started ? num(r.wheelTurns * p, 1) : '–'],
        [t('Your force'), started ? t('{n} N', { n: tidy(r.force, 1) }) : '–'],
        [t('Your feet move'), started ? metres(r.pedalPath * p) : '–'],
        [t('You climb'), started ? metres(r.rise * p) : '–'],
      ];
    }
    if (v === 'clock') {
      const [a, b, c, d] = clock.sizes, r = Trains.clock(clock.sizes);
      const sum = (x, y) => t('{a}\u00a0+\u00a0{b}\u00a0=\u00a0{s}', { a: num(x), b: num(y), s: num(x + y) });
      return [
        [t('Minute hand'), turnsText(clock.minute)],
        [t('Hour hand'), turnsText(clock.minute / r.ratio)],
        [t('Slower by'), t('× {k}', { k: tidy(r.ratio) })],
        [t('Teeth in all'), num(r.total)],
        [t('Fewest so far'), clock.best === null ? '–' : teethText(clock.best)],
        [t('Same centre?'), r.sameCentre ? t('{x}, {y}', { x: sum(a, b), y: sum(c, d) })
          : t('{x} ≠ {y}', { x: num(a + b), y: num(c + d) })],
      ];
    }
    if (v === 'slow') {
      const e = elapsed();
      return [
        [t('Pairs'), num(slow.pairs)],
        [t('First wheel'), turnsText(e, 0)],
        [t('Last wheel'), slow.phase === 'ready' ? '–' : lastTurned(Trains.slowTurned(slow.pairs, e))],
      ];
    }
    return [];
  }

  function updateReadouts() {
    const box = $('readouts'), cells = readoutCells();
    const shape = cells.map((c) => c.length).join();
    if (box.dataset.shape !== shape) {
      box.dataset.shape = shape;
      box.style.setProperty('--cols', cells.length === 6 ? 3 : cells.length);   // no empty cells
      box.replaceChildren(...cells.map((c) => {
        const d = el('div', 'readout');
        d.append(el('span', 'label'), el('span', 'value'), ...(c.length > 2 ? [el('span', 'label')] : []));
        return d;
      }));
    }
    cells.forEach((c, i) => c.forEach((text, k) => setText(box.children[i].children[k], text)));
  }

  const rideProgress = () => bike.time * BIKE_SPEEDUP / Trains.bike(bike).seconds;

  function updateEnergy() {
    $('energy').hidden = view() !== 'bike';
    if (view() !== 'bike') return;
    const r = Trains.bike(bike), p = rideProgress();
    const full = Trains.bike({ front: bike.front, back: bike.back, hill: true }).workOut;
    for (const [id, work] of [['e-in', r.workIn], ['e-out', r.workOut]]) {
      setText($(id), t('{n} J', { n: num(work * p) }));
      $(id + '-bar').style.width = 100 * work * p / full + '%';
    }
  }

  let shownRides = '';
  function updateRides() {
    const rides = [...bike.rides[road()].values()].sort((a, b) => a.ratio - b.ratio || a.front - b.front);
    $('rides').hidden = view() !== 'bike' || !rides.length;
    const key = road() + rides.map((r) => `${r.front}-${r.back}`).join();
    if (key === shownRides) return;
    shownRides = key;
    $('rides-body').replaceChildren(...rides.map((r) => {
      const tr = el('tr');
      tr.append(el('td', '', gearName(r.front, r.back)), el('td', '', t('{n} N', { n: num(r.force, 1) })),
        el('td', '', tidy(r.turns, 1)));
      return tr;
    }));
  }

  let shownTimes = -1;
  function updateTimes() {
    $('slow-list').hidden = view() !== 'slow' || slow.phase === 'ready';
    const n = slow.phase === 'ready' ? 0 : slow.pairs;
    if (n === shownTimes) return;
    shownTimes = n;
    const list = $('times');
    list.style.gridTemplateRows = `repeat(${Math.ceil(n / 2)}, auto)`;
    list.replaceChildren(...Array.from({ length: n }, (_, i) =>
      el('li', i === n - 1 ? 'now' : '', t('{n}: {t}', { n: num(i + 1), t: duration(Trains.slow(i + 1).seconds) }))));
  }

  // The message box only changes when its text does, so it is read out once.
  let shownMessage = '';
  function showMessage() {
    const lines = LINES[view()]();
    const key = lines.join('\n');
    if (key === shownMessage) return;
    shownMessage = key;
    $('msg').replaceChildren(...lines.map((line) => el('p', '', line)));
  }

  function refresh() {
    updateControls();
    updateReadouts();
    updateEnergy();
    updateRides();
    updateTimes();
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

  function placeLabels() {
    const placed = [];
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    for (const l of labels) {
      ctx.font = `600 ${l.size}px system-ui, sans-serif`;
      const w = ctx.measureText(l.str).width, h = l.size + 2;
      const x = Math.max(3, Math.min(W - w - 3, l.align === 'left' ? l.x : l.align === 'right' ? l.x - w : l.x - w / 2));
      const inside = (y) => Math.max(h / 2 + 2, Math.min(H - h / 2 - 2, y));
      const free = (y) => placed.every((q) => x > q.x + q.w + 4 || x + w + 4 < q.x || Math.abs(y - q.y) >= h);
      let y = inside(l.y);
      // below first, then above
      for (let i = 1; i <= 12 && !free(y); i++) y = inside(l.y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * h);
      placed.push({ x, y, w });
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10,14,26,0.9)';
      ctx.strokeText(l.str, x, y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.str, x, y);
    }
    labels = [];
  }

  // The two equal pushes where the teeth touch. phi: from the driving wheel's centre to the
  // contact; dir: the way the driving wheel turns.
  function pushes(x, y, phi, dir, length) {
    const along = Math.atan2(dir * Math.cos(phi), -dir * Math.sin(phi));
    const ux = 5 * Math.cos(phi), uy = 5 * Math.sin(phi);
    GearArt.arrow(ctx, x + ux, y + uy, along, length, TEAL);
    GearArt.arrow(ctx, x - ux, y - uy, along + Math.PI, length, PINK);
  }

  const pushNote = () => {
    label(t('The teeth push equally hard both ways'), W / 2, 13, SOFT);
  };

  // ---------- Two wheels ----------

  function drawTwo() {
    const wheels = Trains.row(two.teeth);
    const n = wheels.length;
    const xs = [0];
    for (let i = 1; i < n; i++) xs.push(xs[i - 1] + (two.teeth[i - 1] + two.teeth[i]) / 2);
    const tips = two.teeth.map((z) => Teeth.wheel(z).tip);
    const left = -tips[0], width = xs[n - 1] + tips[n - 1] - left, height = 2 * Math.max(...tips);
    const m = Math.min(14, (W - 24) / width, (H - 120) / height);
    const ox = (W - width * m) / 2 - left * m;
    const cy = H / 2 - 4;
    const started = two.phase !== 'ready' || two.passed > 0;
    let angle = 0;
    wheels.forEach((w, i) => {
      const x = ox + xs[i] * m;
      if (i) angle = Teeth.start(two.teeth[i - 1], angle, w.teeth, 0);
      GearArt.wheel(ctx, x, cy, m, {
        teeth: w.teeth, angle: Teeth.turned(w.teeth, angle, w.dir, two.passed),
        color: ROW_COLORS[i], blur: blur[0],
      });
      if (i === 0 || started) {
        GearArt.turnArrow(ctx, x, cy, Math.max(14, tips[i] * m + 8), -Math.PI / 2, 1.4, w.dir, WHITE);
      }
      // on a narrow screen every other wheel's texts go lower, so that they don't run together
      const crowded = width * m / n < 80 && i % 2;
      const under = cy + height / 2 * m + 16 + (crowded ? 2 * fontSize() + 8 : 0);
      label(teethText(w.teeth), x, under, SOFT);
      label(turnsText(two.passed / w.teeth), x, under + fontSize() + 4, WHITE);
    });
    if (!started) return;
    for (let i = 0; i + 1 < n; i++) {
      pushes(ox + (xs[i] + two.teeth[i] / 2) * m, cy, 0, wheels[i].dir, Math.max(17, Math.min(42, m * 5)));
    }
    pushNote();
  }

  // ---------- Three wheels that all touch ----------

  function drawTrio() {
    const tip = Teeth.wheel(TRIO[0].teeth).tip;
    const xs = TRIO.map((w) => w.x), ys = TRIO.map((w) => w.y);
    const x0 = Math.min(...xs) - tip, x1 = Math.max(...xs) + tip;
    const y0 = Math.min(...ys) - tip, y1 = Math.max(...ys) + tip;
    const m = Math.min((W - 90) / (x1 - x0), (H - 70) / (y1 - y0));
    const shake = trio.phase === 'moving' && !calm.matches ? Math.sin(trio.time * 50) * 2.5 : 0;
    const ox = W / 2 - (x0 + x1) / 2 * m + shake, oy = H / 2 - (y0 + y1) / 2 * m;
    const at = TRIO.map((w) => [ox + w.x * m, oy + w.y * m]);
    TRIO.forEach((w, i) => {
      GearArt.wheel(ctx, ...at[i], m, { teeth: w.teeth, angle: w.angle, color: ROW_COLORS[i] });
      label(num(i + 1), at[i][0], at[i][1] + Math.max(16, m * 3.4), WHITE, 'center', 16);
    });
    const R = tip * m + 9;
    const arc = (i, mid, dir, color = WHITE) => GearArt.turnArrow(ctx, ...at[i], R, mid, 0.9, dir, color);
    if (trio.phase !== 'done') {
      if (trio.phase === 'moving') return;
      arc(0, Math.PI * 0.95, 1);
      return;
    }
    arc(0, Math.PI * 0.95, 1);
    arc(1, 0.05 * Math.PI, -1);
    arc(2, -Math.PI * 0.77, 1, ORANGE);
    arc(2, -Math.PI * 0.23, -1, ORANGE);
    label('?', at[2][0], at[2][1] - R - 8, ORANGE, 'center', 24);
  }

  // ---------- The clock ----------

  function drawClock() {
    const [a, b, c, d] = clock.sizes;
    const info = Trains.clock(clock.sizes), same = info.sameCentre;
    const tip = (n) => Teeth.wheel(n).tip;
    const xb = (a + b) / 2;
    const dirCD = same ? Math.PI : 0;                 // from the middle axle to the hour wheel
    const xd = same ? 0 : xb + (c + d) / 2;
    const dialR = same ? Math.max(tip(a), tip(d)) + 2 : 0;
    const left = Math.min(-tip(a), -dialR, xd - tip(d));
    const right = Math.max(xb + tip(b), xb + tip(c), xd + tip(d));
    const height = 2 * Math.max(tip(a), tip(b), tip(c), tip(d), dialR);
    const line = fontSize() + 4;
    const top = 14 + 2 * line, bottom = 8 + (same ? 4 : 2) * line;   // room for the texts
    const m = Math.min(12, (W - 28) / (right - left), (H - top - bottom) / height);
    const ox = (W - (right - left) * m) / 2 - left * m, cy = top + (H - top - bottom) / 2;
    const X = (u) => ox + u * m;

    const s1 = a * clock.minute, s2 = c * clock.minute / (b / a);
    const startB = Teeth.start(a, 0, b, 0);
    const startC = dirCD;
    const startD = Teeth.start(c, startC, d, dirCD);
    const angles = [
      Teeth.turned(a, 0, 1, s1), Teeth.turned(b, startB, -1, s1),
      Teeth.turned(c, startC, -1, s2), Teeth.turned(d, startD, 1, s2),
    ];
    const wheel = (i, u, alpha) => GearArt.wheel(ctx, X(u), cy, m, {
      teeth: clock.sizes[i], angle: angles[i], color: CLOCK_COLORS[i], blur: blur[i < 2 ? 0 : 1], alpha,
    });
    // Of the two wheels on the middle axle, the smaller one goes in front, or you couldn't see it.
    if (c > b) {
      wheel(3, xd, 1);
      wheel(2, xb, 1);
      wheel(1, xb, 1);
      wheel(0, 0, same ? 0.45 : 1);
    } else {
      wheel(0, 0, 1);
      wheel(1, xb, 1);
      wheel(2, xb, c < b ? 1 : 0.72);                 // same size: see-through
      wheel(3, xd, same ? 0.45 : 0.8);
    }

    // wheels 2 and 3 are fixed on one axle: a collar with three bolts that turns with them
    const collar = Math.max(6, Math.min(Math.min(b, c) * 0.28 * m, 16));
    GearArt.disc(ctx, X(xb), cy, collar, '#cdd5e4');
    for (let k = 0; k < 3; k++) {
      const q = angles[1] + TAU * k / 3;
      GearArt.disc(ctx, X(xb) + collar * 0.6 * Math.cos(q), cy + collar * 0.6 * Math.sin(q), collar * 0.2, '#1b2236');
    }

    const started = clock.phase !== 'ready';
    const turn = (u, n, dir) => GearArt.turnArrow(ctx, X(u), cy, Math.max(14, tip(n) * m + 7), -Math.PI / 2, 1.1, dir, WHITE);
    if (started) {
      const length = Math.max(16, Math.min(36, m * 5));
      pushes(X(a / 2), cy, 0, 1, length);
      pushes(X(xb + Math.cos(dirCD) * c / 2), cy, dirCD, -1, length);
      turn(xb, Math.max(b, c), -1);
    }
    turn(0, same ? Math.max(a, d) : a, 1);
    if (started && !same) turn(xd, d, 1);

    const hours = clock.minute / info.ratio;
    const longHand = same ? Math.max(34, dialR * m * 0.9) : Math.max(28, tip(a) * m * 0.9);
    const shortHand = same ? longHand * 0.6 : Math.max(20, tip(d) * m * 0.65);
    if (same) {
      GearArt.dial(ctx, X(0), cy, longHand * 1.12);
      GearArt.hand(ctx, X(0), cy, shortHand, hours, HOUR, 6);
      GearArt.hand(ctx, X(0), cy, longHand, clock.minute, WHITE, 3.5);
    } else {
      GearArt.dial(ctx, X(0), cy, longHand * 1.12);
      GearArt.dial(ctx, X(xd), cy, shortHand * 1.3);
      GearArt.hand(ctx, X(0), cy, longHand, clock.minute, WHITE, 3.5);
      GearArt.hand(ctx, X(xd), cy, shortHand, hours, HOUR, 6);
    }

    const under = cy + Math.max(height / 2 * m, longHand * 1.12) + 10;
    // One column of texts under each axle, pushed apart if they would touch.
    const minuteTexts = [[t('Minute hand'), WHITE], [turnsText(clock.minute), WHITE]];
    const hourTexts = [[t('Hour hand'), HOUR], [turnsText(hours), HOUR]];
    const middleTexts = [[t('Green + pink'), CLOCK_COLORS[2]], [turnsText(clock.minute * a / b), CLOCK_COLORS[2]]];
    const columns = same
      ? [{ x: X(0), texts: [...minuteTexts, ...hourTexts] }, { x: X(xb), texts: middleTexts }]
      : [{ x: X(0), texts: minuteTexts }, { x: X(xb), texts: middleTexts }, { x: X(xd), texts: hourTexts }];
    ctx.font = `600 ${fontSize()}px system-ui, sans-serif`;
    columns.forEach((q) => { q.half = Math.max(...q.texts.map(([str]) => ctx.measureText(str).width)) / 2 + 4; });
    let edge = 0;
    columns.forEach((q) => { q.x = Math.max(q.x, edge + q.half); edge = q.x + q.half; });
    edge = W;
    [...columns].reverse().forEach((q) => { q.x = Math.min(q.x, edge - q.half); edge = q.x - q.half; });
    columns.forEach((q) => q.texts.forEach(([str, color], row) => label(str, q.x, under + row * line, color)));

    label(t('Blue ({a}) drives green ({b})', { a: num(a), b: num(b) }), W / 2, 14, SOFT);
    label(t('Pink ({c}) drives purple ({d})', { c: num(c), d: num(d) }), W / 2, 14 + line, SOFT);
  }

  // ---------- The slow chain ----------

  // Where the axles are, on a grid of 44 modules: rows of six, joined by one axle at the edge.
  const SNAKE = [
    ...[0, 1, 2, 3, 4, 5].map((i) => [i, 0]), [5, 1],
    ...[5, 4, 3, 2, 1, 0].map((i) => [i, 2]), [0, 3],
    ...[0, 1, 2, 3, 4].map((i) => [i, 4]),
  ];
  const AXLE = (PAIR.small + PAIR.big) / 2;
  const LAYERS = ['#4f86e8', '#2f9e77', '#9a6bd4'];

  function drawSlow() {
    const n = slow.pairs;
    const tip = Teeth.wheel(PAIR.big).tip;
    const rows = SNAKE[n][1];
    const width = 5 * AXLE + 2 * tip, height = rows * AXLE + 2 * tip;
    const m = Math.min((W - 12) / width, (H - 30) / height);
    const ox = W / 2 - 2.5 * AXLE * m, oy = (H + 18) / 2 - rows * AXLE / 2 * m;
    const at = (i) => [ox + SNAKE[i][0] * AXLE * m, oy + SNAKE[i][1] * AXLE * m];
    const toward = (i, j) => Math.atan2(SNAKE[j][1] - SNAKE[i][1], SNAKE[j][0] - SNAKE[i][0]);
    const e = calm.matches ? Math.floor(elapsed()) : elapsed();

    const axles = [];
    let smallStart = toward(0, 1);
    for (let i = 0; i <= n; i++) {
      const dir = i % 2 ? -1 : 1, turns = Trains.slowTurned(i, e);
      let big = null;
      if (i) {
        const a0 = Teeth.start(PAIR.small, smallStart, PAIR.big, toward(i - 1, i));
        big = Teeth.turned(PAIR.big, a0, dir, PAIR.big * turns);
        smallStart = i < n ? toward(i, i + 1) : 0;
      }
      axles.push({ big, small: i < n ? Teeth.turned(PAIR.small, smallStart, dir, PAIR.small * turns) : null });
    }
    // Big wheels in three layers, so that wheels in one layer never touch. The small ones,
    // all that drive them, go on top so that they can be seen.
    for (let layer = 0; layer < 3; layer++) {
      axles.forEach((axle, i) => {
        if (!i || i % 3 !== layer) return;
        GearArt.wheel(ctx, ...at(i), m, {
          teeth: PAIR.big, angle: axle.big, color: LAYERS[layer], alpha: 0.5, detail: 2, holes: false, wedge: 0.12,
        });
      });
    }
    for (let i = 0; i < n; i++) {
      GearArt.wheel(ctx, ...at(i), m, { teeth: PAIR.small, angle: axles[i].small, color: '#e8ecf8', detail: 2, holes: false });
    }
    // each big wheel's number, above its axle
    for (let i = 1; i <= n; i++) {
      const [x, y] = at(i);
      label(num(i), x, y - Math.max(16, 19 * m), WHITE, 'center', fontSize() + 2);
    }
    const [x, y] = at(0);
    GearArt.turnArrow(ctx, x, y, Math.max(12, 9 * m), -Math.PI / 2, 2, 1, ORANGE);
    label(t('first wheel'), x, y - Math.max(12, 9 * m) - 12, ORANGE);
  }

  // ---------- The bike ----------

  // The chain round both cogs, in mm from the back axle. The axles are moved a little from
  // AXLES_MM so that the chain has a whole number of links, as on a real bike.
  function drive(front, back) {
    const R1 = front * PITCH_MM / TAU, R2 = back * PITCH_MM / TAU;
    const length = (C) => {
      const q = Math.asin((R1 - R2) / C);
      return 2 * C * Math.cos(q) + R1 * (Math.PI + 2 * q) + R2 * (Math.PI - 2 * q);
    };
    const links = Math.round(length(AXLES_MM) / PITCH_MM);
    let lo = AXLES_MM - 30, hi = AXLES_MM + 30;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (length(mid) < links * PITCH_MM) lo = mid;
      else hi = mid;
    }
    const C = lo, q = Math.asin((R1 - R2) / C);
    const run = C * Math.cos(q);
    const arc1 = R1 * (Math.PI + 2 * q);
    const top = -Math.PI / 2 - q, bottom = Math.PI / 2 + q;
    // the point s mm along the chain, from where it leaves the back cog on top
    const point = (s) => {
      const on = (cx, R, a) => [cx + R * Math.cos(a), R * Math.sin(a)];
      const between = (p, r, f) => [p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f];
      if (s < run) return between(on(0, R2, top), on(C, R1, top), s / run);
      if (s < run + arc1) return on(C, R1, top + (s - run) / R1);
      if (s < 2 * run + arc1) return between(on(C, R1, bottom), on(0, R2, bottom), (s - run - arc1) / run);
      return on(0, R2, bottom + (s - 2 * run - arc1) / R2);
    };
    // Rollers sit in the gaps: that fixes where they are and how the back cog stands.
    const first = run + R1 * (Math.PI / front - top);
    const phase = ((first % PITCH_MM) + PITCH_MM) % PITCH_MM;
    const backStart = bottom + (phase - (2 * run + arc1)) / R2 - Math.PI / back;
    return { R1, R2, C, links, point, phase, backStart };
  }

  function drawBike() {
    const split = Math.round(H * (small() ? 0.48 : 0.45));
    const p = rideProgress();
    const info = Trains.bike(bike);
    drawRide(split, p, info);
    drawDrive(split, p, info);
  }

  function drawRide(split, p, info) {
    const slope = bike.hill ? Math.atan(BIKE.slope) : 0;
    const s = Math.min(split / 2.3, W / 4.2);
    const bx = W * 0.45, gy = split - 30 - (bike.hill ? 0.03 * split : 0);
    const dist = BIKE.road * p;
    // a point on the road, d metres along from the bike
    const on = (d) => [bx + d * Math.cos(slope) * s, gy - d * Math.sin(slope) * s];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, split);
    ctx.clip();

    const reach = W / s;
    for (let k = Math.ceil((dist - reach) / 3.7); k * 3.7 < dist + reach; k++) {
      const [x, y] = on(k * 3.7 - dist);
      GearArt.tree(ctx, x, y, (1 + ((k * 7) % 5 + 5) % 5 * 0.12) * s * 0.75);
    }
    ctx.fillStyle = '#3a3f52';
    ctx.beginPath();
    for (const [x, y] of [on(-reach), on(reach)]) ctx.lineTo(x, y);
    ctx.lineTo(W + 10, split);
    ctx.lineTo(-10, split);
    ctx.fill();
    GearArt.line(ctx, [on(-reach), on(reach)], '#aab4d0', 3);

    for (let d = 0; d <= BIKE.road; d += 10) {
      if (Math.abs(d - dist) > reach) continue;
      const [x, y] = on(d - dist);
      GearArt.line(ctx, [[x, y], [x, y - 0.55 * s]], '#e8ecf8', 3);
      GearArt.disc(ctx, x, y - 0.55 * s, 4, ORANGE);
      if (x > 20 && x < W - 20) label(t('{n} m', { n: num(d) }), x, y + 14, SOFT);
    }

    GearArt.rider(ctx, bx, gy, s, {
      slope, R: BIKE.wheel / TAU, arm: BIKE.arm,
      pedalAngle: TAU * ((info.pedalTurns * p) % 1) - 0.35,
      wheelTurns: info.wheelTurns * p, blur: blur[0],
    });
    ctx.restore();

    // how far along the 100 m
    const x0 = 14, x1 = W - 14, y = 16;
    GearArt.line(ctx, [[x0, y], [x1, y]], 'rgba(232,236,248,0.35)', 3);
    GearArt.line(ctx, [[x0, y], [x0 + (x1 - x0) * p, y]], TEAL, 3);
    GearArt.disc(ctx, x0 + (x1 - x0) * p, y, 6, TEAL);
    label(t('{n} m', { n: num(0) }), x0, y + 16, SOFT, 'left');
    label(t('{n} m', { n: num(BIKE.road) }), x1, y + 16, SOFT, 'right');
    label(t('{n} times faster than real', { n: num(BIKE_SPEEDUP) }), W / 2, y + 16, SOFT);
    if (bike.hill) label(t('1 m up for every 10 m'), W - 8, split - 10, WHITE, 'right');
    GearArt.line(ctx, [[0, split], [W, split]], 'rgba(232,236,248,0.25)', 1);
  }

  function drawDrive(split, p, info) {
    const { front, back, hill } = bike;
    const g = drive(front, back);
    // mm box: from the back wheel's spokes to past the pedal circle
    const x0 = -150, x1 = AXLES_MM + ARM_MM + 80, half = ARM_MM + 20;
    const head = 40, foot = 22;
    const room = H - split - head - foot;
    const s = Math.min((W - 8) / (x1 - x0), room / (2 * half));
    const ox = (W - (x1 - x0) * s) / 2 - x0 * s, oy = split + head + room / 2;
    const at = ([x, y]) => [ox + x * s, oy + y * s];
    const [bx, by] = at([0, 0]), [fx, fy] = at([g.C, 0]);

    const passed = front * info.pedalTurns * p;       // teeth, the same on both cogs
    const pedalAngle = TAU * ((info.pedalTurns * p) % 1) - 0.35;

    GearArt.spokes(ctx, bx, by, 150 * s, passed / back, blur[0]);
    GearArt.pedal(ctx, fx, fy, ARM_MM * s, pedalAngle + Math.PI, s, false);
    // Teeth.js measures in modules: the chain's pitch divided by π.
    const module = PITCH_MM / Math.PI * s;
    GearArt.wheel(ctx, bx, by, module, {
      teeth: back, angle: Teeth.turned(back, g.backStart, 1, passed), color: ROW_COLORS[1], blur: blur[0],
    });
    GearArt.wheel(ctx, fx, fy, module, {
      teeth: front, angle: Teeth.turned(front, 0, 1, passed), color: ROW_COLORS[0], blur: blur[0],
    });
    const rollers = [];
    const moved = (g.phase + (passed % g.links) * PITCH_MM) % PITCH_MM;
    for (let k = 0; k < g.links; k++) rollers.push(at(g.point(moved + k * PITCH_MM)));
    GearArt.chain(ctx, rollers, PITCH_MM * s, blur[0]);

    GearArt.turnArrow(ctx, bx, by, g.R2 * s + 13, -Math.PI / 2, 1.3, 1, WHITE);
    GearArt.turnArrow(ctx, fx, fy, g.R1 * s + 13, -Math.PI / 2, 1, 1, WHITE);
    const [px, py] = GearArt.pedal(ctx, fx, fy, ARM_MM * s, pedalAngle, s, true);
    GearArt.disc(ctx, fx, fy, Math.max(3, 10 * s), '#e3e8f5');

    // the average force, along the pedal circle, on the pedal that is going down
    if (hill && (bike.phase !== 'ready' || !bike.needGuess)) {
      const full = Trains.bike({ front: 48, back: 16, hill }).force;
      const length = Math.max(20, info.force / full * Math.min(0.34 * room, 130));
      const down = Math.cos(pedalAngle) >= 0;
      const at = down ? pedalAngle : pedalAngle + Math.PI;
      GearArt.arrow(ctx, down ? px : 2 * fx - px, down ? py : 2 * fy - py, at + Math.PI / 2, length, TEAL);
      label(t('Your force: {n} N', { n: num(info.force, 1) }), W - 8, H - 12, TEAL, 'right');
    }

    const line = fontSize() + 4, over = split + 14;
    label(t('back cog: {n} teeth', { n: num(back) }), bx, over, SOFT);
    label(turnsText(info.wheelTurns * p, 1), bx, over + line, WHITE);
    label(t('front cog: {n} teeth', { n: num(front) }), fx, over, SOFT);
    label(turnsText(info.pedalTurns * p, 1), fx, over + line, WHITE);
    label(t('Close-up, to scale'), 8, H - 12, SOFT, 'left');
  }

  // ---------- Drawing ----------

  const SCENES = { two: drawTwo, bike: drawBike, clock: drawClock, trio: drawTrio, slow: drawSlow };

  function draw() {
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b2236');
    bg.addColorStop(1, '#101523');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    SCENES[view()]();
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

  // Teeth passed at each contact, to see how far they jump in one frame.
  function contacts() {
    const v = view();
    if (v === 'two') return [two.passed];
    if (v === 'bike') return [bike.front * Trains.bike(bike).pedalTurns * rideProgress()];
    if (v === 'clock') {
      const [a, b, c] = clock.sizes;
      return [a * clock.minute, c * clock.minute * a / b];
    }
    return [];
  }

  // Redraws only while something moves.
  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (view() === 'slow' && slow.phase !== 'ready') {
      updateReadouts();
      draw();
    } else if (busy()) {
      const before = contacts();
      advance(dt);
      // the teeth that passed since the last frame, which took real time
      blur = busy() ? contacts().map((x, i) => x - before[i] > BLUR_FROM) : [];
      refresh();
    }
    requestAnimationFrame(frame);
  }

  // ---------- Wiring ----------

  $('main').addEventListener('click', mainAction);
  $('second').addEventListener('click', () => {
    if (shared.sub) go(shared.tab);
    else {
      resetTwo();
      refresh();
    }
  });
  $('add').addEventListener('click', () => {
    if (two.teeth.length < MAX_ROW) setTeeth([...two.teeth, two.teeth[two.teeth.length - 2]]);
  });
  $('remove').addEventListener('click', () => {
    if (two.teeth.length > 2) setTeeth(two.teeth.slice(0, -1));
  });
  $('open-trio').addEventListener('click', () => { go('two', 'trio'); showStage(); });
  $('open-slow').addEventListener('click', () => { go('clock', 'slow'); showStage(); });

  const modeBtns = [...document.querySelectorAll('.mode-btn')];
  modeBtns.forEach((b, i) => {
    b.addEventListener('click', () => go(b.dataset.mode));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = modeBtns[(i + d + modeBtns.length) % modeBtns.length];
      next.focus();
      go(next.dataset.mode);
    });
  });

  // After a click or tap, let go of the button, so that Space means the main action
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });

  Site.onSpace(mainAction);

  refresh();
  requestAnimationFrame(frame);
})();
