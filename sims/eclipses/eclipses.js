// Eclipses: the Moon's tilted orbit from the side, a close-up of each line-up and a year of
// new and full Moons. All the astronomy is in assets/js/sky.js; this file only draws.
(() => {
  'use strict';

  const { DEG, clamp, mulMV, rotZ, makeCamera } = Sphere;

  const HOUR = 36e5, DAY = 864e5;
  const RE_KM = 6378.137;
  const MOON_R = 0.2725;            // Moon radius in Earth radii
  const MEAN_DIST = 384400;         // km
  const TILT = 5.145;               // of the Moon's orbit, degrees
  const EPS = 23.44;                // of Earth's axis, degrees
  const EASY_A = 9;                 // Earth-Moon distance in Earth radii, squashed
  const SUN = [1, 0, 0];            // the Sun is far away to the right
  const SIDE_CAM = makeCamera([1, 0, 0], [0, 0, 1], 0);   // from the last-quarter side
  const SUN_CAM = makeCamera([0, 1, 0], [0, 0, 1], 0);    // Earth as the Sun sees it
  const COPPER = 'rgba(190,72,30,0.72)';
  const YELLOW = '#ffd43b';

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);
  const wrap180 = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const dateText = (ms) => Site.date(new Date(ms), { utc: true });
  const timeText = (ms) => Site.time(new Date(ms), true);
  const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);

  function startTime() {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(Site.session.get('date') || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 12) : Date.now();
  }

  const state = {
    t: startTime(),
    flat: false,                    // "No tilt"
    trueScale: false,
    playing: false,
    hold: 0,                        // seconds left to stay on an eclipse
    anim: null,                     // { from, to, start } for "Next eclipse"
    guess: null,                    // 'yes' | 'no'
    seen: 0, hits: 0,               // line-ups and eclipses watched while playing
    verdict: null,
  };

  // ---------- Line-ups (new and full Moons) ----------

  const cache = new Map();
  // All new and full Moons of a UTC year, plus a month on each side.
  function lineUps(year) {
    const key = `${year}|${state.flat}`;
    let list = cache.get(key);
    if (!list) {
      list = Sky.syzygies(Date.UTC(year - 1, 11, 1), Date.UTC(year + 1, 1, 1), state.flat);
      cache.set(key, list);
    }
    return list;
  }
  const yearOf = (ms) => new Date(ms).getUTCFullYear();
  function nearest(ms) {
    let best = null;
    for (const e of lineUps(yearOf(ms))) if (!best || Math.abs(e.t - ms) < Math.abs(best.t - ms)) best = e;
    return best;
  }
  // The nearest new Moon ('solar') or full Moon ('lunar').
  function nearestOf(ms, kind) {
    let best = null;
    for (const e of lineUps(yearOf(ms))) {
      if (e.kind === kind && (!best || Math.abs(e.t - ms) < Math.abs(best.t - ms))) best = e;
    }
    return best;
  }
  // The next line-up. The second of slack skips the one we are standing on: its moment can
  // differ by a few milliseconds depending on where the search started.
  const following = (ms) => lineUps(yearOf(ms)).find((e) => e.t > ms + 1000);

  // ---------- Words ----------

  const TYPE = {
    solar: { total: 'Total solar eclipse', annular: 'Annular solar eclipse', hybrid: 'Hybrid solar eclipse', partial: 'Partial solar eclipse' },
    lunar: { total: 'Total lunar eclipse', partial: 'Partial lunar eclipse', penumbral: 'Penumbral lunar eclipse' },
  };
  const SHORT = {
    solar: { total: 'Total solar', annular: 'Annular solar', hybrid: 'Hybrid solar', partial: 'Partial solar' },
    lunar: { total: 'Total lunar', partial: 'Partial lunar', penumbral: 'Penumbral lunar' },
  };
  const typeName = (e) => t(TYPE[e.kind][e.type]);

  // How far, in km, a missing shadow (or the Moon) stays clear, rounded to 100 km.
  function gapKm(e) {
    const g = e.kind === 'solar'
      ? Math.abs(e.gamma) - 1 - e.penumbra
      : Math.abs(e.gamma) - e.penumbra - e.moonR;
    return Math.max(100, Math.round(g * RE_KM / 100) * 100);
  }

  function describe(e) {
    let text;
    if (e.type) {
      text = e.type === 'penumbral'
        ? t('Penumbral lunar eclipse! The shadow is so faint you would hardly notice.')
        : t('{type}!', { type: typeName(e) });
    } else {
      const vars = { n: Site.num(gapKm(e)) };
      if (e.kind === 'solar') {
        text = t(e.gamma > 0 ? 'New Moon: missed! The shadow passes {n} km above Earth.'
          : 'New Moon: missed! The shadow passes {n} km below Earth.', vars);
      } else {
        text = t(e.gamma > 0 ? "Full Moon: missed! The Moon passes {n} km above Earth's shadow."
          : "Full Moon: missed! The Moon passes {n} km below Earth's shadow.", vars);
      }
    }
    return text;
  }

  function announce(e) {
    const prefix = state.flat ? t('Imaginary:') + ' ' : '';
    $('msg').textContent = `${prefix}${dateText(e.t)} · ${describe(e)}`;
  }

  // ---------- Guess ----------

  function resetTally() {
    state.seen = state.hits = 0;
    state.verdict = null;
    showGuess();
  }

  function showGuess() {
    $('guess-yes').setAttribute('aria-pressed', String(state.guess === 'yes'));
    $('guess-no').setAttribute('aria-pressed', String(state.guess === 'no'));
    let text = '';
    const v = state.verdict;
    if (v) {
      const vars = { n: v.seen, k: v.hits };
      if (v.flat) {
        text = t('With no tilt, {k} of {n} line-ups were eclipses. Switch "No tilt" off to see what really happens.', vars);
      } else {
        const head = state.guess === 'no' ? t('You were right: the shadows often miss!')
          : state.guess === 'yes' ? t('Surprise: the shadows often miss!') : t('The shadows often miss!');
        text = `${head} ${t('Line-ups: {n}. Eclipses: {k}.', vars)}`;
      }
    } else if (state.seen) {
      text = t('Line-ups: {n}. Eclipses: {k}.', { n: state.seen, k: state.hits });
    } else if (state.guess) {
      text = t('Now press Play and watch!');
    }
    setText($('guess-result'), text);
  }

  function count(e) {
    state.seen++;
    if (e.type) state.hits++;
    if (state.seen >= 6) state.verdict = { seen: state.seen, hits: state.hits, flat: state.flat };
    showGuess();
  }

  for (const g of ['yes', 'no']) {
    $(`guess-${g}`).addEventListener('click', () => {
      state.guess = g;
      resetTally();
    });
  }

  // ---------- Canvases ----------

  const sideC = $('side'), closeC = $('close'), yearC = $('year');
  let dpr = 1;
  function prepare(c) {
    dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return null;
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W, H };
  }

  const moonSurface = Sphere.textureShader('../../assets/img/moon.jpg', 0.06);
  const earthSurface = Sphere.earthShader(0);

  // Earth-fixed to our frame (x towards the Sun, z towards the ecliptic north pole).
  function earthMatrix(ms, sunLon) {
    const d = (ms - Date.UTC(2000, 0, 1, 12)) / DAY;
    const gmst = (280.46061837 + 360.98564736629 * d) % 360;
    const ce = Math.cos(EPS * DEG), se = Math.sin(EPS * DEG);
    const spin = rotZ(gmst * DEG), toSun = rotZ(-sunLon * DEG);
    const toEcliptic = [[1, 0, 0], [0, ce, se], [0, -se, ce]];
    const cols = [0, 1, 2].map((i) => mulMV(toSun, mulMV(toEcliptic, [spin[0][i], spin[1][i], spin[2][i]])));
    return [0, 1, 2].map((row) => [cols[0][row], cols[1][row], cols[2][row]]);
  }

  function disc(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function ring(ctx, x, y, r, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // A small body: a disc lit from the right.
  function tiny(ctx, x, y, r, day, night) {
    disc(ctx, x, y, r, night);
    ctx.fillStyle = day;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
  }
  function text(ctx, W, str, x, y, align = 'center', color = 'rgba(210,222,245,0.9)', size = 11) {
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const w = ctx.measureText(str).width;
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ctx.fillStyle = color;
    ctx.fillText(str, clamp(left, 4, Math.max(4, W - w - 4)), y);
  }
  function arrow(ctx, x1, y1, x2, y2, color) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 8 * Math.cos(a - 0.45), y2 - 8 * Math.sin(a - 0.45));
    ctx.lineTo(x2 - 8 * Math.cos(a + 0.45), y2 - 8 * Math.sin(a + 0.45));
    ctx.fill();
  }
  // A shadow going left from x0 (half-height r0) through x1 (half-height r1) and on to x2.
  function cone(ctx, x0, y, r0, x1, r1, x2, color) {
    const r2 = Math.max(0, r0 + (r1 - r0) * (x0 - x2) / (x0 - x1));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x0, y - r0);
    ctx.lineTo(x2, y - r2);
    ctx.lineTo(x2, y + r2);
    ctx.lineTo(x0, y + r0);
    ctx.closePath();
    ctx.fill();
  }

  // ---------- Side view ----------

  function drawSide(sky) {
    const p = prepare(sideC);
    if (!p) return;
    const { ctx, W, H } = p;
    Sphere.drawSpace(ctx, W, H);

    const real = state.trueScale;
    const aRE = real ? sky.dist / RE_KM : EASY_A;       // drawn Earth-Moon distance, in Earth radii
    const rE = real ? W / 135 : Math.min(H * 0.078, W / 23);
    const A = aRE * rE;
    const cx = W / 2 - (real ? W * 0.015 : rE * 0.4), cy = H / 2;
    const rM = Math.max(real ? 0.6 : 3, MOON_R * rE);
    const lat = state.flat ? 0 : sky.lat;
    const e = sky.elong * DEG;
    const heightPx = (deg) => deg * DEG * (sky.dist / RE_KM) * rE;   // heights are always true
    const formula = (phi) => (state.flat ? 0 : TILT * Math.sin((phi + sky.sunLon - sky.node) * DEG));
    const fix = lat - formula(sky.elong);
    const orbitY = (phi) => cy - heightPx(formula(phi) + fix * Math.cos((phi - sky.elong) * DEG / 2) ** 2);
    const mx = cx + A * Math.cos(e), my = cy - heightPx(lat);
    const behind = Math.sin(e) > 0;

    const solar = nearestOf(state.t, 'solar');
    const lunar = nearestOf(state.t, 'lunar');
    const sunSpot = Sky.shadow(state.t, 'solar', state.flat);
    const moonSpot = Sky.shadow(state.t, 'lunar', state.flat);
    // Is an eclipse going on at this very moment?
    const solarHit = !!solar.type && Math.cos(e) > 0.9 && Math.hypot(sunSpot.x, sunSpot.y) < 1 + solar.penumbra;
    const lunarHit = !!lunar.type && Math.cos(e) < -0.9 && Math.hypot(moonSpot.x, moonSpot.y) < lunar.penumbra + lunar.moonR;

    // Sunlight from the right
    const xEnd = Math.min(W - 26, cx + A + rE * 1.2);
    const gap = Math.max(16, 2.3 * rE);
    for (const k of [-2, -1, 1, 2]) arrow(ctx, W - 6, cy + k * gap, xEnd, cy + k * gap, 'rgba(255,212,59,0.75)');
    text(ctx, W, t('Sunlight'), W - 6, cy + 2 * gap + 12, 'right', YELLOW);

    // The flat line: the plane of Earth's path around the Sun
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, cy);
    ctx.lineTo(W - 4, cy);
    ctx.stroke();
    text(ctx, W, t("Flat line: Earth's path"), 6, H - 12, 'left', 'rgba(210,222,245,0.65)');

    // Earth's shadow, towards the left
    const far = cx - A - 1.8 * rE;
    cone(ctx, cx, cy, rE, cx - A, lunar.penumbra * rE, far, 'rgba(120,130,170,0.25)');
    cone(ctx, cx, cy, rE, cx - A, lunar.umbra * rE, far, 'rgba(0,0,0,0.85)');
    ctx.strokeStyle = 'rgba(190,200,230,0.35)';
    ctx.lineWidth = 1;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + s * rE);
      ctx.lineTo(cx - A, cy + s * lunar.umbra * rE);
      ctx.stroke();
    }

    const orbit = (from, to, alpha) => {
      ctx.strokeStyle = `rgba(170,195,245,${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let phi = from; phi <= to; phi += 3) {
        const x = cx + A * Math.cos(phi * DEG), y = orbitY(phi);
        if (phi === from) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    // The Moon's shadow, towards the left
    const moonShadow = () => {
      const um = Math.abs(solar.umbra) * rE, pen = solar.penumbra * rE;
      cone(ctx, mx, my, rM, mx - A, pen, mx - A - 1.5 * rE, 'rgba(120,130,170,0.28)');
      cone(ctx, mx, my, rM, mx - A, Math.max(0.6, um), mx - A - 0.2 * rE, 'rgba(0,0,0,0.9)');
      ctx.strokeStyle = 'rgba(190,200,230,0.4)';
      ctx.lineWidth = 1;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(mx, my + s * rM);
        ctx.lineTo(mx - A, my + s * Math.max(0.6, um));
        ctx.stroke();
      }
    };

    const moon = () => {
      if (rM >= 4) {
        const facing = rotZ((sky.elong + 180) * DEG);
        Sphere.render(ctx, mx, my, rM, SIDE_CAM, facing, SUN, dpr, moonSurface.shade);
      } else {
        tiny(ctx, mx, my, rM, '#e4e4e4', '#55585f');
      }
      if (lunarHit) {
        if (Math.hypot(moonSpot.x, moonSpot.y) < lunar.umbra) disc(ctx, mx, my, rM, COPPER);
        else disc(ctx, mx, my, rM, 'rgba(10,10,20,0.3)');
      }
    };

    orbit(0, 180, 0.3);              // the back half
    moonShadow();
    if (behind) moon();

    if (rE >= 4) Sphere.render(ctx, cx, cy, rE, SIDE_CAM, earthMatrix(state.t, sky.sunLon), SUN, dpr, earthSurface);
    else tiny(ctx, cx, cy, Math.max(2, rE), '#4a90e2', '#12305a');

    if (solarHit) {
      // The shadow lands on Earth.
      const y = cy - sunSpot.y * rE;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2, rE), 0, Math.PI * 2);
      ctx.clip();
      disc(ctx, cx + rE * 0.75, y, solar.penumbra * rE, 'rgba(0,0,0,0.4)');
      if (solar.type !== 'partial') disc(ctx, cx + rE * 0.8, y, Math.max(2, Math.abs(solar.umbra) * rE), '#000');
      ctx.restore();
    }

    orbit(180, 360, 0.75);           // the front half
    if (!behind) moon();
    if (rM < 4) ring(ctx, mx, my, rM + 4, 'rgba(255,255,255,0.45)', 1);

    text(ctx, W, t('Earth'), cx, cy + Math.max(rE, 3) + 12);
    text(ctx, W, t('Moon'), mx, my - rM - 12);

    if (solarHit || lunarHit) {
      const hit = solarHit ? solar : lunar;
      ring(ctx, solarHit ? cx : mx, solarHit ? cy : my, (solarHit ? Math.max(rE, 3) : rM) + 7, YELLOW, 3);
      text(ctx, W, typeName(hit), W / 2, 16, 'center', YELLOW, 16);
    }
    if (state.flat) text(ctx, W, t('Imaginary: no tilt'), 8, H - 30, 'left', '#ffd60a', 14);
  }

  // ---------- Close-up ----------

  const CLOSE_WINDOW = 5 * HOUR;

  function drawClose(line) {
    // Near the line-up the picture follows the clock; otherwise it shows the line-up itself.
    const tc = Math.abs(state.t - line.t) < CLOSE_WINDOW ? state.t : line.t;
    const solar = line.kind === 'solar';
    const caption = solar
      ? t("New Moon, {d} at {time} UTC. Earth as the Sun sees it, with the Moon's shadow: dim in the big circle, darkest at the dot.", { d: dateText(tc), time: timeText(tc) })
      : t("Full Moon, {d} at {time} UTC. The Moon crossing the sky near Earth's shadow. North is up, and the Moon moves from right to left.", { d: dateText(tc), time: timeText(tc) });
    setText($('close-caption'), (state.flat ? t('Imaginary:') + ' ' : '') + caption);

    const p = prepare(closeC);
    if (!p) return;
    const { ctx, W, H } = p;
    Sphere.drawSpace(ctx, W, H);
    const cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) / 2 / (solar ? 1.75 : 1.9);      // pixels per Earth radius
    const e = line;
    const s = Sky.shadow(tc, line.kind, state.flat);
    const sky = Sky.at(tc);
    let x, y, r;

    if (solar) {
      Sphere.render(ctx, cx, cy, R, SUN_CAM, earthMatrix(tc, sky.sunLon), SUN, dpr, earthSurface);
      x = cx + s.x * R;
      y = cy - s.y * R;
      r = e.penumbra * R;
      disc(ctx, x, y, r, 'rgba(0,0,0,0.42)');
      ring(ctx, x, y, r, 'rgba(255,255,255,0.55)', 1);
      const u = Math.max(3, Math.abs(e.umbra) * R);
      disc(ctx, x, y, u, '#000');
      ring(ctx, x, y, u + 1.5, YELLOW, 1.5);
    } else {
      disc(ctx, cx, cy, e.penumbra * R, 'rgba(120,130,170,0.22)');
      ring(ctx, cx, cy, e.penumbra * R, 'rgba(190,200,230,0.6)', 1);
      disc(ctx, cx, cy, e.umbra * R, '#2a0f0a');
      ring(ctx, cx, cy, e.umbra * R, 'rgba(230,150,120,0.7)', 1);
      // On the side the Moon doesn't cross.
      text(ctx, W, t("Earth's shadow"), cx, cy + (s.y > 0 ? 1 : -1) * (e.umbra * R - 14));
      // East is to the left when we look at the sky with north up.
      x = cx - s.x * R;
      y = cy - s.y * R;
      r = MOON_R * R;
      const elong = 180;
      const cam = makeCamera([0, 1, 0], [0, 0, 1], 0);
      Sphere.render(ctx, x, y, r, cam, rotZ((elong + 180) * DEG), SUN, dpr, moonSurface.shade);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      disc(ctx, cx, cy, e.penumbra * R, 'rgba(10,8,20,0.25)');
      disc(ctx, cx, cy, e.umbra * R, COPPER);
      ctx.restore();
    }

    // Off the picture: point the way and say how far.
    if (x < -r / 2 || x > W + r / 2 || y < 0 || y > H) {
      const up = e.gamma > 0;
      const ax = clamp(x, 30, W - 30);
      arrow(ctx, ax, up ? 56 : H - 56, ax, up ? 8 : H - 8, YELLOW);
      if (!e.type) {
        const vars = { n: Site.num(gapKm(e)) };
        text(ctx, W, t(up ? '{n} km above' : '{n} km below', vars), ax, up ? 68 : H - 68, 'center', YELLOW, 14);
      }
    }
    text(ctx, W, t('North is up'), 8, 14, 'left');
    const verdict = e.type ? typeName(e) : Math.abs(tc - line.t) < HOUR ? t('Missed!') : '';
    text(ctx, W, verdict, W / 2, H - 14, 'center', e.type ? YELLOW : '#dfe5f2', 14);
  }

  // ---------- Year strip ----------

  const months = Site.monthNames('narrow');

  function drawYear(year) {
    const p = prepare(yearC);
    if (!p) return;
    const { ctx, W, H } = p;
    Sphere.drawSpace(ctx, W, H);
    const rows = [['solar', t('New Moons'), 34], ['lunar', t('Full Moons'), 72]];
    ctx.font = '600 11px system-ui, sans-serif';
    const left = Math.max(...rows.map((r) => ctx.measureText(r[1]).width)) + 18;
    const start = Date.UTC(year, 0, 1), span = Date.UTC(year + 1, 0, 1) - start;
    const xOf = (ms) => left + (ms - start) / span * (W - left - 10);

    for (let m = 0; m < 12; m++) {
      const x = xOf(Date.UTC(year, m, 1));
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x, 14, 1, H - 32);
      text(ctx, W, months[m], xOf(Date.UTC(year, m, 16)), H - 10);
    }
    for (const [kind, name, y] of rows) {
      text(ctx, W, name, 8, y, 'left');
      for (const e of lineUps(year)) {
        if (e.kind !== kind || yearOf(e.t) !== year) continue;
        const x = xOf(e.t);
        if (e.type) {
          disc(ctx, x, y, 7, kind === 'solar' ? YELLOW : '#ff7a45');
          ring(ctx, x, y, 9, '#fff', 1);
        } else {
          disc(ctx, x, y, 3, 'rgba(160,175,210,0.7)');
        }
      }
    }
    if (yearOf(state.t) === year) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(xOf(state.t) - 1, 8, 2, H - 26);
    }
  }

  let chipKey = '';
  function updateChips(year, line) {
    const key = `${year}|${state.flat}`;
    const box = $('chips');
    if (key !== chipKey) {
      chipKey = key;
      setText($('year-title'), state.flat ? `${year} (${t('imaginary')})` : String(year));
      box.replaceChildren(...lineUps(year).filter((e) => e.type && yearOf(e.t) === year).map((e) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = `${dateText(e.t)} · ${t(SHORT[e.kind][e.type])}`;
        b.dataset.t = e.t;
        b.addEventListener('click', () => jump(e));
        return b;
      }));
    }
    for (const b of box.children) {
      const on = String(+b.dataset.t === line.t && Math.abs(state.t - line.t) < DAY);
      if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on);
    }
  }

  // ---------- Readouts ----------

  function updateReadouts(sky, line) {
    setText($('r-when'), `${dateText(state.t)} · ${timeText(state.t)}`);
    setText($('r-moon'), Math.abs(wrap180(sky.elong)) < 7 ? t('New Moon')
      : Math.abs(wrap180(sky.elong - 180)) < 7 ? t('Full Moon') : t('On its way'));
    // The next two describe the nearest line-up, which may be some days away.
    const near = Math.abs(state.t - line.t) < DAY;
    setText($('r-shadow'), !near ? '–' : line.type ? t('Hit!')
      : t(line.gamma > 0 ? '{n} km above' : '{n} km below', { n: Site.num(gapKm(line)) }));
    setText($('r-type'), near && line.type ? typeName(line) : t('None'));
  }

  // ---------- Render and main loop ----------

  let savedYmd = ymd(state.t);
  function render() {
    const sky = Sky.at(state.t);
    const line = nearest(state.t);
    const year = yearOf(state.t);
    drawSide(sky);
    drawClose(line);
    drawYear(year);
    updateChips(year, line);
    updateReadouts(sky, line);
    setText($('play'), state.playing ? '⏸ ' + t('Pause') : t('▶ Play the months'));
    const v = ymd(state.t);
    if (v !== savedYmd && !state.playing && !state.anim) { savedYmd = v; Site.session.set('date', v); }
  }

  let raf = 0, lastTs = null;
  function run() {
    if (!raf) { lastTs = null; raf = requestAnimationFrame(frame); }
  }

  function advance(dt) {
    if (state.hold > 0) { state.hold -= dt; return false; }
    const near = nearest(state.t);
    const days = Math.abs(state.t - near.t) / DAY;
    const k = clamp((days - 0.5) / 1.5, 0, 1);
    const speed = 1.5 + 6.5 * k * k * (3 - 2 * k);
    let to = state.t + dt * speed * DAY;
    // Never jump over a line-up: stop exactly on it.
    const e = following(state.t);
    if (e && to >= e.t) {
      to = e.t;
      announce(e);
      count(e);
      if (e.type) state.hold = 2;
    }
    state.t = to;
    return true;
  }

  function frame(ts) {
    raf = 0;
    const dt = lastTs === null ? 0 : Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    let changed = true;
    if (state.anim) {
      const a = state.anim;
      if (a.start === null) a.start = ts;
      const k = Math.min(1, (ts - a.start) / 2500);
      state.t = k === 1 ? a.to.t : a.from + (a.to.t - a.from) * (1 - (1 - k) ** 2);
      if (k === 1) { state.anim = null; announce(a.to); }
    } else if (state.playing) {
      changed = advance(dt);
    }
    if (changed) render();
    if (state.playing || state.anim) raf = requestAnimationFrame(frame);
  }

  // ---------- Controls ----------

  function stop() {
    state.playing = false;
    state.anim = null;
    state.hold = 0;
  }

  function togglePlay() {
    const on = !state.playing;
    stop();
    state.playing = on;
    render();
    if (on) run();
  }

  function jump(e) {
    stop();
    state.t = e.t;
    announce(e);
    render();
  }

  function nextEclipse() {
    const from = state.anim ? state.anim.to.t : state.t;
    const e = Sky.nextEclipse(from, state.flat);
    if (!e) return;
    stop();
    if (reduced.matches) { jump(e); return; }
    $('msg').textContent = '';
    state.anim = { from: e.t - 4 * HOUR, to: e, start: null };
    state.t = state.anim.from;
    render();
    run();
  }

  $('play').addEventListener('click', togglePlay);
  Site.onSpace(togglePlay);
  $('next-eclipse').addEventListener('click', nextEclipse);

  $('no-tilt').addEventListener('change', (ev) => {
    stop();
    state.flat = ev.target.checked;
    $('imaginary').hidden = !state.flat;
    showCaption();
    $('msg').textContent = '';
    resetTally();
    render();
  });
  $('no-tilt').checked = false;

  function showCaption() {
    const real = state.trueScale;
    const n = Site.num(real ? 390 : Math.round(MEAN_DIST / RE_KM / EASY_A));
    let text;
    if (state.flat) {
      text = real
        ? t('True scale: distance and sizes are real, but the tilt is switched off.')
        : t('Easy view, not to scale: the Moon is really about {n} times farther away. The tilt is switched off.', { n });
    } else {
      text = real
        ? t('True scale: distance, sizes and the 5° tilt are all real. Earth is a tiny ball, and the Sun would be about {n} times farther away than the Moon.', { n })
        : t('Easy view, not to scale: the Moon is really about {n} times farther away, so the real tilt is only 5°. Sizes and heights are right compared with Earth.', { n });
    }
    setText($('side-caption'), text);
  }

  function setView(real) {
    state.trueScale = real;
    $('view-easy').setAttribute('aria-pressed', String(!real));
    $('view-true').setAttribute('aria-pressed', String(real));
    showCaption();
    render();
  }
  $('view-easy').addEventListener('click', () => setView(false));
  $('view-true').addEventListener('click', () => setView(true));

  for (const [id, step, label] of [['year-prev', -1, 'Previous year'], ['year-next', 1, 'Next year']]) {
    const b = $(id);
    b.setAttribute('aria-label', t(label));
    b.addEventListener('click', () => {
      stop();
      const d = new Date(state.t);
      d.setUTCFullYear(d.getUTCFullYear() + step);
      state.t = d.getTime();
      $('msg').textContent = '';
      render();
    });
  }

  const resizer = new ResizeObserver(() => render());
  [sideC, closeC, yearC].forEach((c) => resizer.observe(c));
  moonSurface.ready.then(render);
  showGuess();
  setView(false);
})();
