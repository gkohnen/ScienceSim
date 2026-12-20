// The Moon: phases, and why we always see the same face.
(() => {
  'use strict';

  const { DEG, clamp, cross, scale, surfacePoint, rotZ, makeCamera, projector } = Sphere;

  const J2000 = Date.UTC(2000, 0, 1, 12);
  const SYNODIC = 29.530589;          // days from one new Moon to the next
  const EARTH_RADIUS = 6371;          // km
  const MOON_RADIUS = 1737;           // km
  const MEAN_DISTANCE = 384400;       // km
  const FLAG = '#ff3b5c';
  const SUN = [1, 0, 0];              // we draw everything with the Sun far away to the right

  const PHASES = [
    { elong: 0,   name: 'New Moon' },
    { elong: 45,  name: 'Waxing crescent' },
    { elong: 90,  name: 'First quarter' },
    { elong: 135, name: 'Waxing gibbous' },
    { elong: 180, name: 'Full Moon' },
    { elong: 225, name: 'Waning gibbous' },
    { elong: 270, name: 'Last quarter' },
    { elong: 315, name: 'Waning crescent' },
  ];

  const $ = (id) => document.getElementById(id);
  const mod360 = (x) => ((x % 360) + 360) % 360;
  const wrap180 = (x) => mod360(x + 180) - 180;

  const now = new Date();
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function startTime() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(Site.session.get('date') || '');
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], 21).getTime();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21).getTime();
  }
  const place = Site.prefs.get('place');
  const state = {
    t: startTime(),
    spin: 1,                 // turns of the Moon per trip around Earth
    anchor: null,            // { phi, lon }: keeps the Moon's orientation continuous when the spin changes
    trueScale: false,
    south: !!(place && typeof place.lat === 'number' && place.lat < 0),
    playing: false,
    speed: 1,                // days per second
    dirty: true,
  };

  // ---------- Astronomy ----------

  // Positions of the Sun and Moon along the ecliptic (degrees), from a short version of the
  // standard series. Longitudes are not wrapped, so they keep growing smoothly.
  function skyAt(t) {
    const d = (t - J2000) / 864e5;
    const M = (357.529 + 0.98560028 * d) * DEG;   // Sun's mean anomaly
    const Mm = (134.963 + 13.064993 * d) * DEG;   // Moon's mean anomaly
    const D = (297.850 + 12.190749 * d) * DEG;    // mean elongation
    const F = (93.272 + 13.229350 * d) * DEG;     // argument of latitude
    const sunLon = 280.459 + 0.98564736 * d + 1.915 * Math.sin(M) + 0.020 * Math.sin(2 * M);
    const moonLon = 218.316 + 13.176396 * d
      + 6.289 * Math.sin(Mm) + 1.274 * Math.sin(2 * D - Mm) + 0.658 * Math.sin(2 * D)
      + 0.214 * Math.sin(2 * Mm) - 0.186 * Math.sin(M) - 0.114 * Math.sin(2 * F);
    const dist = 385001 - 20905 * Math.cos(Mm) - 3699 * Math.cos(2 * D - Mm) - 2956 * Math.cos(2 * D);
    return { sunLon, moonLon, elong: mod360(moonLon - sunLon), dist };
  }

  // Which way the Moon's near side points, relative to the stars. With spin = 1 it always
  // points back at Earth (moonLon + 180°).
  function moonFacing(moonLon) {
    if (!state.anchor) state.anchor = { phi: moonLon + 180, lon: moonLon };
    return state.anchor.phi + state.spin * (moonLon - state.anchor.lon);
  }

  function setSpin(spin) {
    const lon = skyAt(state.t).moonLon;
    // Back to the real Moon: its near side faces Earth again. Otherwise carry on from where it points now.
    state.anchor = { phi: spin === 1 ? lon + 180 : moonFacing(lon), lon };
    state.spin = spin;
    state.dirty = true;
  }

  // The next moment after t when the Sun–Moon angle reaches `target` degrees.
  function nextElongation(t, target) {
    const f = (x) => wrap180(skyAt(x).elong - target);
    let a = t + 36e5, fa = f(a);
    for (let b = a + 6 * 36e5; b < t + 40 * 864e5; b += 6 * 36e5) {
      const fb = f(b);
      if (fa < 0 && fb >= 0) {
        for (let i = 0; i < 24; i++) {
          const m = (a + b) / 2;
          if (f(m) < 0) a = m; else b = m;
        }
        return b;
      }
      a = b;
      fa = fb;
    }
    return null;
  }

  function phaseName(elong) {
    let n;
    if (elong < 10 || elong >= 350) n = 'New Moon';
    else if (elong < 80) n = 'Waxing crescent';
    else if (elong < 100) n = 'First quarter';
    else if (elong < 170) n = 'Waxing gibbous';
    else if (elong < 190) n = 'Full Moon';
    else if (elong < 260) n = 'Waning gibbous';
    else if (elong < 280) n = 'Last quarter';
    else n = 'Waning crescent';
    return Site.t(n);
  }

  // ---------- Dates ----------

  const dateLabel = (t) => Site.date(new Date(t), { year: false });
  const timeLabel = (t) => Site.time(new Date(t));
  const yearOf = (t) => new Date(t).getFullYear();
  const daysInYear = (y) => Math.round((new Date(y + 1, 0, 1) - new Date(y, 0, 1)) / 864e5);
  const dayOfYear = (t) => Math.floor((t - new Date(yearOf(t), 0, 1)) / 864e5) + 1;

  // ---------- Surfaces ----------

  const moonSurface = Sphere.textureShader('../../assets/img/moon.jpg', 0.06); // faint earthshine
  const earthSurface = Sphere.earthShader(0);

  // ---------- Canvases ----------

  const topCanvas = $('top'), skyCanvas = $('sky');
  let dpr = window.devicePixelRatio || 1;
  function fitCanvas(c) {
    dpr = window.devicePixelRatio || 1;
    c.width = Math.round(c.clientWidth * dpr);
    c.height = Math.round(c.clientHeight * dpr);
  }
  const resizer = new ResizeObserver((entries) => {
    for (const e of entries) fitCanvas(e.target);
    render(); // resizing wipes a canvas: repaint straight away
  });
  [topCanvas, skyCanvas].forEach((c) => { fitCanvas(c); resizer.observe(c); });

  function label(ctx, text, x, y, align, color) {
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || 'rgba(200,215,240,0.85)';
    ctx.fillText(text, x, y);
  }

  function sunArrows(ctx, W, H, xEnd, rows) {
    ctx.strokeStyle = 'rgba(255,212,59,0.75)';
    ctx.fillStyle = 'rgba(255,212,59,0.75)';
    ctx.lineWidth = 2;
    for (const y of rows) {
      ctx.beginPath();
      ctx.moveTo(W - 8, y);
      ctx.lineTo(xEnd + 6, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(xEnd, y);
      ctx.lineTo(xEnd + 8, y - 4);
      ctx.lineTo(xEnd + 8, y + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  // A tiny body too small to texture: a disc, lit on the Sun's side.
  function tinyBody(ctx, x, y, r, day, night) {
    ctx.fillStyle = night;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = day;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
  }

  // ---------- Top view ----------

  const TOP_CAM = makeCamera([1, 0, 0], [0, 0, 1], 90); // looking straight down on the North Pole

  function drawTop(sky) {
    const ctx = topCanvas.getContext('2d');
    const W = topCanvas.clientWidth, H = topCanvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Sphere.drawSpace(ctx, W, H);

    const cx = W / 2 - W * 0.04, cy = H / 2;
    const A = Math.min(W, H) * 0.34;                       // Earth–Moon distance in pixels
    const rE = state.trueScale ? A * EARTH_RADIUS / MEAN_DISTANCE : Math.min(W, H) * 0.11;
    const rM = state.trueScale ? A * MOON_RADIUS / MEAN_DISTANCE : rE * 0.45;

    sunArrows(ctx, W, H, W - 46, [cy - A * 0.9, cy - A * 0.3, cy + A * 0.3, cy + A * 0.9]);
    label(ctx, Site.t('Sunlight'), W - 8, cy - A * 0.9 - 14, 'right', 'rgba(255,212,59,0.9)');

    // Orbit, with where each main phase happens
    ctx.strokeStyle = 'rgba(160,180,220,0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, A, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const outer = A + Math.max(rM, 6) + 16;
    label(ctx, Site.t('new'), cx + outer, cy);
    label(ctx, Site.t('full'), cx - outer, cy);
    label(ctx, Site.t('first quarter'), cx, cy - outer);
    label(ctx, Site.t('last quarter'), cx, cy + outer);

    // Earth, spinning once a day
    const utcHours = (state.t / 36e5) % 24;
    const subsolarLon = 15 * (12 - utcHours);
    const earthB2X = rotZ(-subsolarLon * DEG);
    if (rE >= 4) Sphere.render(ctx, cx, cy, rE, TOP_CAM, earthB2X, SUN, dpr, earthSurface);
    else tinyBody(ctx, cx, cy, Math.max(2, rE), '#4a90e2', '#12305a');

    // Moon
    const e = sky.elong * DEG;
    const mx = cx + A * Math.cos(e), my = cy - A * Math.sin(e);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.setLineDash([]);

    const facing = (moonFacing(sky.moonLon) - sky.sunLon) * DEG;   // near side, in our picture
    const moonB2X = rotZ(facing);
    if (rM >= 4) Sphere.render(ctx, mx, my, rM, TOP_CAM, moonB2X, SUN, dpr, moonSurface.shade);
    else tinyBody(ctx, mx, my, Math.max(1.5, rM), '#d8d8d8', '#3a3a3a');

    // Our flag, planted in the middle of the near side
    const fx = Math.cos(facing), fy = -Math.sin(facing);
    const r0 = Math.max(rM, 2), r1 = r0 + 14;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx + fx * r0, my + fy * r0);
    ctx.lineTo(mx + fx * r1, my + fy * r1);
    ctx.stroke();
    const px = mx + fx * r1, py = my + fy * r1;
    ctx.fillStyle = FLAG;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - fy * 9 - fx * 3, py + fx * 9 - fy * 3);
    ctx.lineTo(px - fx * 7, py - fy * 7);
    ctx.closePath();
    ctx.fill();

    label(ctx, Site.t('Earth'), cx, cy + Math.max(rE, 3) + 12);
    if (state.trueScale) label(ctx, Site.t('True sizes and distances: about 30 Earths fit between Earth and the Moon'), W / 2, 14);
  }

  // ---------- View from Earth ----------

  function skyCamera(elong) {
    const m = [Math.cos(elong * DEG), Math.sin(elong * DEG), 0]; // from Earth towards the Moon
    return makeCamera(cross([0, 0, 1], scale(m, -1)), [0, 0, 1], 0);
  }

  function drawSky(sky) {
    const ctx = skyCanvas.getContext('2d');
    const W = skyCanvas.clientWidth, H = skyCanvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Sphere.drawSpace(ctx, W, H);

    const cx = W / 2, cy = H / 2;
    const r = Math.min(W, H) * 0.36 * (MEAN_DISTANCE / sky.dist); // a little bigger when closer
    const cam = skyCamera(sky.elong);
    const moonB2X = rotZ((moonFacing(sky.moonLon) - sky.sunLon) * DEG);

    ctx.save();
    if (state.south) {
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI);
      ctx.translate(-cx, -cy);
    }
    Sphere.render(ctx, cx, cy, r, cam, moonB2X, SUN, dpr, moonSurface.shade);
    const flag = projector(cx, cy, r, cam, moonB2X)(surfacePoint(0, 0));
    if (flag.z > 0) {
      ctx.beginPath();
      ctx.arc(flag.x, flag.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = FLAG;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
    ctx.restore();

    label(ctx, phaseName(sky.elong), 10, 16, 'left', '#dfe5f2');
    if (flag.z <= 0) label(ctx, Site.t('Our flag is on the far side!'), 10, H - 14, 'left', FLAG);
  }

  // ---------- Phase strip ----------

  const strip = $('phases');
  const phaseButtons = PHASES.map((p) => {
    const btn = document.createElement('button');
    btn.className = 'phase';
    btn.type = 'button';
    const c = document.createElement('canvas');
    const name = document.createElement('span');
    name.textContent = Site.t(p.name);
    btn.setAttribute('aria-label', Site.t('Jump to the next {phase}', { phase: Site.t(p.name) }));
    btn.append(c, name);
    btn.addEventListener('click', () => {
      const t = nextElongation(state.t, p.elong);
      if (t) {
        state.t = t;
        state.playing = false;
        state.dirty = true;
      }
    });
    strip.appendChild(btn);
    return { btn, canvas: c, elong: p.elong };
  });

  function drawPhaseStrip() {
    for (const p of phaseButtons) {
      fitCanvas(p.canvas);
      const W = p.canvas.clientWidth;
      if (!W) continue;
      const ctx = p.canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, W);
      ctx.save();
      if (state.south) {
        ctx.translate(W, W);
        ctx.rotate(Math.PI);
      }
      Sphere.render(ctx, W / 2, W / 2, W / 2 - 1, skyCamera(p.elong), rotZ((p.elong + 180) * DEG), SUN, dpr, moonSurface.shade);
      ctx.restore();
    }
  }

  // ---------- Readouts ----------

  const el = { when: $('r-when'), phase: $('r-phase'), lit: $('r-lit'), age: $('r-age'), full: $('r-full'), dist: $('r-dist') };
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  let fullCache = { from: 0, to: 0, value: null };

  function updateReadouts(sky) {
    setText(el.when, `${dateLabel(state.t)} · ${timeLabel(state.t)}`);
    setText(el.phase, phaseName(sky.elong));
    setText(el.lit, Site.pct(((1 - Math.cos(sky.elong * DEG)) / 2) * 100));
    setText(el.age, Site.t('{n} days', { n: Site.num(sky.elong / 360 * SYNODIC, 1) }));
    // Searching is cheap, but no need to redo it every frame while playing.
    if (!(state.t >= fullCache.from && state.t < fullCache.to)) {
      const full = nextElongation(state.t, 180);
      fullCache = { from: state.t, to: full || state.t, value: full };
    }
    setText(el.full, fullCache.value ? dateLabel(fullCache.value) : '–');
    setText(el.dist, Site.t('{n} km', { n: Site.num(Math.round(sky.dist)) }));

    const y = yearOf(state.t);
    const start = skyAt(new Date(y, 0, 1).getTime()).moonLon;
    const trips = (sky.moonLon - start) / 360;
    const turns = state.spin * trips;
    const html = Site.t('Since {d}: <strong>{trips}</strong> trips around Earth · <strong>{turns}</strong> turns on its own axis',
      { d: Site.date(new Date(y, 0, 1), { year: false }), trips: Site.num(trips, 1), turns: Site.num(turns, 1) });
    const counters = $('counters');
    if (counters.innerHTML !== html) counters.innerHTML = html;

    const current = Math.round(sky.elong / 45) % 8;
    phaseButtons.forEach((p, i) => p.btn.classList.toggle('current', i === current));
  }

  // ---------- Controls ----------

  const daySlider = $('day'), playBtn = $('play');
  let savedYmd = ymd(state.t);
  function saveDate() {
    const v = ymd(state.t);
    if (v !== savedYmd) { savedYmd = v; Site.session.set('date', v); }
  }

  function syncControls() {
    const y = yearOf(state.t);
    daySlider.max = daysInYear(y);
    daySlider.value = dayOfYear(state.t);
    $('day-label').textContent = dateLabel(state.t);
    playBtn.textContent = state.playing ? '⏸ ' + Site.t('Pause') : Site.t('▶ Play a month');
    saveDate();
    playBtn.classList.toggle('active', state.playing);
  }

  daySlider.addEventListener('input', () => {
    state.t = new Date(yearOf(state.t), 0, +daySlider.value, 21).getTime();
    state.dirty = true;
  });
  $('prev').addEventListener('click', () => { state.t -= 864e5; state.dirty = true; });
  $('next').addEventListener('click', () => { state.t += 864e5; state.dirty = true; });
  $('tonight').addEventListener('click', () => {
    const n = new Date();
    state.t = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 21).getTime();
    state.playing = false;
    state.dirty = true;
  });
  playBtn.addEventListener('click', () => { state.playing = !state.playing; state.dirty = true; });
  $('speed').addEventListener('change', (e) => { state.speed = +e.target.value; });

  for (const radio of document.querySelectorAll('input[name="spin"]')) {
    radio.addEventListener('change', () => setSpin(+radio.value));
  }
  $('true-scale').addEventListener('change', (e) => {
    state.trueScale = e.target.checked;
    $('top-caption').textContent = state.trueScale
      ? Site.t('Seen from far above the North Pole, with true sizes and distances')
      : Site.t('Seen from far above the North Pole (sizes and distances not to scale)');
    state.dirty = true;
  });
  $('south').checked = state.south;
  $('true-scale').dispatchEvent(new Event('change'));
  Site.onSpace(() => { state.playing = !state.playing; state.dirty = true; render(); });
  $('south').addEventListener('change', (e) => {
    state.south = e.target.checked;
    drawPhaseStrip();
    state.dirty = true;
  });

  // ---------- Main loop ----------

  function render() {
    const sky = skyAt(state.t);
    drawTop(sky);
    drawSky(sky);
    updateReadouts(sky);
    syncControls();
  }

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (state.playing) {
      state.t += dt * state.speed * 864e5;
      state.dirty = true;
    }
    if (state.dirty) {
      state.dirty = false;
      render();
    }
    requestAnimationFrame(frame);
  }

  // Redraw as soon as a control changes, rather than waiting for the next animation frame.
  for (const type of ['input', 'change', 'click']) {
    document.addEventListener(type, () => {
      if (!state.dirty) return;
      state.dirty = false;
      render();
    });
  }

  moonSurface.ready.then(() => {
    drawPhaseStrip();
    render();
  });
  render();
  drawPhaseStrip();
  requestAnimationFrame(frame);
})();
