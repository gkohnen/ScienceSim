// Pendulum: two pendulums side by side, full (nonlinear) swing physics.
(() => {
  'use strict';

  // Surface gravity comes from the shared BODIES table (assets/js/bodies.js).
  const PLANETS = ['earth', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'sun']
    .map((id) => BODIES[id]);
  const CUSTOM = { id: 'custom', name: 'Custom' };

  const COLORS = { a: '#ff7a1a', b: '#00c2b3' };
  const FRICTION = 0.25;      // air friction c, in 1/s, when the box is ticked
  const STEP = 0.001;         // fixed physics sub-step, in seconds
  const MARGIN = { left: 46, top: 30, bottom: 16 };

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  const state = {
    g: 9.81,
    bodyId: 'earth',
    friction: false,
    playback: 1,
    running: false,
    paused: false,
    acc: 0,            // leftover time not yet used by a physics sub-step
    pend: {},
  };
  state.pend.a = makePendulum('a', 1, 1, 20);
  state.pend.b = makePendulum('b', 1, 1, 20);

  // ---------- Physics ----------

  function makePendulum(id, L, m, angle) {
    const p = { id, L, m, angle };
    resetPendulum(p);
    return p;
  }

  // Back to the starting angle, stopwatch and counters at zero.
  function resetPendulum(p) {
    p.th = p.angle * Math.PI / 180;
    p.om = 0;
    p.t = 0;
    p.dir = -1;          // direction it is about to move in (it starts on the right)
    p.extremes = 0;      // how many times it has stopped at an end
    p.swingStart = 0;    // time when the current swing began
    p.swings = 0;
    p.last = null;
    p.sum = 0;
    p.E0 = energy(p).pe; // starting energy, used to scale the bars
  }

  // θ'' = −(g/L)·sin θ − c·θ'
  function accel(p, th, om) {
    return -(state.g / p.L) * Math.sin(th) - (state.friction ? FRICTION : 0) * om;
  }

  // One RK4 step of length h.
  function rk4(p, h) {
    const th = p.th, om = p.om;
    const k1t = om,                  k1o = accel(p, th, om);
    const k2t = om + 0.5 * h * k1o,  k2o = accel(p, th + 0.5 * h * k1t, k2t);
    const k3t = om + 0.5 * h * k2o,  k3o = accel(p, th + 0.5 * h * k2t, k3t);
    const k4t = om + h * k3o,        k4o = accel(p, th + h * k3t, k4t);
    p.th = th + (h / 6) * (k1t + 2 * k2t + 2 * k3t + k4t);
    p.om = om + (h / 6) * (k1o + 2 * k2o + 2 * k3o + k4o);
  }

  function step(p, h) {
    const omPrev = p.om;
    rk4(p, h);
    const tPrev = p.t;
    p.t += h;
    // The bob stops at an end of its swing when its speed changes sign.
    if (p.om * p.dir < 0) {
      const te = tPrev + h * Math.abs(omPrev) / (Math.abs(omPrev) + Math.abs(p.om));
      p.dir = -p.dir;
      p.extremes++;
      if (p.extremes % 2 === 0) { // back at the side it started on: one full swing
        p.last = te - p.swingStart;
        p.swingStart = te;
        p.swings++;
        p.sum += p.last;
      }
    }
  }

  function energy(p) {
    const v = p.L * p.om;
    return {
      pe: p.m * state.g * p.L * (1 - Math.cos(p.th)),
      ke: 0.5 * p.m * v * v,
    };
  }

  const predictedPeriod = (p) => 2 * Math.PI * Math.sqrt(p.L / state.g);

  // ---------- Helpers ----------

  const fmt = (x, digits) => Site.num(x, digits);
  const fmtS = (s) => Site.t('{n} s', { n: fmt(s, 2) });
  const fmtJ = (j) => Site.t('{n} J', { n: fmt(j, j < 1 ? 3 : j < 100 ? 2 : 1) });

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // Round up to 1, 2 or 5 × 10ⁿ, for ruler spacing.
  function niceStep(x) {
    if (!(x > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(x));
    const f = x / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  const bodyById = (id) => PLANETS.find((b) => b.id === id) || CUSTOM;

  // ---------- Controls ----------

  const bodySelect = $('body');
  const gRange = $('gravity'), gNum = $('gravity-num');

  for (const b of [...PLANETS, CUSTOM]) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = b.g ? Site.t('{name} ({g} m/s²)', { name: Site.t(b.name), g: fmt(b.g, 2) }) : Site.t('Custom…');
    bodySelect.appendChild(opt);
  }

  // Keep a slider and its number box in sync (the box may allow a wider range).
  function bindPair(range, num, onValue) {
    range.addEventListener('input', () => {
      num.value = range.value;
      onValue(+range.value);
    });
    num.addEventListener('input', () => {
      const v = parseFloat(num.value);
      if (Number.isFinite(v) && v >= +num.min && v <= +num.max) {
        range.value = v;
        onValue(v);
      }
    });
    num.addEventListener('change', () => {
      let v = parseFloat(num.value);
      if (!Number.isFinite(v)) v = +range.value;
      v = clamp(v, +num.min, +num.max);
      num.value = v;
      range.value = v;
      onValue(v);
    });
  }

  // Any change to the set-up puts both pendulums back at the start.
  function settingsChanged() {
    stopRun();
    render();
  }

  function setGravity(g, bodyId) {
    state.g = g;
    gNum.value = g;
    gRange.value = g;
    if (!bodyId) {
      const match = PLANETS.find((b) => Math.abs(b.g - g) < 0.005);
      bodyId = match ? match.id : 'custom';
    }
    state.bodyId = bodyId;
    bodySelect.value = bodyId;
  }

  bindPair(gRange, gNum, (v) => { setGravity(v); settingsChanged(); });
  bodySelect.addEventListener('change', () => {
    const body = bodyById(bodySelect.value);
    if (body.g) { setGravity(body.g, body.id); settingsChanged(); }
    else { state.bodyId = 'custom'; gNum.focus(); }
  });
  setGravity(state.g, state.bodyId);

  for (const id of ['a', 'b']) {
    const p = state.pend[id];
    const fields = [['len', 'L'], ['mass', 'm'], ['ang', 'angle']];
    for (const [prefix, key] of fields) {
      const range = $(`${prefix}-${id}`), num = $(`${prefix}-${id}-num`);
      range.value = num.value = p[key];
      bindPair(range, num, (v) => { p[key] = v; settingsChanged(); });
    }
  }

  const frictionBox = $('friction');
  frictionBox.checked = state.friction;
  frictionBox.addEventListener('change', () => {
    state.friction = frictionBox.checked;
    settingsChanged();
  });

  const playback = $('playback');
  state.playback = +playback.value;
  playback.addEventListener('change', () => { state.playback = +playback.value; });

  const releaseBtn = $('release'), pauseBtn = $('pause'), resetBtn = $('reset');

  function updateButtons() {
    pauseBtn.disabled = !state.running;
    pauseBtn.textContent = Site.t(state.paused ? 'Resume' : 'Pause');
    releaseBtn.textContent = Site.t(state.running ? 'Restart!' : 'Release!');
  }

  function stopRun() {
    state.running = false;
    state.paused = false;
    state.acc = 0;
    for (const id of ['a', 'b']) resetPendulum(state.pend[id]);
    updateButtons();
  }

  function release() {
    stopRun();
    state.running = true;
    updateButtons();
    render();
  }

  releaseBtn.addEventListener('click', release);
  pauseBtn.addEventListener('click', () => {
    state.paused = !state.paused;
    updateButtons();
  });
  resetBtn.addEventListener('click', () => { stopRun(); render(); });

  Site.onSpace(release);

  // ---------- Live readouts ----------

  const els = {};
  for (const id of ['a', 'b']) {
    els[id] = {};
    for (const k of ['t', 'n', 'last', 'avg', 'pred', 'pe', 'ke', 'pe-bar', 'ke-bar']) {
      els[id][k] = $(`${k}-${id}`);
    }
  }
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function updateReadouts() {
    for (const id of ['a', 'b']) {
      const p = state.pend[id], e = els[id];
      setText(e.t, fmtS(p.t));
      setText(e.n, String(p.swings));
      setText(e.last, p.last === null ? '–' : fmtS(p.last));
      setText(e.avg, p.swings ? fmtS(p.sum / p.swings) : '–');
      setText(e.pred, fmtS(predictedPeriod(p)));
      const en = energy(p);
      setText(e.pe, fmtJ(en.pe));
      setText(e.ke, fmtJ(en.ke));
      const scale = p.E0 > 0 ? 100 / p.E0 : 0;
      e['pe-bar'].style.width = clamp(en.pe * scale, 0, 100).toFixed(1) + '%';
      e['ke-bar'].style.width = clamp(en.ke * scale, 0, 100).toFixed(1) + '%';
    }
  }

  // ---------- Drawing ----------

  let dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    // Resizing wipes the canvas; repaint now rather than waiting for the next frame.
    draw();
  }
  new ResizeObserver(resize).observe(canvas);

  // Bob radius in pixels: heavier looks bigger.
  const bobRadius = (m) => 7 + 11 * Math.cbrt(m / 10);

  function drawRuler(W, H, scale, y0) {
    const step = niceStep(36 / scale);
    const digits = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
    const x = MARGIN.left - 8;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    // faint guide lines
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    for (let m = step; y0 + m * scale <= H - 4; m += step) {
      const y = Math.round(y0 + m * scale) + 0.5;
      ctx.moveTo(x, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
    // ruler line, ticks and labels
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(x + 0.5, y0);
    ctx.lineTo(x + 0.5, H - 4);
    for (let m = 0; y0 + m * scale <= H - 4; m += step) {
      const y = Math.round(y0 + m * scale) + 0.5;
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x + 0.5, y);
    }
    ctx.stroke();
    for (let m = step; y0 + m * scale <= H - 10; m += step) {
      ctx.fillText(Site.t('{n} m', { n: fmt(m, digits) }), x - 8, y0 + m * scale);
    }
  }

  function drawPendulum(p, px, y0, scale) {
    const color = COLORS[p.id];
    const len = p.L * scale;
    const r = bobRadius(p.m);
    const th0 = p.angle * Math.PI / 180;

    // Faint arc of the swing, and the straight-down line
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(px, y0, len, Math.PI / 2 - th0, Math.PI / 2 + th0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, y0);
    ctx.lineTo(px, y0 + len + r + 4);
    ctx.stroke();
    ctx.setLineDash([]);

    // String
    const bx = px + len * Math.sin(p.th), by = y0 + len * Math.cos(p.th);
    ctx.strokeStyle = '#e8ebf2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, y0);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Bob
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx - r * 0.3, by - r * 0.3, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();

    // Pivot and label
    ctx.beginPath();
    ctx.arc(px, y0, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#e8ebf2';
    ctx.fill();
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(Site.t('{id} · {L} m · {m} kg', { id: p.id.toUpperCase(), L: fmt(p.L, 2), m: fmt(p.m, 1) }), px, y0 - 18);
  }

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b2236');
    bg.addColorStop(1, '#101523');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const pa = state.pend.a, pb = state.pend.b;
    const y0 = MARGIN.top;
    const colW = (W - MARGIN.left) / 2;
    const px = { a: MARGIN.left + colW / 2, b: MARGIN.left + colW * 1.5 };

    // Auto-fit: the longest string must fit downwards, the widest swing sideways.
    const rMax = Math.max(bobRadius(pa.m), bobRadius(pb.m));
    let scale = (H - y0 - MARGIN.bottom - rMax) / Math.max(pa.L, pb.L);
    for (const p of [pa, pb]) {
      const reach = p.L * Math.sin(p.angle * Math.PI / 180);
      if (reach > 0) scale = Math.min(scale, (colW / 2 - 10 - bobRadius(p.m)) / reach);
    }

    drawRuler(W, H, scale, y0);

    // Ceiling
    ctx.fillStyle = '#5c6478';
    ctx.fillRect(MARGIN.left - 8, y0 - 6, W - MARGIN.left + 8, 6);
    ctx.fillStyle = '#7b8499';
    ctx.fillRect(MARGIN.left - 8, y0 - 6, W - MARGIN.left + 8, 2);

    drawPendulum(pa, px.a, y0, scale);
    drawPendulum(pb, px.b, y0, scale);
  }

  function render() {
    draw();
    updateReadouts();
  }

  // ---------- Main loop ----------

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (state.running && !state.paused) {
      state.acc += dt * state.playback;
      while (state.acc >= STEP) {
        step(state.pend.a, STEP);
        step(state.pend.b, STEP);
        state.acc -= STEP;
      }
    }

    render();
    requestAnimationFrame(frame);
  }

  // Redraw at once after any control event (the browser may throttle animation frames).
  for (const type of ['input', 'change', 'click']) document.addEventListener(type, () => render());

  updateButtons();
  render();
  requestAnimationFrame(frame);
})();
