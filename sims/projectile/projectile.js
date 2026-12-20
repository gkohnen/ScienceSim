// Projectile motion: a ball launched from the ground, no air resistance.
(() => {
  'use strict';

  // Scene colours only; g and names come from the shared BODIES (cloud tops for the gas giants).
  const SCENES = [
    { id: 'earth', sky: ['#5aa9ea', '#cfe8fb'], ground: '#5a9e4b', ink: '#10233a' },
    { id: 'moon', sky: ['#04050a', '#1c1f2a'], ground: '#9a9a9a', ink: '#e6e8ee' },
    { id: 'mercury', sky: ['#06060a', '#22212a'], ground: '#8c7f73', ink: '#e6e8ee' },
    { id: 'venus', sky: ['#d29a3a', '#f3d98b'], ground: '#a8743a', ink: '#3a2408' },
    { id: 'mars', sky: ['#c98a5b', '#ecc59a'], ground: '#a4472a', ink: '#2e1308' },
    { id: 'jupiter', sky: ['#b98a5e', '#ead2b0'], ground: '#8a5a3a', ink: '#2e1a08' },
    { id: 'saturn', sky: ['#d8b86a', '#f4e4b8'], ground: '#a8884a', ink: '#33260a' },
    { id: 'uranus', sky: ['#6fcbd1', '#d3f2f3'], ground: '#4f9fa6', ink: '#0b2c30' },
    { id: 'neptune', sky: ['#2552c4', '#8fb0f0'], ground: '#23409a', ink: '#f0f4ff' },
    { id: 'pluto', sky: ['#04050a', '#191a22'], ground: '#c9b8a3', ink: '#e6e8ee' },
    { id: 'sun', sky: ['#ff9a1f', '#ffe08a'], ground: '#f05a12', ink: '#3a1500' },
  ];
  const CUSTOM = { id: 'custom', sky: ['#7a8394', '#d6dae2'], ground: '#5f6878', ink: '#111827' };

  const TRAIL_COLORS = ['#ff7a1a', '#ffd60a', '#00d1c4', '#c36bff', '#ff3d9a', '#3ddc68', '#2f8cff', '#ffffff'];
  const VX_COLOR = '#3ddc68';
  const VY_COLOR = '#ff453a';
  const V_COLOR = '#ffffff';
  const MAX_THROWS = 10;
  const MARGIN = { left: 58, right: 20, top: 20, bottom: 34 };
  const BALL_RADIUS = 7;

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  const state = {
    v0: 20,
    angle: 45,
    g: 9.81,
    bodyId: 'earth',
    throws: [],
    flight: null,      // { f, t } while a ball is in the air
    paused: false,
    launchCount: 0,
    playback: 1,
    show: { preview: true, dots: true, vectors: true },
    view: null,        // world extents in metres shown on screen, eased toward `zoom` each frame
    zoom: null,        // the extents we are heading for
    autoZoom: true,    // zoom out (never in) to keep a flying ball on screen
  };

  // ---------- Physics ----------

  function makeFlight(v0, angle, g) {
    const a = angle * Math.PI / 180;
    const vx = v0 * Math.cos(a);
    const vy = v0 * Math.sin(a);
    const T = 2 * vy / g;
    return { v0, angle, g, vx, vy, T, H: vy * vy / (2 * g), R: vx * T };
  }

  function positionAt(f, t) {
    return { x: f.vx * t, y: Math.max(0, f.vy * t - 0.5 * f.g * t * t) };
  }

  function velocityAt(f, t) {
    return { vx: f.vx, vy: f.vy - f.g * t };
  }

  // ---------- Helpers ----------

  // Numbers with the right decimal comma/point; "-0.0" is avoided by Site.num.
  const fmt = (x, digits) => Site.num(x, digits);
  const fmtM = (m) => fmt(m, Math.abs(m) >= 100 ? 0 : 1) + '\u00a0m';
  const fmtS = (s) => fmt(s, 2) + '\u00a0s';
  const fmtV = (v) => fmt(v, 1) + '\u00a0m/s';
  const fmtG = (g) => fmt(g, 2) + '\u00a0m/s²';

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // Round up to 1, 2 or 5 × 10ⁿ, for grid spacing and time-dot intervals.
  function niceStep(x) {
    if (!(x > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(x));
    const f = x / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  function contrastInk(hex) {
    const n = parseInt(hex.slice(1), 16);
    const lum = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    return lum > 140 ? '#111' : '#fff';
  }

  const gOf = (b) => (BODIES[b.id] ? BODIES[b.id].g : 0);
  const nameOf = (b) => (BODIES[b.id] ? Site.t(BODIES[b.id].name) : Site.t('Custom'));
  const bodyById = (id) => SCENES.find((b) => b.id === id) || CUSTOM;

  // ---------- Controls ----------

  const speedRange = $('speed'), speedNum = $('speed-num');
  const angleRange = $('angle'), angleNum = $('angle-num');
  const gRange = $('gravity'), gNum = $('gravity-num');
  const bodySelect = $('body');

  for (const b of [...SCENES, CUSTOM]) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = gOf(b) ? `${nameOf(b)} (${fmtG(gOf(b))})` : Site.t('Custom…');
    bodySelect.appendChild(opt);
  }

  // Keep a slider and its number box in sync. The number box may allow a wider
  // range than the slider (e.g. g on the Sun); the slider then just sits at its end.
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

  function setGravity(g, bodyId) {
    state.g = g;
    gNum.value = g;
    gRange.value = g;
    if (!bodyId) {
      const match = SCENES.find((b) => Math.abs(gOf(b) - g) < 0.005);
      bodyId = match ? match.id : 'custom';
    }
    state.bodyId = bodyId;
    bodySelect.value = bodyId;
  }

  bindPair(speedRange, speedNum, (v) => { state.v0 = v; });
  bindPair(angleRange, angleNum, (v) => { state.angle = v; });
  bindPair(gRange, gNum, (v) => setGravity(v));

  bodySelect.addEventListener('change', () => {
    const body = bodyById(bodySelect.value);
    if (gOf(body)) setGravity(gOf(body), body.id);
    else { state.bodyId = 'custom'; gNum.focus(); }
  });

  speedRange.value = speedNum.value = state.v0;
  angleRange.value = angleNum.value = state.angle;
  setGravity(state.g, state.bodyId);

  const launchBtn = $('launch'), pauseBtn = $('pause'), clearBtn = $('clear');

  function updateButtons() {
    pauseBtn.disabled = !state.flight;
    pauseBtn.textContent = Site.t(state.paused ? 'Resume' : 'Pause');
  }

  function launch() {
    if (state.flight) land();
    const f = makeFlight(state.v0, state.angle, state.g);
    f.bodyId = state.bodyId;
    f.number = ++state.launchCount;
    f.color = TRAIL_COLORS[(f.number - 1) % TRAIL_COLORS.length];
    state.flight = { f, t: 0 };
    state.paused = false;
    updateButtons();
  }

  function land() {
    state.throws.push(state.flight.f);
    if (state.throws.length > MAX_THROWS) state.throws.shift();
    state.flight = null;
    state.paused = false;
    renderTable();
    updateButtons();
  }

  launchBtn.addEventListener('click', launch);
  pauseBtn.addEventListener('click', () => {
    state.paused = !state.paused;
    updateButtons();
  });
  clearBtn.addEventListener('click', () => {
    state.throws = [];
    state.flight = null;
    state.paused = false;
    state.launchCount = 0;
    renderTable();
    updateButtons();
  });

  Site.onSpace(launch);

  for (const key of ['preview', 'dots', 'vectors']) {
    const box = $('show-' + key);
    state.show[key] = box.checked;
    box.addEventListener('change', () => { state.show[key] = box.checked; });
  }

  const playback = $('playback');
  state.playback = +playback.value;
  playback.addEventListener('change', () => { state.playback = +playback.value; });

  // ---------- Zoom ----------

  function zoomBy(factor) {
    if (!state.zoom) return;
    const w = Math.min(1e7, Math.max(2, state.zoom.w * factor));
    const k = w / state.zoom.w;
    state.zoom.w *= k; state.zoom.h *= k;
  }
  $('zoom-in').addEventListener('click', () => zoomBy(1 / 1.5));
  $('zoom-out').addEventListener('click', () => zoomBy(1.5));
  $('zoom-fit').addEventListener('click', () => { state.zoom = fitView(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.004));
  }, { passive: false });
  const autoBox = $('auto-zoom');
  state.autoZoom = autoBox.checked;
  autoBox.addEventListener('change', () => { state.autoZoom = autoBox.checked; });

  // ---------- Results table ----------

  const table = $('results');
  const tbody = table.querySelector('tbody');
  const emptyMsg = $('results-empty');

  function renderTable() {
    tbody.replaceChildren();
    for (const f of [...state.throws].reverse()) {
      const tr = document.createElement('tr');
      const cells = [
        String(f.number),
        nameOf(bodyById(f.bodyId)),
        fmtV(f.v0),
        fmt(f.angle, 0) + '°',
        fmtG(f.g),
        fmtS(f.T),
        fmtM(f.H),
        fmtM(f.R),
      ];
      cells.forEach((text, i) => {
        const td = document.createElement('td');
        if (i === 1) {
          const sw = document.createElement('span');
          sw.className = 'swatch';
          sw.style.background = f.color;
          td.append(sw, ' ', text);
        } else {
          td.textContent = text;
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.hidden = state.throws.length === 0;
    emptyMsg.hidden = state.throws.length > 0;
  }

  // ---------- Live readouts ----------

  const readoutEls = { t: $('r-t'), x: $('r-x'), y: $('r-y'), vx: $('r-vx'), vy: $('r-vy'), v: $('r-v') };
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function updateReadouts() {
    let f, t;
    if (state.flight) ({ f, t } = state.flight);
    else if (state.throws.length) { f = state.throws[state.throws.length - 1]; t = f.T; }

    if (!f) {
      setText(readoutEls.t, fmtS(0));
      setText(readoutEls.x, fmtM(0));
      setText(readoutEls.y, fmtM(0));
      for (const k of ['vx', 'vy', 'v']) setText(readoutEls[k], '–');
      return;
    }
    const p = positionAt(f, t);
    const v = velocityAt(f, t);
    setText(readoutEls.t, fmtS(t));
    setText(readoutEls.x, fmtM(p.x));
    setText(readoutEls.y, fmtM(p.y));
    setText(readoutEls.vx, fmtV(v.vx));
    setText(readoutEls.vy, fmtV(v.vy));
    setText(readoutEls.v, fmtV(Math.hypot(v.vx, v.vy)));
  }

  // ---------- Drawing ----------

  let dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    // Resizing wipes the canvas; repaint now rather than waiting for the next frame.
    if (state.view) draw();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // "Fit": every trail on screen (and the predicted path when it is shown).
  // Used at start-up and by the Fit button only, so that changing gravity
  // never silently rescales the picture: a shorter throw must LOOK shorter.
  function fitView() {
    let w = 10, h = 5;
    const fit = (f) => { w = Math.max(w, f.R * 1.1); h = Math.max(h, f.H * 1.2); };
    state.throws.forEach(fit);
    if (state.flight) fit(state.flight.f);
    if (state.show.preview) fit(makeFlight(state.v0, state.angle, state.g));
    return { w, h };
  }

  function tracePath(f, tEnd, toX, toY) {
    const n = 90;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = positionAt(f, (tEnd * i) / n);
      if (i === 0) ctx.moveTo(toX(p.x), toY(p.y));
      else ctx.lineTo(toX(p.x), toY(p.y));
    }
  }

  function strokePath(f, tEnd, color, toX, toY, dashed) {
    tracePath(f, tEnd, toX, toY);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dashed ? [7, 7] : []);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = dashed ? 4 : 5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 2 : 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawBall(x, y, color) {
    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.stroke();
  }

  function drawArrow(x, y, dx, dy, color, label) {
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const ux = dx / len, uy = dy / len;
    const head = Math.min(10, len * 0.5);
    const ex = x + dx, ey = y + dy;
    ctx.lineCap = 'round';
    for (const [style, width] of [['rgba(0,0,0,0.45)', 5], [color, 2.5]]) {
      ctx.strokeStyle = style;
      ctx.fillStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex - ux * head * 0.6, ey - uy * head * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - ux * head - uy * head * 0.5, ey - uy * head + ux * head * 0.5);
      ctx.lineTo(ex - ux * head + uy * head * 0.5, ey - uy * head - ux * head * 0.5);
      ctx.closePath();
      ctx.fill();
      if (width === 5) ctx.stroke();
    }
    if (label) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(label, ex + ux * 12, ey + uy * 12);
      ctx.fillStyle = color;
      ctx.fillText(label, ex + ux * 12, ey + uy * 12);
    }
  }

  function drawPill(text, x, y, W) {
    ctx.font = '600 12px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 14;
    const h = 22;
    const left = clamp(x - w / 2, 4, W - w - 4);
    ctx.fillStyle = 'rgba(15,18,28,0.82)';
    ctx.beginPath();
    ctx.roundRect(left, y - h / 2, w, h, 11);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 7, y + 0.5);
  }

  function drawCannon(ox, oy) {
    const a = (state.angle * Math.PI) / 180;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(-a);
    ctx.fillStyle = '#2b3240';
    ctx.beginPath();
    ctx.roundRect(-4, -6.5, 32, 13, 3);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3b4354';
    ctx.beginPath();
    ctx.arc(ox, oy, 12, Math.PI, 0);
    ctx.fill();
  }

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scene = bodyById(state.bodyId);
    const plotW = W - MARGIN.left - MARGIN.right;
    const plotH = H - MARGIN.top - MARGIN.bottom;
    const scale = Math.min(plotW / state.view.w, plotH / state.view.h); // pixels per metre
    const ox = MARGIN.left, oy = H - MARGIN.bottom;
    const toX = (x) => ox + x * scale;
    const toY = (y) => oy - y * scale;

    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, oy);
    sky.addColorStop(0, scene.sky[0]);
    sky.addColorStop(1, scene.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, oy);

    // Grid: one line every 1, 2 or 5 × 10ⁿ metres, roughly 70 px apart.
    const step = niceStep(70 / scale);
    const digits = step < 1 ? Math.ceil(-Math.log10(step)) : 0;
    ctx.strokeStyle = scene.ink;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; toX(x) <= W; x += step) {
      ctx.moveTo(Math.round(toX(x)) + 0.5, 0);
      ctx.lineTo(Math.round(toX(x)) + 0.5, oy);
    }
    for (let y = step; toY(y) >= 0; y += step) {
      ctx.moveTo(ox, Math.round(toY(y)) + 0.5);
      ctx.lineTo(W, Math.round(toY(y)) + 0.5);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = scene.ink;
    ctx.globalAlpha = 0.85;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = step; toY(y) >= 8; y += step) {
      ctx.fillText(fmt(y, digits) + '\u00a0m', ox - 8, toY(y));
    }
    ctx.globalAlpha = 1;

    // Ground
    ctx.fillStyle = scene.ground;
    ctx.fillRect(0, oy, W, H - oy);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, oy, W, 2);
    ctx.fillStyle = contrastInk(scene.ground);
    ctx.globalAlpha = 0.85;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0', ox, oy + 19);
    for (let x = step; toX(x) <= W - 14; x += step) {
      ctx.fillText(fmt(x, digits) + '\u00a0m', toX(x), oy + 19);
    }
    ctx.globalAlpha = 1;

    // Earlier launches
    for (const f of state.throws) strokePath(f, f.T, f.color, toX, toY, false);

    // Predicted path for the current settings
    const nextColor = TRAIL_COLORS[state.launchCount % TRAIL_COLORS.length];
    if (state.show.preview) {
      const preview = makeFlight(state.v0, state.angle, state.g);
      strokePath(preview, preview.T, state.flight ? 'rgba(255,255,255,0.7)' : nextColor, toX, toY, true);
    }

    // The ball we focus on: the one in the air, or else the last one that landed.
    const focus = state.flight
      ? { f: state.flight.f, t: state.flight.t }
      : state.throws.length ? { f: state.throws[state.throws.length - 1], t: Infinity } : null;
    if (focus) focus.t = Math.min(focus.t, focus.f.T);

    if (focus) {
      const { f, t } = focus;

      // Max height marker once the ball has passed the top
      if (t >= f.T / 2 && f.H > 0) {
        const ax = toX(f.R / 2), ay = toY(f.H);
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax, oy);
        ctx.stroke();
        ctx.setLineDash([]);
        drawPill(Site.t('max height {v}', { v: fmtM(f.H) }), ax, Math.max(14, ay - 20), W);
      }

      if (state.flight) strokePath(f, t, f.color, toX, toY, false);

      // Time dots: evenly spaced in time, so also evenly spaced sideways.
      if (state.show.dots && f.T > 0) {
        const dtDot = niceStep(f.T / 14);
        for (let k = 1; k * dtDot <= t + 1e-9; k++) {
          const p = positionAt(f, k * dtDot);
          ctx.beginPath();
          ctx.arc(toX(p.x), toY(p.y), 3.5, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(0,0,0,0.6)';
          ctx.stroke();
        }
      }

      if (!state.flight) {
        if (toX(f.R) > W - 10) drawPill(Site.t('distance {v} →', { v: fmtM(f.R) }), W - 80, oy - 26, W);
        else drawPill(Site.t('distance {v}', { v: fmtM(f.R) }), toX(f.R), oy - 26, W);
      }
    }

    drawCannon(ox, oy);

    if (state.flight) {
      const { f, t } = state.flight;
      const p = positionAt(f, t);
      const bx = toX(p.x), by = toY(p.y);
      drawBall(bx, by, f.color);
      if (bx > W || by < 0) {
        // Off screen: point at it from the edge.
        const ex = Math.min(bx, W - 70), ey = Math.max(by, 16);
        drawPill((by < 0 ? '↑ ' : '') + Site.t('ball at {v}', { v: fmtM(p.x) }) + (bx > W ? ' →' : ''), ex, ey, W);
      }

      if (state.show.vectors && f.v0 > 0) {
        const v = velocityAt(f, t);
        const k = 70 / f.v0; // pixels per m/s: the launch speed is always 70 px long
        drawArrow(bx, by, v.vx * k, 0, VX_COLOR, 'vx');
        drawArrow(bx, by, 0, -v.vy * k, VY_COLOR, 'vy');
        drawArrow(bx, by, v.vx * k, -v.vy * k, V_COLOR, 'v');
      }
    } else {
      // A ball waiting in the cannon
      drawBall(ox, oy - 4, nextColor);
    }
  }

  // ---------- Main loop ----------

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (state.flight && !state.paused) {
      state.flight.t += dt * state.playback;
      if (state.flight.t >= state.flight.f.T) land();
    }

    if (!state.zoom) state.zoom = fitView();
    // Auto zoom only ever zooms OUT, following the ball as it reaches the edge.
    if (state.autoZoom && state.flight) {
      const p = positionAt(state.flight.f, state.flight.t);
      const grow = Math.max(p.x * 1.08 / state.zoom.w, p.y * 1.15 / state.zoom.h, 1);
      if (grow > 1) { state.zoom.w *= grow; state.zoom.h *= grow; }
    }
    if (!state.view) state.view = { ...state.zoom };
    else {
      const k = 1 - Math.exp(-dt * 5);
      state.view.w += (state.zoom.w - state.view.w) * k;
      state.view.h += (state.zoom.h - state.view.h) * k;
    }

    draw();
    updateReadouts();
    requestAnimationFrame(frame);
  }

  renderTable();
  updateButtons();
  // Redraw straight away after any control change (rAF is throttled in hidden tabs).
  const refresh = () => { if (state.view) { draw(); updateReadouts(); } };
  for (const ev of ['input', 'change', 'click']) document.addEventListener(ev, () => setTimeout(refresh, 0));
  requestAnimationFrame(frame);
})();
