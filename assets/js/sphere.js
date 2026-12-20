// Shared 3D helpers for drawing lit spheres (Earth, Moon, …) on a 2D canvas.
// Vectors are [x, y, z] arrays; matrices are row-major 3×3 arrays of rows.
const Sphere = (() => {
  'use strict';

  const DEG = Math.PI / 180;
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // ---------- Vectors ----------

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mulMV = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
  const mulMtV = (m, v) => [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
  const surfacePoint = (lat, lon) => [
    Math.cos(lat * DEG) * Math.cos(lon * DEG),
    Math.cos(lat * DEG) * Math.sin(lon * DEG),
    Math.sin(lat * DEG),
  ];

  // Rotation about the z axis, as used for a body spinning on its axis.
  const rotZ = (angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
  };

  // An orthographic camera: right, up and towards-the-viewer unit vectors.
  // It looks along the plane `up0` is perpendicular to, raised by `elev` degrees.
  function makeCamera(right, up0, elev) {
    const toViewer = cross(right, up0);
    const up = add(scale(up0, Math.cos(elev * DEG)), scale(toViewer, -Math.sin(elev * DEG)));
    return { R: right, U: up, V: cross(right, up) };
  }

  // Where a point in the body's own frame lands on screen (z > 0: on the side facing us).
  // B2X turns body-frame vectors into world vectors.
  function projector(cx, cy, r, cam, B2X) {
    return (p) => {
      const w = mulMV(B2X, p);
      return { x: cx + r * dot(w, cam.R), y: cy - r * dot(w, cam.U), z: dot(w, cam.V) };
    };
  }

  // ---------- Per-pixel renderer ----------

  const buffers = new Map();

  // Draws a sphere of radius r at (cx, cy). For every visible pixel, shade(lat, lon, light, px, o)
  // writes the red, green and blue values at px[o..o+2]; lat/lon are in radians in the body's
  // own frame, and light is the cosine of the angle to the Sun (negative on the night side).
  function render(ctx, cx, cy, r, cam, B2X, sunDir, dpr, shade) {
    const rp = Math.max(4, Math.round(r * Math.min(dpr, 1.5)));
    const size = rp * 2;
    let buf = buffers.get(size);
    if (!buf) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const g = canvas.getContext('2d');
      buf = { canvas, g, img: g.createImageData(size, size) };
      buffers.set(size, buf);
    }
    // Work in the body's own frame, so each pixel gives latitude/longitude directly.
    const R = mulMtV(B2X, cam.R), U = mulMtV(B2X, cam.U), V = mulMtV(B2X, cam.V);
    const S = mulMtV(B2X, sunDir);
    const px = buf.img.data;
    for (let j = 0; j < size; j++) {
      const b = (rp - j - 0.5) / rp;
      for (let i = 0; i < size; i++) {
        const a = (i + 0.5 - rp) / rp;
        const d2 = a * a + b * b;
        const o = (j * size + i) * 4;
        if (d2 >= 1.0 + 2 / rp) { px[o + 3] = 0; continue; }
        const c = Math.sqrt(Math.max(0, 1 - d2));
        const nx = a * R[0] + b * U[0] + c * V[0];
        const ny = a * R[1] + b * U[1] + c * V[1];
        const nz = a * R[2] + b * U[2] + c * V[2];
        shade(Math.asin(clamp(nz, -1, 1)), Math.atan2(ny, nx), nx * S[0] + ny * S[1] + nz * S[2], px, o);
        px[o + 3] = 255 * clamp((1 - Math.sqrt(d2)) * rp + 0.5, 0, 1);
      }
    }
    buf.g.putImageData(buf.img, 0, 0);
    ctx.drawImage(buf.canvas, cx - r, cy - r, 2 * r, 2 * r);
  }

  // ---------- Surfaces ----------

  // Earth: ocean, land and ice from the LAND outlines (land.js), with a soft twilight band
  // centred on `twilight` (the light value at sunset).
  function earthShader(twilight) {
    const W = 1024, H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.beginPath();
    for (const ring of LAND) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = ((ring[i] + 180) / 360) * W;
        const y = ((90 - ring[i + 1]) / 180) * H;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    }
    g.fill('evenodd');
    const data = g.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 127 ? 1 : 0;

    const OCEAN_DAY = [40, 112, 192], LAND_DAY = [98, 160, 74], ICE_DAY = [232, 238, 244];
    const OCEAN_NIGHT = [8, 16, 38], LAND_NIGHT = [16, 24, 30], ICE_NIGHT = [30, 36, 48];
    const ICE_LAT = 62 * DEG;

    return (lat, lon, light, px, o) => {
      const col = Math.min(W - 1, ((lon / Math.PI + 1) * 0.5 * W) | 0);
      const row = Math.min(H - 1, ((0.5 - lat / Math.PI) * H) | 0);
      const isLand = mask[row * W + col] === 1;
      const icy = isLand && Math.abs(lat) > ICE_LAT;
      const day = isLand ? (icy ? ICE_DAY : LAND_DAY) : OCEAN_DAY;
      const night = isLand ? (icy ? ICE_NIGHT : LAND_NIGHT) : OCEAN_NIGHT;
      // Soft edge between day and night, centred where the Sun is just setting.
      const t = clamp((light - twilight + 0.06) / 0.12, 0, 1);
      const shade = 0.55 + 0.45 * Math.max(0, light);
      px[o] = night[0] + (day[0] * shade - night[0]) * t;
      px[o + 1] = night[1] + (day[1] * shade - night[1]) * t;
      px[o + 2] = night[2] + (day[2] * shade - night[2]) * t;
    };
  }

  // A surface from an equirectangular image (longitude −180…180 left to right, centred on 0).
  // Returns { ready: Promise, shade }. Until the image has loaded, shade paints plain grey.
  // `nightGlow` keeps the dark side faintly visible (e.g. earthshine on the Moon).
  function textureShader(url, nightGlow) {
    let tex = null, W = 0, H = 0;
    const ready = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        W = c.width = img.naturalWidth;
        H = c.height = img.naturalHeight;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        tex = g.getImageData(0, 0, W, H).data;
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    });
    const shade = (lat, lon, light, px, o) => {
      let r = 150, gr = 150, b = 150;
      if (tex) {
        const col = Math.min(W - 1, ((lon / Math.PI + 1) * 0.5 * W) | 0);
        const row = Math.min(H - 1, ((0.5 - lat / Math.PI) * H) | 0);
        const k = (row * W + col) * 4;
        r = tex[k]; gr = tex[k + 1]; b = tex[k + 2];
      }
      // Sharp-ish terminator: the Moon has no air to soften it.
      const t = clamp(light / 0.04 + 0.5, 0, 1) * (0.35 + 0.65 * Math.max(0, light) ** 0.5);
      const k2 = nightGlow + (1 - nightGlow) * t;
      px[o] = r * k2;
      px[o + 1] = gr * k2;
      px[o + 2] = b * k2;
    };
    return { ready, shade };
  }

  // ---------- Space background ----------

  // A fixed, random-looking starfield.
  const STARS = (() => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 140 }, () => [rnd(), rnd(), rnd() * 1.2 + 0.3, rnd() * 0.6 + 0.2]);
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

  return {
    DEG, clamp, dot, cross, scale, add, mulMV, mulMtV, surfacePoint, rotZ,
    makeCamera, projector, render, earthShader, textureShader, drawSpace,
  };
})();
