// Seasons & day length: Earth's orbit, tilt and spin, and what they do to daylight.
(() => {
  'use strict';

  const DEG = Math.PI / 180;
  const ECC = 0.0167;               // eccentricity of Earth's orbit
  const PERIHELION_LON = 282.94;    // Sun's ecliptic longitude when Earth is closest (°)
  const PERIHELION_DAY = 2.0;       // days after 01/01 00:00 UTC
  const YEAR_DAYS = BODIES.earth.year;
  const REAL_TILT = 23.44;
  const SUNRISE_ALT = -0.833;       // Sun's centre at sunrise/sunset: disc radius + air bending light
  const AU_MKM = 149.6;             // average Earth–Sun distance, million km

  const PLACES = [
    { id: 'brussels',  name: 'Brussels',        lat: 50.85, lon: 4.35,   tz: 1,  dst: 'eu' },
    { id: 'oslo',      name: 'Oslo',            lat: 59.91, lon: 10.75,  tz: 1,  dst: 'eu' },
    { id: 'tromso',    name: 'Tromsø',          lat: 69.65, lon: 18.96,  tz: 1,  dst: 'eu' },
    { id: 'equator',   name: 'Equator (Quito)', lat: -0.18, lon: -78.47, tz: -5, dst: null },
    { id: 'sydney',    name: 'Sydney',          lat: -33.87, lon: 151.21, tz: 10, dst: 'au' },
    { id: 'northpole', name: 'North Pole',      lat: 90,    lon: 0,      tz: 0,  dst: null },
  ];
  const T = Site.t;
  const MONTHS = Site.monthNames('short');

  const YEAR = new Date().getFullYear();
  const DAYS_IN_YEAR = (Date.UTC(YEAR + 1, 0, 1) - Date.UTC(YEAR, 0, 1)) / 864e5;

  const $ = (id) => document.getElementById(id);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  const state = {
    day: 1,              // day of the year, 1-based; fractional while playing a year
    minutes: 12 * 60,    // local clock time
    lat: PLACES[0].lat,
    placeId: 'brussels',
    clock: PLACES[0],    // whose longitude and time zone we use (kept for a custom latitude)
    compareId: 'equator',
    tilt: REAL_TILT,
    playing: null,       // null, 'day' or 'year'
    dirty: true,
  };

  // ---------- Vector helpers (shared, see assets/js/sphere.js) ----------

  const { dot, cross, scale, add, mulMtV, surfacePoint, makeCamera } = Sphere;

  // ---------- Calendar & clocks ----------

  const dayOf = (month, date) => (Date.UTC(YEAR, month, date) - Date.UTC(YEAR, 0, 1)) / 864e5 + 1;
  const weekday = (month, date) => new Date(Date.UTC(YEAR, month, date)).getUTCDay();
  const lastSunday = (month) => {
    const last = new Date(Date.UTC(YEAR, month + 1, 0)).getUTCDate();
    return dayOf(month, last - weekday(month, last));
  };
  const firstSunday = (month) => dayOf(month, 1 + ((7 - weekday(month, 1)) % 7));
  const EU_DST = [lastSunday(2), lastSunday(9)];
  const AU_DST = [firstSunday(3), firstSunday(9)];

  function isSummerTime(place, day) {
    if (place.dst === 'eu') return day >= EU_DST[0] && day < EU_DST[1];
    if (place.dst === 'au') return day < AU_DST[0] || day >= AU_DST[1];
    return false;
  }
  const clockOffset = (place, day) => place.tz + (isSummerTime(place, day) ? 1 : 0);

  function dateLabel(day) {
    return Site.date(new Date(Date.UTC(YEAR, 0, Math.floor(day))), { year: false, utc: true });
  }
  function parseDate(ddmm) {
    const [dd, mm] = ddmm.split('/').map(Number);
    return dayOf(mm - 1, dd);
  }
  function clockLabel(hours) {
    const m = Math.round((((hours % 24) + 24) % 24) * 60) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  function durationLabel(hours) {
    const m = Math.round(hours * 60);
    return T('{h} h {m} min', { h: Math.floor(m / 60), m: String(m % 60).padStart(2, '0') });
  }
  const latLabel = (lat) => Math.abs(lat) < 0.05 ? T('0° (Equator)')
    : T(lat > 0 ? '{n}° N' : '{n}° S', { n: Site.num(Math.abs(lat), 1) });

  // ---------- Astronomy ----------

  // Where the Sun is, `d` days after 01/01 00:00 UTC, for a given axial tilt.
  function sunAt(d, tilt) {
    const M = (2 * Math.PI * (d - PERIHELION_DAY)) / YEAR_DAYS;           // mean anomaly
    const nu = M + 2 * ECC * Math.sin(M) + 1.25 * ECC * ECC * Math.sin(2 * M); // true anomaly
    const lambda = nu + PERIHELION_LON * DEG;                            // Sun's ecliptic longitude
    const eps = tilt * DEG;
    const decl = Math.asin(Math.sin(eps) * Math.sin(lambda));
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
    // Equation of time (sundial minus clock). Always computed with the real tilt, so
    // clocks in a "what if" world still keep noon near 12:00.
    const raReal = Math.atan2(Math.cos(REAL_TILT * DEG) * Math.sin(lambda), Math.cos(lambda));
    let eot = (M + PERIHELION_LON * DEG - raReal) / DEG;
    eot = ((eot % 360) + 540) % 360 - 180;
    return {
      lambda, decl, ra,
      eotMin: eot * 4,
      dist: (1 - ECC * ECC) / (1 + ECC * Math.cos(nu)), // in AU
      dir: [Math.cos(lambda), Math.sin(lambda), 0],     // from Earth towards the Sun, ecliptic frame
    };
  }

  // Sunrise, sunset and day length at latitude `lat`, using `place` for the clock.
  function sunTimes(lat, place, day, tilt) {
    const s = sunAt(day - 1 + (12 - place.lon / 15) / 24, tilt);
    const phi = clamp(lat, -89.999, 89.999) * DEG;
    const cosH = (Math.sin(SUNRISE_ALT * DEG) - Math.sin(phi) * Math.sin(s.decl)) /
                 (Math.cos(phi) * Math.cos(s.decl));
    const noon = 12 - place.lon / 15 - s.eotMin / 60 + clockOffset(place, Math.floor(day));
    const noonAlt = 90 - Math.abs(lat - s.decl / DEG);
    if (cosH >= 1) return { kind: 'night', length: 0, noon, noonAlt, sun: s };
    if (cosH <= -1) return { kind: 'day', length: 24, noon, noonAlt, sun: s };
    const half = Math.acos(cosH) / DEG / 15;
    return { kind: 'normal', rise: noon - half, set: noon + half, length: 2 * half, noon, noonAlt, sun: s };
  }

  // Everything that depends on the current date and time.
  function currentScene() {
    const day = state.day;
    const utc = state.minutes / 60 - clockOffset(state.clock, Math.floor(day));
    const sun = sunAt(day - 1 + utc / 24, state.tilt);
    // Rotate Earth so the Sun is overhead at the longitude where it is solar noon right now.
    const subsolarLon = 15 * (12 - utc - sun.eotMin / 60);
    const theta = sun.ra - subsolarLon * DEG;
    const ct = Math.cos(theta), st = Math.sin(theta);
    const ce = Math.cos(state.tilt * DEG), se = Math.sin(state.tilt * DEG);
    // Earth-fixed → ecliptic: spin about the axis, then tip the axis over by the tilt.
    const E2X = [
      [ct, -st, 0],
      [ce * st, ce * ct, se],
      [-se * st, -se * ct, ce],
    ];
    return { sun, E2X };
  }

  // ---------- Globe ----------

  const TWILIGHT = Math.sin(SUNRISE_ALT * DEG);
  const earthSurface = Sphere.earthShader(TWILIGHT);
  const renderGlobe = (ctx, cx, cy, r, cam, E2X, sunDir, dpr) =>
    Sphere.render(ctx, cx, cy, r, cam, E2X, sunDir, dpr, earthSurface);
  const { projector } = Sphere;

  function drawAxis(ctx, project, r, color, behind) {
    for (const [sign, label] of [[1, 'N'], [-1, 'S']]) {
      const poleFront = project([0, 0, sign]).z >= 0;
      if (poleFront === behind) continue;
      const a = project([0, 0, sign]);
      const b = project([0, 0, sign * 1.4]);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, r / 60);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const c = project([0, 0, sign * 1.55]);
      ctx.fillStyle = color;
      ctx.font = `700 ${Math.max(11, Math.round(r / 9))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, c.y);
    }
  }

  // ---------- Canvases ----------

  const orbitCanvas = $('orbit'), globeCanvas = $('globe'), chartCanvas = $('chart');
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
  [orbitCanvas, globeCanvas, chartCanvas].forEach((c) => { fitCanvas(c); resizer.observe(c); });

  const { drawSpace } = Sphere;

  function pill(ctx, text, x, y, color) {
    ctx.font = '600 11px system-ui, sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(10,14,28,0.8)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = color || '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
  }

  // ---------- Space view ----------

  const ORBIT_CAM = makeCamera([0, -1, 0], [0, 0, 1], 32);
  const KEY_DATES = ['20/03', '21/06', '22/09', '21/12'].map((d) => ({ label: d, day: parseDate(d) }));

  function drawOrbit(scene) {
    const ctx = orbitCanvas.getContext('2d');
    const W = orbitCanvas.clientWidth, H = orbitCanvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSpace(ctx, W, H);

    const cx = W / 2, cy = H / 2 + 6;
    const A = Math.min(W / 2 - 46, (H / 2 - 50) / Math.sin(32 * DEG)); // pixels per AU
    const toScreen = (p) => ({ x: cx + A * dot(p, ORBIT_CAM.R), y: cy - A * dot(p, ORBIT_CAM.U), z: dot(p, ORBIT_CAM.V) });
    const earthAt = (lambda) => {
      const r = (1 - ECC * ECC) / (1 + ECC * Math.cos(lambda - PERIHELION_LON * DEG));
      return [-r * Math.cos(lambda), -r * Math.sin(lambda), 0];
    };

    // Orbit path
    ctx.strokeStyle = 'rgba(160,180,220,0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const p = toScreen(earthAt((i / 180) * 2 * Math.PI));
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Key dates around the orbit
    for (const k of KEY_DATES) {
      const lam = sunAt(k.day - 0.5, state.tilt).lambda;
      const p = toScreen(earthAt(lam));
      const q = toScreen(scale(earthAt(lam), 0.68)); // inside the orbit, clear of Earth and the edges
      ctx.fillStyle = 'rgba(200,215,240,0.8)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(k.label, q.x, q.y);
    }

    const earthPos = scale(scene.sun.dir, -scene.sun.dist);
    const E = toScreen(earthPos);
    const er = Math.max(14, W * 0.05);

    const drawSun = () => {
      const sr = Math.max(16, W * 0.06);
      const glow = ctx.createRadialGradient(cx, cy, sr * 0.4, cx, cy, sr * 2.6);
      glow.addColorStop(0, 'rgba(255,210,90,0.9)');
      glow.addColorStop(0.35, 'rgba(255,170,40,0.35)');
      glow.addColorStop(1, 'rgba(255,140,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, sr * 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a4a00';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(T('Sun'), cx, cy);
    };

    const drawEarth = () => {
      // Direction of travel: a short arrow just ahead of Earth.
      const lam = scene.sun.lambda;
      ctx.strokeStyle = 'rgba(120,200,255,0.9)';
      ctx.fillStyle = 'rgba(120,200,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      let last, prev;
      for (let i = 0; i <= 10; i++) {
        const p = toScreen(earthAt(lam + (14 + i * 1.6) * DEG));
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
        prev = last;
        last = p;
      }
      ctx.stroke();
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
      ctx.beginPath();
      ctx.moveTo(last.x + Math.cos(ang) * 6, last.y + Math.sin(ang) * 6);
      ctx.lineTo(last.x + Math.cos(ang + 2.4) * 7, last.y + Math.sin(ang + 2.4) * 7);
      ctx.lineTo(last.x + Math.cos(ang - 2.4) * 7, last.y + Math.sin(ang - 2.4) * 7);
      ctx.closePath();
      ctx.fill();

      const project = projector(E.x, E.y, er, ORBIT_CAM, scene.E2X);
      drawAxis(ctx, project, er, '#e9ecf5', true);
      renderGlobe(ctx, E.x, E.y, er, ORBIT_CAM, scene.E2X, scene.sun.dir, dpr);
      drawAxis(ctx, project, er, '#e9ecf5', false);
    };

    // Draw whichever is further away first.
    if (E.z < 0) { drawEarth(); drawSun(); } else { drawSun(); drawEarth(); }

    ctx.fillStyle = 'rgba(200,215,240,0.75)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(T('The axis always points the same way'), 10, 10);
  }

  // ---------- Close-up globe ----------

  function drawGlobe(scene) {
    const ctx = globeCanvas.getContext('2d');
    const W = globeCanvas.clientWidth, H = globeCanvas.clientHeight;
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSpace(ctx, W, H);

    const cx = W / 2 - W * 0.04, cy = H / 2;
    const r = Math.min(W, H) * 0.33;
    const s = scene.sun.dir;
    // The Sun is to the right and a little towards us, so the half of Earth we see is
    // the one going from night into morning and midday.
    const toViewer = add(scale(cross(s, [0, 0, 1]), Math.cos(30 * DEG)), scale(s, Math.sin(30 * DEG)));
    const cam = makeCamera(cross([0, 0, 1], toViewer), [0, 0, 1], 16);
    const project = projector(cx, cy, r, cam, scene.E2X);
    const sunE = mulMtV(scene.E2X, s);
    const isDay = (pE) => dot(pE, sunE) > TWILIGHT;

    // Sunlight arriving from the right
    ctx.strokeStyle = 'rgba(255,212,59,0.75)';
    ctx.fillStyle = 'rgba(255,212,59,0.75)';
    ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      const y = cy + k * r * 0.38;
      const x1 = W - 10, x2 = cx + r + 18;
      if (x1 - x2 < 20) continue;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2 + 6, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y);
      ctx.lineTo(x2 + 8, y - 4);
      ctx.lineTo(x2 + 8, y + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(T('Sunlight'), W - 10, cy - r * 0.76 - 6);

    // Atmosphere glow
    const halo = ctx.createRadialGradient(cx, cy, r * 0.98, cx, cy, r * 1.08);
    halo.addColorStop(0, 'rgba(110,170,255,0.45)');
    halo.addColorStop(1, 'rgba(110,170,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
    ctx.fill();

    drawAxis(ctx, project, r, '#e9ecf5', true);
    renderGlobe(ctx, cx, cy, r, cam, scene.E2X, s, dpr);

    // A circle of latitude, drawn segment by segment so each piece can be styled.
    const strokeLatitude = (lat, style) => {
      const n = 144;
      let prev = surfacePoint(lat, 0), prevP = project(prev);
      for (let i = 1; i <= n; i++) {
        const pt = surfacePoint(lat, (i / n) * 360);
        const p = project(pt);
        const mid = surfacePoint(lat, ((i - 0.5) / n) * 360);
        const st = style(mid, (p.z + prevP.z) / 2 >= 0);
        if (st) {
          ctx.strokeStyle = st.color;
          ctx.lineWidth = st.width;
          ctx.setLineDash(st.dash || []);
          ctx.beginPath();
          ctx.moveTo(prevP.x, prevP.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        prev = pt;
        prevP = p;
      }
      ctx.setLineDash([]);
    };

    // Grid: equator, a few latitude lines, and the polar circles (which depend on the tilt)
    for (const lat of [-60, -30, 30, 60]) {
      strokeLatitude(lat, (_, front) => front && { color: 'rgba(255,255,255,0.18)', width: 1 });
    }
    strokeLatitude(0, (_, front) => front && { color: 'rgba(255,255,255,0.45)', width: 1.2 });
    const polar = 90 - state.tilt;
    if (state.tilt > 0.5 && polar > 0.5) {
      for (const lat of [polar, -polar]) {
        strokeLatitude(lat, (_, front) => front && { color: 'rgba(255,255,255,0.5)', width: 1, dash: [3, 4] });
      }
    }
    // Meridians
    for (let lon = 0; lon < 360; lon += 30) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= 60; i++) {
        const p = project(surfacePoint(-90 + i * 3, lon));
        if (p.z >= 0) {
          if (pen) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
          pen = true;
        } else pen = false;
      }
      ctx.stroke();
    }

    // Your latitude: yellow where it is daytime, purple where it is night.
    const lat = clamp(state.lat, -89.5, 89.5);
    strokeLatitude(lat, (mid, front) => {
      const day = isDay(mid);
      if (front) return { color: day ? '#ffd43b' : '#b197fc', width: 3.5 };
      return { color: day ? 'rgba(255,212,59,0.35)' : 'rgba(177,151,252,0.35)', width: 2, dash: [4, 4] };
    });

    // Your home
    const home = project(surfacePoint(state.lat, state.clock.lon));
    const front = home.z >= 0;
    ctx.beginPath();
    ctx.arc(home.x, home.y, front ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = front ? '#ff7a1a' : 'rgba(255,122,26,0.4)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = front ? '#fff' : 'rgba(255,255,255,0.4)';
    ctx.stroke();
    pill(ctx, front ? T('You are here') : T('You (on the far side)'), home.x, home.y - 18, front ? '#fff' : '#aab3c5');

    drawAxis(ctx, project, r, '#e9ecf5', false);

    const { kind } = sunTimes(state.lat, state.clock, state.day, state.tilt);
    const msg = isDay(surfacePoint(state.lat, state.clock.lon)) ? T('Daytime at your home') : T('Night-time at your home');
    ctx.fillStyle = 'rgba(200,215,240,0.85)';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(kind === 'night' ? T('Polar night: no sunrise today') : kind === 'day' ? T('Midnight sun: no sunset today') : msg, 10, H - 10);
  }

  // ---------- Day-length chart ----------

  const COMPARE_COLOR = '#3b9bf0';
  let chartCache = { key: '', home: null, other: null };

  function seriesFor(lat, place) {
    const out = new Float32Array(DAYS_IN_YEAR);
    for (let d = 1; d <= DAYS_IN_YEAR; d++) out[d - 1] = sunTimes(lat, place, d, state.tilt).length;
    return out;
  }

  function chartGeometry() {
    const W = chartCanvas.clientWidth, H = chartCanvas.clientHeight;
    const pad = { l: 44, r: 12, t: 30, b: 26 };
    return {
      W, H, pad,
      x: (day) => pad.l + ((day - 1) / DAYS_IN_YEAR) * (W - pad.l - pad.r),
      y: (h) => pad.t + (1 - h / 24) * (H - pad.t - pad.b),
      dayAt: (px) => clamp(Math.floor(1 + ((px - pad.l) / (W - pad.l - pad.r)) * DAYS_IN_YEAR), 1, DAYS_IN_YEAR),
    };
  }

  function drawChart() {
    const ctx = chartCanvas.getContext('2d');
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

    const other = PLACES.find((p) => p.id === state.compareId);
    const key = [state.lat, state.clock.id, state.tilt, state.compareId].join('|');
    if (chartCache.key !== key) {
      chartCache = {
        key,
        home: seriesFor(state.lat, state.clock),
        other: other ? seriesFor(other.lat, other) : null,
      };
    }

    // Grid
    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    for (let h = 0; h <= 24; h += 4) {
      ctx.strokeStyle = border;
      ctx.setLineDash(h === 12 ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(pad.l, Math.round(y(h)) + 0.5);
      ctx.lineTo(W - pad.r, Math.round(y(h)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(T('{n} h', { n: h }), pad.l - 6, y(h));
    }
    ctx.setLineDash([]);
    for (let m = 0; m < 12; m++) {
      const start = dayOf(m, 1);
      ctx.strokeStyle = border;
      ctx.beginPath();
      ctx.moveTo(Math.round(x(start)) + 0.5, pad.t);
      ctx.lineTo(Math.round(x(start)) + 0.5, H - pad.b);
      ctx.stroke();
      const mid = (start + (m < 11 ? dayOf(m + 1, 1) : DAYS_IN_YEAR + 1)) / 2;
      ctx.fillStyle = muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let ml = MONTHS[m];
      const slot = (W - pad.l - pad.r) / 12;
      if (ctx.measureText(ml).width > slot - 3) ml = ml.charAt(0).toUpperCase();
      ctx.fillText(ml, x(mid), H - pad.b + 7);
    }

    const plot = (series, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      series.forEach((h, i) => (i === 0 ? ctx.moveTo(x(i + 1), y(h)) : ctx.lineTo(x(i + 1), y(h))));
      ctx.stroke();
    };
    if (chartCache.other) plot(chartCache.other, COMPARE_COLOR);
    plot(chartCache.home, accent);

    // Legend
    const homeName = state.placeId === 'custom' ? latLabel(state.lat) : T(state.clock.name);
    let lx = pad.l;
    for (const [name, color] of [[homeName, accent], other ? [T(other.name), COMPARE_COLOR] : null].filter(Boolean)) {
      ctx.fillStyle = color;
      ctx.fillRect(lx, 9, 16, 4);
      ctx.fillStyle = text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(name, lx + 22, 11);
      lx += 22 + ctx.measureText(name).width + 20;
    }

    // Today's marker
    const d = Math.floor(state.day);
    const mx = x(d);
    ctx.strokeStyle = text;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mx, pad.t);
    ctx.lineTo(mx, H - pad.b);
    ctx.stroke();
    const dots = [[chartCache.home[d - 1], accent]];
    if (chartCache.other) dots.push([chartCache.other[d - 1], COMPARE_COLOR]);
    for (const [h, color] of dots) {
      ctx.beginPath();
      ctx.arc(mx, y(h), 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      const label = T('{h} h {m}', { h: Math.floor(Math.round(h * 60) / 60), m: String(Math.round(h * 60) % 60).padStart(2, '0') });
      ctx.font = '600 11px system-ui, sans-serif';
      const right = mx < W - 90;
      ctx.textAlign = right ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, mx + (right ? 9 : -9), clamp(y(h) - 9, pad.t + 6, H - pad.b - 6));
    }
  }

  let dragging = false;
  const chartPick = (e) => {
    const rect = chartCanvas.getBoundingClientRect();
    setDay(chartGeometry().dayAt(e.clientX - rect.left));
  };
  chartCanvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    chartCanvas.setPointerCapture(e.pointerId);
    chartPick(e);
  });
  chartCanvas.addEventListener('pointermove', (e) => { if (dragging) chartPick(e); });
  chartCanvas.addEventListener('pointerup', () => { dragging = false; });

  // ---------- Readouts ----------

  const el = {
    when: $('r-when'), rise: $('r-rise'), set: $('r-set'),
    length: $('r-length'), noon: $('r-noon'), dist: $('r-dist'),
  };
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  function updateReadouts(scene) {
    const t = sunTimes(state.lat, state.clock, state.day, state.tilt);
    setText(el.when, `${dateLabel(state.day)} · ${clockLabel(state.minutes / 60)}`);
    if (t.kind === 'normal') {
      setText(el.rise, clockLabel(t.rise));
      setText(el.set, clockLabel(t.set));
    } else {
      setText(el.rise, t.kind === 'day' ? T('Sun stays up') : T('No sunrise'));
      setText(el.set, t.kind === 'day' ? T('Sun stays up') : T('No sunrise'));
    }
    setText(el.length, durationLabel(t.length));
    setText(el.noon, t.noonAlt > 0 ? `${Site.num(t.noonAlt, 1)}°` : T('below the horizon'));
    setText(el.dist, T('{n} million km', { n: Site.num(scene.sun.dist * AU_MKM, 1) }));
  }

  // ---------- Controls ----------

  const daySlider = $('day'), timeSlider = $('time'), latSlider = $('lat'), tiltSlider = $('tilt');
  const placeSelect = $('place'), compareSelect = $('compare');
  const playDayBtn = $('play-day'), playYearBtn = $('play-year');
  daySlider.max = DAYS_IN_YEAR;

  for (const p of PLACES) {
    placeSelect.add(new Option(`${T(p.name)} (${latLabel(p.lat)})`, p.id));
    compareSelect.add(new Option(T(p.name), p.id));
  }
  placeSelect.add(new Option(T('Custom latitude'), 'custom'));
  compareSelect.add(new Option(T('Nothing'), 'none'));

  // Remember the chosen date for the other pages (this visit only).
  function saveDate() {
    const d = new Date(Date.UTC(YEAR, 0, Math.floor(state.day)));
    Site.session.set('date', d.toISOString().slice(0, 10));
  }
  function setDay(day) {
    state.day = clamp(day, 1, DAYS_IN_YEAR + 0.999);
    state.dirty = true;
    saveDate();
  }
  const savePlace = () => Site.prefs.set('place', { id: state.placeId, lat: state.lat });

  function syncControls() {
    daySlider.value = Math.floor(state.day);
    $('day-label').textContent = dateLabel(state.day);
    timeSlider.value = Math.round(state.minutes / 5) * 5;
    $('time-label').textContent = clockLabel(state.minutes / 60);
    latSlider.value = state.lat;
    $('lat-label').textContent = latLabel(state.lat);
    tiltSlider.value = state.tilt;
    $('tilt-label').textContent = `${Site.num(state.tilt, 1)}°`;
    placeSelect.value = state.placeId;
    compareSelect.value = state.compareId;

    const summer = isSummerTime(state.clock, Math.floor(state.day));
    $('time-note').textContent = state.clock.id === 'northpole'
      ? T('The North Pole has no time zone of its own, so we use Greenwich time (UTC).')
      : T(summer ? 'Clock time in {place} (summer time).' : 'Clock time in {place}.', { place: T(state.clock.name) });

    playDayBtn.textContent = state.playing === 'day' ? '⏸ ' + T('Pause') : '▶ ' + T('Play a day');
    playYearBtn.textContent = state.playing === 'year' ? '⏸ ' + T('Pause') : '▶ ' + T('Play a year');
    playDayBtn.classList.toggle('active', state.playing === 'day');
    playYearBtn.classList.toggle('active', state.playing === 'year');
  }

  daySlider.addEventListener('input', () => setDay(+daySlider.value));
  timeSlider.addEventListener('input', () => { state.minutes = +timeSlider.value; state.dirty = true; });
  latSlider.addEventListener('input', () => {
    state.lat = +latSlider.value;
    state.placeId = 'custom';
    state.dirty = true;
    savePlace();
  });
  tiltSlider.addEventListener('input', () => { state.tilt = +tiltSlider.value; state.dirty = true; });
  $('tilt-reset').addEventListener('click', () => { state.tilt = REAL_TILT; state.dirty = true; });

  placeSelect.addEventListener('change', () => {
    const p = PLACES.find((q) => q.id === placeSelect.value);
    state.placeId = placeSelect.value;
    if (p) { state.clock = p; state.lat = p.lat; }
    state.dirty = true;
    savePlace();
  });
  compareSelect.addEventListener('change', () => { state.compareId = compareSelect.value; state.dirty = true; });

  for (const btn of document.querySelectorAll('[data-date]')) {
    btn.addEventListener('click', () => { state.playing = null; setDay(parseDate(btn.dataset.date)); });
  }
  $('today').addEventListener('click', () => {
    const now = new Date();
    const day = (Date.UTC(YEAR, now.getUTCMonth(), now.getUTCDate()) - Date.UTC(YEAR, 0, 1)) / 864e5 + 1;
    const utc = now.getUTCHours() + now.getUTCMinutes() / 60;
    state.playing = null;
    setDay(day);
    state.minutes = ((((utc + clockOffset(state.clock, day)) % 24) + 24) % 24) * 60;
  });

  playDayBtn.addEventListener('click', () => {
    state.playing = state.playing === 'day' ? null : 'day';
    state.day = Math.floor(state.day);
    state.dirty = true;
    saveDate();
  });
  const togglePlayYear = () => {
    state.playing = state.playing === 'year' ? null : 'year';
    if (!state.playing) state.day = Math.floor(state.day);
    state.dirty = true;
    saveDate();
  };
  playYearBtn.addEventListener('click', togglePlayYear);
  // Space plays or pauses the main animation (the year); if a day is playing, it pauses it.
  Site.onSpace(() => {
    if (state.playing === 'day') playDayBtn.click();
    else togglePlayYear();
    render();
  });

  // ---------- Main loop ----------

  function render() {
    const scene = currentScene();
    drawOrbit(scene);
    drawGlobe(scene);
    drawChart();
    updateReadouts(scene);
    syncControls();
  }

  let lastTs = null;
  function frame(ts) {
    const dt = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (state.playing === 'day') {
      state.minutes += dt * 2 * 60; // two hours per second
      if (state.minutes >= 1440) {
        state.minutes -= 1440;
        state.day = state.day + 1 > DAYS_IN_YEAR + 0.999 ? 1 : state.day + 1;
      }
      state.dirty = true;
    } else if (state.playing === 'year') {
      state.day += dt * 20; // twenty days per second
      if (state.day >= DAYS_IN_YEAR + 1) state.day -= DAYS_IN_YEAR;
      state.dirty = true;
    }
    if (state.dirty) {
      state.dirty = false;
      render();
    }
    requestAnimationFrame(frame);
  }

  // Start on the date chosen on another page, or else on today's date, at noon.
  {
    const now = new Date();
    state.day = dayOf(now.getMonth(), now.getDate());
    const saved = /^\d{4}-(\d\d)-(\d\d)$/.exec(Site.session.get('date') || '');
    if (saved) state.day = dayOf(+saved[1] - 1, +saved[2]);
    // Restore the place picked earlier, on this or another page.
    const place = Site.prefs.get('place');
    if (place && Number.isFinite(place.lat)) {
      const p = PLACES.find((q) => q.id === place.id);
      if (p) { state.placeId = p.id; state.clock = p; state.lat = p.lat; }
      else { state.placeId = 'custom'; state.lat = clamp(place.lat, -90, 90); }
    }
  }
  // Redraw as soon as a control changes, rather than waiting for the next animation frame.
  for (const type of ['input', 'change', 'click', 'pointermove']) {
    document.addEventListener(type, () => {
      if (!state.dirty) return;
      state.dirty = false;
      render();
    });
  }

  render();
  requestAnimationFrame(frame);
})();
