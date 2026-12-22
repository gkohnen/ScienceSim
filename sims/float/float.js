// Float or sink?: the page. All the physics is in physics.js.
(() => {
  'use strict';

  const { MATERIALS, LIQUIDS, TANK, STEEL_LUMP } = FloatPhysics;
  const AREA = TANK.w * TANK.d;
  const STEEL_RHO = MATERIALS.find((m) => m.id === 'steel').rho;
  const EARTH_G = BODIES.earth.g;
  const WATER = LIQUIDS.find((l) => l.id === 'fresh');
  const PLACES = Object.values(BODIES).filter((b) => b.id !== 'sun');
  const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].map((id) => BODIES[id]);
  const BALL_D = Math.cbrt(6 * STEEL_LUMP / STEEL_RHO / Math.PI); // the steel lump as a ball
  const BOAT_START = { L: 24, H: 6 };                              // cm
  const ORANGE = '#ff9f0a', TEAL = '#2ee6c8';

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  let mode = 'drop';

  // ---------- Helpers ----------

  const t = (key, vars) => Site.t(key, vars);
  const fmt = (x, d) => Site.num(x, d);
  const inKg = (x, d) => t('{n} kg', { n: fmt(x, d) });
  const inCm = (x, d) => t('{n} cm', { n: fmt(x, d) });
  const kg = (x) => inKg(x, x === 0 ? 0 : x < 1 ? 3 : x < 10 ? 2 : 1);
  // Whole sentences, so each language can use its own articles.
  const LITRE = {
    cork: 'Cork: 1 litre weighs {a} kg.',
    pine: 'Pine: 1 litre weighs {a} kg.',
    ice: 'Ice: 1 litre weighs {a} kg.',
    brick: 'Toy brick: 1 litre weighs {a} kg.',
    granite: 'Granite: 1 litre weighs {a} kg.',
    steel: 'Steel: 1 litre weighs {a} kg.',
    gold: 'Gold: 1 litre weighs {a} kg.',
    fresh: 'Fresh water: 1 litre weighs {a} kg.',
    salt: 'Very salty water: 1 litre weighs {a} kg.',
    oil: 'Baby oil: 1 litre weighs {a} kg.',
  };
  const newton = (x) => fmt(x, x === 0 ? 0 : x < 10 ? 2 : x < 100 ? 1 : 0);
  // Weight of one litre in kg, with no useless zeros.
  function litre(rho) {
    const v = Math.round(rho / 10) / 100;
    return fmt(v, Number.isInteger(v) ? 0 : Number.isInteger(Math.round(v * 1000) / 100) ? 1 : 2);
  }

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== String(value)) el.setAttribute(name, value);
  }

  // The message box only changes when its text does, so it is read out once.
  const messages = { drop: [], boat: [], planets: [] };
  let shown = '';
  function showMessage() {
    const lines = messages[mode];
    const key = lines.join('\n');
    if (key === shown) return;
    shown = key;
    $('msg').replaceChildren(...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }

  function makeChip(parent, label, color, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('aria-pressed', 'false');
    if (color) {
      const s = document.createElement('span');
      s.className = 'swatch';
      s.style.background = color;
      b.appendChild(s);
    }
    b.appendChild(document.createTextNode(label));
    b.addEventListener('click', onClick);
    parent.appendChild(b);
    return b;
  }

  // On a phone the buttons are below the picture: bring the picture back.
  function showStage() {
    const r = canvas.getBoundingClientRect();
    if (r.top < -r.height / 3 || r.bottom > window.innerHeight + r.height / 3) {
      $('stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  // ---------- Mode 1: drop it ----------

  const drop = {
    material: MATERIALS.find((m) => m.id === 'steel'),
    liquid: WATER,
    place: BODIES.earth,
    size: 5,           // cm
    guess: null,       // 'float' | 'sink'
    body: null,
  };

  function newBody() {
    drop.body = FloatPhysics.createBody({
      shape: 'block', size: drop.size / 100, rho: drop.material.rho, liquidRho: drop.liquid.rho,
      g: drop.place.g, area: AREA, fill: TANK.fill,
    });
  }

  function resetDrop() {
    drop.guess = null;
    newBody();
    messages.drop = [];
    setText($('guess-hint'), '');
    $('guess').classList.remove('nudge');
    refresh();
  }

  const settled = () => drop.body.phase === 'floating' || drop.body.phase === 'sunk';

  function verdict() {
    const floats = drop.body.phase === 'floating';
    const right = (drop.guess === 'float') === floats;
    const head = right
      ? t(floats ? 'You were right! It floats.' : 'You were right! It sinks.')
      : t(floats ? 'Surprise! It floats.' : 'Surprise! It sinks.');
    return [
      head,
      t(LITRE[drop.material.id], { a: litre(drop.material.rho) }) + ' ' +
        t(LITRE[drop.liquid.id], { a: litre(drop.liquid.rho) }),
      t(floats ? 'Litre for litre, the object is lighter than the liquid, so it floats.'
        : 'Litre for litre, the object is heavier than the liquid, so it sinks.'),
    ];
  }

  function dropAction() {
    if (settled()) { resetDrop(); return; }
    if (drop.body.phase !== 'ready') return;
    if (!drop.guess) {
      $('guess').classList.add('nudge');
      setText($('guess-hint'), t('Guess first!'));
      return;
    }
    FloatPhysics.release(drop.body);
    showStage();
    refresh();
  }

  function setGuess(g) {
    if (drop.body.phase !== 'ready') return;
    drop.guess = g;
    $('guess').classList.remove('nudge');
    setText($('guess-hint'), '');
    refresh();
  }

  const materialChips = MATERIALS.map((m) => makeChip($('materials'), t(m.name), m.color, () => {
    if (drop.material === m) return;
    drop.material = m;
    resetDrop();
  }));
  const liquidChips = LIQUIDS.map((l) => makeChip($('liquids'), t(l.name), l.color, () => {
    if (drop.liquid === l) return;
    drop.liquid = l;
    resetDrop();
  }));

  const sizeInput = $('size');
  sizeInput.value = drop.size;
  sizeInput.addEventListener('input', () => {
    drop.size = +sizeInput.value;
    resetDrop();
  });

  function preset(materialId, size) {
    drop.material = MATERIALS.find((m) => m.id === materialId);
    drop.size = size;
    sizeInput.value = size;
    resetDrop();
  }
  $('preset-steel').addEventListener('click', () => preset('steel', 5));
  $('preset-pine').addEventListener('click', () => preset('pine', 20));

  const planetSelect = $('planet');
  for (const b of PLACES) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = t('{name} ({g} m/s²)', { name: t(b.name), g: fmt(b.g, 2) });
    planetSelect.appendChild(opt);
  }
  planetSelect.value = drop.place.id;
  planetSelect.addEventListener('change', () => {
    drop.place = BODIES[planetSelect.value];
    FloatPhysics.setGravity(drop.body, drop.place.g);
    if (settled()) {
      messages.drop = [...verdict(), t(drop.body.phase === 'floating'
        ? 'Both arrows changed by the same amount, so it stays at the same depth.'
        : 'Both arrows grew or shrank in the same way. It is still too heavy, so it stays on the bottom.')];
    }
    refresh();
  });

  $('guess-float').addEventListener('click', () => setGuess('float'));
  $('guess-sink').addEventListener('click', () => setGuess('sink'));
  $('drop').addEventListener('click', dropAction);

  function updateDrop() {
    const b = drop.body, s = FloatPhysics.look(b);
    MATERIALS.forEach((m, i) => setAttr(materialChips[i], 'aria-pressed', m === drop.material));
    LIQUIDS.forEach((l, i) => setAttr(liquidChips[i], 'aria-pressed', l === drop.liquid));
    setText($('size-val'), inCm(drop.size, 0));
    for (const g of ['float', 'sink']) {
      const el = $(`guess-${g}`);
      setAttr(el, 'aria-pressed', drop.guess === g);
      setAttr(el, 'aria-disabled', b.phase !== 'ready');
    }
    setText($('drop'), t(settled() ? 'Try another drop' : 'Drop it!'));
    setAttr($('drop'), 'aria-disabled', b.phase === 'moving');

    const rise = (s.level - b.fill) * 100;
    setText($('r-mass'), kg(b.mass));
    setText($('r-disp'), kg(s.displacedMass));
    setText($('r-under'), Site.pct(s.fraction * 100));
    setText($('r-rise'), inCm(rise, rise === 0 ? 0 : rise < 1 ? 2 : 1));
    setText($('r-weight'), t('{n} N', { n: newton(s.weight) }));
    setText($('r-up'), t('{n} N', { n: newton(s.upthrust) }));
  }

  // ---------- Mode 2: build a boat ----------

  const boat = {
    shaped: false,
    L: BOAT_START.L, H: BOAT_START.H,   // slider values, cm
    cargo: 0,                            // grams
    sunk: false,
    record: null,                        // grams; kept in memory only
    view: null,                          // what is drawn: { y (bottom), level, flood }
    anim: [],                            // steps still to play
  };

  const ballLevel = () => TANK.fill + STEEL_LUMP / STEEL_RHO / AREA;

  function boatNow(cargo = boat.cargo) {
    return FloatPhysics.boatState({
      L: boat.L / 100, H: boat.H / 100, cargo: cargo / 1000,
      liquidRho: WATER.rho, area: AREA, fill: TANK.fill,
    });
  }
  boat.view = { y: 0, level: ballLevel(), flood: 0 };

  function play(steps) {
    boat.anim = steps.map((s) => ({ ...s, time: 0, from: null }));
  }

  function animateBoat(dt) {
    const step = boat.anim[0];
    if (!step) return false;
    if (!step.from) step.from = { ...boat.view };
    step.time += dt;
    const x = Math.min(1, step.time / step.dur);
    const e = x * x * (3 - 2 * x);
    for (const k of ['y', 'level', 'flood']) boat.view[k] = step.from[k] + (step.to[k] - step.from[k]) * e;
    if (x >= 1) {
      boat.anim.shift();
      if (step.done) step.done();
    }
    return true;
  }

  // Ease to the new resting place, or let the water run in and sink.
  // before = cargo (g) that was aboard when it still floated, or null.
  function settleBoat(before) {
    const s = boatNow();
    const wasDown = boat.sunk;
    if (s.floats) {
      boat.sunk = false;
      if (boat.cargo > 0) boat.record = Math.max(boat.record ?? 0, boat.cargo);
      messages.boat = before === null ? [t('It floats! Now load some cargo.')]
        : [t('Still floating! Cargo: {n} kg.', { n: fmt(boat.cargo / 1000, 1) })];
      play([{ dur: 0.4, to: { y: s.level - s.draught, level: s.level, flood: 0 } }]);
      return;
    }
    const rim = TANK.fill + s.shape.outer / AREA;
    boat.sunk = true;
    messages.boat = [];
    const steps = [
      { dur: 0.4, to: { y: rim - s.shape.H, level: rim, flood: 0 } },
      {
        dur: 1.4,
        to: { y: 0, level: s.sunkLevel, flood: 1 },
        done: () => {
          messages.boat = boatNow(0).floats
            ? [t('It sank! It carried {n} kg before it went under.', { n: fmt((before ?? 0) / 1000, 1) }),
              t('Look at the water: its level went DOWN when the boat sank.')]
            : [t("This shape can't even carry itself, so it sinks!"), t('Make the boat longer or the walls taller.')];
        },
      },
    ];
    // Already on the floor (a slider is being dragged): stay there.
    play(wasDown ? steps.slice(1) : steps);
  }

  // A fresh, empty boat of the current shape, put on the water.
  function launch() {
    boat.shaped = true;
    boat.cargo = 0;
    boat.sunk = false;
    const s = boatNow();
    boat.view = { y: TANK.fill, level: TANK.fill, flood: 0 };
    settleBoat(null);
    if (!s.floats) boat.view.y = TANK.fill - s.shape.H / 2;
    refresh();
  }

  function addCargo(grams) {
    if (!boat.shaped || boat.sunk) return;
    const before = boat.cargo;
    boat.cargo += grams;
    showStage();
    settleBoat(before);
    refresh();
  }

  const sinking = () => boat.sunk && boat.anim.length > 0;

  function boatAction() {
    if (sinking()) return;
    if (!boat.shaped) { launch(); showStage(); return; }
    if (boat.sunk) {
      // A shape that can't carry itself would only sink again: go back to the first one.
      if (!boatNow(0).floats) {
        boat.L = BOAT_START.L;
        boat.H = BOAT_START.H;
        $('boat-l').value = boat.L;
        $('boat-h').value = boat.H;
      }
      launch();
      return;
    }
    addCargo(100);
  }

  for (const [id, key] of [['boat-l', 'L'], ['boat-h', 'H']]) {
    const input = $(id);
    input.value = boat[key];
    input.addEventListener('input', () => {
      if (!boat.shaped) return;
      boat[key] = +input.value;
      boat.cargo = 0;
      // A sunk boat that would float in its new shape goes back on the water.
      if (boat.sunk && boatNow(0).floats) {
        boat.sunk = false;
        boat.view = { y: TANK.fill, level: TANK.fill, flood: 0 };
      }
      settleBoat(null);
      refresh();
    });
  }
  $('boat-main').addEventListener('click', boatAction);
  $('boat-500').addEventListener('click', () => addCargo(500));
  $('boat-empty').addEventListener('click', () => {
    if (!boat.shaped || sinking()) return;
    launch();
  });

  function updateBoat() {
    const s = boat.shaped ? boatNow() : null;
    const busy = sinking();
    // Never lock a slider that is being dragged into a shape that sinks by itself.
    const locked = !boat.shaped || (busy && boat.cargo > 0);
    setText($('boat-main'), t(!boat.shaped ? 'Hammer it into a boat!' : boat.sunk && !busy ? 'Try again' : 'Add 100 g'));
    setAttr($('boat-main'), 'aria-disabled', busy);
    setAttr($('boat-500'), 'aria-disabled', !boat.shaped || boat.sunk);
    setAttr($('boat-empty'), 'aria-disabled', !boat.shaped || busy);
    for (const id of ['boat-l', 'boat-h']) {
      if ($(id).disabled !== locked) $(id).disabled = locked;
    }
    setText($('boat-l-val'), inCm(boat.L, 1));
    setText($('boat-h-val'), inCm(s ? s.shape.H * 100 : boat.H, 1));
    setText($('boat-thin'), s && s.shape.limited ? t("The steel can't get any thinner.") : '');

    let displaced;
    if (!s) displaced = STEEL_LUMP / STEEL_RHO * WATER.rho;
    else displaced = boat.sunk ? s.mass / STEEL_RHO * WATER.rho : s.mass;
    setText($('b-steel'), kg(STEEL_LUMP));
    setText($('b-cargo'), inKg(boat.cargo / 1000, 1));
    setText($('b-disp'), busy ? '–' : kg(displaced));
    setText($('b-edge'), s && !boat.sunk ? inCm(s.freeboard * 100, 1) : '–');
    setText($('b-wall'), s ? t('{n} mm', { n: fmt(s.shape.t * 1000, 1) }) : '–');
    setText($('b-record'), boat.record === null ? '–' : inKg(boat.record / 1000, 1));
  }

  // ---------- Mode 3: planets in a bath ----------

  const BATH = 0.7; // depth of the bath in the picture, m
  const planets = { chosen: null, balls: new Map() }; // id -> { body, done }
  const density = (p) => FloatPhysics.meanDensity(p);
  const lightest = PLANETS.reduce((a, b) => (density(b) < density(a) ? b : a));

  function planetLine(p) {
    return t('{planet}: 1 litre weighs {d} kg on average.', { planet: t(p.name), d: fmt(density(p) / 1000, 2) });
  }

  function planetMessage(p) {
    const lines = [planetLine(p)];
    if (density(p) < WATER.rho) {
      lines.push(t('Water weighs 1 kg per litre, so it floats!'));
      if (p === lightest) lines.push(t('It is the lightest planet for its size. But this is only a thought experiment.'));
    } else {
      lines.push(t('Water weighs 1 kg per litre, so it sinks.'));
    }
    return lines;
  }

  function updateList() {
    $('planet-list').replaceChildren(...PLANETS.filter((p) => planets.balls.get(p.id)?.done).map((p) => {
      const li = document.createElement('li');
      li.textContent = planetLine(p);
      return li;
    }));
  }

  function dropPlanet(p) {
    if (planets.balls.has(p.id)) return;
    const body = FloatPhysics.createBody({
      shape: 'ball', size: 0.2, rho: density(p), liquidRho: WATER.rho, g: EARTH_G, area: Infinity, fill: BATH,
    });
    FloatPhysics.release(body);
    planets.balls.set(p.id, { body, done: false });
  }

  function planetAction() {
    const p = planets.chosen;
    if (!p) {
      messages.planets = [t('Choose a planet first!')];
      refresh();
      return;
    }
    if (planets.balls.has(p.id)) {
      if (planets.balls.get(p.id).done) resetPlanets();
      return;
    }
    messages.planets = [];
    dropPlanet(p);
    showStage();
    refresh();
  }

  function resetPlanets() {
    planets.balls.clear();
    planets.chosen = null;
    messages.planets = [];
    updateList();
    refresh();
  }

  const planetChips = PLANETS.map((p) => makeChip($('planet-chips'), t(p.name), p.color, () => {
    planets.chosen = p;
    messages.planets = planets.balls.get(p.id)?.done ? planetMessage(p) : [];
    refresh();
  }));
  $('planet-main').addEventListener('click', planetAction);
  $('planet-all').addEventListener('click', () => {
    if (planets.balls.size === PLANETS.length) return;
    PLANETS.forEach(dropPlanet);
    showStage();
    refresh();
  });
  $('planet-reset').addEventListener('click', resetPlanets);

  function animatePlanets(dt) {
    let moving = false;
    for (const [id, ball] of planets.balls) {
      if (ball.done) continue;
      moving = true;
      FloatPhysics.step(ball.body, dt);
      if (ball.body.phase !== 'moving') {
        ball.done = true;
        updateList();
        const p = BODIES[id];
        // Talk about the chosen planet; after "drop all", about the one that floats.
        if (p === planets.chosen) messages.planets = planetMessage(p);
        else if (p === lightest && !(planets.chosen && planets.balls.get(planets.chosen.id)?.done)) {
          messages.planets = planetMessage(p);
        }
      }
    }
    return moving;
  }

  function updatePlanets() {
    const p = planets.chosen, ball = p && planets.balls.get(p.id);
    PLANETS.forEach((q, i) => setAttr(planetChips[i], 'aria-pressed', q === p));
    setText($('planet-main'), t(ball?.done ? 'Start again' : 'Drop it in the bath!'));
    setAttr($('planet-main'), 'aria-disabled', !!ball && !ball.done);
    setAttr($('planet-all'), 'aria-disabled', planets.balls.size === PLANETS.length);
    $('planet-all').hidden = planets.balls.size === 0;
    $('planet-reset').hidden = planets.balls.size === 0 || !!ball?.done;
  }

  // ---------- Drawing ----------

  let dpr = 1, W = 0, H = 0;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    draw();
  }
  // Metres to pixels. The scale is fixed for a given canvas: no auto-zoom.
  const WORLD_H = 0.68, FLOOR = 0.09;
  new ResizeObserver(resize).observe(canvas);
  function view(worldW, worldH = WORLD_H) {
    const scale = Math.min(H / worldH, W / worldW);
    const floor = H - (H - worldH * scale) / 2 - FLOOR * scale;
    return { scale, floor, x: (m) => W / 2 + m * scale, y: (m) => floor - m * scale };
  }

  function text(str, x, y, color, align = 'center', size = 12, weight = 600) {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(str).width;
    let left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    left = Math.max(3, Math.min(W - w - 3, left));
    ctx.textAlign = 'left';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10,14,26,0.85)';
    ctx.lineJoin = 'round';
    ctx.strokeText(str, left, y);
    ctx.fillStyle = color;
    ctx.fillText(str, left, y);
  }

  function liquidFill(v, left, width, level, color, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(left, v.y(level), width, level * v.scale);
    ctx.globalAlpha = 1;
  }

  function surfaceLine(left, width, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
    ctx.stroke();
  }

  function startMark(v, left, width) {
    const y = v.y(TANK.fill);
    ctx.setLineDash([6, 5]);
    surfaceLine(left, width, y, 'rgba(255,255,255,0.75)');
    ctx.setLineDash([]);
    // Its name goes under the tank, away from the arrow labels.
    const label = t('start level'), ly = v.floor + 14;
    text(label, left + width, ly, 'rgba(255,255,255,0.85)', 'right', 11, 500);
    const x1 = left + width - ctx.measureText(label).width - 6;
    ctx.setLineDash([6, 5]);
    surfaceLine(x1 - 28, 28, ly, 'rgba(255,255,255,0.75)');
    ctx.setLineDash([]);
  }

  // Glass walls and a ruler in cm up the left side.
  function tankFrame(v) {
    const left = v.x(-TANK.w / 2), right = v.x(TANK.w / 2), top = v.y(TANK.h);
    ctx.strokeStyle = 'rgba(220,230,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left, v.floor);
    ctx.lineTo(right, v.floor);
    ctx.lineTo(right, top);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    const cm = Math.round(TANK.h * 100);
    for (let i = 0; i <= cm; i++) {
      if (v.scale < 400 && i % 5) continue;
      const y = v.y(i / 100);
      ctx.moveTo(left, y);
      ctx.lineTo(left + (i % 10 === 0 ? 10 : i % 5 === 0 ? 7 : 4), y);
    }
    ctx.stroke();
    for (let i = 10; i <= cm; i += 10) text(fmt(i, 0), left - 5, v.y(i / 100), '#dfe5f5', 'right', 10, 500);
    text(t('cm'), left - 5, v.y(0), '#dfe5f5', 'right', 10, 500);
  }

  function arrow(x, y, length, up, color) {
    const dir = up ? -1 : 1;
    const tip = y + dir * length;
    const head = Math.min(9, Math.max(5, length * 0.5));
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    const end = y + dir * Math.max(length, head);
    const neck = end - dir * head;
    ctx.beginPath();
    ctx.moveTo(x - 2.5, y);
    ctx.lineTo(x - 2.5, neck);
    ctx.lineTo(x - head * 0.8, neck);
    ctx.lineTo(x, end);
    ctx.lineTo(x + head * 0.8, neck);
    ctx.lineTo(x + 2.5, neck);
    ctx.lineTo(x + 2.5, y);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    return Math.max(tip * dir, end * dir) * dir;
  }

  // "Weight 39.2 N" beside an arrow; on a phone in two lines, so it fits next to a big block.
  function forceLabel(key, force, x, y, color, align) {
    const n = newton(force), str = t(key, { n });
    const cut = W < 500 ? str.indexOf(n) : 0;
    if (cut <= 0) { text(str, x, y, color, align); return; }
    text(str.slice(0, cut).trim(), x, y - 7, color, align);
    text(str.slice(cut), x, y + 7, color, align);
  }

  // Weight (down) and upthrust (up), side by side from the middle of the object.
  // pxPerN keeps the lengths in proportion to the forces. half = half the object's
  // width in pixels: the labels go beside the object, not on it.
  function forceArrows(cx, cy, half, weight, upthrust, pxPerN) {
    const down = Math.min(weight * pxPerN, H - 40);
    const up = Math.min(upthrust * pxPerN, H - 40);
    // Move both starting points together if an arrow would leave the picture.
    let y = Math.min(cy, H - 20 - down);
    y = Math.max(y, Math.min(up + 20, H - 20 - down));
    const wTip = arrow(cx - 7, y, down, false, ORANGE);
    forceLabel('Weight {n} N', weight, cx - Math.max(half, 12) - 8, Math.min(H - 16, (y + wTip) / 2), ORANGE, 'right');
    if (upthrust > 0) {
      const uTip = arrow(cx + 7, y, Math.min(up, y - 16), true, TEAL);
      forceLabel('Upthrust {n} N', upthrust, cx + Math.max(half, 12) + 8, Math.max(16, (y + uTip) / 2), TEAL, 'left');
    }
  }

  function blockTexture(id, x, y, s) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, s, s);
    ctx.clip();
    ctx.lineWidth = 1.5;
    if (id === 'pine' || id === 'cork') {
      if (id === 'pine') {
        ctx.strokeStyle = 'rgba(110,70,20,0.45)';
        for (let i = 1; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(x, y + s * i / 6);
          ctx.quadraticCurveTo(x + s / 2, y + s * i / 6 + (i % 2 ? 4 : -4), x + s, y + s * i / 6);
          ctx.stroke();
        }
      }
    }
    if (id === 'cork' || id === 'granite') {
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(60,35,20,0.45)' : 'rgba(255,255,255,0.3)';
        ctx.fillRect(x + ((i * 37) % 97) / 97 * s, y + ((i * 59) % 89) / 89 * s, 2.5, 2.5);
      }
    }
    if (id === 'brick') {
      ctx.strokeStyle = 'rgba(80,0,0,0.45)';
      for (const fx of [0.3, 0.7]) {
        ctx.beginPath();
        ctx.arc(x + s * fx, y + s * 0.3, s * 0.13, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (id === 'steel' || id === 'gold' || id === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.12, y + s * 0.55);
      ctx.lineTo(x + s * 0.55, y + s * 0.12);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDrop() {
    const v = view(0.82);
    const b = drop.body, s = FloatPhysics.look(b);
    const left = v.x(-TANK.w / 2), width = TANK.w * v.scale;
    liquidFill(v, left, width, s.level, drop.liquid.color, 0.45);

    const size = b.size * v.scale, bx = v.x(0) - size / 2, by = v.y(b.y + b.size);
    ctx.fillStyle = drop.material.color;
    ctx.fillRect(bx, by, size, size);
    blockTexture(drop.material.id, bx, by, size);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, size, size);

    liquidFill(v, left, width, s.level, drop.liquid.color, 0.25);
    surfaceLine(left, width, v.y(s.level), drop.liquid.color);
    startMark(v, left, width);
    tankFrame(v);
    // The Earth weight of this object is drawn about 45 px long on a large canvas.
    forceArrows(v.x(0), v.y(b.y + b.size / 2), size / 2, s.weight, s.upthrust, 45 * (H / 500) / (b.mass * EARTH_G));
  }

  function drawBoat() {
    const v = view(0.82);
    const left = v.x(-TANK.w / 2), width = TANK.w * v.scale;
    const { y, level, flood } = boat.view;
    liquidFill(v, left, width, level, WATER.color, 0.55);
    surfaceLine(left, width, v.y(level), WATER.color);

    let cy, half;
    const steel = MATERIALS.find((m) => m.id === 'steel').color;
    if (!boat.shaped) {
      const r = BALL_D / 2 * v.scale;
      cy = v.floor - r;
      half = r;
      ctx.fillStyle = steel;
      ctx.beginPath();
      ctx.arc(v.x(0), cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(v.x(0) - r * 0.3, cy - r * 0.3, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sh = boatNow(0).shape;
      const w = sh.L * v.scale, h = sh.H * v.scale, th = Math.max(2.5, sh.t * v.scale);
      const x = v.x(0) - w / 2, top = v.y(y + sh.H), bottom = top + h;
      cy = top + h / 2;
      half = w / 2;
      const inW = w - 2 * th, inH = h - th;
      ctx.fillStyle = '#151d31';
      ctx.fillRect(x + th, top, inW, inH);
      if (flood > 0) {
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = WATER.color;
        ctx.fillRect(x + th, top + inH * (1 - flood), inW, inH * flood);
        ctx.globalAlpha = 1;
      }
      if (boat.cargo > 0) {
        // Steel cargo spread evenly over the floor, at its true height.
        const inside = (sh.L - 2 * sh.t) * (sh.B - 2 * sh.t);
        const ch = Math.max(2, boat.cargo / 1000 / STEEL_RHO / inside * v.scale);
        const n = Math.max(1, Math.round(inW / 22));
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = '#d9a441';
          ctx.fillRect(x + th + i * inW / n + 1, bottom - th - ch, inW / n - 2, ch);
        }
      }
      ctx.fillStyle = steel;
      ctx.fillRect(x, top, th, h);
      ctx.fillRect(x + w - th, top, th, h);
      ctx.fillRect(x, bottom - th, w, th);
    }
    // A faint veil so things under water look wet.
    liquidFill(v, left, width, Math.min(level, y), WATER.color, 0.15);
    startMark(v, left, width);
    tankFrame(v);

    const s = boat.shaped ? boatNow() : null;
    const mass = s ? s.mass : STEEL_LUMP;
    let displaced;
    if (!s) displaced = STEEL_LUMP / STEEL_RHO * WATER.rho;
    else if (!boat.sunk) displaced = s.mass;
    else if (!boat.anim.length) displaced = s.mass / STEEL_RHO * WATER.rho;
    else return; // while it goes down the two forces are changing: no arrows
    forceArrows(v.x(0), cy, half, mass * EARTH_G, displaced * EARTH_G, 30 * (H / 500) / (STEEL_LUMP * EARTH_G));
  }

  function drawPlanets() {
    const v = view(2.05, 1.2);
    const slot = Math.min(W / PLANETS.length, 0.256 * v.scale);
    const x0 = (W - slot * PLANETS.length) / 2;
    liquidFill(v, 0, W, BATH, WATER.color, 0.45);
    PLANETS.forEach((p, i) => {
      const ball = planets.balls.get(p.id);
      const bottom = ball ? ball.body.y : BATH + 0.05;
      const r = Math.min(0.1 * v.scale, slot * 0.4);
      const cx = x0 + slot * (i + 0.5);
      // Put the drawn ball's waterline where the physics ball has it.
      const cy = v.y(bottom + 0.1);
      const ring = (from, to) => {
        ctx.strokeStyle = '#cbb27a';
        ctx.lineWidth = Math.max(2, r * 0.14);
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.45, r * 0.38, -0.2, from, to);
        ctx.stroke();
      };
      if (p.id === 'saturn') ring(Math.PI, 2 * Math.PI);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      const shade = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
      shade.addColorStop(0, 'rgba(255,255,255,0.3)');
      shade.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.fillStyle = shade;
      ctx.fill();
      if (p.id === 'saturn') ring(0, Math.PI);
      if (p === planets.chosen) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    liquidFill(v, 0, W, BATH, WATER.color, 0.2);
    surfaceLine(0, W, v.y(BATH), WATER.color);
    ctx.fillStyle = '#7b8499';
    ctx.fillRect(0, v.floor, W, 4);
    // Names on two rows, so they fit on a phone.
    const size = W < 500 ? 10 : 13;
    PLANETS.forEach((p, i) => {
      text(t(p.name), x0 + slot * (i + 0.5), v.y(1.09) + (i % 2) * (size + 4), p === planets.chosen ? '#ffffff' : '#c3cbe0', 'center', size);
    });
  }

  function draw() {
    if (!W || !H || !drop.body) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b2236');
    bg.addColorStop(1, '#101523');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (mode === 'drop') drawDrop();
    else if (mode === 'boat') drawBoat();
    else drawPlanets();
  }

  // ---------- Modes ----------

  const LABELS = {
    drop: 'A tank of liquid with a block above it. Arrows show its weight and the upthrust.',
    boat: 'A tank of water with one kilogram of steel, as a ball or as an open boat that can carry cargo.',
    planets: 'Eight planets, drawn the same size, above a giant bath of water.',
  };
  const modeBtns = [...document.querySelectorAll('.mode-btn')];

  function setMode(m) {
    mode = m;
    for (const b of modeBtns) {
      const on = b.dataset.mode === m;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const id of ['drop', 'boat', 'planets']) {
      $(`ctl-${id}`).hidden = id !== m;
      $(`read-${id}`).hidden = id !== m;
    }
    canvas.setAttribute('aria-label', t(LABELS[m]));
    refresh();
  }

  modeBtns.forEach((b, i) => {
    b.addEventListener('click', () => setMode(b.dataset.mode));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = modeBtns[(i + d + modeBtns.length) % modeBtns.length];
      next.focus();
      setMode(next.dataset.mode);
    });
  });

  // After a click or tap, let go of the button, so that Space means the main action
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('.mode-btn, .chip, .guess-btn');
    if (b && e.detail > 0) b.blur();
  });

  Site.onSpace(() => {
    if (mode === 'drop') dropAction();
    else if (mode === 'boat') boatAction();
    else planetAction();
  });

  // ---------- Updating and the main loop ----------

  function refresh() {
    if (mode === 'drop') updateDrop();
    else if (mode === 'boat') updateBoat();
    else updatePlanets();
    showMessage();
    draw();
  }

  // Runs only while something moves.
  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    let changed = false;
    if (mode === 'drop' && drop.body.phase === 'moving') {
      FloatPhysics.step(drop.body, dt);
      if (settled()) messages.drop = verdict();
      changed = true;
    } else if (mode === 'boat') {
      changed = animateBoat(dt);
    } else if (mode === 'planets') {
      changed = animatePlanets(dt);
    }
    if (changed) refresh();
    requestAnimationFrame(frame);
  }

  newBody();
  setMode('drop');
  requestAnimationFrame(frame);
})();
