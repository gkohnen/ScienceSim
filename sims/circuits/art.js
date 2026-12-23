// Drawing for the Circuit workshop. Canvas only: no DOM listeners and no translation
// (the only texts are digits, A B C and what the page passes in).
// A piece is drawn lying horizontally; upright() turns digits and signs back.
const Art = (() => {
  'use strict';

  const C = {
    bg: '#101523', point: '#8b96b0', gap: '#4a5670', ink: '#e8ecf8', dim: '#aab3c8',
    edge: '#4a2414', copper: '#d97b43', shine: '#ffc39a',
    yellow: '#ffd60a', metal: '#c9ced8', steel: '#7f889d', dark: '#1b2233', red: '#ff5a4a'
  };
  const TAU = Math.PI * 2;
  const BULB_UP = 0.17;       // glass centre above the wire, in S
  const FAST = 400 / 70 * 3;  // dot spacings per second at 1 A (400 px/s when S = 70)

  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const mod = x => ((x % 1) + 1) % 1;

  // ---------- small helpers ----------

  function line(ctx, color, w, pts) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  }

  function paint(ctx, fill, stroke, w) {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.stroke(); }
  }

  function disc(ctx, x, y, r, fill, stroke, w) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    paint(ctx, fill, stroke, w);
  }

  function box(ctx, x, y, w, h, r, fill, stroke, lw) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    paint(ctx, fill, stroke, lw);
  }

  function text(ctx, str, x, y, size, color, halo) {
    ctx.font = '700 ' + size.toFixed(1) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (halo) {
      ctx.strokeStyle = halo;
      ctx.lineWidth = size * 0.3;
      ctx.lineJoin = 'round';
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  // Runs fn at (x, y) of the piece, with "up" being up on the screen again.
  function upright(ctx, angle, x, y, fn) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-(angle || 0));
    fn();
    ctx.restore();
  }

  // Copper wire with a dark edge and a highlight; pts in pixels.
  function wire(ctx, pts, S) {
    line(ctx, C.edge, S * 0.11, pts);
    line(ctx, C.copper, S * 0.075, pts);
    line(ctx, C.shine, S * 0.02, pts);
  }

  function lead(ctx, S, o, from, to, y) {
    if (o.symbols) line(ctx, C.ink, S * 0.036, [from, y || 0, to, y || 0]);
    else wire(ctx, [from, y || 0, to, y || 0], S);
  }

  function leads(ctx, S, o, inner) {
    lead(ctx, S, o, -S / 2, -inner);
    lead(ctx, S, o, inner, S / 2);
  }

  // ---------- brightness ----------

  // 0 = looks dark, 1 = one bulb alone
  const shine = share => clamp((Math.sqrt(Math.max(0, share || 0)) - 0.142) / 0.858, 0, 1);

  function mix(a, b, t) {
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' +
      Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }

  // The halo around a lit bulb, centred on the glass.
  function halo(ctx, S, share) {
    const m = shine(share);
    if (m <= 0) return;
    const extra = clamp((share - 1) / 3, 0, 1);
    const r = S * (0.24 + 0.34 * m + 0.22 * extra);
    const g = ctx.createRadialGradient(0, 0, S * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,214,10,' + (0.25 + 0.6 * m).toFixed(3) + ')');
    g.addColorStop(0.55, 'rgba(255,200,10,' + (0.08 + 0.3 * m).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,190,0,0)');
    disc(ctx, 0, 0, r, g);
  }

  function rays(ctx, S, share) {
    const extra = clamp((share - 1) / 3, 0, 1);
    if (share < 1.5) return;
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * TAU / 8, r0 = S * 0.23, r1 = S * (0.27 + 0.1 * extra);
      line(ctx, '#ffe566', S * 0.028, [Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1]);
    }
  }

  // Where the glow of a bulb piece sits, relative to the middle of its gap.
  const glowCentre = (S, symbols, angle) => symbols ? [0, 0]
    : [Math.sin(angle) * BULB_UP * S, -Math.cos(angle) * BULB_UP * S];

  // ---------- bulb ----------

  function bulbGlass(ctx, x, y, r, share) {
    const m = shine(share), hot = clamp((share - 1) / 3, 0, 1);
    const fill = m < 0.55 ? mix([43, 56, 82], [240, 160, 30], m / 0.55) : mix([240, 160, 30], [255, 226, 80], (m - 0.55) / 0.45);
    disc(ctx, x, y, r, hot ? mix([255, 226, 80], [255, 253, 235], hot) : fill, C.metal, r * 0.12);
    // filament on its two supports
    const col = m > 0.45 ? '#7a3800' : m > 0 ? '#fff3c4' : '#98a3bd';
    line(ctx, col, r * 0.09, [x - r * 0.32, y + r * 0.85, x - r * 0.42, y - r * 0.05]);
    line(ctx, col, r * 0.09, [x + r * 0.32, y + r * 0.85, x + r * 0.42, y - r * 0.05]);
    line(ctx, col, r * 0.12, [x - r * 0.42, y - r * 0.05, x - r * 0.26, y - r * 0.3, x - r * 0.09, y,
      x + r * 0.09, y - r * 0.3, x + r * 0.26, y, x + r * 0.42, y - r * 0.05]);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, Math.PI * 1.1, Math.PI * 1.42);
    paint(ctx, null, 'rgba(255,255,255,0.75)', r * 0.13);
  }

  function bulbSymbol(ctx, x, y, r, share) {
    const m = shine(share);
    disc(ctx, x, y, r, m ? mix([16, 21, 35], [190, 150, 10], m) : C.bg, C.ink, r * 0.18);
    const d = r * 0.7;
    line(ctx, C.ink, r * 0.16, [x - d, y - d, x + d, y + d]);
    line(ctx, C.ink, r * 0.16, [x - d, y + d, x + d, y - d]);
  }

  function bulbOver(ctx, p, S, o) {
    if (o.symbols) {
      rays(ctx, S, o.glow);
      bulbSymbol(ctx, 0, 0, S * 0.19, o.glow);
    } else {
      const cy = -BULB_UP * S;
      ctx.save();
      ctx.translate(0, cy);
      rays(ctx, S, o.glow);
      ctx.restore();
      // screw base with its thread; the two wires are screwed onto its sides
      box(ctx, -S * 0.11, -S * 0.04, S * 0.22, S * 0.17, S * 0.035, C.metal, '#3c4358', S * 0.018);
      for (let i = 0; i < 3; i++) line(ctx, C.steel, S * 0.02, [-S * 0.095, S * (0.015 + 0.04 * i), S * 0.095, S * (-0.005 + 0.04 * i)]);
      box(ctx, -S * 0.05, S * 0.125, S * 0.1, S * 0.045, S * 0.02, C.steel);
      bulbGlass(ctx, 0, cy, S * 0.185, o.glow);
    }
    if (p.n) {
      const side = Math.abs(Math.sin(o.angle || 0)) > 0.7 ? -1 : 1;
      ctx.save();
      ctx.rotate(-(o.angle || 0));
      disc(ctx, side * S * 0.27, S * 0.26, S * 0.12, C.ink, C.bg, S * 0.025);
      text(ctx, String(p.n), side * S * 0.27, S * 0.267, S * 0.18, C.bg);
      ctx.restore();
    }
  }

  // ---------- battery ----------

  function sign(ctx, o, x, y, r, plus, color) {
    upright(ctx, o.angle, x, y, () => {
      line(ctx, color, r * 0.45, [-r, 0, r, 0]);
      if (plus) line(ctx, color, r * 0.45, [0, -r, 0, r]);
    });
  }

  function heat(ctx, S, o) {
    const hot = clamp(o.hot || 0, 0, 1);
    if (!hot) return;
    upright(ctx, o.angle, 0, 0, () => {
      const vert = Math.abs(Math.sin(o.angle || 0)) > 0.7;
      const top = vert ? -S * 0.34 : -S * (o.symbols ? 0.27 : 0.19);
      const t = (o.time || 0) * 5;
      ctx.globalAlpha *= 0.35 + 0.65 * hot;
      for (let i = -1; i <= 1; i++) {
        const x = i * S * 0.13;
        ctx.beginPath();
        ctx.moveTo(x, top);
        for (let j = 1; j <= 8; j++) ctx.lineTo(x + Math.sin(j * 1.4 - t + i) * S * 0.035, top - j * S * 0.022);
        ctx.lineCap = 'round';
        paint(ctx, null, '#ff7a45', S * 0.032);
      }
    });
  }

  function gauge(ctx, S, o) {
    if (o.charge == null || o.charge >= 0.999) return;
    const c = clamp(o.charge, 0, 1);
    upright(ctx, o.angle, 0, 0, () => {
      const vert = Math.abs(Math.sin(o.angle || 0)) > 0.7;
      const w = S * 0.4, h = S * 0.13;
      const x = vert ? S * 0.19 : -w / 2, y = vert ? -h / 2 : S * 0.21;
      const gx = vert ? x + S * 0.02 : x, gw = vert ? S * 0.26 : w;
      box(ctx, gx, y, gw, h, h * 0.25, C.bg, C.ink, S * 0.022);
      if (c > 0.02) box(ctx, gx + S * 0.025, y + S * 0.025, (gw - S * 0.05) * c, h - S * 0.05, S * 0.01,
        c > 0.5 ? '#5ed16a' : c > 0.2 ? C.yellow : C.red);
    });
  }

  function batteryOver(ctx, p, S, o) {
    const d = p.f ? -1 : 1;   // the side of the plus end
    const hot = clamp(o.hot || 0, 0, 1);
    if (o.symbols) {
      if (hot) disc(ctx, 0, 0, S * 0.3, 'rgba(255,70,40,' + (0.4 * hot).toFixed(3) + ')');
      line(ctx, C.ink, S * 0.036, [d * S * 0.07, -S * 0.23, d * S * 0.07, S * 0.23]);
      line(ctx, C.ink, S * 0.09, [-d * S * 0.07, -S * 0.1, -d * S * 0.07, S * 0.1]);
      sign(ctx, o, d * S * 0.19, -S * 0.17, S * 0.055, true, C.ink);
      sign(ctx, o, -d * S * 0.19, -S * 0.17, S * 0.055, false, C.ink);
    } else {
      const x0 = -S * 0.34, len = S * 0.64, h = S * 0.3;
      ctx.save();
      ctx.scale(d, 1);
      box(ctx, x0 + len - 1, -S * 0.065, S * 0.065, S * 0.13, S * 0.015, C.metal, '#3c4358', S * 0.015);
      box(ctx, x0, -h / 2, len, h, S * 0.05, '#3d7bd9', '#0b1d3d', S * 0.02);
      box(ctx, x0 + len * 0.64, -h / 2, len * 0.36, h, S * 0.05, '#e8b04a', '#0b1d3d', S * 0.02);
      box(ctx, x0, -h / 2, S * 0.05, h, S * 0.02, C.metal);
      box(ctx, x0 + S * 0.05, -h * 0.34, len - S * 0.1, h * 0.14, h * 0.07, 'rgba(255,255,255,0.35)');
      if (hot) box(ctx, x0, -h / 2, len, h, S * 0.05, 'rgba(255,45,25,' + (0.65 * hot).toFixed(3) + ')');
      ctx.restore();
      sign(ctx, o, d * S * 0.185, 0, S * 0.06, true, '#2a1600');
      sign(ctx, o, -d * S * 0.19, 0, S * 0.06, false, '#ffffff');
    }
    heat(ctx, S, o);
    gauge(ctx, S, o);
  }

  // ---------- switch ----------

  function switchUnder(ctx, p, S, o) {
    const x = S * 0.23, a = p.on ? 0 : -0.62, len = x * 2;
    const ex = -x + len * Math.cos(a), ey = len * Math.sin(a);
    if (o.symbols) {
      leads(ctx, S, o, x);
      line(ctx, C.ink, S * 0.045, [-x, 0, ex, ey]);
      disc(ctx, -x, 0, S * 0.055, C.bg, C.ink, S * 0.032);
      disc(ctx, x, 0, S * 0.055, C.bg, C.ink, S * 0.032);
      return;
    }
    box(ctx, -S * 0.32, -S * 0.08, S * 0.64, S * 0.2, S * 0.06, '#39435e', '#616d8c', S * 0.018);
    leads(ctx, S, o, x);
    line(ctx, '#596178', S * 0.11, [-x, 0, ex, ey]);
    line(ctx, '#e3e7f0', S * 0.065, [-x, 0, ex, ey]);
  }

  // the posts and the red handle lie over the dots, so that open or closed stays clear
  function switchOver(ctx, p, S, o) {
    if (o.symbols) return;
    const x = S * 0.23, a = p.on ? 0 : -0.62, at = x * 2 - S * 0.13;
    const hx = -x + at * Math.cos(a), hy = at * Math.sin(a);
    const tip = [hx, hy, hx + Math.cos(a) * S * 0.07, hy + Math.sin(a) * S * 0.07];
    line(ctx, '#7c1d16', S * 0.135, tip);
    line(ctx, C.red, S * 0.095, tip);
    for (const s of [-1, 1]) disc(ctx, s * x, 0, S * 0.062, '#e8b04a', '#6b4a12', S * 0.02);
  }

  // ---------- fuse ----------

  function fuseSymbol(ctx, p, S, o) {
    const w = S * 0.27, h = S * 0.12, m = clamp(o.melting || 0, 0, 1);
    box(ctx, -w, -h, w * 2, h * 2, 1, C.bg, C.ink, S * 0.036);
    if (p.melted) {
      lead(ctx, S, o, -w, -S * 0.11);
      lead(ctx, S, o, S * 0.11, w);
      line(ctx, '#ff8a3d', S * 0.028, [-S * 0.035, -S * 0.06, S * 0.035, S * 0.06]);
      line(ctx, '#ff8a3d', S * 0.028, [-S * 0.035, S * 0.06, S * 0.035, -S * 0.06]);
    } else {
      line(ctx, m ? mix([232, 236, 248], [255, 110, 30], Math.min(1, m * 1.5)) : C.ink, S * (0.036 + 0.02 * m), [-w, 0, w, 0]);
    }
  }

  function fuseOver(ctx, p, S, o) {
    if (o.symbols) { fuseSymbol(ctx, p, S, o); return; }
    const w = S * 0.3, h = S * 0.125, m = p.melted ? 0 : clamp(o.melting || 0, 0, 1);
    if (m) disc(ctx, 0, 0, S * (0.2 + 0.14 * m), 'rgba(255,120,30,' + (0.35 * m).toFixed(3) + ')');
    box(ctx, -w, -h, w * 2, h * 2, h * 0.7, p.melted ? 'rgba(70,62,66,0.85)' : 'rgba(150,205,255,0.2)', '#9fc4ea', S * 0.022);
    if (p.melted) {
      // the two stumps, each with a melted bead, and soot between them
      disc(ctx, 0, S * 0.015, S * 0.075, 'rgba(10,8,8,0.75)');
      for (const s of [-1, 1]) {
        line(ctx, '#d5d9e2', S * 0.028, [s * w * 0.75, 0, s * S * 0.14, S * 0.01, s * S * 0.085, S * 0.06]);
        disc(ctx, s * S * 0.085, S * 0.062, S * 0.028, '#d5d9e2');
      }
    } else {
      const sag = m * S * 0.07;
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(0, sag * 2, w, 0);
      ctx.lineCap = 'round';
      paint(ctx, null, m ? mix([230, 233, 240], [255, 130, 25], Math.min(1, m * 1.6)) : '#e6e9f0', S * (0.028 + 0.025 * m));
      if (m > 0.5) disc(ctx, 0, sag, S * 0.03 * m, '#ffe08a');
    }
    for (const s of [-1, 1]) {
      box(ctx, s * w - S * 0.055, -h - S * 0.012, S * 0.11, h * 2 + S * 0.024, S * 0.025, C.metal, '#3c4358', S * 0.018);
    }
    line(ctx, 'rgba(255,255,255,0.45)', S * 0.022, [-w * 0.65, -h * 0.58, w * 0.65, -h * 0.58]);
  }

  // ---------- meter ----------

  function meterOver(ctx, p, S, o) {
    const str = o.reading == null ? '' : String(o.reading);
    if (o.symbols) {
      disc(ctx, 0, 0, S * 0.2, C.bg, C.ink, S * 0.036);
      upright(ctx, o.angle, 0, 0, () => text(ctx, 'A', 0, S * 0.012, S * 0.24, C.ink));
      if (!str) return;
      ctx.save();
      ctx.rotate(-(o.angle || 0));
      const vert = Math.abs(Math.sin(o.angle || 0)) > 0.7, side = o.side === 1 ? 1 : -1;
      const size = S * 0.16;
      ctx.font = '700 ' + size.toFixed(1) + 'px system-ui, sans-serif';
      const x = vert ? side * (S * 0.23 + ctx.measureText(str).width / 2) : 0;
      text(ctx, str, x, vert ? 0 : S * 0.32, size, C.yellow, C.bg);
      ctx.restore();
      return;
    }
    disc(ctx, 0, 0, S * 0.29, '#596383', '#aeb8d0', S * 0.028);
    disc(ctx, 0, 0, S * 0.245, '#f4f6fb');
    upright(ctx, o.angle, 0, 0, () => {
      const cut = str.lastIndexOf(' ') < 0 ? str.length : str.lastIndexOf(' ');
      const num = str.slice(0, cut), unit = str.slice(cut + 1) || 'mA';
      if (!num) {
        text(ctx, 'A', 0, S * 0.015, S * 0.25, '#1b2233');
        return;
      }
      const size = S * (num.length > 3 ? 0.17 : 0.21);
      text(ctx, num, 0, -S * 0.04, size, '#111827');
      text(ctx, unit, 0, S * 0.12, S * 0.13, '#44506e');
    });
  }

  // ---------- objects ----------

  // Each drawing fills about -0.2 S .. 0.2 S between the two clips.
  const THINGS = {
    coin(ctx, S) {
      disc(ctx, 0, 0, S * 0.22, '#f2c14e', '#8a6410', S * 0.025);
      disc(ctx, 0, 0, S * 0.165, null, '#b8861c', S * 0.022);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5 - Math.PI / 2, r = S * (i % 2 ? 0.045 : 0.105);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      paint(ctx, '#c9931f');
    },
    wood(ctx, S) {
      box(ctx, -S * 0.26, -S * 0.085, S * 0.52, S * 0.17, S * 0.05, '#b57a42', '#5c3515', S * 0.022);
      line(ctx, '#7d4d22', S * 0.016, [-S * 0.2, -S * 0.035, -S * 0.02, -S * 0.025, S * 0.17, -S * 0.045]);
      line(ctx, '#7d4d22', S * 0.016, [-S * 0.17, S * 0.035, S * 0.03, S * 0.045, S * 0.2, S * 0.025]);
      disc(ctx, S * 0.07, S * 0.005, S * 0.022, '#6b3f1a');
    },
    clip(ctx, S) {
      ctx.beginPath();
      ctx.moveTo(-S * 0.13, S * 0.04);
      ctx.lineTo(S * 0.15, S * 0.04);
      ctx.arc(S * 0.15, -S * 0.02, S * 0.06, Math.PI / 2, -Math.PI / 2, true);
      ctx.lineTo(-S * 0.17, -S * 0.08);
      ctx.arc(-S * 0.17, S * 0.015, S * 0.095, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(S * 0.18, S * 0.11);
      ctx.lineCap = 'round';
      paint(ctx, null, '#3f4760', S * 0.055);
      paint(ctx, null, '#e3e8f4', S * 0.03);
    },
    plastic(ctx, S) {
      box(ctx, -S * 0.27, -S * 0.11, S * 0.54, S * 0.22, S * 0.025, 'rgba(60,220,200,0.75)', '#b6fff3', S * 0.02);
      for (let i = -5; i <= 5; i++) {
        line(ctx, '#0b4a45', S * 0.014, [i * S * 0.045, -S * 0.1, i * S * 0.045, -S * (i % 2 ? 0.055 : 0.02)]);
      }
      disc(ctx, S * 0.19, S * 0.045, S * 0.024, C.bg);
    },
    lead(ctx, S) {
      box(ctx, -S * 0.27, -S * 0.038, S * 0.46, S * 0.076, S * 0.012, '#6d7280', '#d8dce6', S * 0.016);
      ctx.beginPath();
      ctx.moveTo(S * 0.19, -S * 0.038);
      ctx.lineTo(S * 0.28, 0);
      ctx.lineTo(S * 0.19, S * 0.038);
      ctx.closePath();
      paint(ctx, '#4b4f5a', '#d8dce6', S * 0.016);
      line(ctx, '#c3c7d2', S * 0.015, [-S * 0.2, -S * 0.012, S * 0.15, -S * 0.012]);
    },
    rubber(ctx, S) {
      box(ctx, -S * 0.22, -S * 0.12, S * 0.44, S * 0.24, S * 0.055, '#ff8fa3', '#8d2f45', S * 0.022);
      box(ctx, S * 0.04, -S * 0.12, S * 0.18, S * 0.24, S * 0.055, '#4f7fe0', '#1d3470', S * 0.022);
      line(ctx, 'rgba(255,255,255,0.55)', S * 0.025, [-S * 0.17, -S * 0.07, -S * 0.02, -S * 0.07]);
    },
    foil(ctx, S) {
      const pts = [-0.24, -0.04, -0.14, -0.13, -0.03, -0.09, 0.09, -0.14, 0.23, -0.05, 0.19, 0.05, 0.24, 0.1,
        0.08, 0.13, -0.05, 0.09, -0.17, 0.14, -0.21, 0.05];
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) ctx.lineTo(pts[i] * S, pts[i + 1] * S);
      ctx.closePath();
      paint(ctx, '#cfd5df', '#616a80', S * 0.018);
      for (const [a, b, c, d, col] of [[-0.14, -0.12, -0.05, 0.02, '#8e97ab'], [-0.05, 0.02, 0.09, -0.13, '#ffffff'],
        [-0.05, 0.02, 0.08, 0.11, '#8e97ab'], [0.08, 0.02, 0.21, -0.03, '#ffffff'], [-0.2, 0.05, -0.05, 0.02, '#ffffff'],
        [-0.05, 0.02, 0.08, 0.02, '#aab2c4']]) line(ctx, col, S * 0.018, [a * S, b * S, c * S, d * S]);
    },
    glass(ctx, S) {
      disc(ctx, 0, 0, S * 0.19, 'rgba(120,200,255,0.5)', '#d5efff', S * 0.022);
      ctx.beginPath();
      ctx.moveTo(-S * 0.12, S * 0.07);
      ctx.bezierCurveTo(-S * 0.02, -S * 0.12, S * 0.02, S * 0.14, S * 0.13, -S * 0.07);
      ctx.lineCap = 'round';
      paint(ctx, null, '#ff7ab8', S * 0.05);
      disc(ctx, -S * 0.07, -S * 0.085, S * 0.038, '#ffffff');
    }
  };

  // A crocodile clip biting towards the middle; s = which side it sits on.
  function clip(ctx, S, s) {
    ctx.save();
    ctx.scale(s, 1);
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(S * 0.39, k * S * 0.02);
      ctx.lineTo(S * 0.37, k * S * 0.085);
      ctx.lineTo(S * 0.19, k * S * 0.055);
      ctx.lineTo(S * 0.205, k * S * 0.022);
      ctx.lineTo(S * 0.23, k * S * 0.04);
      ctx.lineTo(S * 0.255, k * S * 0.015);
      ctx.lineTo(S * 0.285, k * S * 0.02);
      ctx.closePath();
      paint(ctx, C.metal, '#3c4358', S * 0.018);
    }
    box(ctx, S * 0.33, -S * 0.06, S * 0.09, S * 0.12, S * 0.03, '#c73a2c', '#5e140d', S * 0.018);
    ctx.restore();
  }

  function objectOver(ctx, p, S, o) {
    if (o.symbols) {
      box(ctx, -S * 0.21, -S * 0.17, S * 0.42, S * 0.34, S * 0.02, C.bg, C.ink, S * 0.036);
      upright(ctx, o.angle, 0, 0, () => text(ctx, '?', 0, S * 0.015, S * 0.25, C.ink));
      return;
    }
    const draw = THINGS[p.obj];
    if (draw) draw(ctx, S);
    else text(ctx, '?', 0, 0, S * 0.3, C.ink);
    clip(ctx, S, -1);
    clip(ctx, S, 1);
  }

  // ---------- one piece ----------

  // Two layers, so that the dots can run between them.
  function under(ctx, p, S, o) {
    switch (p.t) {
      case 'wire': lead(ctx, S, o, -S / 2, S / 2); break;
      case 'bulb': leads(ctx, S, o, o.symbols ? S * 0.19 : S * 0.1); break;
      case 'battery': leads(ctx, S, o, o.symbols ? S * 0.07 : S * 0.31); break;
      case 'switch': switchUnder(ctx, p, S, o); break;
      case 'fuse': leads(ctx, S, o, S * 0.27); break;
      case 'meter': leads(ctx, S, o, S * (o.symbols ? 0.2 : 0.27)); break;
      case 'object': leads(ctx, S, o, o.symbols ? S * 0.21 : S * 0.38); break;
    }
  }

  const OVER = { switch: switchOver, bulb: bulbOver, battery: batteryOver, fuse: fuseOver, meter: meterOver, object: objectOver };

  function piece(ctx, p, S, o) {
    o = o || {};
    ctx.save();
    if (p.t === 'bulb' && o.glow) {
      const y = o.symbols ? 0 : -BULB_UP * S;
      ctx.translate(0, y);
      halo(ctx, S, o.glow);
      ctx.translate(0, -y);
    }
    under(ctx, p, S, o);
    if (OVER[p.t]) OVER[p.t](ctx, p, S, o);
    ctx.restore();
  }

  // ---------- board geometry ----------

  function view(W, dpr) {
    const S = W / 4.9, M = 0.45 * S;
    return { W, H: 2 * M + 3 * S, S, M, dpr: dpr || 1 };
  }

  const xy = (v, x, y) => [v.M + x * v.S, v.M + y * v.S];

  function gapAt(v, px, py) {
    const x = (px - v.M) / v.S, y = (py - v.M) / v.S;
    const hx = clamp(Math.floor(x), 0, Board.NX - 2), hy = clamp(Math.round(y), 0, Board.NY - 1);
    const vx = clamp(Math.round(x), 0, Board.NX - 1), vy = clamp(Math.floor(y), 0, Board.NY - 2);
    const dh = Math.hypot(x - hx - 0.5, y - hy), dv = Math.hypot(x - vx, y - vy - 0.5);
    if (Math.min(dh, dv) >= 0.62) return null;
    return dh <= dv ? Board.key(hx, hy, 'h') : Board.key(vx, vy, 'v');
  }

  function pointAt(v, px, py) {
    const a = Math.round((px - v.M) / v.S), b = Math.round((py - v.M) / v.S);
    if (a < 0 || b < 0 || a >= Board.NX || b >= Board.NY) return null;
    const [x, y] = xy(v, a, b);
    return Math.hypot(px - x, py - y) < v.S * 0.4 ? b * Board.NX + a : null;
  }

  // middle and direction of a gap
  function place(v, key) {
    const [a, b] = Board.ends(key), p = Board.point(a), q = Board.point(b);
    const [x1, y1] = xy(v, p.x, p.y), [x2, y2] = xy(v, q.x, q.y);
    return { a, b, x1, y1, x2, y2, x: (x1 + x2) / 2, y: (y1 + y2) / 2, angle: x1 === x2 ? Math.PI / 2 : 0, col: p.x };
  }

  // ---------- moving dots ----------

  // phases[key]: where the first dot of that piece is, in dot spacings (0..1), measured from node a.
  // Pieces that carry the same current share one distance travelled, so their dots stay in step.
  function advance(phases, result, dt) {
    const list = [];
    for (const k in result.I) {
      const i = Math.abs(result.I[k]);
      if (i > 1e-6) list.push([i, k]);
    }
    list.sort((p, q) => p[0] - q[0]);
    let last = -1, t = 0;
    for (const [i, k] of list) {
      const back = result.I[k] < 0;
      if (i - last > 1e-6 + last * 1e-6) {
        const was = phases[k] || 0;
        t = mod((back ? -was : was) + Math.min(i, 1) * FAST * (dt || 0));
      }
      last = i;
      phases[k] = back ? mod(-t) : t;
    }
  }

  // Filled from the bottom like a glass, so that "half full" looks half full.
  function dot(ctx, x, y, S, level) {
    const r = S * 0.07;
    disc(ctx, x, y, r, C.bg, C.yellow, S * 0.021);
    if (level < 0.03) return;
    const a = Math.asin(1 - 2 * Math.min(1, level));
    ctx.beginPath();
    ctx.arc(x, y, r, a, Math.PI - a);
    ctx.fillStyle = C.yellow;
    ctx.fill();
  }

  // A small arrow for reduced motion: more heads for a bigger current.
  function arrow(ctx, x, y, angle, S, amps, level) {
    const n = amps < 0.1 ? 1 : amps < 0.25 ? 2 : 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    for (let j = 0; j < n; j++) {
      const c = (j - (n - 1) / 2) * S * 0.065;
      const pts = [c - S * 0.035, -S * 0.07, c + S * 0.035, 0, c - S * 0.035, S * 0.07];
      line(ctx, C.bg, S * 0.065, pts);
      line(ctx, level > 0.5 ? C.yellow : '#fff0a0', S * 0.028, pts);
    }
    ctx.restore();
  }

  function gapDots(ctx, v, g, i, phase, la, lb, calm) {
    const S = v.S;
    if (calm) {
      const angle = g.angle + (i < 0 ? Math.PI : 0);
      for (const u of [0.13, 0.87]) {
        arrow(ctx, g.x1 + (g.x2 - g.x1) * u, g.y1 + (g.y2 - g.y1) * u, angle, S, Math.abs(i), la + (lb - la) * u);
      }
      return;
    }
    for (let n = 0; n < 3; n++) {
      const u = (phase + n) / 3;
      dot(ctx, g.x1 + (g.x2 - g.x1) * u, g.y1 + (g.y2 - g.y1) * u, S, la + (lb - la) * u);
    }
  }

  // ---------- the mystery box ----------

  // Positions in grid units.
  const TERM = { A: [2.3, 0.75], B: [3.85, 1.5], C: [2.3, 2.25], M: [2.82, 1.5] };
  const BOX = { x: 1.9, y: 0.32, w: 2.4, h: 2.36 };
  // The two test wires: cubic curves from the tester to a terminal, going round the inside.
  const LEADS = {
    lead1: { A: [1, 0, 1.75, 0, 1.75, 0.75, 2.3, 0.75], B: [1, 0, 2.6, -0.16, 4.1, 0.05, 3.85, 1.5] },
    lead2: { B: [1, 3, 2.6, 3.16, 4.1, 2.95, 3.85, 1.5], C: [1, 3, 1.75, 3, 1.75, 2.25, 2.3, 2.25] }
  };

  function sample(v, c) {
    const pts = [];
    let len = 0, px, py;
    for (let i = 0; i <= 32; i++) {
      const u = i / 32, w = 1 - u;
      const k = [w * w * w, 3 * w * w * u, 3 * w * u * u, u * u * u];
      const x = v.M + v.S * (k[0] * c[0] + k[1] * c[2] + k[2] * c[4] + k[3] * c[6]);
      const y = v.M + v.S * (k[0] * c[1] + k[1] * c[3] + k[2] * c[5] + k[3] * c[7]);
      if (i) len += Math.hypot(x - px, y - py);
      pts.push(x, y);
      px = x;
      py = y;
    }
    return { pts, len };
  }

  // Point and direction at distance d along a sampled path.
  function along(path, d) {
    const p = path.pts;
    for (let i = 2; i < p.length; i += 2) {
      const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (d <= l || i === p.length - 2) {
        const u = l ? d / l : 0;
        return [p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u,
          Math.atan2(p[i + 1] - p[i - 1], p[i] - p[i - 2])];
      }
      d -= l;
    }
  }

  // Dots along a curve: a whole number of spacings, so that they meet up at both ends.
  function pathDots(ctx, v, path, i, phase, la, lb, calm) {
    const n = Math.max(1, Math.round(path.len / (v.S / 3))), sp = path.len / n;
    if (calm) {
      for (const u of [0.2, 0.8]) {
        const [x, y, a] = along(path, u * path.len);
        arrow(ctx, x, y, a + (i < 0 ? Math.PI : 0), v.S, Math.abs(i), la + (lb - la) * u);
      }
      return;
    }
    for (let k = 0; k < n; k++) {
      const d = (phase + k) * sp, [x, y] = along(path, d);
      dot(ctx, x, y, v.S, la + (lb - la) * d / path.len);
    }
  }

  // The parts of a wiring as curves between the terminals in `at`; parts between the same two
  // terminals bend away from each other.
  function partCurves(parts, at, bend) {
    const name = p => [p.a, p.b].sort().join('');
    const seen = {};
    return parts.map(p => {
      const n = name(p), many = parts.filter(q => name(q) === n).length;
      const k = seen[n] = (seen[n] || 0) + 1;
      const [s, e] = p.a < p.b ? [at[p.a], at[p.b]] : [at[p.b], at[p.a]];
      const dx = e[0] - s[0], dy = e[1] - s[1], l = Math.hypot(dx, dy) || 1;
      const off = many > 1 ? (k - 1 - (many - 1) / 2) * bend : 0;
      const nx = -dy / l * off, ny = dx / l * off;
      const f = at[p.a], t = at[p.b];
      return [f[0], f[1], f[0] + (t[0] - f[0]) * 0.25 + nx * 1.33, f[1] + (t[1] - f[1]) * 0.25 + ny * 1.33,
        f[0] + (t[0] - f[0]) * 0.75 + nx * 1.33, f[1] + (t[1] - f[1]) * 0.75 + ny * 1.33, t[0], t[1]];
    });
  }

  function mysteryShell(ctx, v, open) {
    const S = v.S, [x, y] = xy(v, BOX.x, BOX.y), w = BOX.w * S, h = BOX.h * S;
    if (open) {
      box(ctx, x, y, w, h, S * 0.16, '#232c44', '#c08a4a', S * 0.075);
    } else {
      box(ctx, x, y, w, h, S * 0.16, '#8a5a30', '#d9a466', S * 0.06);
      box(ctx, x + S * 0.12, y + S * 0.12, w - S * 0.24, h - S * 0.24, S * 0.1, null, '#6b4322', S * 0.03);
      const [cx, cy] = xy(v, 3.02, 1.5);
      text(ctx, '?', cx, cy, S * 0.9, '#ffe3b0', '#4a2c10');
    }
  }

  function terminals(ctx, v) {
    const S = v.S;
    for (const n of ['A', 'B', 'C']) {
      const [x, y] = xy(v, TERM[n][0], TERM[n][1]);
      disc(ctx, x, y, S * 0.095, '#e8b04a', '#5a3b08', S * 0.025);
      disc(ctx, x, y, S * 0.028, '#5a3b08');
      const off = { A: [0.02, -0.24], B: [0.25, 0], C: [0.02, 0.24] }[n];
      disc(ctx, x + off[0] * S, y + off[1] * S, S * 0.12, C.ink, C.bg, S * 0.02);
      text(ctx, n, x + off[0] * S, y + off[1] * S + S * 0.008, S * 0.17, C.bg);
    }
  }

  // ---------- the whole board ----------

  function inBox(key) {
    const k = Board.parse(key);
    return k.x >= 2 || (k.x === 1 && (k.y === 1 || k.d === 'v'));
  }

  function board(ctx, v, scene) {
    const S = v.S, res = scene.result || { I: {}, bulbs: [], level: () => 0 };
    const b = scene.board || {}, symbols = !!scene.symbols, mb = scene.box || null;
    const time = scene.calm ? 0 : performance.now() / 1000;
    ctx.save();
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, v.W, v.H);

    const share = {};
    for (const q of res.bulbs || []) share[q.key] = q.share;

    const items = Object.keys(b).map(key => {
      const p = b[key], g = place(v, key);
      const o = {
        symbols, angle: g.angle, time, glow: share[key] || 0, side: g.col === 0 ? 1 : -1,
        hot: Number(scene.hot) || 0, charge: scene.charge,
        melting: scene.meltingKey && scene.meltingKey !== key ? 0 : scene.melting,
        reading: scene.readings ? scene.readings[key] : null
      };
      return { key, p, g, o };
    });
    const inside = (g, fn) => {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      fn();
      ctx.restore();
    };

    // empty places
    if (scene.showGaps) {
      ctx.setLineDash([S * 0.04, S * 0.1]);
      for (const key of Board.GAPS) {
        if (b[key] || (mb && inBox(key))) continue;
        const g = place(v, key);
        inside(g, () => line(ctx, C.gap, S * 0.03, [-S * 0.33, 0, S * 0.33, 0]));
      }
      ctx.setLineDash([]);
    }
    const pulse = scene.calm ? 0.7 : 0.55 + 0.45 * Math.sin(time * 4);
    for (const key of scene.spots || []) {
      const g = place(v, key);
      inside(g, () => {
        box(ctx, -S * 0.42, -S * 0.19, S * 0.84, S * 0.38, S * 0.19, 'rgba(255,214,10,' + (0.1 + 0.22 * pulse).toFixed(3) + ')',
          'rgba(255,214,10,' + (0.45 + 0.55 * pulse).toFixed(3) + ')', S * 0.035);
      });
    }

    // glows lie under everything, so that they never tint a dot
    for (const it of items) {
      if (it.p.t !== 'bulb' || !it.o.glow) continue;
      const [dx, dy] = glowCentre(S, symbols, it.g.angle);
      ctx.save();
      ctx.translate(it.g.x + dx, it.g.y + dy);
      halo(ctx, S, it.o.glow);
      ctx.restore();
    }

    if (mb) mysteryShell(ctx, v, mb.open);

    // wires and everything the dots run over
    for (const it of items) inside(it.g, () => under(ctx, it.p, S, it.o));

    let parts = [], leadPaths = [];
    if (mb) {
      if (mb.open && mb.box) {
        const curves = partCurves(mb.box.parts, TERM, 0.56);
        parts = mb.box.parts.map((p, i) => ({ p, id: 'p' + i, path: sample(v, curves[i]) }));
        for (const q of parts) {
          if (symbols) line(ctx, C.ink, S * 0.036, q.path.pts);
          else wire(ctx, q.path.pts, S);
        }
      }
      terminals(ctx, v);
      // no leads until a pair is chosen
      if (mb.lead) leadPaths = ['lead1', 'lead2'].map((id, i) => ({ id, to: mb.lead[i], path: sample(v, LEADS[id][mb.lead[i]]) }));
      for (const q of leadPaths) {
        if (symbols) line(ctx, C.ink, S * 0.036, q.path.pts);
        else {
          line(ctx, '#0a3b38', S * 0.1, q.path.pts);
          line(ctx, '#2fc9b8', S * 0.065, q.path.pts);
        }
      }
    }

    // grid points; filled in where something is joined
    const used = {};
    for (const it of items) used[it.g.a] = used[it.g.b] = true;
    for (let y = 0; y < Board.NY; y++) {
      for (let x = 0; x < Board.NX; x++) {
        const n = y * Board.NX + x;
        if (mb && x >= 2) continue;
        if (mb && x === 1 && (y === 1 || y === 2)) continue;
        const [px, py] = xy(v, x, y);
        if (used[n]) disc(ctx, px, py, S * 0.068, symbols ? C.ink : C.copper, symbols ? null : C.edge, S * 0.022);
        else disc(ctx, px, py, S * 0.05, C.point);
      }
    }

    // dots
    const phases = scene.phases || {};
    for (const it of items) {
      const i = res.I[it.key] || 0;
      if (Math.abs(i) < 1e-6 || it.p.t === 'battery') continue;
      gapDots(ctx, v, it.g, i, phases[it.key] || 0, res.level(it.g.a), res.level(it.g.b), scene.calm);
    }
    if (mb) {
      const node = { A: 20, B: 21, C: 22, M: 23 };
      for (const q of parts) {
        const i = res.I[q.id] || 0;
        if (Math.abs(i) > 1e-6) pathDots(ctx, v, q.path, i, phases[q.id] || 0, res.level(node[q.p.a]), res.level(node[q.p.b]), scene.calm);
      }
      for (const q of leadPaths) {
        const i = res.I[q.id] || 0;
        const from = q.id === 'lead1' ? 1 : 3 * Board.NX + 1;
        if (Math.abs(i) > 1e-6) pathDots(ctx, v, q.path, i, phases[q.id] || 0, res.level(from), res.level(node[q.to]), scene.calm);
      }
    }

    // bodies, over the dots
    for (const q of parts) {
      if (q.p.t !== 'bulb') continue;
      const [x, y, a] = along(q.path, q.path.len / 2);
      // keep the glass on the upper side
      const angle = Math.cos(a) < -0.01 ? a - Math.PI : a;
      const i = res.I[q.id] || 0, one = Board.ONE;
      const glow = res.P && res.P[q.id] != null ? res.P[q.id] / one : i * i * Board.R_BULB / one;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (glow) {
        ctx.save();
        ctx.translate(0, symbols ? 0 : -BULB_UP * S * 0.8);
        ctx.globalAlpha = 0.75;
        halo(ctx, S * 0.8, glow);
        ctx.restore();
      }
      bulbOver(ctx, {}, S * 0.8, { symbols, glow, angle });
      ctx.restore();
    }
    if (mb) {
      for (const q of leadPaths) {
        const [x, y] = xy(v, TERM[q.to][0], TERM[q.to][1]);
        disc(ctx, x, y, S * 0.075, C.metal, '#3c4358', S * 0.025);
      }
    }
    // then the bodies of the pieces on the grid
    for (const it of items) if (OVER[it.p.t]) inside(it.g, () => OVER[it.p.t](ctx, it.p, S, it.o));

    // keyboard cursor
    if (scene.cursor) {
      const g = place(v, scene.cursor);
      inside(g, () => {
        box(ctx, -S * 0.47, -S * 0.3, S * 0.94, S * 0.6, S * 0.14, null, C.bg, S * 0.09);
        ctx.setLineDash([S * 0.13, S * 0.08]);
        box(ctx, -S * 0.47, -S * 0.3, S * 0.94, S * 0.6, S * 0.14, null, '#ffffff', S * 0.04);
        ctx.setLineDash([]);
      });
    }

    // the piece being dragged, and where it would land
    const gh = scene.ghost;
    if (gh) {
      if (gh.key) {
        const g = place(v, gh.key);
        inside(g, () => {
          line(ctx, 'rgba(255,214,10,0.4)', S * 0.3, [-S * 0.36, 0, S * 0.36, 0]);
        });
      }
      if (gh.piece && gh.px != null) {
        const angle = gh.key ? place(v, gh.key).angle : 0;
        ctx.save();
        ctx.translate(gh.px, gh.py);
        ctx.rotate(angle);
        ctx.globalAlpha = 0.8;
        piece(ctx, gh.piece, S, { symbols, angle });
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ---------- the small drawings for the four answers ----------

  // w, h in CSS pixels; the caller has already scaled ctx for the screen. o: { symbols }
  function mini(ctx, w, h, wiring, o) {
    const symbols = !!(o && o.symbols);
    const u = Math.min(w / 150, h / 90);
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    box(ctx, 0, 0, w, h, 8 * u, C.bg);
    ctx.translate((w - 150 * u) / 2, (h - 90 * u) / 2);
    ctx.scale(u, u);
    const at = { A: [36, 19], B: [118, 45], C: [36, 71], M: [82, 45] };
    const curves = partCurves(wiring.parts, at, 30);
    const paths = wiring.parts.map((p, i) => ({ p, path: sample({ M: 0, S: 1 }, curves[i]) }));
    for (const q of paths) {
      if (symbols) line(ctx, C.ink, 2.2, q.path.pts);
      else line(ctx, C.copper, 3.6, q.path.pts);
    }
    for (const q of paths) {
      if (q.p.t !== 'bulb') continue;
      const [x, y] = along(q.path, q.path.len / 2);
      if (symbols) bulbSymbol(ctx, x, y, 10.5, 0);
      else {
        disc(ctx, x, y, 11, '#ffe27a', '#ffffff', 1.6);
        line(ctx, '#7a3800', 1.8, [x - 7, y + 3, x - 3.5, y - 4, x, y + 2, x + 3.5, y - 4, x + 7, y + 3]);
      }
    }
    for (const n of ['A', 'B', 'C']) {
      const [x, y] = at[n];
      disc(ctx, x, y, 5.5, '#e8b04a', '#5a3b08', 1.5);
      text(ctx, n, n === 'B' ? x + 17 : x - 18, y + 0.5, 14, C.ink);
    }
    ctx.restore();
  }

  return { view, xy, gapAt, pointAt, piece, board, advance, mini };
})();
