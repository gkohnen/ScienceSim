// The solar system: the eight planets (and Pluto) on their real 3D orbits, year lengths and your age on each.
(() => {
  'use strict';

  const DEG = Math.PI / 180;
  const AU_MKM = 149.6;                 // one astronomical unit, million km
  const DAY_MS = 864e5;
  const J2000_JD = 2451545.0;
  const UNIX_JD = 2440587.5;            // Julian date of 01/01/1970 00:00 UTC
  const YEAR_DAYS = BODIES.earth.year; // Earth's year (sidereal), days
  const MIN_T = Date.UTC(1800, 0, 1);   // the orbit elements are good for 1800–2050
  const MAX_T = Date.UTC(2300, 0, 1);   // and drift a little beyond, which is fine for watching

  // Approximate Keplerian elements at J2000 and their rates per century
  // (JPL, "Keplerian Elements for Approximate Positions of the Major Planets", table 1).
  // el = [a (AU), e, I (°), L (°), longitude of perihelion (°), longitude of node (°)], rate = per century.
  // Gravity, year, day length and moon counts come from the shared BODIES; only the orbit elements,
  // sizes and fun facts live here.
  const PLANETS = [
    {
      id: 'mercury', name: 'Mercury', color: '#b5aca3', size: 4,
      el:   [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
      rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
      fact: 'A day on Mercury lasts twice as long as its year!',
    },
    {
      id: 'venus', name: 'Venus', color: '#e8c27a', size: 6,
      el:   [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
      rate: [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
      fact: 'Venus spins backwards, so the Sun rises in the west. One spin takes 243 days, longer than its year.',
    },
    {
      id: 'earth', name: 'Earth', color: '#4aa3ff', size: 6,
      el:   [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
      rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0],
      fact: 'Our year is about 365¼ days. That quarter day is why we need a leap day every 4 years.',
    },
    {
      id: 'mars', name: 'Mars', color: '#d9603b', size: 5,
      el:   [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
      rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
      fact: 'Mars has the tallest volcano in the solar system: Olympus Mons, about 22 km high. That is nearly 2.5 times Mount Everest!',
    },
    {
      id: 'jupiter', name: 'Jupiter', color: '#d8a86f', size: 11,
      el:   [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
      rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
      fact: "Jupiter's Great Red Spot is a storm bigger than Earth. It has been raging for more than 150 years.",
    },
    {
      id: 'saturn', name: 'Saturn', color: '#e6d08f', size: 9.5,
      el:   [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
      rate: [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
      fact: 'Saturn is so light for its size that it would float in a giant bathtub!',
    },
    {
      id: 'uranus', name: 'Uranus', color: '#7fd6dc', size: 7,
      el:   [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
      rate: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
      fact: 'Uranus rolls around the Sun tipped on its side. Each pole gets 42 years of sunlight, then 42 years of darkness.',
    },
    {
      id: 'neptune', name: 'Neptune', color: '#4a6fe0', size: 7,
      el:   [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
      rate: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
      fact: 'Neptune was found in 1846. It finished its first full trip around the Sun in 2011!',
    },
    {
      id: 'pluto', name: 'Pluto', color: '#c9a98a', size: 4, dwarf: true,
      el:   [39.48211675, 0.24882730, 17.14001206, 238.92903833, 224.06891629, 110.30393684],
      rate: [-0.00031596, 0.00005170, 0.00004818, 145.20780515, -0.04062942, -0.01183482],
      fact: 'Pluto was found in 1930 and has not yet finished one trip around the Sun: that will happen in 2178. Its path is tilted, and for a while it comes closer to the Sun than Neptune does!',
    },
  ];
  // Shared facts: g, year, day length and moons from BODIES.
  for (const p of PLANETS) {
    const b = BODIES[p.id];
    p.g = b.g; p.year = b.year; p.dayHours = b.dayHours; p.spinHours = b.spinHours; p.moonCount = b.moons;
    p.sunDay = p.id === 'mercury' || p.id === 'venus';   // a day here is sunrise to sunrise, much longer than a spin
    p.cloudTops = ['jupiter', 'saturn', 'uranus', 'neptune'].includes(p.id);
  }
  const earth = PLANETS[2];

  const SPEEDS = [
    { label: '1 day / second', days: 1, text: '1 day per second' },
    { label: '1 week / second', days: 7, text: '1 week per second' },
    { label: '1 month / second', days: 365.25 / 12, text: '1 month per second' },
    { label: '1 year / second', days: 365.25, text: '1 year per second' },
    { label: '10 years / second', days: 3652.5, text: '10 years per second' },
  ];
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => Site.t(k, v);
  const fmt = (x, digits) => Site.num(x, digits);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  const state = {
    t: Date.now(),       // the shown moment, ms since 01/01/1970 UTC
    playing: false,
    speed: 2,            // index into SPEEDS
    scale: 'real',       // 'real' or 'squeezed'
    auto: true,          // auto camera: re-frame the main action while playing
    follow: null,        // id of the planet the view is following, or null
    trails: true,
    selected: 'earth',
    birth: null,         // birthday as ms (UTC), or null
    dirty: true,
  };

  // ---------- Calendar ----------

  const pad2 = (n) => String(n).padStart(2, '0');
  const dateLabel = (ms) => Site.date(new Date(ms), { utc: true });
  const isoDate = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; };
  // The date shared with the Seasons and Moon pages (this tab's visit only).
  function sharedDateMs() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(Site.session.get('date') || '');
    if (!m) return null;
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], 12);
    return Number.isFinite(ms) ? clamp(ms, MIN_T, MAX_T) : null;
  }
  let savedIso = null, savedAt = 0;
  function saveDate() {
    const iso = isoDate(state.t);
    if (iso === savedIso) return;
    const now = performance.now();
    if (state.playing && now - savedAt < 500) return;
    savedIso = iso; savedAt = now;
    Site.session.set('date', iso);
  }
  // Today's calendar date (as the user sees it), as noon UTC so the label never slips a day.
  function todayMs() {
    const n = new Date();
    return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), 12);
  }
  // "25/12/2015" → ms, or null when it is not a real date.
  function parseDate(text) {
    const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text);
    if (!m) return null;
    const [d, mo, y] = [+m[1], +m[2], +m[3]];
    const ms = Date.UTC(y, mo - 1, d, 12);
    const back = new Date(ms);
    return back.getUTCDate() === d && back.getUTCMonth() === mo - 1 && y >= 1900 ? ms : null;
  }

  // ---------- Orbits ----------

  // Newton's method for Kepler's equation  M = E − e·sin E.
  function solveKepler(M, e) {
    let E = M + e * Math.sin(M);
    for (let i = 0; i < 12; i++) {
      const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-10) break;
    }
    return E;
  }

  const centuries = (ms) => (ms / DAY_MS + UNIX_JD - J2000_JD) / 36525;

  // Orbit elements of a planet at time T (centuries after J2000).
  function elementsAt(p, T) {
    const v = p.el.map((x, i) => x + p.rate[i] * T);
    const [a, e, I, L, peri, node] = v;
    let M = (L - peri) % 360;
    if (M > 180) M -= 360;
    if (M < -180) M += 360;
    return { a, e, I: I * DEG, w: (peri - node) * DEG, node: node * DEG, M: M * DEG };
  }

  // A point in the orbit's own plane → heliocentric ecliptic x, y, z (AU). z is the height above the ecliptic.
  function toEcliptic(xo, yo, el) {
    const cw = Math.cos(el.w), sw = Math.sin(el.w);
    const cn = Math.cos(el.node), sn = Math.sin(el.node), ci = Math.cos(el.I);
    return {
      x: (cw * cn - sw * sn * ci) * xo + (-sw * cn - cw * sn * ci) * yo,
      y: (cw * sn + sw * cn * ci) * xo + (-sw * sn + cw * cn * ci) * yo,
      z: (sw * Math.sin(el.I)) * xo + (cw * Math.sin(el.I)) * yo,
    };
  }

  function positionAt(p, ms) {
    const el = elementsAt(p, centuries(ms));
    const E = solveKepler(el.M, el.e);
    const pos = toEcliptic(el.a * (Math.cos(E) - el.e), el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E), el);
    pos.r = Math.hypot(pos.x, pos.y, pos.z);
    return pos;
  }

  // The whole orbit as a closed list of points at time ms.
  function orbitPath(p, ms, n = 120) {
    const el = elementsAt(p, centuries(ms));
    const b = el.a * Math.sqrt(1 - el.e * el.e);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const E = (i / n) * 2 * Math.PI;
      pts.push(toEcliptic(el.a * (Math.cos(E) - el.e), b * Math.sin(E), el));
    }
    return pts;
  }

  // ---------- Canvases ----------

  const space = $('space'), chart = $('chart');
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
  [space, chart].forEach((c) => { fitCanvas(c); resizer.observe(c); });

  // A fixed, random-looking starfield.
  const STARS = (() => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 160 }, () => [rnd(), rnd(), rnd() * 1.2 + 0.3, rnd() * 0.6 + 0.2]);
  })();

  function drawSpace(ctx, W, H) {
    ctx.fillStyle = '#070a14';
    ctx.fillRect(0, 0, W, H);
    for (const [x, y, size, alpha] of STARS) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fff';
      ctx.fillRect(x * W, y * H, size, size);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Camera ----------
  // A simple orthographic camera. World = heliocentric ecliptic AU (x, y in the plane, z up).
  // tilt 90° looks straight down from above the north pole; small tilts look nearly edge-on.
  // yaw turns the scene around the vertical axis. In "squeezed" mode every position is first
  // pulled towards the Sun (distance → √distance), which keeps its direction.

  const SQ = 32;                       // squeezed: r' = √(SQ · r)
  const FIT = { real: 55, squeezed: 42 };      // view radius (AU or squeezed units) that shows everything
  const AUTO_R = [1.9, 1.9, 6.5, 11, 55];     // view radius that suits each playback speed (real distances)
  const cam = { fx: 0, fy: 0, scale: 0, tilt: 60, yaw: 0 };   // what is drawn now
  const goal = { fx: 0, fy: 0, scale: 0, tilt: 60, yaw: 0 };  // where the camera is heading (eased)
  let view = { W: 0, H: 0, avail: 0 };

  const sizeView = () => {
    view.W = space.clientWidth; view.H = space.clientHeight;
    view.avail = Math.min(view.W, view.H) / 2 - 12;
  };
  const scaleFor = (R) => view.avail / R;
  const minScale = () => scaleFor(90);
  const maxScale = () => scaleFor(0.04);
  const squeeze = (p) => {
    const r = Math.hypot(p.x, p.y, p.z);
    const k = r < 1e-9 ? 0 : Math.sqrt(SQ / r);
    return { x: p.x * k, y: p.y * k, z: p.z * k };
  };
  const toDisplay = (p) => (state.scale === 'real' ? p : squeeze(p));

  // Display-space point → pixels (and depth: bigger = closer to the viewer).
  function project(p, c = cam) {
    const cy_ = Math.cos(c.yaw * DEG), sy_ = Math.sin(c.yaw * DEG);
    const ts = Math.sin(c.tilt * DEG), tc = Math.cos(c.tilt * DEG);
    const dx = p.x - c.fx, dy = p.y - c.fy;
    const X = dx * cy_ - dy * sy_, Y = dx * sy_ + dy * cy_;
    return {
      x: view.W / 2 + X * c.scale,
      y: view.H / 2 - (Y * ts + p.z * tc) * c.scale,
      d: p.z * ts - Y * tc,
    };
  }
  const worldToScreen = (p) => project(toDisplay(p));
  // Pixel offset from the canvas centre → offset in the ecliptic plane (z = 0), display units.
  function unproject(dx, dy, scale, c = cam) {
    const ts = Math.max(0.17, Math.sin(c.tilt * DEG));
    const X = dx / scale, Y = -dy / (scale * ts);
    const cy_ = Math.cos(c.yaw * DEG), sy_ = Math.sin(c.yaw * DEG);
    return { x: X * cy_ + Y * sy_, y: -X * sy_ + Y * cy_ };
  }
  const syncGoal = () => Object.assign(goal, cam);

  function homeView() {
    goal.fx = 0; goal.fy = 0;
    goal.scale = scaleFor(FIT[state.scale]);
    goal.tilt = 60; goal.yaw = 0;
  }
  function manual() { state.auto = false; state.follow = null; }

  function zoomAt(factor, px, py) {   // px, py: pixels from the canvas centre
    const s0 = cam.scale;
    const s1 = clamp(s0 * factor, minScale(), maxScale());
    const a = unproject(px, py, s0), b = unproject(px, py, s1);
    cam.fx += a.x - b.x; cam.fy += a.y - b.y; cam.scale = s1;
    syncGoal();
  }
  function panBy(dx, dy) {
    const o = unproject(dx, dy, cam.scale);
    cam.fx -= o.x; cam.fy -= o.y;
    syncGoal();
  }

  const followPos = () => {
    const p = PLANETS.find((q) => q.id === state.follow);
    return p ? toDisplay(positionAt(p, state.t)) : null;
  };
  function followScale(p) { return scaleFor(clamp(p.el[0] * 0.35 + 0.3, 0.4, 25)); }

  // Ease the camera towards its goal. Returns true when something moved.
  function stepCamera(dt) {
    if (!view.avail) return false;
    if (state.auto && state.playing) {
      goal.scale = scaleFor(state.scale === 'real' ? AUTO_R[state.speed] : FIT.squeezed);
      goal.fx = 0; goal.fy = 0;
    }
    const f = state.follow ? followPos() : null;
    if (f) { goal.fx = f.x; goal.fy = f.y; }
    const k = 1 - Math.exp(-dt * 4);         // settles in about a second
    const kf = f ? 1 - Math.exp(-dt * 20) : k;
    const before = JSON.stringify(cam);
    cam.scale = Math.exp(Math.log(cam.scale) + (Math.log(goal.scale) - Math.log(cam.scale)) * k);
    cam.fx += (goal.fx - cam.fx) * kf;
    cam.fy += (goal.fy - cam.fy) * kf;
    cam.tilt += (goal.tilt - cam.tilt) * k;
    cam.yaw += (goal.yaw - cam.yaw) * k;
    if (Math.abs(goal.scale / cam.scale - 1) < 1e-3) cam.scale = goal.scale;
    if (Math.abs(goal.fx - cam.fx) + Math.abs(goal.fy - cam.fy) < 1e-4 / cam.scale) { cam.fx = goal.fx; cam.fy = goal.fy; }
    if (Math.abs(goal.tilt - cam.tilt) < 0.05) cam.tilt = goal.tilt;
    if (Math.abs(goal.yaw - cam.yaw) < 0.05) cam.yaw = goal.yaw;
    return JSON.stringify(cam) !== before || !!f;
  }

  // Pixel positions of the planets from the last drawing, used to pick one with a click.
  let hits = [];

  // ---------- Space view ----------

  function strokePoly(ctx, pts) {
    ctx.beginPath();
    pts.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.stroke();
  }

  function drawSpaceView() {
    const ctx = space.getContext('2d');
    sizeView();
    const { W, H } = view;
    if (!W || !H) return;
    if (!cam.scale) {                       // first drawing: frame the whole system
      homeView();
      cam.scale = goal.scale; cam.tilt = goal.tilt;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSpace(ctx, W, H);

    const real = state.scale === 'real';
    const pxPerAU = cam.scale;
    const sizeK = Math.min(1.25, 0.7 + (W / 600) * 0.4);
    const sunR = clamp(8 + W * 0.012, 10, 16);
    const tiltS = Math.sin(cam.tilt * DEG);
    const sun = project({ x: 0, y: 0, z: 0 });

    // Distance rings drawn flat in the plane of the planets
    const rings = real ? [1, 5, 10, 20, 30, 40, 50] : [1, 5, 10, 30, 50];
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const R of rings) {
      const Rd = real ? R : Math.sqrt(SQ * R);
      const pts = [];
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * 2 * Math.PI;
        pts.push(project({ x: Rd * Math.cos(a), y: Rd * Math.sin(a), z: 0 }));
      }
      if (Rd * cam.scale < 12) continue;
      ctx.strokeStyle = 'rgba(120,150,210,0.13)';
      ctx.lineWidth = 1;
      strokePoly(ctx, pts);
      const a = -cam.yaw * DEG;
      const lab = project({ x: Rd * Math.cos(a), y: Rd * Math.sin(a), z: 0 });
      if (R >= 10 && lab.x > 20 && lab.x < W - 40 && lab.y > 14 && lab.y < H - 14) {
        ctx.fillStyle = 'rgba(150,175,225,0.45)';
        ctx.fillText(T('{n} AU', { n: R }), lab.x + 3, lab.y);
      }
    }

    // Orbits (Pluto's part below the plane is dashed)
    for (const p of PLANETS) {
      const isEarth = p === earth, isSel = p.id === state.selected;
      const base = p.id === 'pluto' ? [201, 169, 138] : [160, 180, 220];
      const col = isEarth ? 'rgba(120,190,255,0.75)' : isSel ? 'rgba(255,255,255,0.75)'
        : `rgba(${base.join(',')},${p.id === 'pluto' ? 0.85 : 0.28})`;
      ctx.strokeStyle = col;
      ctx.lineWidth = isEarth || isSel ? 1.6 : 1;
      const path = orbitPath(p, state.t, p.id === 'pluto' ? 240 : 150);
      const scr = path.map(worldToScreen);
      if (p.id !== 'pluto') { strokePoly(ctx, scr); continue; }
      for (const below of [false, true]) {
        ctx.setLineDash(below ? [4, 4] : []);
        ctx.strokeStyle = below && !isSel ? 'rgba(255,170,130,0.8)' : col;
        ctx.lineWidth = isSel ? 1.6 : 1.4;
        ctx.beginPath();
        for (let i = 1; i < path.length; i++) {
          if (((path[i].z + path[i - 1].z) / 2 < 0) !== below) continue;
          ctx.moveTo(scr[i - 1].x, scr[i - 1].y);
          ctx.lineTo(scr[i].x, scr[i].y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // Trails: where each planet has just been, fading away behind it
    if (state.trails) {
      for (const p of PLANETS) {
        const span = p.year * 0.3 * DAY_MS;
        const n = 32;
        let prev = worldToScreen(positionAt(p, state.t - span));
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        for (let i = 1; i <= n; i++) {
          const cur = worldToScreen(positionAt(p, state.t - span * (1 - i / n)));
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = (i / n) * 0.75;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
          prev = cur;
        }
        ctx.globalAlpha = 1;
      }
    }

    // Bodies, far ones first so near ones cover them (the Sun is sorted in with the planets)
    const bodies = [{ sun: true, d: sun.d, s: sun }];
    let offscreen = 0;
    for (const p of PLANETS) {
      const w = positionAt(p, state.t);
      const dpos = toDisplay(w);
      const s = project(dpos);
      const foot = project({ x: dpos.x, y: dpos.y, z: 0 });
      const r = Math.max(3, p.size * sizeK);
      if (s.x < -r || s.x > W + r || s.y < -r || s.y > H + r) { offscreen++; continue; }
      bodies.push({ p, s, r, d: s.d, foot, z: w.z });
    }
    bodies.sort((a, b) => a.d - b.d);

    hits = [];
    // Thin lines down to the flat plane show who is above or below it
    if (tiltS < 0.985) {
      for (const b of bodies) {
        if (b.sun || Math.abs(b.foot.y - b.s.y) < 4) continue;
        ctx.strokeStyle = b.z >= 0 ? 'rgba(200,215,240,0.55)' : 'rgba(255,170,130,0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash(b.z >= 0 ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(b.s.x, b.s.y);
        ctx.lineTo(b.foot.x, b.foot.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(200,215,240,0.5)';
        ctx.beginPath();
        ctx.arc(b.foot.x, b.foot.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const b of bodies) {
      if (b.sun) {
        const glow = ctx.createRadialGradient(sun.x, sun.y, sunR * 0.4, sun.x, sun.y, sunR * 2.8);
        glow.addColorStop(0, 'rgba(255,210,90,0.9)');
        glow.addColorStop(0.35, 'rgba(255,170,40,0.35)');
        glow.addColorStop(1, 'rgba(255,140,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sun.x, sun.y, sunR * 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd75e';
        ctx.beginPath();
        ctx.arc(sun.x, sun.y, sunR, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const { p, s, r } = b;
      hits.push({ id: p.id, x: s.x, y: s.y });
      if (p.id === 'saturn') {
        ctx.strokeStyle = 'rgba(230,208,143,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, r * 1.9, r * 1.9 * Math.max(0.35, tiltS), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (p === earth) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (p.id === state.selected) {
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + (p === earth ? 9 : 5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Names. A name is skipped when it would sit on top of another name, the Sun or a planet.
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const taken = [{ x0: sun.x - sunR - 2, x1: sun.x + sunR + 2, y0: sun.y - sunR - 2, y1: sun.y + sunR + 2 }];
    for (const b of bodies) if (!b.sun) taken.push({ own: b.p.id, x0: b.s.x - b.r, x1: b.s.x + b.r, y0: b.s.y - b.r, y1: b.s.y + b.r });
    const overlaps = (a, c) => a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0;
    const order = bodies.filter((b) => !b.sun)
      .sort((a, b) => (b.p.id === state.selected) - (a.p.id === state.selected) || (b.p === earth) - (a.p === earth));
    const labels = [];
    for (const { p, s, r } of order) {
      const name = T(p.name);
      const w = ctx.measureText(name).width;
      const flip = s.x + r + 12 + w > W;
      const x0 = flip ? s.x - r - 6 - w : s.x + r + 6;
      const box = { x0, x1: x0 + w, y0: s.y - r - 3 - 7, y1: s.y - r - 3 + 7 };
      const must = p.id === state.selected;
      if (!must && taken.some((t) => t.own !== p.id && overlaps(box, t))) continue;
      taken.push({ ...box, own: p.id });
      labels.push({ p, box, flip });
    }
    for (const { p, box } of labels) {
      ctx.fillStyle = p === earth ? '#fff' : 'rgba(225,232,248,0.9)';
      ctx.textAlign = 'left';
      ctx.fillText(T(p.name), box.x0, (box.y0 + box.y1) / 2);
    }
    if (!(real && pxPerAU < 12)) {
      ctx.fillStyle = '#ffd75e';
      ctx.textAlign = 'center';
      ctx.font = '700 11px system-ui, sans-serif';
      const box = { x0: sun.x - 12, x1: sun.x + 12, y0: sun.y + sunR + 4, y1: sun.y + sunR + 18 };
      if (!taken.slice(1).some((t) => overlaps(box, t))) ctx.fillText(T('Sun'), sun.x, sun.y + sunR + 12);
    }

    // Captions
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(200,215,240,0.8)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = [
      real ? T('Real distances') : T('Squeezed distances: NOT to scale'),
      T('Planet sizes are enlarged'),
      T('Tilt {n}\u00B0 (90\u00B0 = from straight above)', { n: Math.round(cam.tilt) }),
    ];
    if (tiltS < 0.985) lines.push(T('Dashed = below the flat plane of the planets'));
    if (offscreen) lines.push(T('{n} off the screen: zoom out or press Reset view', { n: offscreen }));
    lines.forEach((t, i) => ctx.fillText(t, 10, 10 + i * 15));

    // Scale bar (real distances only)
    if (real) {
      const nice = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20].reduce((best, v) => (Math.abs(v * pxPerAU - 90) < Math.abs(best * pxPerAU - 90) ? v : best));
      const len = nice * pxPerAU;
      const y = H - 16;
      ctx.strokeStyle = 'rgba(200,215,240,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(10 + len, y);
      ctx.moveTo(10, y - 4);
      ctx.lineTo(10, y + 4);
      ctx.moveTo(10 + len, y - 4);
      ctx.lineTo(10 + len, y + 4);
      ctx.stroke();
      ctx.textBaseline = 'bottom';
      ctx.fillText(T('{au} AU = {km} million km', {
        au: fmt(nice, (String(nice).split('.')[1] || '').length),
        km: fmt(nice * AU_MKM, nice * AU_MKM < 10 ? 1 : 0),
      }), 10, y - 6);
    }

    // Direction hint
    ctx.fillStyle = 'rgba(200,215,240,0.8)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(T('Planets go round counter-clockwise \u21BA'), W - 10, H - 10);
  }

  // ---------- Chart: year length against distance (Kepler's third law) ----------

  const X_RANGE = [Math.log10(0.25), Math.log10(48)];
  const Y_RANGE = [Math.log10(0.1), Math.log10(400)];
  const X_TICKS = [0.3, 1, 3, 10, 30];
  const Y_TICKS = [0.1, 1, 10, 100];

  function chartGeometry() {
    const W = chart.clientWidth, H = chart.clientHeight;
    const pad = { l: 50, r: 14, t: 12, b: 42 };
    return {
      W, H, pad,
      x: (a) => pad.l + ((Math.log10(a) - X_RANGE[0]) / (X_RANGE[1] - X_RANGE[0])) * (W - pad.l - pad.r),
      y: (yrs) => pad.t + (1 - (Math.log10(yrs) - Y_RANGE[0]) / (Y_RANGE[1] - Y_RANGE[0])) * (H - pad.t - pad.b),
    };
  }

  const yearsOf = (p) => p.year / 365.25;

  function drawChart() {
    const ctx = chart.getContext('2d');
    const geo = chartGeometry();
    const { W, H, pad, x, y } = geo;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const css = getComputedStyle(document.documentElement);
    const text = css.getPropertyValue('--text').trim();
    const muted = css.getPropertyValue('--muted').trim();
    const border = css.getPropertyValue('--border').trim();
    const accent = css.getPropertyValue('--accent').trim();

    // Grid and tick labels
    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    for (const a of X_TICKS) {
      ctx.strokeStyle = border;
      ctx.beginPath();
      ctx.moveTo(Math.round(x(a)) + 0.5, pad.t);
      ctx.lineTo(Math.round(x(a)) + 0.5, H - pad.b);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(fmt(a, a < 1 ? 1 : 0), x(a), H - pad.b + 5);
    }
    for (const t of Y_TICKS) {
      ctx.strokeStyle = border;
      ctx.beginPath();
      ctx.moveTo(pad.l, Math.round(y(t)) + 0.5);
      ctx.lineTo(W - pad.r, Math.round(y(t)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmt(t, t < 1 ? 1 : 0), pad.l - 6, y(t));
    }
    ctx.fillStyle = muted;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(T('Distance from the Sun (AU), log scale'), pad.l + (W - pad.l - pad.r) / 2, H - 4);
    ctx.save();
    ctx.translate(12, pad.t + (H - pad.t - pad.b) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle';
    ctx.fillText(T('Length of year (Earth years), log scale'), 0, 0);
    ctx.restore();

    // Kepler's law: T = a^1.5 is a straight line on these axes
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    const a0 = Math.pow(10, X_RANGE[0]), a1 = Math.pow(10, X_RANGE[1]);
    ctx.moveTo(x(a0), y(Math.pow(a0, 1.5)));
    ctx.lineTo(x(a1), y(Math.pow(a1, 1.5)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // The planets (T in years against average distance a)
    ctx.font = '600 11px system-ui, sans-serif';
    for (const p of PLANETS) {
      const px = x(p.el[0]), py = y(yearsOf(p));
      const sel = p.id === state.selected;
      ctx.beginPath();
      ctx.arc(px, py, sel ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = sel ? 2.5 : 1.5;
      ctx.strokeStyle = sel ? text : 'rgba(0,0,0,0.35)';
      ctx.stroke();
      ctx.fillStyle = text;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(T(p.name), px - 6, py - 7);
    }
    ctx.fillStyle = accent;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(T('T² = a³ is a straight line'), W - pad.r - 4, H - pad.b - 6);

    // Note under the chart: Kepler's law for the chosen planet
    const sel = PLANETS.find((p) => p.id === state.selected);
    const yrs = yearsOf(sel), a = sel.el[0];
    $('chart-note').textContent = T('{name}: a = {a} AU and T = {t} years. a³ = {a3} and T² = {t2}: the same number! Click a dot to pick another planet.', {
      name: T(sel.name), a: fmt(a, 2), t: fmt(yrs, 2), a3: fmt(a ** 3, 1), t2: fmt(yrs * yrs, 1),
    });
  }

  // ---------- Information ----------

  const setText = (node, value) => { if (node.textContent !== value) node.textContent = value; };

  function yearText(p) {
    const years = p.year / 365.25;
    const days = fmt(Math.round(p.year), 0);
    if (p.year < 700) return T('{n} Earth days', { n: days });
    return T('{y} Earth years ({d} days)', { y: fmt(years, years < 100 ? 2 : 1), d: days });
  }

  // Length of a day, from the shared hours: hours and minutes under 48 h, else Earth days.
  function dayText(p) {
    const h = p.dayHours;
    if (h < 48) {
      const total = Math.round(h * 60), hh = Math.floor(total / 60), mm = total % 60;
      return mm ? T('{h} h {m} min', { h: hh, m: mm }) : T('{h} hours', { h: hh });
    }
    const n = fmt(h / 24, h / 24 < 10 ? 1 : 0);
    if (p.id === 'pluto' && p.spinHours < 0) return T('{n} Earth days ({h} h), spinning backwards', { n, h: fmt(h, 0) });
    return T(p.sunDay ? '{n} Earth days (sunrise to sunrise)' : '{n} Earth days', { n });
  }
  const moonsText = (p) => (p.moonCount >= 5 ? T('{n} known', { n: fmt(p.moonCount, 0) }) : fmt(p.moonCount, 0));

  function updateInfo() {
    const p = PLANETS.find((q) => q.id === state.selected);
    const r = positionAt(p, state.t).r;
    $('i-dot').style.background = p.color;
    setText($('i-name'), T(p.name));
    $('i-dwarf').hidden = !p.dwarf;
    const el = elementsAt(p, centuries(state.t));
    const z = positionAt(p, state.t).z;
    setText($('i-tilt'), `${fmt(Math.abs(el.I / DEG), 1)}\u00B0`);
    setText($('i-height'), Math.abs(z) < 0.005 ? T('0 AU (in the plane)')
      : T(z > 0 ? '{n} AU above' : '{n} AU below', { n: fmt(Math.abs(z), 2) }));
    const fb = $('follow');
    setText(fb, state.follow === p.id ? T('Stop following') : T('Follow {name}', { name: T(p.name) }));
    fb.setAttribute('aria-pressed', String(state.follow === p.id));
    setText($('i-dist'), T('{km} million km ({au} AU)', { km: fmt(r * AU_MKM, 0), au: fmt(r, 2) }));
    setText($('i-year'), yearText(p));
    setText($('i-day'), dayText(p));
    setText($('i-grav'), fmt(p.g, 2) + ' m/s²' + (p.cloudTops ? ' ' + T('(cloud tops)') : ''));
    setText($('i-moons'), moonsText(p));
    setText($('i-fact'), T(p.fact));
    setText($('r-sel-label'), T('{name} to the Sun', { name: T(p.name) }));
    setText($('r-sel'), T('{km} million km', { km: fmt(r * AU_MKM, 0) }));
  }

  // ---------- Your age on other planets ----------

  function ageRows() {
    const now = todayMs();
    const birth = state.birth;
    return PLANETS.map((p) => {
      const age = (now - birth) / DAY_MS / p.year;
      let next;
      if (p === earth) {
        // Earth uses the calendar, so the date is the real birthday
        const b = new Date(birth), n = new Date(now);
        let y = n.getUTCFullYear();
        let when = Date.UTC(y, b.getUTCMonth(), b.getUTCDate(), 12);
        if (when <= now) when = Date.UTC(y + 1, b.getUTCMonth(), b.getUTCDate(), 12);
        next = when;
      } else {
        next = birth + (Math.floor(age) + 1) * p.year * DAY_MS;
      }
      return { p, age, next, days: Math.round((next - now) / DAY_MS) };
    });
  }

  function updateAges() {
    const table = $('ages');
    const input = $('birthday');
    const msg = $('age-msg');
    const text = input.value.trim();
    state.birth = null;
    input.classList.remove('bad');
    if (!text) {
      msg.textContent = T('Type it like {example}. It stays on this page and is never sent anywhere.', { example: '25/12/2015' });
    } else {
      const ms = parseDate(text);
      if (ms === null) {
        if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) {
          input.classList.add('bad');
          msg.textContent = T('That is not a real date. Try {format}.', { format: T('DD/MM/YYYY') });
        } else {
          msg.textContent = T('Keep typing: {format}.', { format: T('DD/MM/YYYY') });
        }
      } else if (ms > todayMs()) {
        input.classList.add('bad');
        msg.textContent = T('That date is in the future!');
      } else {
        state.birth = ms;
      }
    }
    table.hidden = state.birth === null;
    if (state.birth === null) return;
    const body = table.tBodies[0];
    body.textContent = '';
    for (const row of ageRows()) {
      const tr = body.insertRow();
      tr.classList.toggle('sel', row.p.id === state.selected);
      tr.insertCell().textContent = T(row.p.name);
      tr.insertCell().textContent = fmt(row.age, row.age < 1 ? 3 : row.age < 10 ? 2 : 1);
      const cell = tr.insertCell();
      cell.textContent = dateLabel(row.next) + ' ';
      const small = document.createElement('small');
      small.textContent = row.days === 1 ? T('(in 1 day)') : T('(in {n} days)', { n: fmt(row.days, 0) });
      cell.appendChild(small);
    }
    msg.textContent = T('Ages are measured up to today. Each planet counts years its own way!');
  }

  // ---------- Controls ----------

  const speedSelect = $('speed'), playBtn = $('play');
  SPEEDS.forEach((s, i) => speedSelect.add(new Option(T(s.label), i)));
  $('birthday').placeholder = T('DD/MM/YYYY');

  const chips = $('chips');
  for (const p of PLANETS) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.id = p.id;
    b.innerHTML = '<span class="dot"></span>';
    b.appendChild(document.createTextNode(T(p.name)));
    b.firstChild.style.background = p.color;
    chips.appendChild(b);
  }

  function setTime(ms) {
    state.t = clamp(ms, MIN_T, MAX_T);
    if (state.t === MIN_T || state.t === MAX_T) state.playing = false;
    state.dirty = true;
  }
  function select(id) {
    state.selected = id;
    state.dirty = true;
    updateAges();
  }

  function syncControls() {
    speedSelect.value = state.speed;
    const auto = $('auto');
    auto.classList.toggle('active', state.auto);
    auto.setAttribute('aria-pressed', String(state.auto));
    setText(auto, state.auto ? T('Auto camera: on') : T('Auto camera: off'));
    if (document.activeElement !== $('tilt')) $('tilt').value = Math.round(goal.tilt);
    if (document.activeElement !== $('turn')) $('turn').value = ((Math.round(goal.yaw) % 360) + 360) % 360;
    setText($('tilt-val'), `${Math.round(goal.tilt)}\u00B0`);
    $('trails').checked = state.trails;
    setText(playBtn, state.playing ? '⏸ ' + T('Pause') : '▶ ' + T('Play'));
    for (const b of document.querySelectorAll('[data-scale]')) {
      const on = b.dataset.scale === state.scale;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.id === state.selected));
    setText($('r-date'), dateLabel(state.t));
    setText($('r-speed'), state.playing ? T(SPEEDS[state.speed].text) : T('paused'));
    saveDate();
  }

  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    if (state.playing && state.t >= MAX_T) state.t = todayMs();
    state.dirty = true;
  });
  const step = (dir) => () => { state.playing = false; setTime(state.t + dir * SPEEDS[state.speed].days * DAY_MS); };
  $('back').addEventListener('click', step(-1));
  $('fwd').addEventListener('click', step(1));
  $('today').addEventListener('click', () => { state.playing = false; setTime(todayMs()); });
  speedSelect.addEventListener('change', () => { state.speed = +speedSelect.value; state.dirty = true; });
  $('trails').addEventListener('change', (e) => { state.trails = e.target.checked; state.dirty = true; });
  for (const b of document.querySelectorAll('[data-scale]')) {
    b.addEventListener('click', () => {
      if (state.scale === b.dataset.scale) return;
      state.scale = b.dataset.scale;
      state.follow = null;
      homeView();                       // the two views use different units: start again from the whole system
      goal.tilt = cam.tilt; goal.yaw = cam.yaw;
      state.dirty = true;
    });
  }
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (b) select(b.dataset.id);
  });
  $('birthday').addEventListener('input', () => { updateAges(); state.dirty = true; });

  // Pick a planet by clicking or tapping it on the space view, or a dot on the chart.
  const nearest = (list, px, py, maxDist) => {
    let best = null, bestD = maxDist;
    for (const h of list) {
      const d = Math.hypot(h.x - px, h.y - py);
      if (d < bestD) { best = h; bestD = d; }
    }
    return best;
  };
  // Pointer controls on the space view: drag = move, wheel / pinch = zoom,
  // shift-drag or right-drag = turn and tilt. A press that hardly moves is a click on a planet.
  const pointers = new Map();
  let gesture = null;
  const local = (e) => { const r = space.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const centre = () => ({ x: view.W / 2, y: view.H / 2 });

  space.addEventListener('contextmenu', (e) => e.preventDefault());
  space.addEventListener('pointerdown', (e) => {
    try { space.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events have no real pointer */ }
    pointers.set(e.pointerId, local(e));
    gesture = {
      moved: 0, rotate: e.button === 2 || e.shiftKey,
      dist: 0, last: null,
    };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture.dist = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.moved = 99;
    }
    space.classList.add('grabbing');
  });
  space.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    const prev = pointers.get(e.pointerId), cur = local(e);
    pointers.set(e.pointerId, cur);
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    gesture.moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2 - view.W / 2, y: (a.y + b.y) / 2 - view.H / 2 };
      if (gesture.dist > 0 && d > 0) zoomAt(d / gesture.dist, mid.x, mid.y);
      gesture.dist = d;
      panBy(dx / 2, dy / 2);          // each finger moved: the middle moved by half of each
      manual();
    } else if (gesture.moved > 5) {
      if (gesture.rotate) {
        cam.yaw += dx * 0.5;
        cam.tilt = clamp(cam.tilt - dy * 0.4, 10, 90);
        syncGoal();
      } else {
        panBy(dx, dy);
        manual();
      }
    }
    state.dirty = true;
  });
  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const wasClick = gesture && gesture.moved <= 5 && pointers.size === 1 && e.type === 'pointerup' && !gesture.rotate;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) space.classList.remove('grabbing');
    if (wasClick) {
      const p = local(e);
      const hit = nearest(hits, p.x, p.y, 24);
      if (hit) select(hit.id);
    }
    if (pointers.size === 1 && gesture) gesture.moved = 99;
    state.dirty = true;
  };
  space.addEventListener('pointerup', endPointer);
  space.addEventListener('pointercancel', endPointer);
  space.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const p = local(e);
    zoomAt(Math.exp(-e.deltaY * unit * 0.0015), p.x - view.W / 2, p.y - view.H / 2);
    manual();
    state.dirty = true;
  }, { passive: false });

  const zoomBy = (f) => { manual(); goal.scale = clamp(goal.scale * f, minScale(), maxScale()); state.dirty = true; };
  $('zoom-in').addEventListener('click', () => zoomBy(1.6));
  $('zoom-out').addEventListener('click', () => zoomBy(1 / 1.6));
  $('reset-view').addEventListener('click', () => { state.follow = null; homeView(); state.dirty = true; });
  $('auto').addEventListener('click', () => {
    state.auto = !state.auto;
    if (state.auto) {
      state.follow = null;
      goal.fx = 0; goal.fy = 0;
      goal.scale = scaleFor(state.scale === 'real' ? (state.playing ? AUTO_R[state.speed] : FIT.real) : FIT.squeezed);
    }
    state.dirty = true;
  });
  $('tilt').addEventListener('input', (e) => { goal.tilt = cam.tilt = +e.target.value; state.dirty = true; });
  $('turn').addEventListener('input', (e) => { goal.yaw = cam.yaw = +e.target.value; state.dirty = true; });
  $('follow').addEventListener('click', () => {
    if (state.follow === state.selected) { state.follow = null; state.dirty = true; return; }
    state.auto = false;
    state.follow = state.selected;
    const p = PLANETS.find((q) => q.id === state.follow);
    goal.scale = followScale(p);
    state.dirty = true;
  });
  chart.addEventListener('click', (e) => {
    const rect = chart.getBoundingClientRect();
    const geo = chartGeometry();
    const dots = PLANETS.map((p) => ({ id: p.id, x: geo.x(p.el[0]), y: geo.y(yearsOf(p)) }));
    const hit = nearest(dots, e.clientX - rect.left, e.clientY - rect.top, 26);
    if (hit) select(hit.id);
  });

  // ---------- Main loop ----------

  function render() {
    drawSpaceView();
    drawChart();
    updateInfo();
    syncControls();
  }

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (state.playing) {
      setTime(state.t + dt * SPEEDS[state.speed].days * DAY_MS);
      state.dirty = true;
    }
    if (stepCamera(dt)) state.dirty = true;
    if (state.dirty) {
      state.dirty = false;
      render();
    }
    requestAnimationFrame(frame);
  }

  // Redraw as soon as a control changes, rather than waiting for the next animation frame.
  for (const type of ['input', 'change', 'click', 'pointermove', 'pointerup', 'wheel']) {
    document.addEventListener(type, () => {
      if (!state.dirty) return;
      state.dirty = false;
      render();
    });
  }

  state.t = sharedDateMs() ?? todayMs();
  savedIso = isoDate(state.t);
  Site.onSpace(() => playBtn.click());
  updateAges();
  render();
  requestAnimationFrame(frame);
})();
