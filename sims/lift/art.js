// Characters and small parts for "Lift an elephant". Canvas only: no state, no DOM, no text.
// Each function draws in metres around the pixel point (x, y); s = pixels per metre; face 1 looks right, -1 left.
const LiftArt = (() => {
  'use strict';

  const SIZE = {
    child: { w: 0.6, h: 1.35, sitH: 0.82 },
    baby: { w: 1.1, h: 0.9, frontW: 0.8 },
    adult: { w: 4.5, h: 3.0, frontW: 1.8 },
    cart: { h: 0.2 }
  };

  const EL = {
    skin: '#98a3b8', far: '#737e95', light: '#aeb8ca', line: '#525c72',
    pink: '#e8adb3', nail: '#eef0f5', tusk: '#fffaea', eye: '#10233a', hair: '#cdd5e4'
  };
  const KID = {
    skin: '#e9b184', skinFar: '#c58f66', hair: '#94582c', shirt: '#f4691c', shirtFar: '#c4510f',
    pants: '#5d8fe6', pantsFar: '#4670bd', shoe: '#ffd43b', shoeFar: '#d3ac22', eye: '#10233a'
  };

  // ---------- helpers ----------

  function begin(ctx, x, y, s, face) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s * (face === -1 ? -1 : 1), s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function paint(ctx, fill, line, lw) {
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  function oval(ctx, x, y, rx, ry, fill, line, lw, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    paint(ctx, fill, line, lw);
  }

  function stroke(ctx, color, w, d) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke(new Path2D(d));
  }

  function shape(ctx, d, fill, line, lw) {
    const p = new Path2D(d);
    ctx.fillStyle = fill;
    ctx.fill(p);
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = lw;
      ctx.stroke(p);
    }
  }

  // A tapering tube (trunk, tusk) along a cubic curve, with round ends.
  function tube(ctx, p, w0, w1, fill, line, lw) {
    let left = [], right = [], n = 20, i;
    for (i = 0; i <= n; i++) {
      const u = i / n, v = 1 - u;
      const px = v * v * v * p[0] + 3 * v * v * u * p[2] + 3 * v * u * u * p[4] + u * u * u * p[6];
      const py = v * v * v * p[1] + 3 * v * v * u * p[3] + 3 * v * u * u * p[5] + u * u * u * p[7];
      const dx = v * v * (p[2] - p[0]) + 2 * v * u * (p[4] - p[2]) + u * u * (p[6] - p[4]);
      const dy = v * v * (p[3] - p[1]) + 2 * v * u * (p[5] - p[3]) + u * u * (p[7] - p[5]);
      let d = Math.hypot(dx, dy) || 1, r = (w0 + (w1 - w0) * u) / 2;
      left.push([px - dy / d * r, py + dx / d * r]);
      right.push([px + dy / d * r, py - dx / d * r]);
    }
    const a = Math.atan2(left[n][1] - p[7], left[n][0] - p[6]);
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (i = 1; i <= n; i++) ctx.lineTo(left[i][0], left[i][1]);
    ctx.arc(p[6], p[7], w1 / 2, a, a - Math.PI, true);
    for (i = n; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.strokeStyle = line;
    ctx.lineWidth = lw * 2;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  // 0 = eyes open, true for a short moment every few seconds
  function blinking(t, offset) {
    return t != null && (t + offset) % 4.3 < 0.13;
  }

  // An eye that stays readable when tiny.
  function eye(ctx, x, y, r, s, mood, t) {
    r = Math.max(r, 1.2 / s);
    const lw = Math.max(r * 0.55, 1 / s);
    ctx.strokeStyle = EL.eye;
    ctx.lineWidth = lw;
    if (mood === 'happy') {
      ctx.beginPath();
      ctx.arc(x, y + r * 0.45, r, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (blinking(t, 0)) {
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.stroke();
    } else if (mood === 'surprised') {
      oval(ctx, x, y, r * 1.4, r * 1.5, '#ffffff', EL.line, lw * 0.5);
      oval(ctx, x, y, r * 0.75, r * 0.75, EL.eye);
      ctx.strokeStyle = EL.eye;
      ctx.lineWidth = lw * 0.8;
      ctx.beginPath();
      ctx.arc(x, y - r * 1.1, r * 1.6, Math.PI * 1.25, Math.PI * 1.75);
      ctx.stroke();
    } else {
      oval(ctx, x, y, r, r * 1.1, EL.eye);
      oval(ctx, x + r * 0.3, y - r * 0.4, r * 0.34, r * 0.34, '#ffffff');
    }
  }

  function toes(ctx, x, w, n) {
    let r = w / (n * 2.6);
    for (let i = 0; i < n; i++) {
      const cx = x - w / 2 + w * (i + 0.5) / n;
      ctx.beginPath();
      ctx.ellipse(cx, -r * 0.25, r, r * 1.15, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = EL.nail;
      ctx.fill();
    }
  }

  // Pillar leg standing on the ground, centre x, width w, top at -h.
  function leg(ctx, x, w, h, fill, lw, nails) {
    const a = w / 2;
    ctx.beginPath();
    ctx.moveTo(x - a * 0.92, -h);
    ctx.quadraticCurveTo(x - a * 0.78, -h * 0.4, x - a, -w * 0.14);
    ctx.quadraticCurveTo(x - a, 0, x - a * 0.7, 0);
    ctx.lineTo(x + a * 0.7, 0);
    ctx.quadraticCurveTo(x + a, 0, x + a, -w * 0.14);
    ctx.quadraticCurveTo(x + a * 0.78, -h * 0.4, x + a * 0.92, -h);
    paint(ctx, fill, EL.line, lw);
    if (nails) toes(ctx, x, w * 0.86, nails);
  }

  // ---------- baby elephant ----------

  function babySide(ctx, s, mood, t) {
    const lw = Math.min(0.022, Math.max(0.014, 1 / s));
    const flap = t != null ? Math.sin(t * 1.7) * 0.05 : 0;

    // tail
    ctx.beginPath();
    ctx.moveTo(-0.45, -0.48);
    ctx.quadraticCurveTo(-0.55, -0.45, -0.53, -0.29);
    ctx.strokeStyle = EL.far;
    ctx.lineWidth = 0.04;
    ctx.stroke();
    stroke(ctx, EL.hair, 0.018, 'M-0.53 -0.29 l-0.015 0.07 M-0.53 -0.29 l0.02 0.065');

    leg(ctx, -0.25, 0.15, 0.3, EL.far, lw, 0);
    leg(ctx, 0.11, 0.15, 0.4, EL.far, lw, 0);
    oval(ctx, -0.17, -0.42, 0.32, 0.25, EL.skin, EL.line, lw);
    leg(ctx, -0.35, 0.18, 0.34, EL.skin, lw, 2);
    leg(ctx, 0.02, 0.18, 0.34, EL.skin, lw, 2);
    oval(ctx, -0.34, -0.36, 0.11, 0.12, EL.skin);

    // fluff on the back and head
    stroke(ctx, EL.hair, Math.max(0.014, 0.8 / s),
      'M-0.27 -0.65 l-0.035 -0.06 M-0.21 -0.665 l-0.005 -0.07 M-0.15 -0.665 l0.025 -0.06 ' +
      'M0.14 -0.83 q-0.03 -0.05 -0.08 -0.055 M0.19 -0.84 q-0.01 -0.06 -0.03 -0.08 M0.23 -0.845 q0.01 -0.05 0.05 -0.07 M0.28 -0.83 q0.04 -0.04 0.08 -0.04');

    // big round head
    oval(ctx, 0.2, -0.58, 0.27, 0.265, EL.skin, EL.line, lw);

    // short trunk, curled forward
    const tip = mood === 'happy' ? [0.34, -0.5, 0.55, -0.22, 0.54, -0.48, 0.52, -0.66]
      : [0.36, -0.5, 0.48, -0.36, 0.45, -0.16, 0.53, -0.3];
    tube(ctx, tip, 0.17, 0.075, EL.skin, EL.line, lw);
    oval(ctx, 0.35, -0.515, 0.11, 0.105, EL.skin);

    // face
    eye(ctx, 0.31, -0.62, 0.048, s, mood, t);
    oval(ctx, 0.31, -0.52, 0.05, 0.03, 'rgba(240,130,145,0.6)');
    if (mood === 'surprised') oval(ctx, 0.27, -0.42, 0.035, 0.045, '#6b2f3d', EL.line, lw * 0.6);
    else stroke(ctx, EL.line, lw * 1.2, mood === 'happy' ? 'M0.21 -0.46 Q0.26 -0.39 0.32 -0.44' : 'M0.22 -0.45 Q0.26 -0.42 0.31 -0.45');

    // big floppy ear
    ctx.save();
    ctx.translate(0.14, -0.66);
    ctx.rotate(flap);
    shape(ctx, 'M0.02 -0.1 C-0.12 -0.22 -0.32 -0.13 -0.31 0.07 C-0.3 0.25 -0.15 0.36 -0.05 0.28 C0.05 0.2 0.08 0.02 0.02 -0.1 Z', EL.light, EL.line, lw);
    shape(ctx, 'M-0.025 -0.065 C-0.12 -0.15 -0.26 -0.09 -0.25 0.06 C-0.24 0.19 -0.14 0.28 -0.08 0.22 C-0.01 0.15 0.02 0.01 -0.025 -0.065 Z', EL.pink);
    ctx.restore();
  }

  function babyFront(ctx, s, mood, t) {
    const lw = Math.min(0.022, Math.max(0.014, 1 / s));
    const flap = t != null ? Math.sin(t * 1.7) * 0.05 : 0;
    oval(ctx, 0, -0.34, 0.25, 0.22, EL.far, EL.line, lw);
    leg(ctx, -0.14, 0.17, 0.3, EL.skin, lw, 2);
    leg(ctx, 0.14, 0.17, 0.3, EL.skin, lw, 2);
    [-1, 1].forEach(function (k) {
      ctx.save();
      ctx.scale(k, 1);
      ctx.translate(0.17, -0.65);
      ctx.rotate(flap);
      shape(ctx, 'M0 -0.1 C0.14 -0.22 0.26 -0.08 0.23 0.08 C0.2 0.24 0.07 0.26 0 0.16 Z', EL.light, EL.line, lw);
      shape(ctx, 'M0.04 -0.08 C0.13 -0.15 0.21 -0.06 0.18 0.07 C0.16 0.17 0.08 0.19 0.04 0.13 Z', EL.pink);
      ctx.restore();
    });
    stroke(ctx, EL.hair, Math.max(0.014, 0.8 / s),
      'M-0.04 -0.83 q-0.02 -0.05 -0.07 -0.06 M0 -0.84 l0 -0.08 M0.04 -0.83 q0.02 -0.05 0.07 -0.06');
    oval(ctx, 0, -0.59, 0.24, 0.255, EL.skin, EL.line, lw);
    tube(ctx, [0, -0.55, 0, -0.4, -0.01, -0.22, 0.09, -0.27], 0.14, 0.07, EL.skin, EL.line, lw);
    oval(ctx, 0, -0.55, 0.095, 0.09, EL.skin);
    [-1, 1].forEach(function (k) {
      eye(ctx, k * 0.12, -0.62, 0.043, s, mood, t);
      oval(ctx, k * 0.15, -0.52, 0.042, 0.027, 'rgba(240,130,145,0.6)');
    });
    if (mood === 'surprised') oval(ctx, -0.11, -0.43, 0.028, 0.036, '#6b2f3d', EL.line, lw * 0.6);
    else stroke(ctx, EL.line, lw * 1.2, mood === 'happy' ? 'M-0.15 -0.46 Q-0.11 -0.39 -0.06 -0.43' : 'M-0.14 -0.45 Q-0.11 -0.42 -0.07 -0.44');
  }

  // ---------- adult elephant ----------

  function adultSide(ctx, s, mood, t) {
    const lw = Math.min(0.05, Math.max(0.03, 1 / s));
    const flap = t != null ? Math.sin(t * 1.3) * 0.035 : 0;

    ctx.beginPath();
    ctx.moveTo(-1.85, -2.25);
    ctx.bezierCurveTo(-2.2, -2.15, -2.12, -1.6, -2.14, -1.15);
    ctx.strokeStyle = EL.far;
    ctx.lineWidth = 0.1;
    ctx.stroke();
    oval(ctx, -2.14, -1.04, 0.09, 0.19, EL.line);

    leg(ctx, -1.05, 0.46, 1.4, EL.far, lw, 0);
    leg(ctx, 0.75, 0.46, 1.4, EL.far, lw, 0);

    // far tusk
    tube(ctx, [1.3, -1.8, 1.5, -1.35, 1.9, -1.15, 2.14, -1.45], 0.15, 0.04, '#d9d3c0', EL.line, lw * 0.7);

    // body with a domed back
    shape(ctx, 'M-1.96 -1.75 C-2.02 -2.5 -1.5 -2.8 -0.9 -2.72 C-0.5 -2.68 -0.3 -2.78 0.1 -2.86 C0.8 -2.98 1.25 -2.6 1.2 -1.95 ' +
      'C1.15 -1.3 0.6 -0.95 -0.2 -0.98 C-1.1 -0.92 -1.92 -1.05 -1.96 -1.75 Z', EL.skin, EL.line, lw);

    leg(ctx, -1.48, 0.56, 1.5, EL.skin, lw, 3);
    leg(ctx, 0.34, 0.56, 1.5, EL.skin, lw, 3);
    // blend the leg tops into the body
    oval(ctx, -1.48, -1.5, 0.3, 0.3, EL.skin);
    oval(ctx, 0.34, -1.48, 0.29, 0.28, EL.skin);

    // head
    shape(ctx, 'M0.6 -2.5 C0.7 -3.05 1.55 -3.12 1.82 -2.62 C2.02 -2.25 1.9 -1.75 1.5 -1.62 C1.05 -1.5 0.6 -1.9 0.6 -2.5 Z', EL.skin, EL.line, lw);

    const trunk = mood === 'happy' ? [1.66, -2.25, 2.4, -1.85, 1.9, -2.55, 2.15, -2.88]
      : [1.66, -2.25, 2.25, -1.5, 1.65, -0.35, 2.13, -0.55];
    tube(ctx, trunk, 0.52, 0.18, EL.skin, EL.line, lw);
    oval(ctx, 1.6, -2.24, 0.29, 0.29, EL.skin);
    if (mood !== 'happy') {
      stroke(ctx, EL.line, lw * 0.6, 'M1.78 -1.65 q0.12 0.06 0.23 0.01 M1.76 -1.38 q0.12 0.05 0.21 0 M1.77 -1.12 q0.09 0.04 0.18 0');
    }

    // near tusk
    tube(ctx, [1.45, -1.78, 1.5, -1.25, 1.9, -0.98, 2.2, -1.22], 0.18, 0.045, EL.tusk, EL.line, lw * 0.7);
    oval(ctx, 1.45, -1.79, 0.13, 0.11, EL.skin);

    eye(ctx, 1.55, -2.42, 0.085, s, mood, t);
    if (mood === 'surprised') oval(ctx, 1.4, -1.66, 0.09, 0.12, '#6b2f3d', EL.line, lw * 0.7);
    else stroke(ctx, EL.line, lw, mood === 'happy' ? 'M1.2 -1.73 Q1.38 -1.55 1.58 -1.68' : 'M1.26 -1.7 Q1.4 -1.63 1.54 -1.68');
    if (mood === 'happy') oval(ctx, 1.55, -2.17, 0.12, 0.07, 'rgba(240,130,145,0.55)');

    // ear
    ctx.save();
    ctx.translate(1.15, -2.6);
    ctx.rotate(flap);
    shape(ctx, 'M0.05 -0.2 C-0.35 -0.45 -1.0 -0.3 -1.02 0.2 C-1.03 0.55 -0.75 0.68 -0.6 0.85 C-0.46 1.02 -0.34 1.28 -0.13 1.18 ' +
      'C0.08 1.06 0 0.72 0.13 0.42 C0.24 0.18 0.22 -0.06 0.05 -0.2 Z', EL.light, EL.line, lw);
    shape(ctx, 'M-0.08 -0.08 C-0.38 -0.27 -0.85 -0.15 -0.86 0.22 C-0.87 0.48 -0.62 0.6 -0.48 0.76 C-0.38 0.9 -0.3 1.04 -0.18 0.99 ' +
      'C-0.04 0.9 -0.1 0.62 0.01 0.36 C0.09 0.16 0.07 0.02 -0.08 -0.08 Z', '#b7a2b4');
    ctx.restore();
  }

  function adultFront(ctx, s, mood, t) {
    const lw = Math.min(0.05, Math.max(0.028, 1 / s));
    const flap = t != null ? Math.sin(t * 1.3) * 0.03 : 0;
    const both = function (draw) {
      [-1, 1].forEach(function (k) {
        ctx.save();
        ctx.scale(k, 1);
        draw(k);
        ctx.restore();
      });
    };

    // hind legs and belly behind
    both(function () { leg(ctx, 0.48, 0.34, 1.2, EL.far, lw, 0); });
    oval(ctx, 0, -1.78, 0.72, 0.98, EL.far, EL.line, lw);

    // front legs
    both(function () { leg(ctx, 0.37, 0.44, 1.45, EL.skin, lw, 3); });
    oval(ctx, 0, -1.6, 0.56, 0.5, EL.skin);

    // ears, partly folded back
    both(function () {
      ctx.translate(0.34, -2.6);
      ctx.rotate(flap);
      shape(ctx, 'M0 -0.12 C0.2 -0.42 0.6 -0.3 0.56 0.14 C0.58 0.55 0.42 1.0 0.22 1.05 C0.05 1.07 0.02 0.8 0 0.55 Z', EL.light, EL.line, lw);
      shape(ctx, 'M0.1 -0.08 C0.25 -0.24 0.48 -0.16 0.45 0.16 C0.46 0.48 0.35 0.85 0.22 0.9 C0.12 0.9 0.1 0.7 0.1 0.45 Z', '#c99ca9');
    });

    // head
    shape(ctx, 'M0 -2.98 C0.2 -3.04 0.52 -2.92 0.53 -2.53 C0.54 -2.22 0.36 -2.05 0.3 -1.82 C0.2 -1.62 -0.2 -1.62 -0.3 -1.82 ' +
      'C-0.36 -2.05 -0.54 -2.22 -0.53 -2.53 C-0.52 -2.92 -0.2 -3.04 0 -2.98 Z', EL.skin, EL.line, lw);
    stroke(ctx, EL.hair, lw * 0.8, 'M-0.07 -2.96 l-0.03 -0.04 M0 -2.97 l0 -0.035 M0.07 -2.96 l0.03 -0.04');

    // tusks
    both(function () {
      tube(ctx, [0.23, -1.9, 0.3, -1.45, 0.34, -1.2, 0.56, -1.22], 0.16, 0.045, EL.tusk, EL.line, lw * 0.7);
    });

    // trunk down the middle
    const tip = mood === 'happy' ? [0, -2.35, 0.02, -0.6, 0.1, -0.2, 0.42, -0.95]
      : [0, -2.35, 0, -1.4, -0.08, -0.35, 0.19, -0.55];
    tube(ctx, tip, 0.4, 0.15, EL.skin, EL.line, lw);
    oval(ctx, 0, -2.34, 0.235, 0.22, EL.skin);
    stroke(ctx, EL.line, lw * 0.6, 'M-0.12 -1.88 q0.12 0.06 0.24 0 M-0.11 -1.63 q0.11 0.055 0.22 0 M-0.11 -1.39 q0.1 0.05 0.19 0');

    both(function (k) {
      eye(ctx, 0.3, -2.45, 0.085, s, mood, t);
      if (mood === 'happy') oval(ctx, 0.36, -2.23, 0.1, 0.06, 'rgba(240,130,145,0.55)');
    });
  }

  function elephant(ctx, x, y, s, o) {
    o = o || {};
    const baby = o.kind === 'baby';
    const draw = o.view === 'front' ? (baby ? babyFront : adultFront) : (baby ? babySide : adultSide);
    begin(ctx, x, y, s, o.face);
    draw(ctx, s, o.mood || 'calm', o.t);
    ctx.restore();
  }

  // ---------- child ----------

  // Joints in metres, looking right. Arms and legs: far first, then near.
  const POSES = {
    stand: {
      hip: [0, -0.55], neck: [0.01, -0.95], head: [0.02, -1.17],
      legs: [[[0.05, -0.55], [0.09, -0.3], [0.11, -0.065]], [[-0.05, -0.55], [-0.08, -0.3], [-0.09, -0.065]]],
      arms: [[[0.08, -0.9], [0.18, -0.74], [0.2, -0.57]], [[-0.07, -0.9], [-0.17, -0.73], [-0.15, -0.55]]],
      hands: [0.2, -0.57]
    },
    sit: {
      hip: [0, -0.07], neck: [-0.02, -0.46], head: [0, -0.65],
      legs: [[[0.04, -0.09], [0.28, -0.27], [0.43, -0.065]], [[0, -0.07], [0.24, -0.21], [0.33, -0.065]]],
      arms: [[[0.05, -0.41], [0.18, -0.27], [0.29, -0.26]], [[-0.05, -0.4], [0.03, -0.22], [0.2, -0.22]]],
      hands: [0.25, -0.24]
    },
    pull: {
      hip: [-0.11, -0.5], neck: [-0.04, -0.91], head: [-0.01, -1.13],
      legs: [[[-0.07, -0.5], [0.17, -0.35], [0.19, -0.065]], [[-0.14, -0.5], [0, -0.28], [-0.09, -0.065]]],
      arms: [[[0.03, -0.86], [0.24, -0.79], [0.31, -1.07]], [[-0.07, -0.85], [0.11, -0.73], [0.31, -0.99]]],
      hands: [0.31, -1.05]
    },
    push: {
      hip: [-0.13, -0.5], neck: [0.09, -0.86], head: [0.19, -1.07],
      legs: [[[-0.09, -0.51], [0.13, -0.33], [0.08, -0.065]], [[-0.15, -0.5], [-0.26, -0.27], [-0.39, -0.065]]],
      arms: [[[0.13, -0.82], [0.31, -0.76], [0.5, -0.84]], [[0.04, -0.79], [0.24, -0.68], [0.49, -0.75]]],
      hands: [0.5, -0.8]
    }
  };

  function limb(ctx, pts, w, color, upto) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < (upto || pts.length); i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  function childLeg(ctx, pts, far) {
    limb(ctx, pts, 0.13, far ? KID.pantsFar : KID.pants);
    const f = pts[2];
    shape(ctx, 'M' + (f[0] - 0.075) + ' ' + (f[1] + 0.065) + ' q0 -0.085 0.08 -0.085 q0.03 0.04 0.07 0.04 q0.05 0.005 0.05 0.045 Z',
      far ? KID.shoeFar : KID.shoe, far ? KID.shoeFar : KID.shoe, 0.008);
  }

  function childArm(ctx, pts, far) {
    limb(ctx, pts, 0.072, far ? KID.skinFar : KID.skin);
    const a = pts[0], b = pts[1];
    limb(ctx, [a, [a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55]], 0.11, far ? KID.shirtFar : KID.shirt);
    oval(ctx, pts[2][0], pts[2][1], 0.052, 0.052, far ? KID.skinFar : KID.skin);
  }

  function childHead(ctx, x, y, s, pose, t) {
    const effort = pose === 'pull' || pose === 'push';
    ctx.save();
    ctx.translate(x, y);
    oval(ctx, 0, 0, 0.175, 0.175, KID.skin);
    // hair: cap with a fringe and a tuft, lighter side toward the back
    shape(ctx, 'M-0.172 0.06 C-0.23 -0.09 -0.13 -0.195 0.01 -0.185 C0.12 -0.19 0.19 -0.11 0.175 -0.025 ' +
      'C0.13 -0.035 0.09 -0.07 0.07 -0.11 C0.03 -0.06 -0.04 -0.04 -0.09 -0.04 C-0.075 0.02 -0.11 0.09 -0.172 0.06 Z', KID.hair);
    shape(ctx, 'M-0.02 -0.17 q0.02 -0.07 0.11 -0.05 q-0.07 0.01 -0.06 0.05 Z', KID.hair, KID.hair, 0.01);
    oval(ctx, -0.075, 0.035, 0.032, 0.042, KID.skinFar);

    let r = Math.max(0.027, 1 / s), shut = blinking(t, 1.9);
    [0.03, 0.125].forEach(function (ex) {
      if (shut) stroke(ctx, KID.eye, r * 0.6, 'M' + (ex - r) + ' 0 L' + (ex + r) + ' 0');
      else oval(ctx, ex, 0, r * 0.9, r * 1.15, KID.eye);
    });
    oval(ctx, 0.02, 0.066, 0.032, 0.022, 'rgba(232,90,90,0.45)');
    const lw = Math.max(0.018, 0.9 / s);
    if (effort) {
      // determined: brows and a small open mouth
      stroke(ctx, KID.eye, lw * 0.9, 'M0 -0.062 L0.055 -0.048 M0.105 -0.048 L0.152 -0.062');
      oval(ctx, 0.095, 0.085, 0.032, 0.028, '#7c2d2d');
    } else {
      stroke(ctx, '#7c2d2d', lw, 'M0.045 0.075 Q0.09 0.125 0.135 0.072');
    }
    ctx.restore();
  }

  function child(ctx, x, y, s, o) {
    o = o || {};
    const pose = POSES[o.pose] ? o.pose : 'stand', p = POSES[pose];
    // tiny breathing of the head; hands and feet stay put
    const bob = o.t != null ? Math.sin(o.t * 2.2) * 0.006 : 0;
    begin(ctx, x, y, s, o.face);
    childArm(ctx, p.arms[0], true);
    childLeg(ctx, p.legs[0], true);
    // sitting: the near leg is in front of the body
    if (pose !== 'sit') childLeg(ctx, p.legs[1], false);
    // neck, then shirt
    limb(ctx, [p.neck, p.head], 0.09, KID.skinFar);
    const lift = [(p.neck[0] - p.hip[0]) * 0.25, (p.neck[1] - p.hip[1]) * 0.25];
    limb(ctx, [[p.hip[0] + lift[0], p.hip[1] + lift[1]], [p.neck[0], p.neck[1] + 0.07]], 0.24, KID.shirt);
    // waist of the trousers
    let ux = p.neck[0] - p.hip[0], uy = p.neck[1] - p.hip[1], d = Math.hypot(ux, uy);
    ux /= d;
    uy /= d;
    limb(ctx, [[p.hip[0] - uy * 0.05, p.hip[1] + ux * 0.05], [p.hip[0] + uy * 0.05, p.hip[1] - ux * 0.05]], 0.14, KID.pants);
    if (pose === 'sit') childLeg(ctx, p.legs[1], false);
    childHead(ctx, p.head[0], p.head[1] + bob, s, pose, o.t);
    childArm(ctx, p.arms[1], false);
    // the far hand also grips in front when both hold the same thing
    if (pose === 'pull') oval(ctx, p.arms[0][2][0], p.arms[0][2][1], 0.052, 0.052, KID.skin);
    ctx.restore();
  }

  function hands(pose, face, s) {
    const h = (POSES[pose] || POSES.stand).hands;
    return { x: h[0] * s * (face === -1 ? -1 : 1), y: h[1] * s };
  }

  // ---------- seen from above (the door) ----------

  // Origin on the point pushed, facing up the screen at angle 0. The body is behind, at +y.
  function beginTop(ctx, x, y, s, angle) {
    begin(ctx, x, y, s, 1);
    ctx.rotate(angle || 0);
  }

  // An eye looked down on: the face's "up" is towards the back of the head (+y).
  function topEye(ctx, x, y, r, s, mood) {
    r = Math.max(r, 1.2 / s);
    const lw = Math.max(r * 0.6, 1 / s);
    if (mood === 'happy') {
      ctx.beginPath();
      ctx.arc(x, y - r * 0.4, r * 1.15, Math.PI * 0.12, Math.PI * 0.88);
      ctx.strokeStyle = EL.eye;
      ctx.lineWidth = lw;
      ctx.stroke();
    } else if (mood === 'surprised') {
      oval(ctx, x, y, r * 1.45, r * 1.55, '#ffffff', EL.line, lw * 0.4);
      oval(ctx, x, y - r * 0.2, r * 0.75, r * 0.8, EL.eye);
    } else {
      oval(ctx, x, y, r, r * 1.1, EL.eye);
      oval(ctx, x + r * 0.3, y + r * 0.35, r * 0.34, r * 0.34, '#ffffff');
    }
  }

  // Shoulder to hand, the elbow pushed a little outwards (side -1 left, 1 right).
  function topArm(ctx, sx, sy, hx, hy, side, lw) {
    const ex = (sx + hx) / 2 + side * 0.055, ey = (sy + hy) / 2 + 0.015;
    limb(ctx, [[sx, sy], [ex, ey], [hx, hy]], 0.072 + lw * 2, '#8f5a3c');
    limb(ctx, [[sx, sy], [ex, ey], [hx, hy]], 0.072, KID.skin);
    limb(ctx, [[sx, sy], [sx + (ex - sx) * 0.55, sy + (ey - sy) * 0.55]], 0.11, KID.shirt);
  }

  function topHand(ctx, x, side, lw) {
    oval(ctx, x - side * 0.033, 0.072, 0.02, 0.032, KID.skin, '#8f5a3c', lw, side * 0.6);
    oval(ctx, x, 0.05, 0.047, 0.05, KID.skin, '#8f5a3c', lw);
    stroke(ctx, '#8f5a3c', lw * 0.8, 'M' + (x - 0.016) + ' 0.008 v0.026 M' + (x + 0.016) + ' 0.008 v0.026');
  }

  // Back leg stretched out, front leg bent under the body.
  function topLegs(ctx, lw) {
    [[-0.09, -0.13, 0.7, -0.2], [0.09, 0.12, 0.57, 0.15]].forEach(function (g) {
      limb(ctx, [[g[0], 0.4], [g[1], g[2]]], 0.11, KID.pantsFar);
      oval(ctx, g[1], g[2], 0.058, 0.085, KID.shoe, '#8a6c0c', lw, g[3]);
    });
  }

  function topChildHead(ctx, s, lw) {
    oval(ctx, -0.14, 0.32, 0.032, 0.042, KID.skin, '#8f5a3c', lw);
    oval(ctx, 0.14, 0.32, 0.032, 0.042, KID.skin, '#8f5a3c', lw);
    // nose, peeking out in front
    oval(ctx, 0, 0.158, 0.033, 0.036, KID.skin, '#8f5a3c', lw);
    oval(ctx, 0, 0.3, 0.14, 0.14, KID.skin, '#8f5a3c', lw);
    oval(ctx, 0, 0.18, 0.027, 0.03, KID.skin);
    topEye(ctx, -0.056, 0.212, 0.018, s, 'calm');
    topEye(ctx, 0.056, 0.212, 0.018, s, 'calm');
    oval(ctx, -0.098, 0.222, 0.024, 0.018, 'rgba(232,90,90,0.5)');
    oval(ctx, 0.098, 0.222, 0.024, 0.018, 'rgba(232,90,90,0.5)');
    // hair with a jagged fringe
    shape(ctx, 'M-0.141 0.3 C-0.14 0.25 -0.11 0.232 -0.08 0.262 L-0.055 0.238 L-0.022 0.27 L0.012 0.238 L0.038 0.268 ' +
      'L0.078 0.242 C0.11 0.232 0.14 0.25 0.141 0.3 C0.15 0.39 0.08 0.448 0 0.448 C-0.08 0.448 -0.15 0.39 -0.141 0.3 Z', KID.hair, '#5e3717', lw);
    stroke(ctx, '#c98a52', Math.max(0.011, 0.8 / s), 'M0.015 0.345 q-0.075 0 -0.085 -0.06 M0.015 0.345 q0.07 0.01 0.085 -0.045 M0.015 0.345 q-0.025 0.05 -0.07 0.06');
    // the tuft: two locks sticking out at the back
    shape(ctx, 'M-0.045 0.435 C-0.04 0.475 -0.01 0.505 0.045 0.508 C0.02 0.49 0.012 0.47 0.018 0.452 ' +
      'C0.035 0.475 0.06 0.482 0.085 0.475 C0.055 0.462 0.045 0.445 0.04 0.43 Z', KID.hair, '#5e3717', lw);
  }

  function childTop(ctx, x, y, s, o) {
    o = o || {};
    const dx = o.reach ? o.reach[0] : 0, dy = o.reach ? o.reach[1] : 0;
    const lw = Math.max(0.01, 0.8 / s);
    beginTop(ctx, x, y, s, o.angle);
    ctx.save();
    ctx.translate(dx, dy);
    topLegs(ctx, lw);
    ctx.restore();
    [-1, 1].forEach(function (k) {
      topArm(ctx, dx + k * 0.165, dy + 0.365, k * 0.072, 0.06, k, lw);
    });
    ctx.save();
    ctx.translate(dx, dy);
    oval(ctx, 0, 0.375, 0.225, 0.11, KID.shirt, KID.shirtFar, lw * 1.4);
    topChildHead(ctx, s, lw);
    ctx.restore();
    topHand(ctx, -0.072, -1, lw);
    topHand(ctx, 0.072, 1, lw);
    ctx.restore();
  }

  function topEar(ctx, side, mood, lw) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.translate(0.14, 0.62);
    // happy ears flap back, surprised ears stick out forwards
    ctx.rotate(mood === 'happy' ? 0.16 : mood === 'surprised' ? -0.22 : 0);
    shape(ctx, 'M0 -0.09 C0.08 -0.21 0.23 -0.18 0.235 -0.02 C0.25 0.15 0.15 0.28 0.06 0.24 C0 0.21 -0.02 0.12 -0.03 0.08 Z', EL.light, EL.line, lw);
    shape(ctx, 'M0.035 -0.07 C0.1 -0.145 0.192 -0.12 0.195 -0.01 C0.205 0.11 0.135 0.205 0.08 0.19 C0.035 0.165 0.02 0.07 0.035 -0.07 Z', EL.pink);
    ctx.restore();
  }

  function topBody(ctx, s, lw) {
    ctx.beginPath();
    ctx.moveTo(0, 1.3);
    ctx.quadraticCurveTo(0.01, 1.39, 0.075, 1.43);
    ctx.strokeStyle = EL.far;
    ctx.lineWidth = 0.04;
    ctx.stroke();
    oval(ctx, 0.092, 1.442, 0.038, 0.024, EL.line, null, 0, 0.6);
    // four feet peeking out at the sides
    [-1, 1].forEach(function (k) {
      [[0.215, 0.85, -0.45], [0.215, 1.22, 0.3]].forEach(function (f) {
        ctx.save();
        ctx.scale(k, 1);
        ctx.translate(f[0], f[1]);
        ctx.rotate(Math.PI / 2 + f[2]);
        oval(ctx, 0, -0.01, 0.075, 0.09, EL.far, EL.line, lw);
        [-0.042, 0, 0.042].forEach(function (nx) {
          oval(ctx, nx, -0.077 + Math.abs(nx) * 0.25, 0.019, 0.017, EL.nail);
        });
        ctx.restore();
      });
    });
    oval(ctx, 0, 1.03, 0.25, 0.31, EL.skin, EL.line, lw);
    oval(ctx, -0.07, 0.99, 0.11, 0.17, 'rgba(174,184,202,0.55)', null, 0, 0.2);
  }

  // The trunk runs from the face (dx, dy) to the point pushed.
  function topTrunk(ctx, dx, dy, lw) {
    const p = [dx, dy + 0.46, dx, dy + 0.2, 0, 0.3, 0, 0.048];
    tube(ctx, p, 0.17, 0.082, EL.skin, EL.line, lw);
    // wrinkles across the trunk
    ctx.strokeStyle = EL.line;
    ctx.lineWidth = lw * 0.7;
    [0.42, 0.58, 0.74].forEach(function (u) {
      const v = 1 - u;
      const at = function (i) { return v * v * v * p[i] + 3 * v * v * u * p[i + 2] + 3 * v * u * u * p[i + 4] + u * u * u * p[i + 6]; };
      const tx = v * v * (p[2] - p[0]) + 2 * v * u * (p[4] - p[2]) + u * u * (p[6] - p[4]);
      const ty = v * v * (p[3] - p[1]) + 2 * v * u * (p[5] - p[3]) + u * u * (p[7] - p[5]);
      const d = Math.hypot(tx, ty) || 1, r = (0.17 - 0.088 * u) * 0.3;
      const nx = -ty / d * r, ny = tx / d * r, bx = tx / d * 0.018, by = ty / d * 0.018;
      ctx.beginPath();
      ctx.moveTo(at(0) - nx, at(1) - ny);
      ctx.quadraticCurveTo(at(0) + bx, at(1) + by, at(0) + nx, at(1) + ny);
      ctx.stroke();
    });
    oval(ctx, 0, 0.042, 0.052, 0.042, EL.pink, EL.line, lw);
  }

  function elephantTop(ctx, x, y, s, o) {
    o = o || {};
    const dx = o.reach ? o.reach[0] : 0, dy = o.reach ? o.reach[1] : 0;
    const mood = o.mood || 'calm';
    const lw = Math.min(0.018, Math.max(0.012, 1 / s));
    beginTop(ctx, x, y, s, o.angle);
    ctx.save();
    ctx.translate(dx, dy);
    topBody(ctx, s, lw);
    topEar(ctx, -1, mood, lw);
    topEar(ctx, 1, mood, lw);
    oval(ctx, 0, 0.57, 0.205, 0.22, EL.skin, EL.line, lw);
    ctx.restore();
    topTrunk(ctx, dx, dy, lw);
    ctx.translate(dx, dy);
    oval(ctx, 0, 0.47, 0.088, 0.08, EL.skin);
    [-1, 1].forEach(function (k) {
      topEye(ctx, k * 0.128, 0.465, 0.033, s, mood);
      oval(ctx, k * 0.15, 0.537, 0.035, 0.025, 'rgba(240,130,145,0.6)');
    });
    // a few short hairs on the crown
    stroke(ctx, EL.line, Math.max(0.011, 0.9 / s),
      'M-0.018 0.66 q-0.005 -0.045 -0.045 -0.065 M0.004 0.655 q0.012 -0.05 -0.004 -0.09 M0.026 0.66 q0.012 -0.042 0.052 -0.055');
    ctx.restore();
  }

  // ---------- small parts ----------

  // Wheeled platform. (x, y) = ground under its middle; deck top is SIZE.cart.h above; w in metres.
  function cart(ctx, x, y, s, o) {
    const w = (o && o.w) || 1.2, h = SIZE.cart.h;
    begin(ctx, x, y, s, 1);
    const lw = Math.max(0.014, 1 / s);
    ctx.beginPath();
    ctx.rect(-w / 2, -h, w, h * 0.42);
    paint(ctx, '#d29a5b', '#6e4522', lw);
    [-1, 1].forEach(function (k) {
      const cx = k * (w / 2 - Math.min(0.16, w * 0.18));
      oval(ctx, cx, -0.075, 0.075, 0.075, '#3c465c', '#cdd5e4', Math.max(0.022, 1 / s));
      oval(ctx, cx, -0.075, 0.022, 0.022, '#cdd5e4');
    });
    ctx.restore();
  }

  // Triangular seesaw support. (x, y) = ground under it; the tip is h metres above.
  function pivot(ctx, x, y, s, o) {
    const h = (o && o.h) || 1.6, a = h * 0.42;
    begin(ctx, x, y, s, 1);
    const lw = Math.max(0.025, 1 / s);
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(a, 0);
    ctx.lineTo(-a, 0);
    ctx.closePath();
    paint(ctx, '#e0503c', '#ffb4a8', lw);
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(a, 0);
    ctx.lineTo(a * 0.25, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(90,10,0,0.25)';
    ctx.fill();
    oval(ctx, 0, -h, Math.max(h * 0.045, 2 / s), Math.max(h * 0.045, 2 / s), '#eef0f5', '#525c72', lw * 0.7);
    ctx.restore();
  }

  // Earth seen from space; centre (x, y), radius r in pixels.
  function earth(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r);
    oval(ctx, 0, 0, 1, 1, '#2f86d6');
    ctx.save();
    ctx.clip();
    const land = '#5fbf5a';
    shape(ctx, 'M-0.75 -0.55 C-0.45 -0.8 0 -0.75 -0.05 -0.5 C-0.1 -0.3 -0.35 -0.3 -0.3 -0.1 C-0.55 -0.02 -0.85 -0.25 -0.75 -0.55 Z', land);
    shape(ctx, 'M-0.3 0.05 C-0.1 -0.02 0.15 0.15 0.05 0.35 C0 0.55 -0.1 0.75 -0.22 0.65 C-0.25 0.45 -0.45 0.2 -0.3 0.05 Z', land);
    shape(ctx, 'M0.3 -0.6 C0.6 -0.75 0.95 -0.4 0.9 -0.1 C0.75 0 0.7 0.25 0.55 0.2 C0.4 0.1 0.45 -0.15 0.25 -0.25 C0.15 -0.4 0.2 -0.55 0.3 -0.6 Z', land);
    oval(ctx, 0, -1, 0.42, 0.16, '#eef6ff');
    oval(ctx, 0, 1, 0.5, 0.15, '#eef6ff');
    const g = ctx.createRadialGradient(-0.4, -0.4, 0.2, 0, 0, 1.15);
    g.addColorStop(0, 'rgba(255,255,255,0.18)');
    g.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,10,40,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(150,200,255,0.7)';
    ctx.lineWidth = Math.max(0.05, 1 / r);
    ctx.stroke();
    ctx.restore();
  }

  // An old man in a robe, with a white beard; (x, y) = ground between his feet.
  function archimedes(ctx, x, y, s) {
    begin(ctx, x, y, s, 1);
    oval(ctx, -0.12, -0.04, 0.12, 0.05, '#a8743f');
    oval(ctx, 0.14, -0.04, 0.12, 0.05, '#a8743f');
    shape(ctx, 'M-0.2 -1.28 C-0.34 -0.9 -0.36 -0.4 -0.34 -0.08 L0.34 -0.08 C0.36 -0.4 0.34 -0.9 0.2 -1.28 Z', '#f3efe2', '#8b8677', 0.03);
    shape(ctx, 'M-0.2 -1.26 L0.3 -0.45 L0.33 -0.12 L0.05 -0.12 L-0.27 -1 Z', '#c0563f');
    stroke(ctx, '#e9b184', 0.12, 'M0.18 -1.12 L0.44 -0.86');
    oval(ctx, 0, -1.48, 0.24, 0.26, '#e9b184');
    shape(ctx, 'M-0.25 -1.5 C-0.3 -1.15 -0.05 -0.95 0.04 -1 C0.2 -1.02 0.3 -1.2 0.25 -1.46 C0.16 -1.36 -0.12 -1.36 -0.25 -1.5 Z', '#eef0f5', '#b9c0cd', 0.02);
    shape(ctx, 'M-0.26 -1.46 C-0.32 -1.72 -0.1 -1.8 0.02 -1.76 C-0.1 -1.68 -0.16 -1.58 -0.17 -1.46 Z', '#eef0f5');
    oval(ctx, -0.02, -1.52, 0.03, 0.035, '#10233a');
    oval(ctx, 0.15, -1.52, 0.03, 0.035, '#10233a');
    ctx.restore();
  }

  return { SIZE, child, elephant, childTop, elephantTop, hands, cart, pivot, earth, archimedes };
})();
