// Hide and survive: the page. The beetles themselves (who is caught, who has young) are in beetles.js.
(() => {
  'use strict';

  const ROUND_SECONDS = 10;
  const READY_SECONDS = 1;
  const STOP_SECONDS = 1.1;     // "Time's up!" or "You're full!"
  const GROW_SECONDS = 1.1;     // young grow beside their parent
  const WALK_SECONDS = 1.1;     // parents fade, young walk away
  const AUTO_GENERATIONS = 20;
  const JUDGE_AT = 20;          // the guess is about this round; the texts say 20 too
  const AUTO_HALF = 0.25;       // two halves per generation: caught fade, young appear
  const FADE_SECONDS = 0.2;
  const RING_SECONDS = 0.35;
  const STRIP_MAX = 100;
  const STRIP_SAMPLE = 8;
  const RUNS_MAX = 6;
  const CHIPS = {
    background: [['bark', 'Tree bark'], ['moss', 'Moss'], ['sand', 'Sand']],
    bird: [['sharp', 'Sharp-eyed'], ['blind', 'Blind']],
    young: [['alike', 'Almost like their parent'], ['exact', 'Exact copies']],
    start: [['different', 'All different'], ['same', 'All the same']],
  };
  const BG_NAMES = { bark: 'Tree bark', moss: 'Moss', sand: 'Sand' };
  const HUNTERS = { you: 'you', sharp: 'sharp-eyed bird', blind: 'blind bird' };
  const GUESS_SHADES = {
    dark: [0.08, 0.18, 0.12, 0.22, 0.1],
    green: [0.34, 0.42, 0.38, 0.45, 0.32],
    pale: [0.78, 0.9, 0.83, 0.72, 0.87],
    mix: [0.1, 0.82, 0.38, 0.62, 0.22],
  };
  const LOOKS = {
    dark: 'After 20 rounds, the beetles were mostly dark.',
    green: 'After 20 rounds, the beetles were mostly green.',
    pale: 'After 20 rounds, the beetles were mostly pale.',
    mix: 'After 20 rounds, the beetles were still a mix.',
  };

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const field = $('field'), fctx = field.getContext('2d');
  const chart = $('chart'), cctx = chart.getContext('2d');

  const settings = { background: 'bark', bird: 'sharp', young: 'alike', start: 'different' };
  let live = settings.background;     // the ground under the beetles of this generation
  let world, run, history, past = [];
  let guess = null, nudged = false, started = false;
  let phase = null;                   // { name, t, dur, done } while something is going on
  let autoLeft = 0;                   // generations the automatic bird still has to play
  let caughtNow = null;               // caught this round
  let spots = new Map();              // beetle id → where it sits (fractions of the field)
  let fading = [], rings = [], moving = [], leaving = [];

  const bgShade = (name) => Beetles.BACKGROUNDS[name];
  const busy = () => !!phase;
  const byHand = () => busy() && !autoLeft;

  // ---------- A run ----------

  function newWorld() {
    keepRun();
    world = Beetles.create(Math.floor(Math.random() * 2 ** 31), { start: settings.start });
    live = settings.background;
    run = {
      startMean: Beetles.mean(world.beetles),
      startHist: Beetles.histogram(world.beetles, 10),
      gens: 0,
      bgs: new Set(),
      hunters: new Set(),
      judged: false,
      saidSame: false,
      blindFrom: null,
      blindGens: 0,
    };
    history = [];
    phase = null;
    autoLeft = 0;
    started = false;
    nudged = false;
    caughtNow = null;
    fading = [];
    rings = [];
    moving = [];
    leaving = [];
    placeAll();
    $('strip').replaceChildren();
    addColumn();
    $('guess-hint').textContent = '';
    $('guess').classList.remove('nudge');
    hideOverlay();
    show(startLine());
    refresh();
  }

  // Before round 1: ask, and never give the answer away.
  function startLine() {
    if (settings.start !== 'same') return t('Make your guess, then be the bird!');
    return t(settings.young === 'exact'
      ? 'All the same, and exact copies. What do you think will change?'
      : 'These beetles are all the same. Make your guess, then be the bird!');
  }

  // A run of 10 generations or more stays in the list.
  function keepRun() {
    if (!run || run.gens < 10) return;
    past.unshift(summary());
    past.length = Math.min(past.length, RUNS_MAX);
  }

  function summary() {
    return {
      from: run.startMean,
      to: Beetles.mean(world.beetles),
      gens: run.gens,
      bgs: [...run.bgs],
      hunters: [...run.hunters],
    };
  }

  // ---------- Messages ----------

  function show(...lines) {
    $('msg').replaceChildren(...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }

  // Judge the guess once, from the measured numbers.
  function verdict() {
    run.judged = true;
    const mean = Beetles.mean(world.beetles);
    const outcome = Beetles.spread(world.beetles) > 0.2 ? 'mix' : mean < 0.28 ? 'dark' : mean < 0.6 ? 'green' : 'pale';
    const lines = [];
    if (guess) lines.push(t(guess === outcome ? 'You guessed it!' : 'A surprise! Testing is how we find out.'));
    lines.push(t(LOOKS[outcome]));
    const bg = bgShade(live);
    const closer = Math.abs(run.startMean - bg) - Math.abs(mean - bg);
    if (closer > 0.05 && !run.hunters.has('blind')) {
      lines.push(t('No beetle changed colour. The hidden ones were caught less, so they had more young.'));
    }
    const extra = youngLine();
    if (extra) lines.push(extra);
    return lines;
  }

  function chanceLine() {
    return t(Math.abs(Beetles.mean(world.beetles) - run.blindFrom) < 0.05
      ? 'The average hardly moved. With a blind bird, only chance moves it. Start again: what happens then?'
      : 'The average moved, but only by chance. Start again: will it go the same way?');
  }

  // Something to say about the settings, when there is something special about them.
  function youngLine() {
    if (settings.young === 'exact') {
      return Beetles.spread(world.beetles) === 0
        ? t('They are all the same, so the bird can\'t pick out some more easily than others. Nothing changes.')
        : t('Exact copies: no new shades appear. But some shades can become common and others rare.');
    }
    if (settings.start === 'same') return t('Small differences appear in the young, so the group can still change.');
    return null;
  }

  // ---------- One generation ----------

  function noteHunt(hunter) {
    started = true;
    run.hunters.add(hunter);
    run.bgs.add(live);
    if (hunter === 'blind') {
      if (run.blindFrom === null) run.blindFrom = Beetles.mean(world.beetles);
    } else {
      run.blindFrom = null;
      run.blindGens = 0;
    }
  }

  // The survivors have young. Returns where each parent was sitting.
  function breed() {
    const parents = world.beetles.map((b) => ({ ...spots.get(b.id), id: b.id, shade: b.shade }));
    Beetles.breed(world, settings.young === 'exact');
    run.gens = world.generation;
    if (run.blindFrom !== null) run.blindGens++;
    placeAll();
    return new Map(parents.map((p) => [p.id, p]));
  }

  // Strip, chart and numbers, once the young have taken over.
  function record() {
    addColumn();
    updateText();
    drawChart();
    renderRuns();
  }

  // ---------- A round by hand ----------

  function begin(name, dur, done) {
    phase = { name, t: 0, dur, done };
  }

  function mayStart() {
    if (!started && !guess && !nudged) {
      nudged = true;
      $('guess').classList.add('nudge');
      $('guess-hint').textContent = t('Guess first! Or press the button again.');
      $('guess').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return false;
    }
    $('guess').classList.remove('nudge');
    $('guess-hint').textContent = '';
    return true;
  }

  function playRound() {
    if (busy() || !mayStart()) return;
    live = settings.background;
    caughtNow = 0;
    noteHunt('you');
    begin('ready', READY_SECONDS, hunt);
    banner(t('Ready?'));
    $('hud').hidden = false;
    updateHud(1);
    show(t('You are a hungry bird. Tap the beetles!'));
    refresh();
    showField();
  }

  function hunt() {
    $('banner').hidden = true;
    begin('hunt', ROUND_SECONDS, () => stopHunt(false));
    field.classList.add('hunting');
  }

  function stopHunt(full) {
    field.classList.remove('hunting');
    banner(t(full ? 'You’re full!' : 'Time’s up!'));
    begin('stop', STOP_SECONDS, grow);
  }

  function grow() {
    hideOverlay();
    const survivors = world.beetles.length;
    const parents = breed();
    const lines = [t(settings.young === 'exact'
      ? 'You caught {n}. The {m} beetles left have young that look exactly like them.'
      : 'You caught {n}. The {m} beetles left have young that look almost like them.',
    { n: Site.num(caughtNow), m: Site.num(survivors) })];
    const finish = () => {
      phase = null;
      moving = [];
      leaving = [];
      record();
      if (run.gens >= JUDGE_AT && !run.judged) show(...verdict());
      else {
        const extra = youngLine();
        show(...(extra ? [lines[0], extra] : lines));
      }
      refresh();
    };
    show(...lines);
    if (calm.matches) { finish(); return; }

    // Each young starts beside its parent, then walks to its new place.
    const count = new Map();
    moving = world.beetles.map((b) => {
      const p = parents.get(b.parent);
      const k = count.get(b.parent) || 0;
      count.set(b.parent, k + 1);
      const a = k * 2.4 + 0.7;
      return { b, from: { fx: p.fx + Math.cos(a) * size.len * 0.8 / size.w, fy: p.fy + Math.sin(a) * size.len * 0.8 / size.h, a: p.a }, to: spots.get(b.id) };
    });
    leaving = [...parents.values()];
    begin('grow', GROW_SECONDS, () => begin('walk', WALK_SECONDS, finish));
  }

  function tap(e) {
    if (!phase || phase.name !== 'hunt') return;
    e.preventDefault();
    const r = field.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bestD = Math.max(24, 0.7 * size.len);
    for (const b of world.beetles) {
      const s = spots.get(b.id);
      const d = Math.hypot(s.fx * size.w - x, s.fy * size.h - y);
      if (d <= bestD) { best = b; bestD = d; }
    }
    if (!best || !Beetles.take(world, best.id)) {
      rings.push({ x: x / size.w, y: y / size.h, t: 0 });
      return;
    }
    fading.push({ ...spots.get(best.id), shade: best.shade, t: 0 });
    caughtNow++;
    updateHud(1 - phase.t / phase.dur);
    updateText();
    if (world.beetles.length <= Beetles.DEFAULTS.minLeft) stopHunt(true);
  }

  // ---------- The automatic bird ----------

  function toggleAuto() {
    if (autoLeft) { pauseAuto(); return; }
    if (busy() || !mayStart()) return;
    autoLeft = AUTO_GENERATIONS;
    run.shownVerdict = null;
    hideOverlay();
    show(t(settings.bird === 'blind' ? 'The blind bird is catching at random…' : 'The automatic bird is hunting…'));
    autoCatch();
    refresh();
    showField();
  }

  function autoCatch() {
    live = settings.background;
    noteHunt(settings.bird);
    const before = new Map(spots);
    const caught = Beetles.autoRound(world, bgShade(live), settings.bird === 'blind');
    caughtNow = caught.length;
    fading = caught.map((b) => ({ ...before.get(b.id), shade: b.shade, t: 0 }));
    updateText();
    begin('autoCatch', AUTO_HALF, autoBreed);
  }

  function autoBreed() {
    breed();
    autoLeft--;
    record();
    autoNews();
    if (!autoLeft) endAuto();
    else begin('autoYoung', AUTO_HALF, autoCatch);
  }

  // What is worth saying while the generations go by.
  function autoNews() {
    if (run.gens >= JUDGE_AT && !run.judged) {
      const lines = run.shownVerdict = verdict();
      show(...lines, ...(run.blindGens >= JUDGE_AT ? [chanceLine()] : []));
    } else if (run.blindGens === JUDGE_AT) show(chanceLine());
  }

  function endAuto() {
    phase = null;
    if (run.blindGens >= JUDGE_AT) show(...(run.shownVerdict || []), chanceLine());
    else if (!run.shownVerdict) {
      const extra = youngLine();
      const line = t('Now it is generation {n}. Look at the strip and the chart.', { n: Site.num(run.gens) });
      show(...(extra ? [extra, line] : [line]));
    }
    refresh();
  }

  function pauseAuto() {
    // Finish the generation in hand, so that no beetle is left half caught.
    if (phase && phase.name === 'autoCatch') {
      autoLeft = 1;
      fading = [];
      autoBreed();
    } else {
      autoLeft = 0;
      endAuto();
    }
  }

  // ---------- Time ----------

  let lastTs = null, dirty = true;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.25, (ts - lastTs) / 1000);
    lastTs = ts;
    const animating = busy() || fading.length || rings.length;
    for (const f of fading) f.t += dt;
    for (const r of rings) r.t += dt;
    fading = fading.filter((f) => f.t < FADE_SECONDS);
    rings = rings.filter((r) => r.t < RING_SECONDS);
    if (phase) {
      const p = phase;
      p.t += dt;
      if (p.name === 'hunt') updateHud(Math.max(0, 1 - p.t / p.dur));
      if (p.t >= p.dur) p.done();
    }
    if (animating || dirty) drawField();
    dirty = false;
    requestAnimationFrame(frame);
  }

  // ---------- Text and buttons ----------

  function banner(text) {
    $('banner').textContent = text;
    $('banner').hidden = false;
  }
  function hideOverlay() {
    $('banner').hidden = true;
    $('hud').hidden = true;
    field.classList.remove('hunting');
  }
  function updateHud(left) {
    $('time-fill').style.width = (left * 100) + '%';
    $('caught-n').textContent = t('Caught: {n}', { n: Site.num(caughtNow) });
  }

  function updateText() {
    $('r-generation').textContent = Site.num(world.generation);
    $('r-caught').textContent = caughtNow === null ? '–' : Site.num(caughtNow);
    $('r-shade').textContent = Site.num(Beetles.mean(world.beetles) * 100);
  }

  function refresh() {
    updateText();
    const hand = byHand();
    $('go').textContent = started ? t('Round {n}', { n: Site.num(world.generation + 1) }) : t('Be the bird!');
    $('go').disabled = busy();
    $('auto').textContent = t(autoLeft ? 'Pause' : 'Automatic bird');
    $('auto').disabled = hand;
    $('again').disabled = hand;
    for (const b of document.querySelectorAll('[data-guess]')) {
      b.setAttribute('aria-pressed', String(b.dataset.guess === guess));
      b.setAttribute('aria-disabled', String(started));
    }
    for (const b of document.querySelectorAll('.chip')) {
      b.disabled = hand;
      b.setAttribute('aria-pressed', String(settings[b.dataset.key] === b.dataset.value));
    }
    renderRuns();
    drawChart();
    dirty = true;
  }

  // Bring the play field into view (on a phone the buttons are below it).
  function showField() {
    const r = $('field-stage').getBoundingClientRect();
    if (r.top < 0 || field.getBoundingClientRect().bottom > window.innerHeight) {
      $('field-stage').scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }

  function change(key, value) {
    if (byHand() || settings[key] === value) return;
    settings[key] = value;
    if (key === 'start') {
      if (started) guess = null;
      newWorld();
      return;
    }
    // While the automatic bird runs, the change waits for the next generation.
    if (key === 'background' && !autoLeft) {
      live = value;
      if (history.length) {
        history[history.length - 1].bg = live;
        paintColumnGround($('strip').lastElementChild, live);
      }
      if (run.gens) show(t('Same beetles, new ground. Which ones stand out now?'));
    }
    if (key === 'background' && autoLeft) show(t('Same beetles, new ground. Which ones stand out now?'));
    if (key === 'bird' && value === 'blind') {
      show(t(autoLeft ? 'The blind bird is catching at random…'
        : 'The blind bird can’t see, so it catches at random. Press “Automatic bird”.'));
    }
    if (key === 'young' && !started && settings.start === 'same') show(startLine());
    refresh();
  }

  function makeChips(key) {
    for (const [value, label] of CHIPS[key]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t(label);
      b.dataset.key = key;
      b.dataset.value = value;
      b.addEventListener('click', () => change(key, value));
      $('chips-' + key).appendChild(b);
    }
  }

  function renderRuns() {
    const rows = (run.gens ? [summary(), ...past] : past).slice(0, RUNS_MAX);
    $('runs-empty').hidden = rows.length > 0;
    $('runs').replaceChildren(...rows.map((row, i) => {
      const li = document.createElement('li');
      const swatches = document.createElement('span');
      swatches.className = 'swatches';
      const arrow = document.createElement('span');
      arrow.textContent = '→';
      swatches.append(swatch(row.from), arrow, swatch(row.to));
      const change = row.to - row.from;
      const word = document.createElement('strong');
      word.textContent = t(Math.abs(change) < 0.05 ? 'about the same' : change < 0 ? 'darker' : 'lighter');
      const rest = document.createElement('span');
      rest.textContent = [
        ...(run.gens && i === 0 ? [t('this run')] : []),
        t(row.gens === 1 ? '{n} generation' : '{n} generations', { n: Site.num(row.gens) }),
        row.bgs.length > 1 ? t('several backgrounds') : t(BG_NAMES[row.bgs[0]]),
        row.hunters.length > 1 ? t('several birds') : t(HUNTERS[row.hunters[0]]),
      ].join(' · ');
      li.append(swatches, word, rest);
      return li;
    }));
  }

  function swatch(shade) {
    const s = document.createElement('span');
    s.className = 'swatch';
    s.style.background = rgb(shade);
    return s;
  }

  // ---------- Drawing one beetle ----------

  const rgb = (shade) => `rgb(${Beetles.color(Math.max(0, Math.min(1, shade))).join(',')})`;

  // Seen from above, head up before turning. Without an outline and a highlight,
  // so that a beetle of the ground's shade really is hard to see.
  function drawBeetle(g, x, y, len, shade, angle, outline) {
    const body = rgb(shade);
    const detail = rgb(shade < 0.2 ? shade + 0.07 : shade - 0.07);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    if (!outline) {
      g.fillStyle = 'rgba(0, 0, 0, 0.13)';
      g.beginPath();
      g.ellipse(len * 0.03, len * 0.12, len * 0.27, len * 0.36, 0, 0, 2 * Math.PI);
      g.fill();
    }
    g.strokeStyle = outline || detail;
    g.lineWidth = Math.max(1, len * 0.055);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    for (const side of [-1, 1]) {
      for (const [from, knee, foot] of [[-0.12, -0.22, -0.34], [0.08, 0.08, 0.1], [0.25, 0.33, 0.47]]) {
        g.moveTo(side * len * 0.2, len * from);
        g.lineTo(side * len * 0.37, len * knee);
        g.lineTo(side * len * 0.42, len * foot);
      }
    }
    g.stroke();
    g.fillStyle = body;
    g.lineWidth = 1;
    for (const [cy, rx, ry] of [[-0.33, 0.14, 0.13], [0.08, 0.27, 0.36]]) {
      g.beginPath();
      g.ellipse(0, len * cy, len * rx, len * ry, 0, 0, 2 * Math.PI);
      g.fill();
      if (outline) g.stroke();
    }
    g.strokeStyle = detail;
    g.lineWidth = Math.max(0.8, len * 0.035);
    g.beginPath();
    g.moveTo(0, -len * 0.18);
    g.lineTo(0, len * 0.43);
    g.moveTo(-len * 0.24, -len * 0.08);
    g.quadraticCurveTo(0, -len * 0.14, len * 0.24, -len * 0.08);
    g.stroke();
    g.restore();
  }

  // ---------- The play field ----------

  const size = { w: 640, h: 400, len: 36, dpr: 1, cols: 8, rows: 5 };
  const ground = document.createElement('canvas');
  let groundKey = '';

  function grid() {
    const cols = Math.max(1, Math.ceil(Math.sqrt(Beetles.DEFAULTS.count * size.w / size.h)));
    return { cols, rows: Math.ceil(Beetles.DEFAULTS.count / cols) };
  }

  // A grid with a little jitter: beetles never lie on top of each other.
  function placeAll() {
    const { cols, rows } = grid();
    size.cols = cols;
    size.rows = rows;
    const top = 30, edge = 4;
    const cw = (size.w - 2 * edge) / cols, ch = (size.h - top - edge) / rows;
    size.len = Math.max(32, Math.min(40, Math.min(cw, ch) * 0.7));
    const cells = Array.from({ length: cols * rows }, (_, i) => i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const jx = Math.max(0, cw - size.len * 1.05), jy = Math.max(0, ch - size.len * 1.05);
    spots = new Map(world.beetles.map((b, i) => {
      const c = cells[i];
      return [b.id, {
        fx: (edge + (c % cols + 0.5) * cw + (Math.random() - 0.5) * jx) / size.w,
        fy: (top + (Math.floor(c / cols) + 0.5) * ch + (Math.random() - 0.5) * jy) / size.h,
        a: (Math.random() - 0.5) * 1.6 + (Math.random() < 0.5 ? Math.PI : 0),
      }];
    }));
  }

  // The ground is painted once, with shades close to the background's own shade.
  function paintGround() {
    const key = [live, size.w, size.h, size.dpr].join();
    if (key === groundKey) return;
    groundKey = key;
    ground.width = field.width;
    ground.height = field.height;
    const g = ground.getContext('2d');
    g.scale(size.dpr, size.dpr);
    const { w, h } = size;
    const base = bgShade(live);
    let seed = 12345;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const tone = (d) => rgb(base + d);
    const area = w * h;
    g.fillStyle = tone(0);
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    if (live === 'bark') {
      // Plates, then furrows running from top to bottom.
      for (let i = 0; i < area / 900; i++) {
        g.fillStyle = tone((rnd() - 0.5) * 0.12);
        g.beginPath();
        g.ellipse(rnd() * w, rnd() * h, 5 + rnd() * 9, 14 + rnd() * 30, (rnd() - 0.5) * 0.25, 0, 2 * Math.PI);
        g.fill();
      }
      for (let x0 = 8; x0 < w; x0 += 22 + rnd() * 24) {
        const pts = [];
        let x = x0;
        for (let y = -10; y < h + 30; y += 26) {
          x += (rnd() - 0.5) * 14;
          pts.push([x, y]);
        }
        for (const [dx, d, lw] of [[2.5, 0.07, 2], [0, -0.085, 2 + rnd() * 3]]) {
          g.strokeStyle = tone(d);
          g.lineWidth = lw;
          g.beginPath();
          for (const [px, py] of pts) {
            if (rnd() < 0.1) g.moveTo(px + dx, py);
            else g.lineTo(px + dx, py);
          }
          g.stroke();
        }
      }
    } else if (live === 'moss') {
      // Soft little tufts, each a star of tiny leaves.
      for (let i = 0; i < area / 110; i++) {
        const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 6;
        g.strokeStyle = tone((rnd() - 0.5) * 0.18);
        g.lineWidth = 1.5 + rnd() * 2;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = k + rnd();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.stroke();
      }
    } else {
      // Gentle ripples, then grains.
      for (let y0 = 0; y0 < h + 20; y0 += 28) {
        for (const [dy, d] of [[0, -0.045], [6, 0.045]]) {
          g.strokeStyle = tone(d);
          g.lineWidth = 6;
          g.beginPath();
          for (let x = -10; x <= w + 10; x += 10) g.lineTo(x, y0 + dy + Math.sin(x / 45 + y0) * 6);
          g.stroke();
        }
      }
      for (let i = 0; i < area / 18; i++) {
        g.fillStyle = tone((rnd() - 0.5) * 0.18);
        const r = 0.6 + rnd() * 1.4;
        g.fillRect(rnd() * w, rnd() * h, r * 1.3, r);
      }
    }
  }

  const ease = (k) => k * k * (3 - 2 * k);

  function drawField() {
    if (!field.width) return;
    paintGround();
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.drawImage(ground, 0, 0);
    fctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    const put = (s, shade, scale = 1, alpha = 1) => {
      fctx.globalAlpha = alpha;
      drawBeetle(fctx, s.fx * size.w, s.fy * size.h, size.len * scale, shade, s.a);
      fctx.globalAlpha = 1;
    };
    const k = phase ? Math.min(1, phase.t / phase.dur) : 1;

    if (phase && phase.name === 'grow') {
      for (const p of leaving) put(p, p.shade);
      for (const m of moving) put(m.from, m.b.shade, 0.2 + 0.45 * ease(k));
    } else if (phase && phase.name === 'walk') {
      for (const p of leaving) if (k < 0.5) put(p, p.shade, 1, 1 - 2 * k);
      const e = ease(k);
      for (const m of moving) {
        put({ fx: m.from.fx + (m.to.fx - m.from.fx) * e, fy: m.from.fy + (m.to.fy - m.from.fy) * e, a: m.from.a + (m.to.a - m.from.a) * e },
          m.b.shade, 0.65 + 0.35 * e);
      }
    } else {
      const young = phase && phase.name === 'autoYoung' && !calm.matches ? 0.6 + 0.4 * ease(k) : 1;
      for (const b of world.beetles) put(spots.get(b.id), b.shade, young);
    }
    for (const f of fading) put(f, f.shade, 1 - 0.5 * f.t / FADE_SECONDS, 1 - f.t / FADE_SECONDS);

    // A miss: a small soft ring, dark and light so that it shows on any ground.
    for (const r of rings) {
      const q = r.t / RING_SECONDS;
      for (const [color, extra] of [['0, 0, 0', 0], ['255, 255, 255', 2]]) {
        fctx.strokeStyle = `rgba(${color}, ${0.45 * (1 - q)})`;
        fctx.lineWidth = 2;
        fctx.beginPath();
        fctx.arc(r.x * size.w, r.y * size.h, 7 + 10 * q + extra, 0, 2 * Math.PI);
        fctx.stroke();
      }
    }
  }

  // ---------- The strip ----------

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function addColumn() {
    const item = { gen: world.generation, shades: Beetles.sample(world.beetles, STRIP_SAMPLE).map((b) => b.shade), bg: live };
    history.push(item);
    const col = document.createElement('div');
    col.className = 'col';
    col.append(document.createElement('canvas'), document.createElement('span'), document.createElement('i'));
    col.children[1].textContent = Site.num(item.gen);
    paintColumnGround(col, item.bg);
    const strip = $('strip');
    strip.appendChild(col);
    paintColumn(col, item);
    if (history.length > STRIP_MAX) {
      history.shift();
      strip.firstElementChild.remove();
    }
    strip.scrollLeft = strip.scrollWidth;
  }

  function paintColumnGround(col, bg) {
    col.children[2].style.background = rgb(bgShade(bg));
    col.title = t(BG_NAMES[bg]);
  }

  function smallCanvas(c, w, h) {
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  function paintColumn(col, item) {
    const g = smallCanvas(col.firstElementChild, 32, 152);
    const line = css('--text');
    item.shades.forEach((shade, i) => drawBeetle(g, 16, 10 + i * 19, 19, shade, -Math.PI / 2, line));
  }

  function paintGuesses() {
    const line = css('--text');
    for (const b of document.querySelectorAll('[data-guess]')) {
      const g = smallCanvas(b.querySelector('canvas'), 110, 34);
      GUESS_SHADES[b.dataset.guess].forEach((shade, i) => drawBeetle(g, 12 + i * 21.5, 17 + (i % 2 ? 3 : -3), 23, shade, (i - 2) * 0.18, line));
    }
  }

  // ---------- The chart ----------

  function drawChart() {
    const W = chart.clientWidth, H = chart.clientHeight;
    if (!W || !run) return;
    const dpr = window.devicePixelRatio || 1;
    if (chart.width !== Math.round(W * dpr) || chart.height !== Math.round(H * dpr)) {
      chart.width = Math.round(W * dpr);
      chart.height = Math.round(H * dpr);
    }
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cctx.clearRect(0, 0, W, H);

    const left = 30, right = 12, top = 26, bottom = 40;
    const w = W - left - right, h = H - top - bottom;
    const now = Beetles.histogram(world.beetles, 10);
    const max = Math.ceil(Math.max(10, ...now, ...run.startHist) / 5) * 5;
    const step = max > 20 ? 10 : 5;
    const Y = (n) => top + h - n / max * h;
    const bw = w / now.length;
    const text = css('--text'), muted = css('--muted');

    cctx.font = '11px system-ui, sans-serif';
    cctx.textBaseline = 'middle';
    cctx.textAlign = 'right';
    cctx.fillStyle = muted;
    cctx.strokeStyle = css('--border');
    cctx.lineWidth = 1;
    for (let n = 0; n <= max; n += step) {
      cctx.beginPath();
      cctx.moveTo(left, Y(n));
      cctx.lineTo(left + w, Y(n));
      cctx.stroke();
      cctx.fillText(Site.num(n), left - 5, Y(n));
    }

    now.forEach((n, i) => {
      const x = left + i * bw + 2;
      if (n) {
        cctx.fillStyle = rgb((i + 0.5) / now.length);
        cctx.fillRect(x, Y(n), bw - 4, top + h - Y(n));
        cctx.strokeStyle = text;
        cctx.lineWidth = 1;
        cctx.strokeRect(x, Y(n), bw - 4, top + h - Y(n));
      }
    });
    cctx.strokeStyle = muted;
    cctx.lineWidth = 1.5;
    cctx.setLineDash([4, 3]);
    run.startHist.forEach((n, i) => {
      if (n) cctx.strokeRect(left + i * bw + 0.5, Y(n), bw - 1, top + h - Y(n));
    });
    cctx.setLineDash([]);

    // Where the ground's shade is: a triangle under the axis and its name.
    const mx = left + bgShade(live) * w;
    cctx.fillStyle = text;
    cctx.beginPath();
    cctx.moveTo(mx, top + h + 3);
    cctx.lineTo(mx - 6, top + h + 13);
    cctx.lineTo(mx + 6, top + h + 13);
    cctx.fill();
    cctx.font = '700 12px system-ui, sans-serif';
    cctx.textAlign = 'center';
    const name = t(BG_NAMES[live]);
    const half = cctx.measureText(name).width / 2;
    cctx.fillText(name, Math.max(left + half, Math.min(left + w - half, mx)), 12);

    cctx.font = '11px system-ui, sans-serif';
    cctx.fillStyle = muted;
    cctx.textAlign = 'left';
    cctx.fillText(t('← darker'), left, H - 10);
    cctx.textAlign = 'right';
    cctx.fillText(t('lighter →'), left + w, H - 10);
  }

  // ---------- Sizes and colours ----------

  function resize() {
    const w = field.clientWidth, h = field.clientHeight;
    if (!w || !h) return;
    size.w = w;
    size.h = h;
    size.dpr = window.devicePixelRatio || 1;
    field.width = Math.round(w * size.dpr);
    field.height = Math.round(h * size.dpr);
    groundKey = '';
    // Sit the beetles down again only if the shape of the field needs another grid.
    const g = grid();
    if (g.cols !== size.cols || g.rows !== size.rows) {
      placeAll();
      for (const m of moving) m.to = spots.get(m.b.id);
    }
    drawField();
  }

  function repaint() {
    paintGuesses();
    [...$('strip').children].forEach((col, i) => paintColumn(col, history[i]));
    drawChart();
  }

  // ---------- Start ----------

  Object.keys(CHIPS).forEach(makeChips);
  for (const b of document.querySelectorAll('[data-guess]')) {
    b.addEventListener('click', () => {
      if (started) return;
      guess = b.dataset.guess;
      $('guess').classList.remove('nudge');
      $('guess-hint').textContent = '';
      refresh();
    });
  }
  $('go').addEventListener('click', playRound);
  $('auto').addEventListener('click', toggleAuto);
  $('again').addEventListener('click', () => {
    if (byHand()) return;
    guess = null;
    newWorld();
  });
  field.addEventListener('pointerdown', tap);

  // After a click or tap, let go of the button, so that Space means play / pause
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('.hs-aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });
  Site.onSpace(() => { if (autoLeft) toggleAuto(); else playRound(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);

  newWorld();
  paintGuesses();
  new ResizeObserver(resize).observe(field);
  new ResizeObserver(drawChart).observe(chart);
  requestAnimationFrame(frame);
})();
