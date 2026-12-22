// The particle box: the page. The particles themselves are in particles.js.
(() => {
  'use strict';

  const HEATING = 0.015;          // energy per particle per unit of time, heating or cooling
  const T_MAX = 1.5;              // the heater stops here
  const UNITS_PER_SECOND = 6;     // simulated time in one second at 1×
  const MEASURE = 20;             // steps between measurements (0.1 time units)
  const JUDGE = 100;              // steps between looks at the state
  const AVERAGE = 120;            // measurements in the average line: 2 seconds
  const MAX_DOTS = 2400;          // more than this and the graph keeps every other one
  const ROD = 4, MARGIN = 6;      // piston rod, and room right of the longest box
  const TRAIL = 60;               // followed particle: remembered positions
  const LAG = 12 * HEATING;       // heat added during the 2 seconds the smoothed order lags
  const MESSAGE_GAP = 4000;       // ms between two messages the box sends by itself

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);

  const NAMES = { solid: 'Solid', melting: 'Melting', liquid: 'Liquid', gas: 'Gas', dense: 'Squeezed gas', mix: 'Liquid drops and gas' };

  let styles = null;
  const css = (name) => (styles || (styles = getComputedStyle(document.documentElement))).getPropertyValue(name).trim();
  const newSeed = () => Math.floor(Math.random() * 2 ** 31);

  function fit(canvas, ctx) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { w, h };
  }

  function dots(ctx, world, k, h, color, skip = -1) {
    ctx.fillStyle = color;
    ctx.beginPath();
    const r = 0.5 * k;
    for (let i = 0; i < world.n; i++) {
      if (i === skip) continue;
      const x = world.x[i] * k, y = h - world.y[i] * k;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 2 * Math.PI);
    }
    ctx.fill();
  }

  // ---------- Temperature over time ----------

  // Keeps a light record: each dot is one real measurement, the line an average of the
  // measurements around it. When there are too many dots, every other one is dropped.
  function record() {
    let points = [], recent = [], every = 2, count = 0;
    return {
      get points() { return points; },
      add(time, T, heating, melting) {
        recent.push([time, T]);
        if (recent.length > AVERAGE) recent.shift();
        if (++count < every) return;
        count = 0;
        let at = 0, av = 0;
        for (const r of recent) { at += r[0] / recent.length; av += r[1] / recent.length; }
        points.push({ time, T, at, av, full: recent.length === AVERAGE, heating, melting });
        if (points.length > MAX_DOTS) {
          points = points.filter((p, i) => i % 2 === 0);
          every *= 2;
        }
      },
    };
  }

  function tickStep(span) {
    const raw = span / 5, p = 10 ** Math.floor(Math.log10(raw));
    return p * (raw / p < 1.5 ? 1 : raw / p < 3.5 ? 2 : raw / p < 7.5 ? 5 : 10);
  }

  function drawGraph(canvas, ctx, points) {
    const { w, h } = fit(canvas, ctx);
    if (!w) return;
    const left = 24, right = 10, top = 8, bottom = 36;
    const gw = w - left - right, gh = h - top - bottom;
    let end = 20, max = T_MAX * 1.1;
    for (const p of points) max = Math.max(max, p.T * 1.05);
    if (points.length) end = Math.max(end, points[points.length - 1].time / UNITS_PER_SECOND);
    const X = (time) => left + time / UNITS_PER_SECOND / end * gw;
    const Y = (T) => top + gh - T / max * gh;

    // Bands: when the heater was on, and when the state said "Melting".
    for (const [key, color] of [['heating', '--pb-heat'], ['melting', '--pb-melt']]) {
      ctx.fillStyle = css(color);
      let from = null;
      for (let i = 0; i < points.length; i++) {
        if (points[i][key] && from === null) from = X(points[i].time);
        if (from !== null && (!points[i][key] || i === points.length - 1)) {
          ctx.fillRect(from, top, X(points[i].time) - from, gh);
          from = null;
        }
      }
    }

    ctx.strokeStyle = css('--border');
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, gw, gh);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = css('--muted');
    ctx.textAlign = 'center';
    const step = tickStep(end);
    for (let s = 0; s <= end; s += step) ctx.fillText(Site.num(s), X(s * UNITS_PER_SECOND), h - 20);
    ctx.fillText(t('time in seconds (at 1×) →'), w / 2, h - 5);
    // Reading up the side: from colder to hotter.
    ctx.save();
    ctx.translate(15, top + gh / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(t('colder') + '  →  ' + t('hotter'), 0, 0);
    ctx.restore();

    ctx.globalAlpha = 0.35;
    ctx.fillStyle = css('--text');
    for (const p of points) ctx.fillRect(X(p.time) - 1, Y(p.T) - 1, 2, 2);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = css('--accent');
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let pen = false;
    for (const p of points) {
      if (!p.full) continue;
      if (pen) ctx.lineTo(X(p.at), Y(p.av));
      else ctx.moveTo(X(p.at), Y(p.av));
      pen = true;
    }
    ctx.stroke();
  }

  // Only one experiment runs at a time: the one touched last.
  let active = null;
  function activate(exp) {
    if (active === exp) return;
    const before = active;
    active = exp;
    exp.owed = 0;
    if (before) before.status();
    exp.status();
  }

  // ---------- The piston box ----------

  const piston = (() => {
    const box = $('box'), bctx = box.getContext('2d');
    const graph = $('graph'), gctx = graph.getContext('2d');

    let world, hist, steps, mode, ready = false, pending = 0, drag = null;
    let temp, press, orderS, state;
    let followed, trail;
    let guess = null, started = false, nudged = false;
    let queue = [], lastMessage = 0, said, story;

    const self = {
      owed: 0,
      status() {
        $('waiting').hidden = active === self;
        $('waiting').textContent = t('Waiting. Touch this box to run it again.');
      },
      toggleHeat: () => heat(),
      tick,
      draw,
    };

    // ----- Messages -----

    function show(lines) {
      lastMessage = performance.now();
      $('msg').replaceChildren(...lines.map((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        return p;
      }));
    }
    function tellNow(...lines) {                  // answer to a button: at once
      queue = [];
      show(lines);
    }
    function tell(...lines) {                     // noticed in the box: wait for the reader
      queue.push(lines);
      if (queue.length > 3) queue.shift();
    }
    function flush(now) {
      const gap = +$('speed').value > 20 ? MESSAGE_GAP / 2 : MESSAGE_GAP;
      if (queue.length && now - lastMessage >= gap) show(queue.shift());
    }

    // ----- A new box -----

    function reset() {
      ready = false;
      clearTimeout(pending);
      world = Particles.create(newSeed(), { piston: true, tMax: T_MAX });
      hist = record();
      steps = 0;
      mode = 0;
      started = false;
      nudged = false;
      said = {};
      story = { curve: [], onset: null };
      trail = [];
      queue = [];
      $('guess').classList.remove('nudge');
      $('guess-hint').textContent = '';
      $('state').textContent = '';
      box.style.aspectRatio = `${world.piston.maxW + MARGIN} / ${world.H + 1}`;
      show([t('Thinking…')]);
      buttons();
      // Let "Thinking…" appear, then let the piston come to rest.
      pending = setTimeout(() => {
        Particles.settle(world);
        ready = true;
        temp = Particles.temperature(world);
        press = Particles.pistonPressure(world);
        orderS = Particles.order(world);
        state = 'solid';
        // Follow a particle from the middle of the crystal.
        let best = Infinity;
        for (let i = 0; i < world.n; i++) {
          const d = (world.x[i] - world.W / 2) ** 2 + (world.y[i] - world.H / 2) ** 2;
          if (d < best) { best = d; followed = i; }
        }
        const p = world.piston;
        $('position').min = p.minW;
        $('position').max = p.maxW;
        $('position').value = world.W;
        $('state').textContent = t(NAMES[state]);
        show([t('Make your guess, then press Heat.')]);
        buttons();
        meters();
        draw();
      }, 60);
    }

    // ----- Buttons -----

    function buttons() {
      $('heat').textContent = t(mode === 1 ? 'Stop heating' : 'Heat');
      $('cool').textContent = t(mode === -1 ? 'Stop cooling' : 'Cool');
      $('heat').setAttribute('aria-pressed', String(mode === 1));
      $('cool').setAttribute('aria-pressed', String(mode === -1));
      $('heat').disabled = $('cool').disabled = $('position').disabled = !ready;
      $('press').disabled = !ready || world.piston.mode !== 'hold';
      for (const b of document.querySelectorAll('[data-guess]')) {
        b.setAttribute('aria-pressed', String(b.dataset.guess === guess));
        b.setAttribute('aria-disabled', String(started));
      }
    }

    function setMode(m) {
      mode = m;
      world.power = m * HEATING;
      // Cooling spoils the measurement of the stall, so start it again.
      if (m === -1) story = { curve: [], onset: null };
      buttons();
    }

    function heat() {
      if (!ready) return;
      if (mode === 1) { setMode(0); return; }
      if (!started) {
        if (!guess && !nudged) {
          nudged = true;
          $('guess').classList.add('nudge');
          $('guess-hint').textContent = t('Guess first! Or press Heat again.');
          return;
        }
        started = true;
        $('guess').classList.remove('nudge');
        $('guess-hint').textContent = '';
        tellNow(t('The heater is on. Watch the particles and the thermometer.'));
      }
      setMode(1);
      showBox();
    }

    // Bring the box back if it has scrolled away (phone).
    function showBox() {
      const r = box.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        $('box-stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
      }
    }

    // Take hold of the piston and move it to this box length.
    function hold(length) {
      if (!ready) return;
      const p = world.piston;
      p.mode = 'hold';
      p.target = Math.max(p.minW, Math.min(p.maxW, length));
      story = { curve: [], onset: null };
      buttons();
      slider();
    }

    function slider() {
      const p = world.piston;
      const length = p.mode === 'hold' && !p.stuck ? p.target : world.W;
      if (!drag && document.activeElement !== $('position')) $('position').value = length;
      $('position').setAttribute('aria-valuetext',
        t('Box length: {n} of the longest', { n: Site.pct(length / p.maxW * 100) }));
    }

    // ----- Looking at what is measured -----

    function measure() {
      const T = Particles.temperature(world);
      temp += (T - temp) * 0.1 / 6;                                  // about 1 second
      press += (Particles.pistonPressure(world) - press) * 0.1 / 12; // about 2 seconds
      // At the limit no more heat goes in, so the graph must not show the heater as on.
      hist.add(world.t, T, mode === 1 && !said.capped && !world.capped, state === 'melting');
      trail.push([world.x[followed], world.y[followed]]);
      if (trail.length > TRAIL) trail.shift();
    }

    function judge() {
      orderS += (Particles.order(world) - orderS) * 0.5 / 12;        // about 2 seconds
      const p = world.piston, q = world.heat / world.n;
      const before = state;
      state = Particles.classify(state, {
        order: orderS, density: world.n / (world.W * world.H), T: temp,
        pressing: p.mode !== 'hold', cooling: mode === -1,
      });
      if (state !== before) $('state').textContent = t(NAMES[state]);
      const pressing = p.mode === 'press';
      if (mode === 1 && pressing && !world.capped) story.curve.push([q, Particles.temperature(world)]);

      if (state === 'melting' && before === 'solid' && mode === 1) {
        if (!said.rows) {
          said.rows = true;
          tell(t('The neat rows are breaking up. It is melting!'));
        }
        // The label comes a little late (smoothing), so melting began a bit earlier.
        const from = q - LAG;
        const earlier = story.curve.filter(([x]) => x < from - 0.1);
        if (pressing && earlier.length > 40) story.onset = { q: from, slope: Particles.slope(earlier) };
      }
      stall(q);

      if (state !== 'solid') said.melted = said.melted || state === 'liquid' || state === 'gas';
      if (state === 'liquid' && pressing && !said.liquid) {
        said.liquid = true;
        tell(t('Now it is a liquid. Pull the piston out and keep heating!'));
      }
      if (state === 'gas') {
        if (!said.gas) {
          said.gas = true;
          tell(t('Now it is a gas. The very same particles! Push the piston back in.'));
        }
        // Remember the lowest gas pressure and the box it was measured in.
        if (!story.gas || press < story.gas.p) story.gas = { p: press, W: world.W };
      }
      if (story.gas && !said.squeeze && world.W < 0.75 * story.gas.W && press >= 3 * story.gas.p) {
        said.squeeze = true;
        tell(t('Squeezing makes the pressure go up. The particles hit the piston more often.'));
      }
      // Both readings flicker right at the limit: say it once, until things really change.
      if (p.stuck && !said.stuck) {
        said.stuck = true;
        tell(t('Too hard to push!'));
      }
      if (p.mode !== 'hold' || p.target > world.W + 0.5) said.stuck = false;
      if (world.capped && !said.capped) {
        said.capped = true;
        tell(t('That is as hot as this box goes.'));
      }
      if (mode !== 1 || temp < 0.8 * T_MAX) said.capped = false;
      if (state === 'solid' && said.melted && mode === -1) {
        said.melted = false;
        tell(t('It is a solid again. Did the neat rows come back everywhere?'));
      }
    }

    // Did the temperature really stall? Compare its slope (against heat added) while
    // melting with the slope in the solid. Only claim it if it is under a third.
    function stall(q) {
      const on = story.onset;
      if (!on || said.verdict) return;
      // Once melted, leave out the last bit, which is already the liquid warming up.
      const to = state === 'liquid' ? q - LAG : q;
      const since = story.curve.filter(([x]) => x >= on.q && x <= to);
      const flat = () => since.length > 10 && Particles.slope(since) < on.slope / 3;
      if (!said.stall && mode === 1 && state === 'melting' && q - on.q > 0.4 && flat()) {
        said.stall = true;
        tell(t('The heater is still on, but the temperature has almost stopped climbing!'));
      }
      if (state !== 'liquid') return;
      said.verdict = true;
      if (!said.stall && !flat()) {
        tell(t('This time the temperature slowed down but did not really stall. With so few particles, that happens. Press Reset and try again.'));
        return;
      }
      if (!said.stall) tell(t('While it melted, the temperature almost stopped climbing, with the heater still on!'));
      if (guess) tell(t(guess === 'stall' ? 'You guessed it!' : 'A surprise! Testing is how we find out.'),
        t('Climb, stall, then climb: the temperature waits while the solid melts.'));
    }

    // ----- Time -----

    function tick(elapsed, now) {
      if (!ready) return false;
      const spf = +$('speed').value;
      // Time is counted as if the screen ran at 60 frames per second, so a 120 Hz screen
      // doesn't make the physics faster. After a stall, catch up at most 3 frames.
      self.owed = Math.min(self.owed + elapsed * 60 / 1000 * spf, 3 * spf);
      const was = world.piston.mode;
      for (; self.owed >= 1; self.owed--) {
        Particles.step(world);
        steps++;
        if (steps % MEASURE === 0) measure();
        if (steps % JUDGE === 0) judge();
      }
      if (world.piston.mode !== was) buttons();
      flush(now);
      drawBox();
      return true;
    }

    // ----- Drawing -----

    function meters() {
      if (!ready) return;
      const hot = Math.max(0, Math.min(1, temp / 2)), high = Math.max(0, Math.min(1, press / 8));
      const top = 90 - 80 * hot;
      $('mercury').setAttribute('y', top);
      $('mercury').setAttribute('height', 100 - top);
      $('thermo').setAttribute('aria-valuenow', Math.round(hot * 100));
      $('needle').setAttribute('transform', `rotate(${-135 + 270 * high} 60 60)`);
      $('gauge').setAttribute('aria-valuenow', Math.round(high * 100));
      slider();
    }

    function drawBox() {
      if (!ready) return;
      const { w, h } = fit(box, bctx);
      const k = w / (world.piston.maxW + MARGIN);
      const follow = $('follow').checked;
      dots(bctx, world, k, h, css('--link'), follow ? followed : -1);
      if (follow) {
        bctx.strokeStyle = bctx.fillStyle = css('--accent');
        bctx.lineWidth = 2;
        bctx.beginPath();
        trail.forEach(([x, y], i) => (i ? bctx.lineTo(x * k, h - y * k) : bctx.moveTo(x * k, h - y * k)));
        bctx.lineTo(world.x[followed] * k, h - world.y[followed] * k);
        bctx.stroke();
        bctx.beginPath();
        bctx.arc(world.x[followed] * k, h - world.y[followed] * k, Math.max(3.5, 0.65 * k), 0, 2 * Math.PI);
        bctx.fill();
      }
      // Cylinder: floor, left end and roof, up to the stop.
      const top = h - world.H * k, end = world.piston.maxW * k;
      bctx.strokeStyle = css('--muted');
      bctx.lineWidth = 2;
      bctx.beginPath();
      bctx.moveTo(end, top + 1); bctx.lineTo(1, top + 1); bctx.lineTo(1, h - 1); bctx.lineTo(end, h - 1);
      bctx.stroke();
      // Plate, rod and grip.
      const face = world.W * k, mid = (top + h) / 2;
      const plate = Math.max(5, 0.7 * k), grip = face + ROD * k;
      bctx.fillStyle = css('--text');
      bctx.fillRect(face, top, plate, h - top);
      bctx.fillRect(face + plate, mid - 2, grip - face - plate, 4);
      bctx.fillStyle = css('--accent');
      bctx.fillRect(grip - 3, mid - h * 0.25, Math.max(8, k), h * 0.5);
      if (world.piston.mode !== 'hold') {
        const from = face + plate + Math.min(MARGIN - 1, 1.5 * world.piston.P) * k;
        bctx.strokeStyle = bctx.fillStyle = css('--accent');
        bctx.lineWidth = 3;
        for (const y of [top + (h - top) * 0.13, h - (h - top) * 0.13]) {
          bctx.beginPath(); bctx.moveTo(from, y); bctx.lineTo(face + plate + 5, y); bctx.stroke();
          bctx.beginPath(); bctx.moveTo(face + plate, y); bctx.lineTo(face + plate + 7, y - 5);
          bctx.lineTo(face + plate + 7, y + 5); bctx.fill();
        }
      }
    }

    function slow() {                             // about 4 times a second
      meters();
      drawGraph(graph, gctx, hist.points);
    }
    self.slow = () => { if (ready) slow(); };

    function draw() {
      if (!ready) return;
      drawBox();
      slow();
    }

    // ----- Input -----

    for (const b of document.querySelectorAll('[data-guess]')) {
      b.addEventListener('click', () => {
        if (started) return;
        guess = b.dataset.guess;
        $('guess').classList.remove('nudge');
        $('guess-hint').textContent = '';
        buttons();
      });
    }
    $('heat').addEventListener('click', heat);
    $('cool').addEventListener('click', () => { if (ready) setMode(mode === -1 ? 0 : -1); });
    $('press').addEventListener('click', () => {
      if (!ready) return;
      world.piston.mode = 'return';
      story = { curve: [], onset: null };
      buttons();
      draw();
    });
    $('reset').addEventListener('click', reset);
    $('position').addEventListener('input', () => hold(+$('position').value));
    $('follow').addEventListener('change', () => { trail = []; drawBox(); });
    // Space should tick the box here, not switch the heater (see Site.onSpace).
    $('follow').addEventListener('keydown', (e) => { if (e.code === 'Space') e.stopPropagation(); });

    // Dragging the piston: from the plate to the grip, at least 44 px wide.
    const at = (e) => e.clientX - box.getBoundingClientRect().left;
    const scale = () => box.clientWidth / (world.piston.maxW + MARGIN);
    const overPiston = (e) => {
      const k = scale(), mid = (world.W + ROD / 2) * k;
      return Math.abs(at(e) - mid) <= Math.max(22, ROD / 2 * k + 12);
    };
    box.addEventListener('pointerdown', (e) => {
      if (!ready || !e.isPrimary || !overPiston(e)) return;
      activate(self);
      drag = { x: at(e), W: world.W };
      hold(world.W);
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!ready) return;
      if (drag) hold(drag.W + (at(e) - drag.x) / scale());
      box.style.cursor = drag ? 'grabbing' : overPiston(e) ? 'grab' : '';
    });
    const release = () => { drag = null; };       // it stays where it was left
    box.addEventListener('pointerup', release);
    box.addEventListener('pointercancel', release);

    $('piston-exp').addEventListener('click', () => activate(self));
    $('piston-exp').addEventListener('focusin', () => activate(self));

    reset();
    new ResizeObserver(draw).observe(box);
    new ResizeObserver(draw).observe(graph);
    return self;
  })();

  // ---------- The free crystal ----------

  const free = (() => {
    const box = $('free-box'), bctx = box.getContext('2d');
    const graph = $('free-graph'), gctx = graph.getContext('2d');
    let world, hist, steps, mode, full = false;     // full: the heating limit is reached

    const self = {
      owed: 0,
      status() {
        $('free-waiting').textContent = active === self ? '' : t('Waiting. Touch here to start this one.');
      },
      toggleHeat: () => setMode(mode === 1 ? 0 : 1),
      tick(elapsed) {
        const spf = +$('speed').value;
        self.owed = Math.min(self.owed + elapsed * 60 / 1000 * spf, 3 * spf);
        for (; self.owed >= 1; self.owed--) {
          Particles.step(world);
          if (++steps % MEASURE) continue;
          full = mode === 1 && (full || world.capped);
          hist.add(world.t, Particles.temperature(world), mode === 1 && !full, false);
        }
        drawBox();
        return true;
      },
      slow() { drawGraph(graph, gctx, hist.points); },
      draw() { drawBox(); self.slow(); },
    };

    function drawBox() {
      const { w, h } = fit(box, bctx);
      const k = Math.min(w / world.W, h / world.H);
      dots(bctx, world, k, h, css('--link'));
      bctx.strokeStyle = css('--muted');
      bctx.lineWidth = 2;
      bctx.strokeRect(1, 1, world.W * k - 2, world.H * k - 2);
    }

    function setMode(m) {
      mode = m;
      world.power = m * HEATING;
      $('free-heat').textContent = t(m === 1 ? 'Stop heating' : 'Heat');
      $('free-cool').textContent = t(m === -1 ? 'Stop cooling' : 'Cool');
      $('free-heat').setAttribute('aria-pressed', String(m === 1));
      $('free-cool').setAttribute('aria-pressed', String(m === -1));
    }

    function reset() {
      world = Particles.create(newSeed(), { tMax: T_MAX });
      hist = record();
      steps = 0;
      self.owed = 0;
      setMode(0);
      self.draw();
    }

    $('free-heat').addEventListener('click', () => self.toggleHeat());
    $('free-cool').addEventListener('click', () => setMode(mode === -1 ? 0 : -1));
    $('free-reset').addEventListener('click', reset);
    $('free-exp').addEventListener('click', () => activate(self));
    $('free-exp').addEventListener('focusin', () => activate(self));

    reset();
    new ResizeObserver(self.draw).observe(box);
    new ResizeObserver(self.draw).observe(graph);
    return self;
  })();

  activate(piston);
  free.status();
  Site.onSpace(() => active.toggleHeat());
  // The waiting experiment isn't redrawn each frame: redraw both if light/dark changes.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    styles = null;
    piston.draw();
    free.draw();
  });

  // Animation frames stop while the tab is hidden; forget the gap when it comes back.
  let last = null, slowAt = 0;
  document.addEventListener('visibilitychange', () => { last = null; });
  function frame(now) {
    styles = null;
    const elapsed = last === null ? 0 : now - last;
    last = now;
    if (active.tick(elapsed, now) && now - slowAt >= 250) {
      slowAt = now;
      active.slow();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
