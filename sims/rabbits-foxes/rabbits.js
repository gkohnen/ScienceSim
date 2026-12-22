// Rabbits and foxes: the page. The meadow itself (who eats whom) is in ecosystem.js.
(() => {
  'use strict';

  const STEPS_PER_SECOND = 8;   // at 1×
  const WINDOW = 1000;          // most steps shown in the graph
  const MIN_SPAN = 400;         // fewest, so a short story isn't stretched
  const ANALYSE_EVERY = 10;     // steps
  const MESSAGE_GAP = 4000;     // ms between two messages the meadow sends by itself
  const FADE_MS = 700;
  const RABBIT_CHIPS = [['Few', 40], ['Some', 120], ['Many', 250]];
  const FOX_CHIPS = [['Few', 10], ['Some', 40], ['Many', 80]];

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);

  const meadow = $('meadow'), mctx = meadow.getContext('2d');
  const graph = $('graph'), gctx = graph.getContext('2d');

  const start = { rabbits: 120, foxes: 40 };
  let seed = newSeed();
  let world, hist, markers, fades, said, foxless;
  let guess = null, askGuess = null, nudged = false;
  let started = false, running = false, asking = false;
  let everRemoved = false, lastAdd = -1000, wasDry = false;
  let acc = 0, alpha = 1;
  let queue = [], lastMessage = 0;

  function newSeed() { return Math.floor(Math.random() * 2 ** 31); }

  // ---------- The story so far ----------

  function newWorld() {
    world = Ecosystem.create(seed, { rabbits: start.rabbits, foxes: start.foxes });
    hist = { t0: 0, rabbits: [], foxes: [], grass: [] };
    record();
    markers = [];
    fades = [];
    said = {};
    foxless = null;
    started = false;
    running = false;
    everRemoved = false;
    lastAdd = -1000;
    wasDry = false;
    askGuess = null;
    nudged = false;
    acc = 0;
    alpha = 1;
    queue = [];
    show([t('Make your guess, then press the big button.')]);
    closeAsk();
    $('guess-hint').textContent = '';
    $('guess').classList.remove('nudge');
    paintGrass();
    refresh();
  }

  function record() {
    hist.rabbits.push(world.rabbits.length);
    hist.foxes.push(world.foxes.length);
    hist.grass.push(Ecosystem.grassMean(world));
    // Keep the memory small: drop the oldest part once it is well off the graph.
    if (hist.rabbits.length > WINDOW + 600) {
      for (const k of ['rabbits', 'foxes', 'grass']) hist[k].splice(0, 600);
      hist.t0 += 600;
    }
  }

  // ---------- Messages ----------

  function show(lines) {
    lastMessage = performance.now();
    $('msg').replaceChildren(...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }
  // Answer to a button: at once.
  function tellNow(...lines) {
    queue = [];
    show(lines);
  }
  // Something noticed in the meadow: wait for the reader.
  function tell(...lines) {
    queue.push(lines);
    if (queue.length > 3) queue.shift();
  }
  function flushMessages(now) {
    if (queue.length && now - lastMessage >= (+$('speed').value > 1 ? MESSAGE_GAP / 2 : MESSAGE_GAP)) show(queue.shift());
  }

  const OUTCOMES = {
    updown: 'The rabbits go up and down: many, then few, then many again.',
    same: 'The number of rabbits stayed about the same this time.',
    grow: 'The rabbits kept growing this time.',
  };
  function verdict(chosen, outcome, sentence) {
    if (!chosen) return [t(sentence)];
    return [t(chosen === outcome ? 'You guessed it!' : 'A surprise! Testing is how we find out.'), t(sentence)];
  }

  // ---------- Noticing things in the recorded numbers ----------

  function startFoxless(removed) {
    const n = world.rabbits.length;
    foxless = { since: world.t, start: n, peak: n, minGrass: Ecosystem.grassMean(world), removed, boom: false, done: false };
  }

  function judgeRemoval(outcome, sentence) {
    if (!foxless.removed || foxless.judged || !askGuess) return;
    foxless.judged = true;
    tell(...verdict(askGuess, outcome, sentence));
  }

  function analyseFoxless() {
    const n = world.rabbits.length;
    if (!foxless.boom && !foxless.done && n >= Math.max(foxless.start * 1.5, 250)) {
      foxless.boom = true;
      tell(t('Look at all those rabbits! Now watch the grass.'));
    }
    if (!foxless.done && foxless.peak >= Math.max(foxless.start * 1.15, 100) && n <= 0.4 * foxless.peak) {
      foxless.done = true;
      tell(t(foxless.minGrass < 0.25
        ? 'The rabbits ate nearly all the grass. Many went hungry.'
        : 'The rabbits ate a lot of the grass. Many went hungry.'));
      judgeRemoval('crash', 'First more rabbits, then a crash.');
    } else if (!foxless.done && world.t - foxless.since >= 400) {
      foxless.done = true;
      const since = hist.rabbits.slice(Math.max(0, foxless.since - hist.t0));
      // Up and down again, but less than a crash: say so, without judging the guess.
      if (Ecosystem.peaks(Ecosystem.smooth(since, 4), 0.25).length) {
        tell(t('This time the rabbits went up and came down again, without a big crash.'));
      } else if (n > foxless.start * 1.25) judgeRemoval('more', 'There are more rabbits, and no crash so far.');
      else judgeRemoval('same', 'The number of rabbits did not change much this time.');
    }
  }

  function analyse() {
    const n = world.rabbits.length;
    if (n === 0) {
      if (foxless) analyseFoxless();
      if (!said.rabbitsGone) {
        said.rabbitsGone = true;
        tell(t('All the rabbits are gone. Press Reset for a new meadow.'));
      }
      return;
    }
    if (!world.foxes.length && !foxless) {
      startFoxless(false);
      tell(t("The last fox is gone. Foxes can't come back unless some arrive. Press “Add foxes”."));
    }
    if (foxless) {
      analyseFoxless();
      return;
    }
    if (said.judged && said.follow) return;

    const rabbitPeaks = Ecosystem.peaks(Ecosystem.smooth(hist.rabbits, 4), 0.25).map((i) => i + hist.t0);
    if (!said.peak && rabbitPeaks.length) {
      said.peak = true;
      tell(t('The rabbits have passed a high point. Now watch the foxes.'));
    }
    if (!said.follow) {
      const foxPeaks = Ecosystem.peaks(Ecosystem.smooth(hist.foxes, 4), 0.25).map((i) => i + hist.t0);
      // A peak made by adding foxes doesn't count.
      const follows = foxPeaks.some((f) => (f < lastAdd || f > lastAdd + 60) &&
        rabbitPeaks.some((r) => f > r && f - r < 90));
      if (follows) {
        said.follow = true;
        tell(t('Did you see? Lots of foxes came just after lots of rabbits. More rabbits means more food.'));
      }
    }
    if (!said.judged && !everRemoved) {
      let outcome = null;
      if (rabbitPeaks.length >= 2) outcome = 'updown';
      else if (world.t >= 400) {
        const s = Ecosystem.smooth(hist.rabbits, 4);
        const max = Math.max(...s), min = Math.min(...s), last = s[s.length - 1];
        if (max - min < 0.3 * max) outcome = 'same';
        else if (last >= 0.9 * max && last > 1.5 * s[0]) outcome = 'grow';
        else outcome = 'updown';
      }
      if (outcome) {
        said.judged = true;
        tell(...verdict(guess, outcome, OUTCOMES[outcome]));
      }
    }
  }

  // ---------- Time ----------

  function addFades(list, kind) {
    const born = performance.now();
    for (const a of list) fades.push({ x: a.x, y: a.y, kind, born });
    if (fades.length > 300) fades.splice(0, fades.length - 300);
  }

  function advance() {
    Ecosystem.step(world);
    record();
    addFades(world.last.eaten, 'rabbit');
    addFades(world.last.starved, 'rabbit');
    addFades(world.last.foxesStarved, 'fox');
    if (foxless) {
      foxless.peak = Math.max(foxless.peak, world.rabbits.length);
      foxless.minGrass = Math.min(foxless.minGrass, hist.grass[hist.grass.length - 1]);
    }
    if (wasDry && !(world.dry > 0)) tell(t('The dry summer is over. The grass can grow again.'));
    wasDry = world.dry > 0;
    if (world.t % ANALYSE_EVERY === 0) analyse();
  }

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.25, (ts - lastTs) / 1000);
    lastTs = ts;
    let stepped = false;
    if (running) {
      acc += dt * STEPS_PER_SECOND * +$('speed').value;
      for (let i = 0; i < 6 && acc >= 1; i++) {
        advance();
        acc -= 1;
        stepped = true;
      }
      acc = Math.min(acc, 1);
      alpha = acc;
    }
    if (stepped) {
      paintGrass();
      updateText();
      drawGraph();
    }
    const now = performance.now();
    if (running || fades.length) {
      fades = fades.filter((f) => now - f.born < FADE_MS);
      drawMeadow();
    }
    flushMessages(now);
    requestAnimationFrame(frame);
  }

  // ---------- Buttons ----------

  function play() {
    if (asking) closeAsk();
    if (running) running = false;
    else {
      if (!started) {
        if (!guess && !nudged) {
          nudged = true;
          $('guess').classList.add('nudge');
          $('guess-hint').textContent = t('Guess first! Or press Play again.');
          return;
        }
        started = true;
        $('guess').classList.remove('nudge');
        $('guess-hint').textContent = '';
        tellNow(t('The meadow is alive! Watch the rabbits, the foxes and the grass.'));
        showMeadow();
      }
      running = true;
    }
    refresh();
  }

  // Bring the meadow back if it has scrolled away (phone), or move it up if that
  // makes room for the graph below it (wide screen).
  function showMeadow() {
    const r = meadow.getBoundingClientRect(), g = graph.getBoundingClientRect();
    const wide = window.innerWidth > 900;
    if (r.top < -r.height / 3 || r.top > window.innerHeight - r.height / 2 ||
        (wide && r.top > 20 && g.bottom > window.innerHeight)) {
      $('meadow-stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  function closeAsk() {
    asking = false;
    $('ask').hidden = true;
    $('remove').setAttribute('aria-expanded', 'false');
  }

  function askRemove() {
    if (asking) { closeAsk(); return; }
    if (!world.foxes.length) return;
    asking = true;
    running = false;
    $('ask').hidden = false;
    $('remove').setAttribute('aria-expanded', 'true');
    refresh();
    $('ask').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function remove(choice) {
    closeAsk();
    askGuess = choice === 'skip' ? null : choice;
    addFades(world.foxes, 'fox');
    Ecosystem.removeFoxes(world);
    everRemoved = true;
    markers.push({ t: world.t, kind: 'remove' });
    startFoxless(true);
    running = true;
    tellNow(t('The foxes have gone. Watch the rabbits.'));
    showMeadow();
    refresh();
  }

  function add() {
    closeAsk();
    Ecosystem.addFoxes(world, 20);
    lastAdd = world.t;
    foxless = null;
    markers.push({ t: world.t, kind: 'add' });
    tellNow(t('{n} new foxes have arrived.', { n: Site.num(20) }));
    refresh();
  }

  function dry() {
    closeAsk();
    Ecosystem.drySummer(world);
    wasDry = true;
    markers.push({ t: world.t, kind: 'dry' });
    tellNow(t('A dry summer! The grass grows only half as fast now. Who will notice first?'));
    refresh();
  }

  function makeChips(parent, list, key) {
    const buttons = list.map(([label, n]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t(label);
      b.addEventListener('click', () => {
        if (start[key] === n) return;
        start[key] = n;
        press();
        newWorld();
      });
      parent.appendChild(b);
      return b;
    });
    function press() {
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][1] === start[key])));
    }
    press();
  }

  // ---------- Text and buttons ----------

  function updateText() {
    const last = hist.grass[hist.grass.length - 1];
    $('r-rabbits').textContent = Site.num(world.rabbits.length);
    $('r-foxes').textContent = Site.num(world.foxes.length);
    $('r-grass').textContent = Site.pct(last * 100);
    $('r-caught').textContent = Site.num(world.eaten);
    $('r-hungry').textContent = Site.num(world.starved);
    $('r-fox-hungry').textContent = Site.num(world.foxesStarved || 0);
    $('remove').disabled = !started || !world.foxes.length;
  }

  function refresh() {
    updateText();
    $('play').textContent = t(running ? 'Pause' : started ? 'Resume' : 'Play!');
    $('add').disabled = $('dry').disabled = !started;
    for (const b of document.querySelectorAll('[data-guess]')) {
      b.setAttribute('aria-pressed', String(b.dataset.guess === guess));
      b.setAttribute('aria-disabled', String(started));
    }
    drawMeadow();
    drawGraph();
  }

  // ---------- Drawing the meadow ----------

  let dpr = 1, MW = 0, MH = 0;
  let sprites = null;

  // The grass is painted on a tiny canvas, one pixel per cell, then stretched.
  const patch = document.createElement('canvas');
  const pctx = patch.getContext('2d');
  let image = null;

  function paintGrass() {
    const { W, H, grass } = world;
    if (patch.width !== W || patch.height !== H || !image) {
      patch.width = W;
      patch.height = H;
      image = pctx.createImageData(W, H);
    }
    const dryNow = world.dry > 0;
    const bare = dryNow ? [190, 156, 100] : [164, 132, 94];
    const lush = dryNow ? [132, 150, 58] : [62, 148, 62];
    for (let i = 0; i < grass.length; i++) {
      const g = Math.max(0, Math.min(1, grass[i]));
      const speck = ((i * 7919) % 13) - 6;
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = bare[c] + (lush[c] - bare[c]) * g + speck;
      image.data[i * 4 + 3] = 255;
    }
    pctx.putImageData(image, 0, 0);
  }

  // A small drawing made once, then stamped many times.
  function sprite(size, draw) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(size * dpr);
    const g = c.getContext('2d');
    g.scale(c.width / 20, c.height / 20); // drawn on a 20 × 20 grid, facing right
    g.lineJoin = 'round';
    g.lineWidth = 1.1;
    g.strokeStyle = '#2d2730';
    draw(g);
    return c;
  }
  function mirror(src) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d');
    g.translate(c.width, 0);
    g.scale(-1, 1);
    g.drawImage(src, 0, 0);
    return c;
  }
  function blob(g, color, x, y, rx, ry, turn = 0) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, turn, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
    g.stroke();
  }
  function shape(g, color, points) {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.stroke();
  }
  // Rabbit: pale, round, two long ears standing up.
  function drawRabbit(g) {
    blob(g, '#fbf6ee', 11.6, 5.4, 1.5, 4.6, -0.25);
    blob(g, '#fbf6ee', 14.8, 5.6, 1.5, 4.6, 0.2);
    blob(g, '#fbf6ee', 8.4, 13.6, 6.2, 4.8);
    blob(g, '#fbf6ee', 13.8, 11, 4, 3.6);
    blob(g, '#ffffff', 2.8, 12.6, 2.2, 2.2);
    g.fillStyle = '#2d2730';
    g.fillRect(14.8, 9.6, 1.6, 1.6);
  }
  // Fox: orange, pointed ears, long pointed nose, big bushy tail with a white tip.
  function drawFox(g) {
    blob(g, '#f4761a', 4.6, 9.4, 5, 2.7, 0.55);
    blob(g, '#fff4e6', 1.9, 7.6, 1.8, 1.7, 0.55);
    shape(g, '#f4761a', [[11.6, 9], [11.8, 2.6], [15, 7.4]]);
    shape(g, '#f4761a', [[14.6, 7.4], [17.6, 3], [17.8, 9]]);
    blob(g, '#f4761a', 9.6, 13, 5.6, 3.6);
    shape(g, '#f4761a', [[11.2, 8], [16.4, 7], [19.8, 12.2], [14.6, 14.2], [11.4, 12]]);
    g.fillStyle = '#2d2730';
    g.fillRect(15.4, 9.4, 1.5, 1.5);
    g.fillRect(18.6, 11.4, 1.6, 1.6);
    g.fillRect(6.6, 15.6, 1.6, 3.2);
    g.fillRect(12, 15.6, 1.6, 3.2);
  }

  function makeSprites() {
    const cell = MW / Ecosystem.DEFAULTS.W;
    const rs = Math.max(10, cell * 1.6), fs = Math.max(14, cell * 2.3);
    const rabbit = sprite(rs, drawRabbit), fox = sprite(fs, drawFox);
    sprites = {
      rabbit: { right: rabbit, left: mirror(rabbit), size: rs },
      fox: { right: fox, left: mirror(fox), size: fs },
    };
  }

  // Stamp one animal at cell position (x, y), spread a little so a crowd stays visible.
  function stamp(kind, x, y, id, faceRight) {
    const { W, H } = world;
    const s = sprites[kind];
    const jx = ((id * 37) % 11) / 11 - 0.5, jy = ((id * 53) % 13) / 13 - 0.5;
    const cx = ((((x + 0.5 + jx * 0.7) % W) + W) % W) * (MW / W);
    const cy = ((((y + 0.5 + jy * 0.7) % H) + H) % H) * (MH / H);
    mctx.drawImage(faceRight ? s.right : s.left, cx - s.size / 2, cy - s.size / 2, s.size, s.size);
  }

  // The short way from a to b in a meadow whose edges join up.
  function shortWay(d, size) {
    return d > size / 2 ? d - size : d < -size / 2 ? d + size : d;
  }

  function drawAnimals(list, kind, k) {
    const { W, H } = world;
    for (const a of list) {
      const dx = shortWay(a.x - a.px, W), dy = shortWay(a.y - a.py, H);
      stamp(kind, a.px + dx * k, a.py + dy * k, a.id, dx ? dx > 0 : a.id % 2 === 0);
    }
  }

  function drawSun(g, x, y, r) {
    g.strokeStyle = '#ffb000';
    g.fillStyle = '#ffd23f';
    g.lineWidth = Math.max(1.5, r / 4);
    g.lineCap = 'round';
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.moveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3);
      g.lineTo(x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8);
    }
    g.stroke();
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
  }

  function drawMeadow() {
    if (!MW || !sprites) return;
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.imageSmoothingEnabled = true;
    mctx.drawImage(patch, 0, 0, MW, MH);
    const k = started ? alpha : 1;
    drawAnimals(world.rabbits, 'rabbit', k);
    drawAnimals(world.foxes, 'fox', k);
    const now = performance.now();
    for (const f of fades) {
      mctx.globalAlpha = Math.max(0, 0.8 * (1 - (now - f.born) / FADE_MS));
      stamp(f.kind, f.x, f.y, 0, true);
    }
    mctx.globalAlpha = 1;
    if (world.dry > 0) {
      mctx.fillStyle = 'rgba(255, 190, 50, 0.2)';
      mctx.fillRect(0, 0, MW, MH);
      drawSun(mctx, MW - 28, 28, 11);
    }
  }

  // ---------- Drawing the graph ----------

  let GW = 0, GH = 0;

  function niceStep(max) {
    return [20, 50, 100, 200, 500, 1000].find((s) => max / s <= 5) || 2000;
  }

  function drawMarker(kind, x, y) {
    if (kind === 'dry') { drawSun(gctx, x, y, 4); return; }
    gctx.drawImage(sprites.fox.right, x - 11, y - 8, 14, 14);
    gctx.strokeStyle = css('--text');
    gctx.lineWidth = 2;
    gctx.beginPath();
    if (kind === 'add') {
      gctx.moveTo(x + 3, y); gctx.lineTo(x + 11, y);
      gctx.moveTo(x + 7, y - 4); gctx.lineTo(x + 7, y + 4);
    } else {
      gctx.moveTo(x + 4, y - 3); gctx.lineTo(x + 10, y + 3);
      gctx.moveTo(x + 10, y - 3); gctx.lineTo(x + 4, y + 3);
    }
    gctx.stroke();
  }

  let styles = null;
  const css = (name) => (styles || (styles = getComputedStyle(document.documentElement))).getPropertyValue(name).trim();

  function drawGraph() {
    if (!GW || !sprites) return;
    styles = null;
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gctx.clearRect(0, 0, GW, GH);

    const left = 38, right = 42, top = 30, bottom = 22;
    const w = GW - left - right, h = GH - top - bottom;
    const now = hist.t0 + hist.rabbits.length - 1;
    const span = Math.max(MIN_SPAN, Math.min(WINDOW, now));
    const from = Math.max(0, now - span);
    const i0 = from - hist.t0;
    let max = 150;
    for (let i = i0; i < hist.rabbits.length; i++) max = Math.max(max, hist.rabbits[i], hist.foxes[i]);
    const step = niceStep(max * 1.05);
    max = Math.ceil(max * 1.05 / step) * step;
    const X = (time) => left + (time - from) / span * w;
    const Y = (n) => top + h - n / max * h;

    // Grass, on its own scale: the full height is 100 %.
    gctx.fillStyle = css('--rf-grass');
    gctx.beginPath();
    gctx.moveTo(X(from), top + h);
    for (let i = i0; i < hist.grass.length; i++) gctx.lineTo(X(hist.t0 + i), top + h - hist.grass[i] * h);
    gctx.lineTo(X(now), top + h);
    gctx.fill();

    gctx.font = '11px system-ui, sans-serif';
    gctx.textBaseline = 'middle';
    gctx.fillStyle = css('--muted');
    gctx.strokeStyle = css('--border');
    gctx.lineWidth = 1;
    gctx.textAlign = 'right';
    for (let n = 0; n <= max; n += step) {
      gctx.beginPath();
      gctx.moveTo(left, Y(n));
      gctx.lineTo(left + w, Y(n));
      gctx.stroke();
      gctx.fillText(Site.num(n), left - 5, Y(n));
    }
    gctx.textAlign = 'left';
    for (const share of [0, 50, 100]) gctx.fillText(Site.pct(share), left + w + 5, top + h - share / 100 * h);
    gctx.textAlign = 'center';
    gctx.fillText(t('time →'), left + w / 2, GH - 9);

    for (const m of markers) {
      if (m.t < from) continue;
      gctx.strokeStyle = css('--muted');
      gctx.lineWidth = 1;
      gctx.setLineDash([3, 3]);
      gctx.beginPath();
      gctx.moveTo(X(m.t), top - 6);
      gctx.lineTo(X(m.t), top + h);
      gctx.stroke();
      gctx.setLineDash([]);
      drawMarker(m.kind, X(m.t), 13);
    }

    for (const [series, color, dash] of [[hist.rabbits, css('--rf-rabbit'), []], [hist.foxes, css('--rf-fox'), [7, 3]]]) {
      gctx.strokeStyle = color;
      gctx.fillStyle = color;
      gctx.lineWidth = 2.2;
      gctx.lineJoin = 'round';
      gctx.setLineDash(dash);
      gctx.beginPath();
      for (let i = i0; i < series.length; i++) gctx.lineTo(X(hist.t0 + i), Y(series[i]));
      gctx.stroke();
      gctx.setLineDash([]);
      gctx.beginPath();
      gctx.arc(X(now), Y(series[series.length - 1]), 3.5, 0, 2 * Math.PI);
      gctx.fill();
    }
  }

  // ---------- Sizes ----------

  function resize() {
    dpr = window.devicePixelRatio || 1;
    MW = meadow.clientWidth;
    MH = meadow.clientHeight;
    meadow.width = Math.round(MW * dpr);
    meadow.height = Math.round(MH * dpr);
    GW = graph.clientWidth;
    GH = graph.clientHeight;
    graph.width = Math.round(GW * dpr);
    graph.height = Math.round(GH * dpr);
    if (!MW) return;
    makeSprites();
    drawMeadow();
    drawGraph();
  }

  // ---------- Start ----------

  makeChips($('chips-rabbits'), RABBIT_CHIPS, 'rabbits');
  makeChips($('chips-foxes'), FOX_CHIPS, 'foxes');

  for (const b of document.querySelectorAll('[data-guess]')) {
    b.addEventListener('click', () => {
      if (started) return;
      guess = b.dataset.guess;
      $('guess').classList.remove('nudge');
      $('guess-hint').textContent = '';
      refresh();
    });
  }
  for (const b of document.querySelectorAll('[data-ask]')) {
    b.addEventListener('click', () => remove(b.dataset.ask));
  }
  $('play').addEventListener('click', play);
  $('reset').addEventListener('click', () => {
    seed = newSeed();
    guess = null;
    newWorld();
  });
  $('remove').addEventListener('click', askRemove);
  $('add').addEventListener('click', add);
  $('dry').addEventListener('click', dry);

  // After a click or tap, let go of the button, so that Space means Play / Pause
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('.rf-aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });
  Site.onSpace(() => { if (!asking) play(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawGraph);

  newWorld();
  new ResizeObserver(resize).observe(meadow);
  new ResizeObserver(resize).observe(graph);
  requestAnimationFrame(frame);
})();
