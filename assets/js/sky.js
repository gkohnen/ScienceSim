// Where the Sun and Moon are, and when their shadows cause eclipses. No drawing.
// Times are milliseconds since 1970 (UT), angles are degrees, distances are km.
//
// Sources: Jean Meeus, "Astronomical Algorithms" (2nd ed.), chapters 25 (Sun),
// 47 (Moon) and 54 (eclipses), with the series cut short. Earth's shadow on the Moon
// follows Danjon's rule. Good enough to say which eclipses happen and roughly when,
// not for timing them to the second.
const Sky = (() => {
  'use strict';

  const DEG = Math.PI / 180;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const DELTA_T = 70e3;           // ms that the astronomers' time scale (TD) runs ahead of UT
  const MINUTE = 6e4, HOUR = 36e5, DAY = 864e5;
  const ELONG_RATE = 12.190749 / DAY;   // average growth of the Sun–Moon angle, degrees per ms

  const AU = 149597870;           // km
  const EARTH_RADIUS = 6378.137;  // equatorial radius, km (BODIES only has the mean radius)
  const MOON_RADIUS = BODIES.moon.R;
  // NASA's eclipse value. BODIES has 695700 km, which changes one eclipse type between 2001 and 2100.
  const SUN_RADIUS = 696000;

  // Earth is slightly flattened, which these two numbers allow for (Meeus, chapter 54).
  const LIMB_SOLAR = 0.9972;      // how far from Earth's centre the Moon's shadow axis still hits
  const MEAN_FLAT = 0.99834;      // Earth's average radius as it casts its shadow
  const DANJON = 1.01;            // Earth's air makes its shadow look about 1 % bigger

  // The biggest terms of the Moon's motion (Meeus, table 47.A).
  // Columns: multiples of D, M, M', F; longitude (millionths of a degree); distance (metres).
  const LON_DIST = [
    [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
  ];
  // The Moon's distance north or south of the ecliptic (Meeus, table 47.B).
  // Columns: multiples of D, M, M', F; latitude (millionths of a degree).
  const LATITUDE = [
    [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
    [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  ];

  const mod360 = (x) => ((x % 360) + 360) % 360;

  // Positions of the Sun and Moon along the ecliptic (the plane of Earth's orbit), seen
  // from Earth. Longitudes are not wrapped, so they keep growing smoothly.
  // flat = true pretends that the Moon's orbit is not tilted.
  function position(t, flat) {
    const T = (t + DELTA_T - J2000) / DAY / 36525;                // centuries since 2000
    const D = (297.8501921 + 445267.1114034 * T) * DEG;           // mean elongation
    const M = (357.5291092 + 35999.0502909 * T) * DEG;            // Sun's mean anomaly
    const Mm = (134.9633964 + 477198.8675055 * T) * DEG;          // Moon's mean anomaly
    const F = (93.272095 + 483202.0175233 * T) * DEG;             // argument of latitude

    let lon = 0, r = 0, lat = 0;
    for (const [d, m, mm, f, l, c] of LON_DIST) {
      const a = d * D + m * M + mm * Mm + f * F;
      lon += l * Math.sin(a);
      r += c * Math.cos(a);
    }
    if (!flat) {
      for (const [d, m, mm, f, b] of LATITUDE) lat += b * Math.sin(d * D + m * M + mm * Mm + f * F);
    }

    const sunLon = 280.46646 + 36000.76983 * T
      + 1.914602 * Math.sin(M) + 0.019993 * Math.sin(2 * M) - 0.00569;
    const moonLon = 218.3164477 + 481267.88123421 * T + lon / 1e6;
    return {
      sunLon,
      moonLon,
      elong: mod360(moonLon - sunLon),
      lat: lat / 1e6,
      dist: 385000.56 + r / 1e3,
      sunDist: AU * (1.00014 - 0.01671 * Math.cos(M) - 0.00014 * Math.cos(2 * M)),
      // Where the tilted orbit crosses the ecliptic going north (average, slowly turning back).
      node: 125.0445479 - 0.0529538083 * T * 36525,
    };
  }

  const at = (t) => position(t, false);

  // ---------- New and full Moons ----------

  // Sun–Moon angle without wrapping: a whole multiple of 360 is a new Moon,
  // halfway between two of them is a full Moon.
  function angle(t) {
    const p = at(t);
    return p.moonLon - p.sunLon;
  }

  // The moment near `guess` when that angle equals `target`. The Moon's speed varies by
  // less than 20 % around the average, so each step gets much closer.
  function momentOfAngle(target, guess) {
    let t = guess;
    for (let i = 0; i < 30; i++) {
      const step = (target - angle(t)) / ELONG_RATE;
      t += step;
      if (Math.abs(step) < 10) break;
    }
    return t;
  }

  // ---------- Shadows ----------

  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

  // Where the shadow is at time t. Coordinates are centred on Earth, z towards ecliptic north.
  //   x, y:  how far the shadow misses, in Earth radii: x towards the east (the way the
  //          Moon travels), y towards the north
  //   gamma: the size of that miss, with the sign of y
  //   z:     distance along the shadow line from the body casting it to that closest point, km
  //   span:  distance from the Sun to the body casting the shadow, km
  function geometry(t, kind, flat) {
    const p = position(t, flat);
    const s = p.sunLon * DEG, l = p.moonLon * DEG, b = p.lat * DEG;
    const sun = [p.sunDist * Math.cos(s), p.sunDist * Math.sin(s), 0];
    const moon = [p.dist * Math.cos(b) * Math.cos(l), p.dist * Math.cos(b) * Math.sin(l), p.dist * Math.sin(b)];
    // `miss` runs from the shadow line to Earth's centre line, at right angles to the shadow.
    // `towards` points along that line from Earth to the side where the Moon is.
    let miss, z, span, towards;
    if (kind === 'solar') {
      // The line from the Sun through the Moon: how close does it pass to Earth's centre?
      const v = moon.map((x, i) => x - sun[i]);
      span = Math.hypot(...v);
      const u = v.map((x) => x / span);
      z = -dot(moon, u);
      miss = moon.map((x, i) => x + z * u[i]);
      towards = u.map((x) => -x);
    } else {
      // The line from the Sun through Earth: how close does the Moon come to it?
      span = p.sunDist;
      const u = sun.map((x) => -x / span);
      z = dot(moon, u);
      miss = moon.map((x, i) => x - z * u[i]);
      towards = u;
    }
    const flatLength = Math.hypot(towards[0], towards[1]);
    const east = [-towards[1] / flatLength, towards[0] / flatLength, 0];
    const north = [
      towards[1] * east[2] - towards[2] * east[1],
      towards[2] * east[0] - towards[0] * east[2],
      towards[0] * east[1] - towards[1] * east[0],
    ];
    const x = dot(miss, east) / EARTH_RADIUS, y = dot(miss, north) / EARTH_RADIUS;
    const gamma = Math.hypot(...miss) / EARTH_RADIUS * Math.sign(miss[2] || 1);
    return { x, y, gamma, z, span };
  }

  // The shadow's offset at any time t, for drawing it as it passes: see x and y above.
  // For 'solar' it is the Moon's shadow seen from Earth's centre; for 'lunar' it is the
  // Moon seen from the middle of Earth's shadow.
  function shadow(t, kind, flat = false) {
    const { x, y } = geometry(t, kind, flat);
    return { x, y };
  }

  // Moon's shadow on Earth. Radii are in Earth radii, at the distance of Earth's centre.
  function solarShadow({ gamma, z, span }) {
    const g = Math.abs(gamma);
    // Radius of the dark shadow at a distance from the Moon; negative past the tip of the cone.
    const umbraAt = (dist) => (MOON_RADIUS - dist * (SUN_RADIUS - MOON_RADIUS) / span) / EARTH_RADIUS;
    const umbra = umbraAt(z);
    const penumbra = (MOON_RADIUS + z * (SUN_RADIUS + MOON_RADIUS) / span) / EARTH_RADIUS;
    const central = g < LIMB_SOLAR;
    // Earth's surface bulges towards the Moon, so the shadow can be wider there than at the centre.
    const bulge = central ? Math.sqrt(1 - g * g) * EARTH_RADIUS : 0;

    let type = null;
    if (central) type = umbraAt(z - bulge) < 0 ? 'annular' : umbra < 0 ? 'hybrid' : 'total';
    else if (g < LIMB_SOLAR + Math.abs(umbra)) type = umbra > 0 ? 'total' : 'annular';
    else if (g < LIMB_SOLAR + penumbra) type = 'partial';

    // Partial: the share of the Sun's width that is covered. Total or annular: the Moon's
    // apparent size divided by the Sun's, as NASA's lists give it.
    let magnitude = null;
    if (type === 'partial') magnitude = (LIMB_SOLAR + penumbra - g) / (penumbra + umbra);
    else if (type) magnitude = (MOON_RADIUS / (z - bulge)) / (SUN_RADIUS / (span + z - bulge));

    return { type, umbra, penumbra, magnitude, umbralMagnitude: null };
  }

  // Earth's shadow on the Moon. Radii are in Earth radii, at the Moon's distance.
  function lunarShadow({ gamma, z, span }) {
    const g = Math.abs(gamma);
    const earth = DANJON * MEAN_FLAT;
    const umbra = earth - z * (SUN_RADIUS - EARTH_RADIUS) / span / EARTH_RADIUS;
    const penumbra = earth + z * (SUN_RADIUS + EARTH_RADIUS) / span / EARTH_RADIUS;
    const moonR = MOON_RADIUS / EARTH_RADIUS;
    // Magnitude: the share of the Moon's width that is inside the shadow.
    const inUmbra = (umbra + moonR - g) / (2 * moonR);
    const inPenumbra = (penumbra + moonR - g) / (2 * moonR);

    let type = null;
    if (inPenumbra > 0) type = inUmbra >= 1 ? 'total' : inUmbra > 0 ? 'partial' : 'penumbral';

    return {
      type, umbra, penumbra,
      magnitude: type ? inPenumbra : null,
      umbralMagnitude: type ? inUmbra : null,
    };
  }

  // Closest approach of the shadow around the new or full Moon at time `syzygy`.
  function approach(syzygy, kind, flat) {
    // Narrow down the moment with the smallest miss, within 4 hours of the new or full Moon.
    let lo = syzygy - 4 * HOUR, hi = syzygy + 4 * HOUR;
    const miss = (t) => Math.abs(geometry(t, kind, flat).gamma);
    for (let i = 0; i < 40; i++) {
      const a = lo + (hi - lo) * 0.382, b = lo + (hi - lo) * 0.618;
      if (miss(a) < miss(b)) hi = b; else lo = a;
    }
    const t = (lo + hi) / 2;
    const q = geometry(t, kind, flat);
    const cast = kind === 'solar' ? solarShadow(q) : lunarShadow(q);
    return { kind, t, syzygy, gamma: q.gamma, moonR: MOON_RADIUS / EARTH_RADIUS, ...cast };
  }

  // New and full Moons are numbered in half turns of the Sun–Moon angle:
  // even numbers are new Moons (solar eclipses), odd ones full Moons (lunar).
  function halfTurn(n, guess, flat) {
    const syzygy = momentOfAngle(n * 180, guess);
    return approach(syzygy, n % 2 ? 'lunar' : 'solar', flat);
  }

  // Closest approach around the new Moon ('solar') or full Moon ('lunar') nearest to t.
  function eclipseAt(t, kind, flat = false) {
    const offset = kind === 'solar' ? 0 : 180;
    const target = Math.round((angle(t) - offset) / 360) * 360 + offset;
    return approach(momentOfAngle(target, t), kind, flat);
  }

  // Every new and full Moon from t0 to t1, eclipse or not, in time order.
  function syzygies(t0, t1, flat = false) {
    const list = [], start = angle(t0);
    for (let n = Math.ceil(start / 180); ; n++) {
      const e = halfTurn(n, t0 + (n * 180 - start) / ELONG_RATE, flat);
      if (e.syzygy > t1) return list;
      if (e.syzygy >= t0) list.push(e);
    }
  }

  // The first eclipse whose greatest moment is more than a minute after t.
  function nextEclipse(t, flat = false) {
    const from = t - DAY, start = angle(from);
    // Eclipses are never more than about six months apart; 40 half turns is ample.
    const first = Math.ceil(start / 180);
    for (let n = first; n < first + 40; n++) {
      const e = halfTurn(n, from + (n * 180 - start) / ELONG_RATE, flat);
      if (e.type && e.t > t + MINUTE) return e;
    }
    return null;
  }

  return { at, shadow, eclipseAt, syzygies, nextEclipse };
})();
