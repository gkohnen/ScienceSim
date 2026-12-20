// Cannons, rockets and orbits: a ball fired from a tall mountain, or a rocket launched from the ground. No air.
(() => {
  'use strict';

  // Distances in km, speeds in km/s, GM in km³/s². h = height of the cannon above the ground.
  // `patches` are [angle in degrees, distance from centre / R, size / R] of land or rock.
  const PLANETS = [
    { id: 'earth', h: 400, note: 'as high as the International Space Station flies', rocket: { burn: 330, lean0: 15, lean1: 80 },
      sea: ['#4f9be8', '#123a78'], land: '#4f9a4a', glow: '120,180,255',
      patches: [[90, 1.0, 0.38], [150, 0.8, 0.3], [200, 0.55, 0.28], [250, 0.85, 0.3], [330, 0.7, 0.36], [20, 0.9, 0.22], [60, 0.45, 0.12]] },
    { id: 'moon', h: 50, note: 'a very tall mountain on the Moon', rocket: { burn: 430, lean0: 4, lean1: 20 },
      sea: ['#c4c4c4', '#6f6f6f'], land: '#8d8d8d', glow: null,
      patches: [[90, 1.0, 0.2], [140, 0.7, 0.22], [210, 0.8, 0.16], [300, 0.6, 0.2], [20, 0.85, 0.14], [45, 0.4, 0.1]] },
    { id: 'mars', h: 200, note: 'a giant mountain, taller than any on Mars', rocket: { burn: 380, lean0: 3, lean1: 40 },
      sea: ['#d9774a', '#7a2f17'], land: '#9c4524', glow: '255,170,120',
      patches: [[90, 1.0, 0.3], [160, 0.7, 0.28], [230, 0.8, 0.22], [310, 0.6, 0.3], [20, 0.9, 0.18], [70, 0.5, 0.1]] },
  ];
  // Name, radius and gravity strength come from the shared table of bodies.
  for (const p of PLANETS) {
    const shared = BODIES[p.id];
    p.name = shared.name; p.R = shared.R; p.GM = shared.GM;
  }
  const bodyName = (b) => Site.t(b.name);

  const TRAIL_COLORS = ['#ff7a1a', '#ffd60a', '#00d1c4', '#c36bff', '#ff3d9a', '#3ddc68', '#2f8cff', '#ffffff'];
  const V_COLOR = '#ffffff';
  const G_COLOR = '#ff6b5e';
  const MAX_SHOTS = 12;
  const BURN_WARP = 25;       // playback speed while an engine is burning
  const EARTH_LON0 = -58;     // longitude of the pad / mountain (on land, South America)
  const BALL_RADIUS = 6;
  const ESCAPE_RADII = 6;     // beyond this many planet radii, with enough energy: escaped
  const FAR_RADII = 12;       // beyond this on a closed orbit: stop, "almost escaped"
  const STEP_FRACTION = 0.01; // each step covers about this fraction of the distance to the centre
  const TWO_PI = Math.PI * 2;

  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  const state = {
    body: PLANETS[0],
    zoom: 1,           // manual zoom on top of the automatic framing (1 = fit)
    speed: 5,
    angle: 0,
    mode: 'cannon',    // cannon | rocket
    stand: 'mountain', // cannon stands on a mountain or on the ground
    rocket: { power: 3, burn: 330, lean0: 15, lean1: 80 },
    challenge: { active: false },
    shots: [],
    current: null,     // the shot that is still moving, if any
    paused: false,
    shotCount: 0,
    playback: 500,
    show: { preview: true, vectors: true },
    view: null,        // { cx, cy, w, h } in km, eased toward the target each frame
  };

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // ---------- Physics ----------

  const groundGravity = (b) => b.GM / (b.R * b.R);                       // km/s²
  const cannonRadius = (b) => b.R + (state.stand === 'mountain' ? b.h : 0);
  const circularSpeedAt = (b, r) => Math.sqrt(b.GM / r);
  const escapeSpeedAt = (b, r) => Math.sqrt(2 * b.GM / r);
  const circularSpeed = (b) => circularSpeedAt(b, cannonRadius(b));
  const escapeSpeed = (b) => escapeSpeedAt(b, cannonRadius(b));

  // Direction the rocket's engine points at position (x, y): straight up below `lean0`,
  // flat (sideways, towards the right) above `lean1`, leaning gradually in between.
  function thrustDir(s, x, y) {
    const r = Math.hypot(x, y);
    const ux = x / r, uy = y / r;      // up
    const ex = uy, ey = -ux;           // sideways, clockwise on screen
    const span = Math.max(s.lean1 - s.lean0, 1);
    const frac = clamp((r - s.body.R - s.lean0) / span, 0, 1);
    const th = frac * Math.PI / 2;
    return [Math.cos(th) * ux + Math.sin(th) * ex, Math.cos(th) * uy + Math.sin(th) * ey];
  }

  // Acceleration: gravity towards the centre, plus the engine while it burns.
  function accel(s, x, y, thrusting) {
    const b = s.body;
    const r = Math.hypot(x, y);
    const k = -b.GM / (r * r * r);
    let ax = k * x, ay = k * y;
    if (thrusting) {
      const [dx, dy] = thrustDir(s, x, y);
      const a = s.power * groundGravity(b);
      ax += a * dx; ay += a * dy;
    }
    return [ax, ay];
  }

  // One RK4 step of the shot's state { x, y, vx, vy }.
  function rk4(s, dt, thr) {
    const [a1x, a1y] = accel(s, s.x, s.y, thr);
    const x2 = s.x + 0.5 * dt * s.vx, y2 = s.y + 0.5 * dt * s.vy;
    const v2x = s.vx + 0.5 * dt * a1x, v2y = s.vy + 0.5 * dt * a1y;
    const [a2x, a2y] = accel(s, x2, y2, thr);
    const x3 = s.x + 0.5 * dt * v2x, y3 = s.y + 0.5 * dt * v2y;
    const v3x = s.vx + 0.5 * dt * a2x, v3y = s.vy + 0.5 * dt * a2y;
    const [a3x, a3y] = accel(s, x3, y3, thr);
    const x4 = s.x + dt * v3x, y4 = s.y + dt * v3y;
    const v4x = s.vx + dt * a3x, v4y = s.vy + dt * a3y;
    const [a4x, a4y] = accel(s, x4, y4, thr);
    s.x += (dt / 6) * (s.vx + 2 * v2x + 2 * v3x + v4x);
    s.y += (dt / 6) * (s.vy + 2 * v2y + 2 * v3y + v4y);
    s.vx += (dt / 6) * (a1x + 2 * a2x + 2 * a3x + a4x);
    s.vy += (dt / 6) * (a1y + 2 * a2y + 2 * a3y + a4y);
  }

  const energy = (b, s) => 0.5 * (s.vx * s.vx + s.vy * s.vy) - b.GM / Math.hypot(s.x, s.y);

  // Size of the orbit this state would follow with the engine off: { rp, ra } (km from the
  // centre). ra is Infinity when the energy is not negative.
  function conic(b, s) {
    const E = energy(b, s);
    const L = s.x * s.vy - s.y * s.vx;
    const mu = b.GM;
    const disc = Math.sqrt(mu * mu + 2 * E * L * L);
    if (E >= 0) return { E, rp: L === 0 ? 0 : (-mu + disc) / (2 * E || 1e-12), ra: Infinity };
    return { E, rp: (-mu + disc) / (2 * E), ra: (-mu - disc) / (2 * E) };
  }

  // A new shot. Cannon: starts on the mountain (straight "up" on screen) and flies to the right.
  // Rocket: starts at rest on the pad at sea level, with its engine on.
  function makeShot(b, p) {
    const rocket = p.type === 'rocket';
    const r0 = rocket ? b.R : cannonRadius(b);
    const a = ((rocket ? 0 : p.angle) * Math.PI) / 180;
    const speed = rocket ? 0 : p.speed;
    return {
      body: b, type: p.type, speed, angle: rocket ? 90 : p.angle, r0,
      power: p.power, burn: p.burn, lean0: p.lean0, lean1: p.lean1,
      burnLeft: rocket ? p.burn : 0,
      peakV: speed,
      x: 0, y: r0, vx: speed * Math.cos(a), vy: speed * Math.sin(a),
      t: 0,
      status: 'flying',  // flying | orbit | landed | escaped | far
      sweep: 0,          // angle swept around the planet, in radians
      lastAngle: Math.PI / 2,
      maxH: r0 - b.R,    // highest point above the ground, km
      lapTime: null,
      groundKm: 0,
      pts: [0, r0],      // trail: x0, y0, x1, y1, ...
      bb: { x0: 0, x1: 0, y0: r0, y1: r0 },
    };
  }

  // Move a shot forward by dt seconds of simulated time, in many small RK4 steps.
  function advance(shot, dt) {
    const b = shot.body;
    let left = dt, guard = 0;
    while (left > 1e-9 && (shot.status === 'flying' || shot.status === 'orbit') && guard++ < 20000) {
      const r = Math.hypot(shot.x, shot.y);
      const v = Math.hypot(shot.vx, shot.vy);
      let h = Math.min(left, STEP_FRACTION * r / Math.max(v, Math.sqrt(b.GM / r)));
      const burning = shot.burnLeft > 0;
      if (burning) h = Math.min(h, 0.5, shot.burnLeft);
      rk4(shot, h, burning);
      if (burning) shot.burnLeft = shot.burnLeft - h < 1e-9 ? 0 : shot.burnLeft - h;
      shot.t += h;
      left -= h;
      shot.peakV = Math.max(shot.peakV, Math.hypot(shot.vx, shot.vy));

      const r2 = Math.hypot(shot.x, shot.y);
      const ang = Math.atan2(shot.y, shot.x);
      let d = ang - shot.lastAngle;
      if (d > Math.PI) d -= TWO_PI;
      if (d < -Math.PI) d += TWO_PI;
      shot.sweep -= d; // we fly clockwise on screen, so that way counts as positive
      shot.lastAngle = ang;
      if (shot.status === 'flying') shot.maxH = Math.max(shot.maxH, r2 - b.R);

      if (r2 <= b.R) { // hit the ground
        shot.x *= b.R / r2;
        shot.y *= b.R / r2;
        shot.status = 'landed';
        shot.groundKm = Math.max(0, shot.sweep) * b.R;
      } else if (energy(b, shot) >= 0 && r2 > ESCAPE_RADII * b.R) {
        shot.status = 'escaped';
      } else if (r2 > FAR_RADII * b.R && !burning) {
        shot.status = 'far';
        shot.maxH = Math.max(shot.maxH, conic(b, shot).ra - b.R); // where it turns round
      } else if (shot.status === 'flying' && shot.sweep >= TWO_PI && !burning) {
        shot.status = 'orbit';
        shot.lapTime = shot.t;
      }

      if (shot.status !== 'orbit') shot.pts.push(shot.x, shot.y); // the closed loop is already drawn
      const bb = shot.bb;
      bb.x0 = Math.min(bb.x0, shot.x); bb.x1 = Math.max(bb.x1, shot.x);
      bb.y0 = Math.min(bb.y0, shot.y); bb.y1 = Math.max(bb.y1, shot.y);
    }
  }

  function currentParams() {
    return state.mode === 'rocket'
      ? { type: 'rocket', ...state.rocket }
      : { type: 'cannon', speed: state.speed, angle: state.angle };
  }

  // Fly the whole shot at once, for the dashed preview.
  let previewCache = { key: '', shot: null };
  function getPreview() {
    const b = state.body;
    const p = currentParams();
    const key = `${b.id}|${state.stand}|${JSON.stringify(p)}`;
    if (previewCache.key !== key) {
      const s = makeShot(b, p);
      const chunk = 0.6 * Math.sqrt(s.r0 ** 3 / b.GM);
      for (let i = 0; i < 600 && s.status === 'flying'; i++) advance(s, chunk);
      previewCache = { key, shot: s };
    }
    return previewCache.shot;
  }

  // ---------- Helpers ----------

  // Numbers with the decimal comma/point of the chosen language.
  const fmt = (x, digits) => Site.num(Math.abs(x) < 0.5 * 10 ** -digits ? 0 : x, digits);
  const fmtKm = (km) => Site.t('{n} km', { n: fmt(km, km >= 100 ? 0 : 1) });
  const fmtV = (v) => Site.t('{n} km/s', { n: fmt(v, 2) });

  // Seconds as "42 s", "12 min 05 s", "1 h 32 min" or "3.0 days".
  function fmtDur(s) {
    if (s < 60) return Site.t('{n} s', { n: fmt(s, 0) });
    if (s < 3600) {
      const m = Math.floor(s / 60);
      return Site.t('{m} min {s} s', { m, s: String(Math.floor(s - m * 60)).padStart(2, '0') });
    }
    if (s >= 48 * 3600) return Site.t('{n} days', { n: fmt(s / 86400, 1) });
    const totalMin = Math.round(s / 60);
    const h = Math.floor(totalMin / 60);
    return Site.t('{h} h {m} min', { h, m: String(totalMin - h * 60).padStart(2, '0') });
  }

  
  // Round up to 1, 2 or 5 × 10ⁿ, for the scale bar.
  function niceStep(x) {
    if (!(x > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(x));
    const f = x / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  }

  // ---------- Controls ----------

  const speedRange = $('speed'), speedNum = $('speed-num');
  const angleRange = $('angle'), angleNum = $('angle-num');
  const bodySelect = $('body');
  const bodyNote = $('body-note');
  const quick = $('quick');
  const standSelect = $('stand');
  const rocketInputs = {
    power: [$('power'), $('power-num')],
    burn: [$('burn'), $('burn-num')],
    lean0: [$('lean0'), $('lean0-num')],
    lean1: [$('lean1'), $('lean1-num')],
  };

  for (const b of PLANETS) {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = bodyName(b);
    bodySelect.appendChild(opt);
  }

  // Keep a slider and its number box in sync.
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

  function setSpeed(v) {
    state.speed = v;
    speedRange.value = speedNum.value = v;
  }

  function setAngle(a) {
    state.angle = a;
    angleRange.value = angleNum.value = a;
  }

  function setRocket(key, v) {
    state.rocket[key] = v;
    rocketInputs[key][0].value = rocketInputs[key][1].value = v;
  }

  // Speeds that are interesting for the chosen planet and cannon position.
  function updateQuick() {
    const b = state.body;
    const vc = circularSpeed(b), ve = escapeSpeed(b);
    const max = Math.ceil(1.6 * ve * 2) / 2;
    speedRange.max = speedNum.max = max;
    const choices = [
      [Site.t('Falls back'), Math.round(0.65 * vc * 10) / 10],
      [Site.t('Orbit'), Math.round(vc * 100) / 100],
      [Site.t('Egg-shaped orbit'), Math.round(1.2 * vc * 10) / 10],
      [Site.t('Escape'), Math.ceil(ve * 100) / 100],
    ];
    quick.replaceChildren();
    for (const [label, v] of choices) {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.type = 'button';
      btn.append(label);
      const small = document.createElement('small');
      small.textContent = fmtV(v);
      btn.appendChild(small);
      btn.addEventListener('click', () => { setSpeed(v); redraw(true); });
      quick.appendChild(btn);
    }
    setSpeed(choices[0][1]);
    updateNote();
  }

  function updateNote() {
    const b = state.body;
    bodyNote.textContent = state.mode === 'rocket' ? Site.t('The rocket starts on the launch pad, at ground level.')
      : state.stand === 'mountain'
      ? Site.t('The cannon is {h} km above the ground: {note}. The rocket starts on the ground.', { h: b.h, note: Site.t(b.note) })
      : Site.t('The cannon stands on the ground.');
  }

  function setBody(b) {
    state.body = b;
    bodySelect.value = b.id;
    const hmax = Math.max(20, Math.round(500 * b.R / 6371));
    for (const k of ['lean0', 'lean1']) {
      rocketInputs[k][0].max = rocketInputs[k][1].max = hmax;
    }
    setRocket('burn', b.rocket.burn);
    setRocket('lean0', b.rocket.lean0);
    setRocket('lean1', b.rocket.lean1);
    updateQuick();
  }

  bindPair(speedRange, speedNum, (v) => { state.speed = v; redraw(false); });
  bindPair(angleRange, angleNum, (v) => { state.angle = v; redraw(false); });
  for (const key of Object.keys(rocketInputs)) {
    bindPair(rocketInputs[key][0], rocketInputs[key][1], (v) => { state.rocket[key] = v; redraw(false); });
  }
  setAngle(0);
  setRocket('power', 3);

  bodySelect.addEventListener('change', () => {
    clearAll();
    setBody(PLANETS.find((b) => b.id === bodySelect.value));
    if (state.challenge.active) startChallenge();
    redraw(true);
  });

  standSelect.addEventListener('change', () => {
    clearAll();
    state.stand = standSelect.value;
    updateQuick();
    if (state.challenge.active) startChallenge();
    redraw(true);
  });

  const fireBtn = $('fire'), pauseBtn = $('pause'), clearBtn = $('clear');
  const modeBtns = { cannon: $('mode-cannon'), rocket: $('mode-rocket') };

  function setMode(m) {
    state.mode = m;
    for (const k of Object.keys(modeBtns)) modeBtns[k].setAttribute('aria-checked', String(k === m));
    $('cannon-controls').hidden = m !== 'cannon';
    $('rocket-controls').hidden = m !== 'rocket';
    const word = Site.t(m === 'rocket' ? 'Launch!' : 'Fire!');
    fireBtn.textContent = word;
    $('results-empty').innerHTML = Site.t('Nothing fired yet. Press <strong>{word}</strong> to start.', { word });
    $('tip').innerHTML = Site.t(m === 'rocket' ? 'Tip: press <kbd>Space</kbd> to launch.' : 'Tip: press <kbd>Space</kbd> to fire.');
    $('r-d-label').textContent = Site.t(m === 'rocket' ? 'Fuel left' : 'Distance along the ground');
    updateNote();
    updateChallengeText();
    redraw(true);
  }
  for (const k of Object.keys(modeBtns)) modeBtns[k].addEventListener('click', () => setMode(k));

  function updateButtons() {
    pauseBtn.disabled = !state.current;
    pauseBtn.textContent = Site.t(state.paused ? 'Resume' : 'Pause');
  }

  function fire() {
    const shot = makeShot(state.body, currentParams());
    shot.number = ++state.shotCount;
    shot.color = TRAIL_COLORS[(shot.number - 1) % TRAIL_COLORS.length];
    state.shots.push(shot);
    if (state.shots.length > MAX_SHOTS) state.shots.shift();
    state.current = shot; // an earlier orbiting shot simply stops where it is
    state.paused = false;
    renderTable();
    updateButtons();
    redraw(true);
  }

  function clearAll() {
    state.shots = [];
    state.current = null;
    state.paused = false;
    state.shotCount = 0;
    renderTable();
    updateButtons();
  }

  fireBtn.addEventListener('click', fire);
  pauseBtn.addEventListener('click', () => {
    state.paused = !state.paused;
    updateButtons();
  });
  clearBtn.addEventListener('click', () => { clearAll(); redraw(true); });

  Site.onSpace(fire);

  for (const key of ['preview', 'vectors']) {
    const box = $('show-' + key);
    state.show[key] = box.checked;
    box.addEventListener('change', () => { state.show[key] = box.checked; redraw(false); });
  }

  const playback = $('playback');
  state.playback = +playback.value;
  playback.addEventListener('change', () => { state.playback = +playback.value; });

  // ---------- Zoom ----------

  function setZoom(z) {
    state.zoom = clamp(z, 0.25, 400);
    if (Math.abs(Math.log(state.zoom)) < 0.02) state.zoom = 1;
    redraw(true);
  }
  $('zoom-in').addEventListener('click', () => setZoom(state.zoom * 1.6));
  $('zoom-out').addEventListener('click', () => setZoom(state.zoom / 1.6));
  $('zoom-fit').addEventListener('click', () => setZoom(1));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    setZoom(state.zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  // ---------- Escape-speed challenge ----------

  const chBtn = $('ch-btn');

  function startChallenge() {
    const b = state.body;
    state.challenge.active = true;
    if (state.mode === 'cannon') {
      setAngle(90);
      setSpeed(Math.round(0.6 * escapeSpeed(b) * 10) / 10);
    } else {
      // Straight up: do not lean over at all.
      setRocket('lean0', rocketInputs.lean0[0].max);
      setRocket('lean1', rocketInputs.lean1[0].max);
    }
    updateChallengeText();
  }

  chBtn.addEventListener('click', () => {
    if (state.challenge.active) {
      state.challenge.active = false;
      updateChallengeText();
    } else {
      clearAll();
      startChallenge();
    }
    redraw(true);
  });

  function updateChallengeText() {
    const ch = state.challenge;
    $('ch-active').hidden = !ch.active;
    chBtn.textContent = Site.t(ch.active ? 'Stop the challenge' : 'Start the challenge');
    $('ch-intro').innerHTML = ch.active
      ? (state.mode === 'cannon'
        ? Site.t('Aim is set to <strong>90°</strong> (straight up). Try different speeds. Which is the slowest one that <strong>never</strong> comes back?')
        : Site.t('The rocket now goes straight up. Give it lots of fuel and push. Does it escape? Look at the speed bar!'))
      : Site.t('Fire straight up. What is the <strong>slowest</strong> speed that never comes back down?');
    if (!ch.active) return;

    const b = state.body, r0 = cannonRadius(b);
    const mine = state.shots.filter((s) => s.body === b && s.status !== 'flying' && s.status !== 'orbit');
    const cannons = mine.filter((s) => s.type === 'cannon' && s.angle === 90 && s.r0 === r0);
    const back = cannons.filter((s) => s.status === 'landed' || s.status === 'far').map((s) => s.speed);
    const out = cannons.filter((s) => s.status === 'escaped').map((s) => s.speed);
    const lo = back.length ? Math.max(...back) : null;
    const hi = out.length ? Math.min(...out) : null;
    const anyEscape = mine.some((s) => s.status === 'escaped');

    let msg;
    if (lo === null && hi === null) msg = Site.t(state.mode === 'cannon' ? 'Nothing fired yet. Pick a speed and press Fire!' : 'Press Launch! and watch what happens.');
    else if (hi === null) msg = Site.t('Everything so far came back (up to {lo}). Try faster!', { lo: fmtV(lo) });
    else if (lo === null) msg = Site.t('{hi} escaped! Can you escape with something slower?', { hi: fmtV(hi) });
    else msg = Site.t('Came back at {lo}. Escaped at {hi}. The answer is in between!', { lo: fmtV(lo), hi: fmtV(hi) });
    $('ch-status').textContent = msg;

    const reveal = $('ch-reveal');
    reveal.hidden = !anyEscape;
    if (anyEscape) {
      const ve = escapeSpeedAt(b, r0), veGround = escapeSpeedAt(b, b.R);
      const close = hi !== null && lo !== null && hi - lo < 0.06;
      reveal.replaceChildren();
      const add = (tag, text, cls) => {
        const el = document.createElement(tag);
        el.textContent = text;
        if (cls) el.className = cls;
        reveal.appendChild(el);
      };
      add('strong', Site.t(close ? 'You found it! Escape speed is:' : 'Something escaped! The escape speed is:'));
      add('div', 'v = √(2·G·M / r)', 'formula');
      add('div', `= √(2 × ${fmt(b.GM, 0)} / ${fmt(r0, 0)}) = ${fmtV(ve)}`, 'formula');
      const fromTop = state.stand === 'mountain' && state.mode === 'cannon';
      add('p', Site.t(fromTop
        ? 'r is the distance from the centre of {body} (its radius plus the height). From the ground it is {ground}; from the mountain top it is a little less, {top}, because gravity is weaker up there. It is the same whichever way you point.'
        : 'r is the distance from the centre of {body} (its radius plus the height). From the ground it is {ground}. It is the same whichever way you point.',
        { body: bodyName(b), ground: fmtV(veGround), top: fmtV(ve) }));
      reveal.lastChild.style.margin = '0';
    }
  }

  // ---------- Results table ----------

  const table = $('results');
  const tbody = table.querySelector('tbody');
  const emptyMsg = $('results-empty');

  function outcomeText(s) {
    const rocket = s.type === 'rocket';
    switch (s.status) {
      case 'landed':
        if (s.groundKm < 1) return Site.t(rocket ? 'Fell back onto the pad' : 'Fell back to the start');
        return Site.t(rocket ? 'Crashed {d} away' : 'Landed {d} away', { d: fmtKm(s.groundKm) });
      case 'orbit': return Site.t('Orbit! One lap = {t}', { t: fmtDur(s.lapTime) });
      case 'escaped': return Site.t('Escaped!');
      case 'far': return Site.t('Very high, but comes back');
      default: return Site.t(rocket && s.burnLeft > 0 ? 'Engine burning…' : 'Flying…');
    }
  }

  function typeText(s) {
    if (s.type === 'rocket') return Site.t('🚀 Rocket {g} g, {s} s', { g: fmt(s.power, 1), s: fmt(s.burn, 0) });
    return Site.t('Cannon, aim {a}°', { a: fmt(s.angle, 0) });
  }

  function renderTable() {
    tbody.replaceChildren();
    for (const s of [...state.shots].reverse()) {
      const tr = document.createElement('tr');
      const flying = s.status === 'flying';
      const cells = [
        String(s.number),
        typeText(s),
        bodyName(s.body),
        s.type === 'rocket' ? (flying ? '…' : Site.t('top {v}', { v: fmtV(s.peakV) })) : fmtV(s.speed),
        outcomeText(s),
        s.status === 'escaped' ? Site.t('never stops') : flying ? '…' : fmtKm(s.maxH),
        s.status === 'orbit' || s.status === 'escaped' ? Site.t('keeps going') : s.status === 'far' ? '–' : flying ? '…' : fmtDur(s.t),
      ];
      cells.forEach((text, i) => {
        const td = document.createElement('td');
        if (i === 2) {
          const sw = document.createElement('span');
          sw.className = 'swatch';
          sw.style.background = s.color;
          td.append(sw, ' ', text);
        } else {
          td.textContent = text;
          if (i === 1) td.className = 'type-' + s.type;
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    table.hidden = state.shots.length === 0;
    emptyMsg.hidden = state.shots.length > 0;
    updateChallengeText();
  }

  // ---------- Live readouts and speed meter ----------

  const readoutEls = { t: $('r-t'), v: $('r-v'), h: $('r-h'), d: $('r-d'), e: $('r-e'), o: $('r-o') };
  const meterEl = $('meter');
  const mEls = { state: $('meter-state'), speed: $('meter-speed'), fill: $('meter-fill'),
    orbit: $('mk-orbit'), esc: $('mk-esc'), orbitT: $('mk-orbit-t'), escT: $('mk-esc-t') };
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  // Describe what the current speed would do if the engine switched off right now.
  function motionClass(b, s) {
    const c = conic(b, s);
    if (c.E >= 0) return 'escape';
    return c.rp >= b.R ? 'orbit' : 'falling';
  }

  // The thing shown by the readouts: the latest shot, or the shot you are about to fire.
  function subject() {
    const s = state.current || state.shots[state.shots.length - 1];
    if (s) return s;
    const p = currentParams();
    return makeShot(state.body, p);
  }

  function updateReadouts() {
    const s = subject();
    const b = s.body;
    const idle = !state.current && state.shots.length === 0;
    const r = Math.hypot(s.x, s.y);
    const landed = s.status === 'landed';
    const sp = landed ? 0 : Math.hypot(s.vx, s.vy);
    const vc = circularSpeedAt(b, r), ve = escapeSpeedAt(b, r);
    const rocket = s.type === 'rocket';

    setText(readoutEls.t, idle ? Site.t('{n} s', { n: 0 }) : fmtDur(s.t));
    setText(readoutEls.v, idle && rocket ? '–' : fmtV(sp));
    setText(readoutEls.h, idle ? '–' : fmtKm(Math.max(0, r - b.R)));
    setText(readoutEls.e, fmtV(ve));
    setText(readoutEls.o, fmtV(vc));
    if (state.mode === 'rocket') {
      const rs = state.current || state.shots.filter((x) => x.type === 'rocket').pop();
      setText(readoutEls.d, rs ? `${Site.pct(100 * rs.burnLeft / rs.burn, 0)} (${Site.t('{n} s', { n: fmt(rs.burnLeft, 0) })})` : '–');
    } else {
      setText(readoutEls.d, idle ? '–' : fmtKm(Math.max(0, s.sweep) * b.R));
    }

    // Meter: scale is fixed for the planet so the marks move as you climb.
    const scale = 1.35 * escapeSpeedAt(b, b.R);
    const cls = landed ? 'falling' : motionClass(b, s);
    const label = Site.t(landed ? 'Landed'
      : idle ? (rocket ? 'Ready on the pad' : 'Ready')
      : cls === 'escape' ? 'Escaping!' : cls === 'orbit' ? 'In orbit' : 'Falling back');
    setText(mEls.state, label);
    setText(mEls.speed, Site.t(idle && !rocket ? 'launch speed {v}' : 'speed {v}', { v: fmtV(sp) }));
    meterEl.className = 'meter s-' + (landed ? 'falling' : cls);
    mEls.fill.className = 'meter-fill ' + (landed ? '' : cls === 'falling' ? '' : cls);
    mEls.fill.style.width = clamp(sp / scale, 0, 1) * 100 + '%';
    mEls.orbit.style.left = clamp(vc / scale, 0, 1) * 100 + '%';
    mEls.esc.style.left = clamp(ve / scale, 0, 1) * 100 + '%';
    setText(mEls.orbitT, Site.t('orbit speed') + '\n' + fmt(vc, 2));
    setText(mEls.escT, Site.t('escape speed') + '\n' + fmt(ve, 2));
  }

  // ---------- Drawing ----------

  let dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    // Resizing wipes the canvas; repaint now rather than waiting for the next frame.
    if (state.view) redraw(true);
  }

  // Fixed stars: [x fraction, y fraction, radius, brightness].
  const STARS = [];
  for (let i = 0; i < 120; i++) {
    const rnd = (k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    STARS.push([rnd(1), rnd(2), 0.4 + rnd(3) * 1.1, 0.35 + rnd(4) * 0.55]);
  }

  // Earth's land along the equator (a slice through the planet): one flag per degree of longitude.
  const earthRing = (() => {
    if (typeof LAND === 'undefined') return null;
    const out = [];
    for (let i = 0; i < 360; i++) {
      const lon = -180 + i + 0.5;
      let inside = false;
      for (const ring of LAND) {
        let hit = false;
        for (let j = 0, n = ring.length / 2; j < n; j++) {
          const k = (j + 1) % n;
          const x1 = ring[2 * j], y1 = ring[2 * j + 1], x2 = ring[2 * k], y2 = ring[2 * k + 1];
          if ((y1 > 0) !== (y2 > 0) && x1 + (0 - y1) * (x2 - x1) / (y2 - y1) > lon) hit = !hit;
        }
        if (hit) { inside = true; break; }
      }
      out.push(inside);
    }
    return out;
  })();

  // The view fits the launch area, every trail and the predicted path.
  // While an engine burns, it follows the rocket closely instead.
  function targetView() {
    const v = autoView();
    const z = state.zoom;
    if (z === 1) return v;
    // Manual zoom: zooming in follows the moving ball (or the launch point); zooming out keeps the framing.
    if (z > 1) {
      const cur = state.current;
      const rocketMode = state.mode === 'rocket';
      const fx = cur ? cur.x : 0, fy = cur ? cur.y : (rocketMode ? state.body.R : cannonRadius(state.body));
      v.cx = fx; v.cy = fy;
    }
    v.w /= z; v.h /= z;
    return v;
  }

  function autoView() {
    const b = state.body;
    const cur = state.current;
    if (cur && cur.type === 'rocket' && cur.burnLeft > 0 && !state.paused) {
      const alt = Math.hypot(cur.x, cur.y) - b.R;
      const span = Math.max(0.05 * b.R, 2.5 * alt);
      return { cx: cur.x, cy: cur.y, w: span * 1.6, h: span };
    }
    const top = Math.max(cannonRadius(b), b.R) + 0.2 * b.R;
    const box = { x0: -0.8 * b.R, x1: 0.8 * b.R, y0: 0.45 * b.R, y1: top };
    const add = (bb) => {
      box.x0 = Math.min(box.x0, bb.x0); box.x1 = Math.max(box.x1, bb.x1);
      box.y0 = Math.min(box.y0, bb.y0); box.y1 = Math.max(box.y1, bb.y1);
    };
    state.shots.forEach((s) => add(s.bb));
    if (state.show.preview) add(getPreview().bb);
    return { cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, w: box.x1 - box.x0, h: box.y1 - box.y0 };
  }

  function drawBall(x, y, color) {
    ctx.beginPath();
    ctx.arc(x, y, BALL_RADIUS, 0, TWO_PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.stroke();
  }

  // A small rocket pointing along (dx, dy) in world directions, with a flame when `burning`.
  function drawRocket(x, y, dx, dy, burning, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.4, 1.4);
    ctx.rotate(Math.atan2(dx, dy)); // nose is drawn towards -y; world y points up
    if (burning) {
      const f = 10 + 5 * Math.sin(performance.now() / 40);
      const g = ctx.createLinearGradient(0, 8, 0, 8 + f + 4);
      g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ff9d1a'); g.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-4, 8); ctx.lineTo(0, 8 + f + 4); ctx.lineTo(4, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath(); // fins
    ctx.moveTo(-5, 9); ctx.lineTo(-3, 1); ctx.lineTo(3, 1); ctx.lineTo(5, 9); ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath(); // body and nose
    ctx.moveTo(0, -11); ctx.quadraticCurveTo(5, -4, 3.5, 8); ctx.lineTo(-3.5, 8); ctx.quadraticCurveTo(-5, -4, 0, -11);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f8cff';
    ctx.beginPath(); ctx.arc(0, -2, 1.9, 0, TWO_PI); ctx.fill();
    ctx.restore();
  }

  function drawFuelGauge(s) {
    const x = 14, y = 14, w = 14, h = 72;
    ctx.font = '600 11px system-ui, sans-serif';
    const fuelW = Math.max(ctx.measureText(Site.t('Fuel')).width, ctx.measureText('100\u00a0%').width, ctx.measureText(Site.t('{n} s', { n: 900 })).width);
    const frac = s.burn > 0 ? s.burnLeft / s.burn : 0;
    ctx.fillStyle = 'rgba(15,18,28,0.75)';
    ctx.beginPath(); ctx.roundRect(x - 6, y - 6, Math.max(56, w + 12 + fuelW + 6), h + 30, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = frac > 0.25 ? '#3ddc68' : '#ff6b5e';
    ctx.fillRect(x + 1, y + h - frac * (h - 2) - 1, w - 2, frac * (h - 2));
    ctx.fillStyle = '#fff';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(Site.t('Fuel'), x + w + 6, y);
    ctx.fillText(Site.pct(frac * 100, 0), x + w + 6, y + 14);
    ctx.fillText(Site.t('{n} s', { n: fmt(s.burnLeft, 0) }), x + w + 6, y + 28);
  }

  function drawArrow(x, y, dx, dy, color, label) {
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const ux = dx / len, uy = dy / len;
    const head = Math.min(10, len * 0.5);
    const ex = x + dx, ey = y + dy;
    ctx.lineCap = 'round';
    for (const [style, width] of [['rgba(0,0,0,0.55)', 5], [color, 2.5]]) {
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
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(label, ex + ux * 16, ey + uy * 12);
      ctx.fillStyle = color;
      ctx.fillText(label, ex + ux * 16, ey + uy * 12);
    }
  }

  function drawPill(text, x, y, W) {
    ctx.font = '600 12px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 14;
    const h = 22;
    const left = clamp(x - w / 2, 4, W - w - 4);
    ctx.fillStyle = 'rgba(15,18,28,0.85)';
    ctx.beginPath();
    ctx.roundRect(left, y - h / 2, w, h, 11);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 7, y + 0.5);
  }

  // A trail with a dark under-stroke so it shows up on any background.
  function strokeTrail(pts, color, toX, toY, dashed) {
    if (pts.length < 4) return;
    ctx.beginPath();
    ctx.moveTo(toX(pts[0]), toY(pts[1]));
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(toX(pts[i]), toY(pts[i + 1]));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dashed ? [7, 7] : []);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = dashed ? 4 : 5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 2 : 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // The planet: a shaded disc with land and an atmosphere glow. Earth shows the real
  // continents along its equator; the other worlds get a few patches of rock.
  function drawPlanet(b, px, py, rad) {
    if (b.glow) {
      const outer = rad * 1.07 + 6;
      const glow = ctx.createRadialGradient(px, py, rad * 0.98, px, py, outer);
      glow.addColorStop(0, `rgba(${b.glow},0.55)`);
      glow.addColorStop(1, `rgba(${b.glow},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, outer, 0, TWO_PI);
      ctx.fill();
    }
    const base = ctx.createRadialGradient(px - rad * 0.4, py - rad * 0.4, rad * 0.1, px, py, rad);
    base.addColorStop(0, b.sea[0]);
    base.addColorStop(1, b.sea[1]);
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TWO_PI);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TWO_PI);
    ctx.clip();
    ctx.fillStyle = b.land;
    if (b.id === 'earth' && earthRing) {
      // land: a band under the surface wherever the equator crosses a continent
      const inner = rad * 0.9;
      for (let i = 0; i < 360; ) {
        if (!earthRing[i]) { i++; continue; }
        let j = i;
        while (j < 360 && earthRing[j]) j++;
        const a0 = -Math.PI / 2 + ((-180 + i - EARTH_LON0) * Math.PI) / 180;
        const a1 = -Math.PI / 2 + ((-180 + j - EARTH_LON0) * Math.PI) / 180;
        ctx.beginPath();
        ctx.arc(px, py, rad + 1, a0, a1);
        ctx.arc(px, py, inner, a1, a0, true);
        ctx.closePath();
        ctx.fill();
        i = j;
      }
    } else {
      for (const [deg, dist, size] of b.patches) {
        const a = (deg * Math.PI) / 180;
        ctx.beginPath();
        ctx.arc(px + Math.cos(a) * dist * rad, py - Math.sin(a) * dist * rad, size * rad, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.restore();

    const shade = ctx.createRadialGradient(px - rad * 0.4, py - rad * 0.4, rad * 0.5, px, py, rad * 1.05);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,20,0.45)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TWO_PI);
    ctx.fill();
  }

  // The summit is the true launch point; the foot is drawn wider than real so you can see it.
  function drawMountain(b, sx, sy, scale) {
    const half = Math.max(b.h * scale * 0.9, 10);
    const baseY = sy + b.h * scale;
    ctx.fillStyle = '#6d6259';
    ctx.beginPath();
    ctx.moveTo(sx - half, baseY + 2);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + half, baseY + 2);
    ctx.closePath();
    ctx.fill();
    const cap = Math.min(half * 0.35, 8);
    ctx.fillStyle = '#f2f4f8';
    ctx.beginPath();
    ctx.moveTo(sx - cap, sy + cap * 1.1);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + cap, sy + cap * 1.1);
    ctx.closePath();
    ctx.fill();
  }

  function drawPad(sx, sy) {
    ctx.fillStyle = '#9aa3b5';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sx - 12, sy - 3, 24, 6, 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawCannon(sx, sy) {
    const a = (state.angle * Math.PI) / 180;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-a);
    ctx.fillStyle = '#c9ced8';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-3, -4.5, 24, 9, 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#8a93a6';
    ctx.beginPath();
    ctx.arc(sx, sy, 7, Math.PI, 0);
    ctx.fill();
  }

  function drawCrater(x, y) {
    ctx.strokeStyle = '#ffd24a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.moveTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
      ctx.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11);
    }
    ctx.stroke();
  }

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H || !state.view) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const b = state.body;
    const v = state.view;
    const m = 26;
    const scale = Math.min((W - 2 * m) / v.w, (H - 2 * m) / v.h); // pixels per km
    const toX = (x) => W / 2 + (x - v.cx) * scale;
    const toY = (y) => H / 2 - (y - v.cy) * scale;
    const rocketMode = state.mode === 'rocket';

    // Space and stars
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, W, H);
    for (const [fx, fy, r, a] of STARS) {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath();
      ctx.arc(fx * W, fy * H, r, 0, TWO_PI);
      ctx.fill();
    }

    drawPlanet(b, toX(0), toY(0), b.R * scale);
    const cannonR = cannonRadius(b);
    const cx0 = toX(0), cy0 = toY(cannonR);
    const px0 = toX(0), py0 = toY(b.R);
    if (!rocketMode && state.stand === 'mountain') drawMountain(b, cx0, cy0, scale);
    if (rocketMode) drawPad(px0, py0);

    // Earlier shots, then the predicted path for the current settings
    for (const s of state.shots) strokeTrail(s.pts, s.color, toX, toY, false);
    const nextColor = TRAIL_COLORS[state.shotCount % TRAIL_COLORS.length];
    if (state.show.preview) {
      strokeTrail(getPreview().pts, state.current ? 'rgba(255,255,255,0.6)' : nextColor, toX, toY, true);
    }

    if (!rocketMode) drawCannon(cx0, cy0);
    if (!state.current) {
      if (rocketMode) drawRocket(px0, py0 - 12, 0, 1, false, nextColor);
      else drawBall(cx0, cy0 - 4, nextColor); // a ball waiting in the cannon
    }

    // The latest shot: its ball or rocket, arrows and result
    const last = state.shots[state.shots.length - 1];
    for (const s of state.shots) if (s.status === 'landed') drawCrater(toX(s.x), toY(s.y));
    if (last) {
      const ex = toX(last.x), ey = toY(last.y);
      if (last.type === 'rocket') {
        const burning = last.burnLeft > 0 && last.status === 'flying';
        let [dx, dy] = burning ? thrustDir(last, last.x, last.y) : [last.vx, last.vy];
        const dl = Math.hypot(dx, dy);
        if (dl < 1e-9) { dx = last.x; dy = last.y; }
        if (last.status === 'landed') drawBall(ex, ey, last.color);
        else drawRocket(ex, ey, dx, dy, burning, last.color);
      } else {
        drawBall(ex, ey, last.color);
      }
      if (last.status === 'landed') drawPill(outcomeText(last), ex, ey - 26, W);
      else if (last.status === 'escaped') drawPill(Site.t('Escaped!'), ex, ey - 22, W);
      else if (last.status === 'far') drawPill(Site.t('Very high, but it comes back'), ex, ey - 22, W);
      else if (last.status === 'orbit') drawPill(Site.t('Orbit! One lap = {t}', { t: fmtDur(last.lapTime) }), toX(0), toY(0), W);

      if (state.show.vectors && state.current === last) {
        const r = Math.hypot(last.x, last.y);
        const sp = Math.hypot(last.vx, last.vy);
        const vLen = Math.min(70 * sp / circularSpeedAt(b, last.r0), 130);                  // 70 px = orbit speed
        const gLen = Math.min(60 * (b.GM / (r * r)) / (b.GM / (last.r0 * last.r0)), 110); // 60 px at the start
        if (sp > 1e-9) drawArrow(ex, ey, (last.vx / sp) * vLen, -(last.vy / sp) * vLen, V_COLOR, Site.t('speed'));
        drawArrow(ex, ey, (-last.x / r) * gLen, (last.y / r) * gLen, G_COLOR, Site.t('gravity'));
      }
    }

    if (rocketMode) {
      const rs = state.current && state.current.type === 'rocket' ? state.current
        : [...state.shots].reverse().find((s) => s.type === 'rocket');
      if (rs) drawFuelGauge(rs);
    }

    // Scale bar and caption
    const km = niceStep(100 / scale);
    const bar = km * scale;
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, H - 22); ctx.lineTo(14 + bar, H - 22);
    ctx.moveTo(14, H - 27); ctx.lineTo(14, H - 17);
    ctx.moveTo(14 + bar, H - 27); ctx.lineTo(14 + bar, H - 17);
    ctx.stroke();
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(Site.t('{n} km', { n: fmt(km, 0) }), 14, H - 30);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const nm = bodyName(b);
    ctx.fillText(rocketMode ? Site.t('{body} · rocket on the ground', { body: nm })
      : state.stand === 'mountain' ? Site.t('{body} · cannon {h} km up', { body: nm, h: b.h })
      : Site.t('{body} · cannon on the ground', { body: nm }), W - 12, H - 12);
  }

  // Redraw right now. When animation frames are not arriving (a hidden tab), jump the view
  // straight to its target; otherwise let the main loop ease it.
  let lastFrameWall = 0;
  function redraw(snap) {
    const target = targetView();
    const framesAlive = performance.now() - lastFrameWall < 300;
    if (!state.view || snap || !framesAlive) state.view = target;
    draw();
    updateReadouts();
  }

  new ResizeObserver(resize).observe(canvas);

  // ---------- Main loop ----------

  let lastTs = null;
  function frame(ts) {
    lastFrameWall = performance.now();
    const dt = lastTs === null ? 0 : Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    const cur = state.current;
    if (cur && !state.paused) {
      const before = cur.status;
      const burning = cur.burnLeft > 0;
      advance(cur, dt * (burning ? BURN_WARP : state.playback));
      if (cur.status !== before) {
        if (cur.status !== 'orbit') state.current = null; // an orbiting ball keeps going
        renderTable();
        updateButtons();
      } else if (burning && cur.burnLeft === 0) {
        renderTable();
      }
    }

    const target = targetView();
    if (!state.view) state.view = target;
    else {
      const follow = state.current && state.current.burnLeft > 0;
      const k = follow ? 1 : 1 - Math.exp(-dt * 5);
      for (const key of ['cx', 'cy', 'w', 'h']) state.view[key] += (target[key] - state.view[key]) * k;
    }

    draw();
    updateReadouts();
    requestAnimationFrame(frame);
  }

  setBody(state.body);
  setMode('cannon');
  renderTable();
  updateButtons();
  resize();
  redraw(true);
  requestAnimationFrame(frame);
})();
