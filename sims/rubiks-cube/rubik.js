// The Rubik's cube page: drawing and turning the cube, the solving helper, painting a
// real cube, the hidden rules, the repeat experiment and the counting section.
// The cube itself (moves, rules, solver) lives in cube.js.
(() => {
  'use strict';

  const t = Site.t;
  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');

  const PALETTE = ['#ffd500', '#ffffff', '#009b48', '#0046ad', '#ff5800', '#c41e3a', '#8a8f98'];
  const COLOR_WORDS = ['yellow', 'white', 'green', 'blue', 'orange', 'red', 'grey'];
  const FACE_WORDS = { U: 'Up', D: 'Down', F: 'Front', B: 'Back', L: 'Left', R: 'Right' };
  const STAGES = ['White cross', 'White corners', 'Middle layer', 'Yellow cross', 'Yellow edges',
    'Yellow corners in place', 'Turn the yellow corners'];
  const STAGE_TIPS = [
    'Bring each white edge down to the bottom, next to the centre of its colour.',
    'Bring each white corner above its spot, then repeat the recipe until it drops in.',
    'Move the edges without yellow from the top into the middle layer.',
    'Make a yellow cross on top.',
    'Turn the top edges so that each one matches the centre below it.',
    'Move the yellow corners to their right spots. They may still be twisted.',
    'Twist each yellow corner until yellow is on top. The bottom comes back at the end!',
  ];
  const DEG = Math.PI / 180;
  const FRONT_YAW = { F: -35, R: -125, B: 145, L: 55 };
  const PITCH = 28;
  const DIST = 11;                       // camera distance, in piece widths
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

  const S = {
    cube: Cube.solved(),
    base: Cube.solved(),       // the starting cube ("put it back together" replays from here)
    history: [],               // { type: 'move', m } or { type: 'tamper', kind }
    queue: [],                 // moves waiting to be animated
    anim: null,
    speed: 0.28,
    front: 'F',                // which side is held in front (yellow always on top)
    yaw: FRONT_YAW.F * DEG, pitch: PITCH * DEG, yawTarget: null, pitchTarget: null,
    labels: true,
    paint: null,               // selected colour while painting, else null
    paintBackup: null,
    help: null,
    repeat: null,
    dirty: true,
  };

  // ---------- Small vector helpers ----------

  const vadd = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const vmul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const veq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  function rotF(v, axis, a) {
    const c = Math.cos(a), s = Math.sin(a);
    const [x, y, z] = v;
    if (axis === 0) return [x, y * c - z * s, y * s + z * c];
    if (axis === 1) return [z * s + x * c, y, z * c - x * s];
    return [x * c - y * s, x * s + y * c, z];
  }
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  const faceOfNormal = (n) => Object.keys(Cube.FACE_N).find((f) => veq(Cube.FACE_N[f], n));
  // Letter a face has when S.front is held in front.
  const relLetter = (abs) => Object.keys(Cube.VIEW[S.front]).find((r) => Cube.VIEW[S.front][r] === abs);
  const colorWord = (i) => t(COLOR_WORDS[i]);

  // ---------- Canvas ----------

  let dpr = 1, polys = [];
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    draw();
  }
  new ResizeObserver(resize).observe(canvas);

  function draw() {
    S.dirty = false;
    const w = canvas.width / dpr, h = canvas.height / dpr;
    if (!w || !h) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2a3550');
    bg.addColorStop(1, '#111624');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const f = Math.min(w, h) * 0.135;
    const cx = w / 2, cy = h / 2 + h * 0.02;
    const view = (v) => rotF(rotF(v, 1, S.yaw), 0, S.pitch);
    const proj = (v) => { const k = f * DIST / (DIST - v[2]); return [cx + v[0] * k, cy - v[1] * k]; };
    const light = [-0.35, 0.65, 0.68];

    const A = S.anim;
    const angle = A ? A.quarter * Math.PI / 2 * ease(Math.min(1, A.t)) : 0;
    const items = S.cube.map((c) => {
      const moving = A && c.p[A.axis] === A.layer;
      const tr = moving ? (v) => rotF(v, A.axis, angle) : (v) => v;
      return { c, tr, z: view(tr(c.p))[2] };
    });
    items.sort((a, b) => a.z - b.z);

    polys = [];
    ctx.lineJoin = 'round';
    for (const it of items) {
      for (const d of DIRS) {
        const nV = view(it.tr(d));
        const fc = view(it.tr(vadd(it.c.p, vmul(d, 0.5))));
        if (dot(nV, [-fc[0], -fc[1], DIST - fc[2]]) <= 0) continue;
        const u = d[0] ? [0, 1, 0] : [1, 0, 0];
        const v = cross(d, u);
        const quad = (hs, off) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
          proj(view(it.tr(vadd(it.c.p, vmul(d, off), vmul(u, a * hs), vmul(v, b * hs))))));
        const body = quad(0.5, 0.5);
        path(body);
        ctx.fillStyle = '#0c0e13';
        ctx.fill();
        ctx.strokeStyle = '#05060a';
        ctx.lineWidth = 1;
        ctx.stroke();
        const st = it.c.s.find((s) => veq(s.n, d));
        if (!st) { polys.push({ pts: body, st: null }); continue; }
        const k = 0.7 + 0.3 * Math.max(0, dot(nV, light));
        const sq = quad(0.4, 0.502);
        path(sq);
        ctx.fillStyle = shade(PALETTE[st.c], k);
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = f * 0.07;
        ctx.fill();
        ctx.stroke();
        polys.push({ pts: body, st, cubie: it.c });
        if (S.labels && it.c.s.length === 1) {
          const [lx, ly] = proj(view(it.tr(vadd(it.c.p, vmul(d, 0.5)))));
          ctx.font = `700 ${Math.round(f * 0.42)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = st.c === 1 || st.c === 0 ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.85)';
          ctx.fillText(relLetter(faceOfNormal(d)), lx, ly + 1);
        }
      }
    }

    // Arrow showing the helper's next move.
    const H = S.help;
    if (H && !S.anim && !S.queue.length && H.pos < H.flat.length) drawArrow(H.flat[H.pos].abs, f, view, proj);

    // Caption
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText(S.paint != null ? t('Click a sticker to paint it') : t('Drag to look around the cube'), 12, h - 12);
  }

  function path(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function drawArrow(m, f, view, proj) {
    const mv = Cube.parseMove(m);
    const n = Cube.FACE_N[mv.face];
    const c = vmul(n, 1.53);
    const cV = view(c), nV = view(n);
    if (dot(nV, [-cV[0], -cV[1], DIST - cV[2]]) <= 0) return;   // face turned away from us
    const u = n[0] ? [0, 1, 0] : [1, 0, 0];
    const v = cross(n, u);
    const dir = mv.k === -1 ? 1 : -1;                 // clockwise = decreasing angle
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = 2.2 + dir * i / 40 * Math.PI * 1.45;
      pts.push(proj(view(vadd(c, vmul(u, Math.cos(a) * 0.95), vmul(v, Math.sin(a) * 0.95)))));
    }
    const drawIt = (color, width) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts) ctx.lineTo(p[0], p[1]);
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.stroke();
      const [x1, y1] = pts[pts.length - 3], [x2, y2] = pts[pts.length - 1];
      const ang = Math.atan2(y2 - y1, x2 - x1), s = f * 0.32;
      ctx.beginPath();
      ctx.moveTo(x2 + Math.cos(ang) * s * 0.6, y2 + Math.sin(ang) * s * 0.6);
      ctx.lineTo(x2 + Math.cos(ang + 2.4) * s, y2 + Math.sin(ang + 2.4) * s);
      ctx.lineTo(x2 + Math.cos(ang - 2.4) * s, y2 + Math.sin(ang - 2.4) * s);
      ctx.closePath();
      ctx.fillStyle = color; ctx.fill();
      if (width > 6) { ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke(); }
    };
    drawIt('rgba(0,0,0,0.75)', f * 0.16);
    drawIt('#ff7a1a', f * 0.09);
    if (mv.k === 2) {
      const [lx, ly] = proj(view(c));
      ctx.font = `800 ${Math.round(f * 0.5)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText('×2', lx, ly); ctx.fillStyle = '#fff'; ctx.fillText('×2', lx, ly);
    }
  }

  // ---------- Animation loop ----------

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    tick(dt);
    if (S.dirty) draw();
    requestAnimationFrame(frame);
  }

  function tick(dt) {
    for (const k of ['yaw', 'pitch']) {
      const target = S[k + 'Target'];
      if (target == null) continue;
      const d = wrapAngle(target - S[k]);
      if (Math.abs(d) < 0.003) { S[k] = target; S[k + 'Target'] = null; }
      else S[k] += d * Math.min(1, dt * 7);
      S.dirty = true;
    }
    if (S.anim) {
      S.anim.t += dt / S.anim.job.dur;
      if (S.anim.t >= 1) { const job = S.anim.job; S.anim = null; finish(job); startNext(); }
      S.dirty = true;
    }
    helpTick(dt);
    repeatTick(dt);
  }

  function enqueue(moves, opts = {}) {
    moves.forEach((m, i) => S.queue.push({
      m, record: opts.record !== false, dur: opts.dur != null ? opts.dur : S.speed, helper: !!opts.helper,
      done: i === moves.length - 1 ? opts.done : null,
    }));
    startNext();
  }

  function startNext() {
    while (!S.anim && S.queue.length) {
      const job = S.queue.shift();
      if (job.dur > 0) { S.anim = { job, t: 0, ...Cube.moveAxis(job.m) }; S.dirty = true; }
      else finish(job);
    }
  }

  function finish(job) {
    Cube.apply(S.cube, [job.m]);
    if (job.record) S.history.push({ type: 'move', m: job.m });
    if (job.done) job.done();
    afterChange();
  }

  const busy = () => !!S.anim || S.queue.length > 0;

  // ---------- Player actions ----------

  function msg(text) { $('msg').innerHTML = text || ''; }

  // Any move the player makes stops the helper and the repeat experiment.
  function userTakesOver() {
    if (S.help) { stopHelp(); msg(t('You turned the cube yourself, so the helper stopped. Press "Solve it step by step" to start again.')); }
    if (S.repeat) stopRepeat();
  }

  function userMoves(relMoves, opts = {}) {
    if (S.paint != null) return;
    userTakesOver();
    enqueue(relMoves.map((m) => Cube.toAbs(S.front, m)), opts);
  }

  function setFront(front, resetPitch = true) {
    S.front = front;
    S.yawTarget = S.yaw + wrapAngle(FRONT_YAW[front] * DEG - S.yaw);
    if (resetPitch) S.pitchTarget = PITCH * DEG;
    updateFaceButtons();
    S.dirty = true;
  }

  function scramble() {
    if (S.paint != null) return;
    userTakesOver();
    S.queue = [];
    const moves = Cube.scramble(25);
    msg(t('Scramble:') + ' <code>' + moves.join(' ') + '</code>');
    enqueue(moves, { dur: S.speed ? Math.min(S.speed, 0.08) : 0 });
  }

  function undo() {
    if (S.paint != null || busy()) return;
    userTakesOver();
    const last = S.history.pop();
    if (!last) return;
    if (last.type === 'move') enqueue([Cube.invertMove(last.m)], { record: false });
    else { tamperOp(last.kind, true); afterChange(); }
  }

  function reset() {
    stopHelp(); stopRepeat();
    if (S.paint != null) endPaint(false);
    S.queue = []; S.anim = null;
    S.cube = Cube.solved(); S.base = Cube.solved(); S.history = [];
    setFront('F');
    msg('');
    afterChange();
  }

  function resetView() { setFront(S.front); }

  // ---------- Taking it apart ----------

  function tamperOp(kind, undoing) {
    if (kind === 'twist') { Cube.twistCorner(S.cube); if (undoing) Cube.twistCorner(S.cube); }
    else if (kind === 'flip') Cube.flipEdge(S.cube);
    else Cube.swapEdges(S.cube);
  }

  function tamper(kind) {
    if (S.paint != null || busy()) return;
    userTakesOver();
    tamperOp(kind, false);
    S.history.push({ type: 'tamper', kind });
    const what = { twist: t('You twisted the top front-right corner.'), flip: t('You flipped the top front edge.'), swap: t('You swapped the top front and top right edges.') };
    msg(what[kind]);
    afterChange();
  }

  function repair() {
    if (S.paint != null || busy()) return;
    if (!S.history.some((h) => h.type === 'tamper')) { msg(t('Nothing to fix: every piece was put back properly.')); return; }
    userTakesOver();
    S.history = S.history.filter((h) => h.type === 'move');
    S.cube = Cube.apply(Cube.clone(S.base), S.history.map((h) => h.m));
    msg(t('Fixed! The cube now has all its pieces the right way round, as if you had only turned it.'));
    afterChange();
  }

  // ---------- The helper ----------

  function startHelp() {
    if (S.paint != null) return;
    if (S.repeat) stopRepeat();
    if (busy()) return;
    if (Cube.isSolved(S.cube)) { msg(t('It is already solved! Scramble it first, or paint your own cube.')); return; }
    const res = Cube.solve(S.cube);
    if (res.problems) {
      msg(t('This cube can never be solved by turning: a piece was put back wrong. Press "Put it back together properly" first.'));
      return;
    }
    const flat = [];
    res.steps.forEach((s, chunk) => s.moves.forEach((rel, i) => flat.push({ chunk, i, rel, abs: s.abs[i], front: s.front, stage: s.stage })));
    S.help = { steps: res.steps, flat, pos: 0, playing: false, wait: 0, stopAt: null };
    msg('');
    setFront(flat[0].front);
    renderHelp();
    S.dirty = true;
  }

  function stopHelp() {
    if (!S.help) return;
    S.help = null;
    S.queue = S.queue.filter((j) => !j.helper);
    renderHelp();
    S.dirty = true;
  }

  function helpNext() {
    const H = S.help;
    if (!H || busy()) return;
    const item = H.flat[H.pos];
    if (!item) return;
    if (item.front !== S.front) setFront(item.front, false);
    enqueue([item.abs], { done: () => {
      H.pos++;
      const nxt = H.flat[H.pos];
      if (nxt && nxt.chunk !== item.chunk) H.wait = 0.9;
      if (H.stopAt != null && (!nxt || nxt.chunk !== item.chunk)) { H.playing = false; H.stopAt = null; }
      if (!nxt) finishHelp();
      renderHelp();
    }, helper: true });
  }

  function finishHelp() {
    const n = S.help.flat.length;
    S.help = null;
    renderHelp();
    msg(t('Solved in {n} moves with the beginner\'s method! Now try it on a real cube.', { n }));
  }

  function helpTick(dt) {
    const H = S.help;
    if (!H || !H.playing || busy()) return;
    if (H.wait > 0) { H.wait -= dt; return; }
    helpNext();
  }

  function togglePlay() {
    const H = S.help;
    if (!H) return;
    H.playing = !H.playing;
    H.stopAt = null;
    if (H.playing) helpNext();
    renderHelp();
  }

  function renderHelp() {
    const H = S.help, box = $('help-box');
    box.hidden = !H;
    if (!H) return;
    const item = H.flat[Math.min(H.pos, H.flat.length - 1)];
    const step = H.steps[item.chunk];
    $('help-stage').textContent = t('Step {n} of 7: {name}', { n: step.stage, name: t(STAGES[step.stage - 1]) });
    const fc = Cube.centerColor(S.cube, step.front);
    $('help-hold').innerHTML = `<span class="face-dot" style="background:${PALETTE[fc]}"></span>` +
      '<span>' + t('Hold the cube with yellow on top and {color} in front.', { color: '<strong>' + colorWord(fc) + '</strong>' }) + '</span>';
    $('help-tip').textContent = t(STAGE_TIPS[step.stage - 1]);
    $('help-moves').innerHTML = step.moves.map((m, i) => {
      const cls = i < item.i || (H.pos >= H.flat.length) ? 'done' : i === item.i ? 'now' : '';
      return `<span class="${cls}">${m}</span>`;
    }).join('');
    $('help-progress').textContent = t('Move {a} of {b}', { a: Math.min(H.pos + 1, H.flat.length), b: H.flat.length });
    $('help-play').textContent = H.playing ? t('Pause') : t('Play');
  }

  // ---------- Painting a real cube ----------

  function startPaint() {
    if (S.paint != null) { endPaint(false); return; }
    stopHelp(); stopRepeat();
    if (busy()) return;
    S.paintBackup = { cube: Cube.clone(S.cube), base: Cube.clone(S.base), history: S.history.slice() };
    S.paint = 0;
    setFront('F');
    $('paint-box').hidden = false;
    $('paint').textContent = t('Stop painting');
    canvas.classList.add('painting');
    $('paint-problems').innerHTML = '';
    msg('');
    afterChange();
  }

  function endPaint(keep) {
    if (!keep && S.paintBackup) {
      S.cube = S.paintBackup.cube; S.base = S.paintBackup.base; S.history = S.paintBackup.history;
    }
    S.paint = null;
    S.paintBackup = null;
    $('paint-box').hidden = true;
    $('paint').textContent = t('Paint the colours');
    canvas.classList.remove('painting');
    afterChange();
  }

  function problemText(p) {
    const colors = (cs) => cs.map(colorWord).join(' + ');
    switch (p.code) {
      case 'grey': return t('There are still {n} grey stickers to paint.', { n: p.n });
      case 'count': return t('There are {n} {color} stickers, but there should be 9.', { n: p.n, color: colorWord(p.color) });
      case 'badPiece': return t('A piece has colours that can never be together: {colors}.', { colors: colors(p.colors) });
      case 'duplicate': return t('Two pieces have the same colours: {colors}.', { colors: colors(p.colors) });
      case 'mirror': return t('The corner {colors} has its colours in an impossible order.', { colors: colors(p.colors) });
      case 'twist': return t('One corner is twisted. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
      case 'flip': return t('One edge is flipped. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
      default: return t('Two pieces are swapped. A real cube cannot get like this by turning. Check your colours, or someone took it apart!');
    }
  }

  function showPaintProblems(problems) {
    $('paint-problems').innerHTML = problems.map((p) => `<li>${problemText(p)}</li>`).join('');
  }

  function paintDone() {
    const problems = Cube.check(S.cube);
    if (problems.length) { showPaintProblems(problems); return; }
    S.base = Cube.clone(S.cube);
    S.history = [];
    endPaint(true);
    msg(t('Your cube is ready! Press "Solve it step by step" and follow along.'));
  }

  // A cube read by the camera scanner (scan.js).
  function useScan(cube) {
    S.queue = []; S.anim = null;
    const problems = Cube.check(cube);
    if (!problems.length) {
      S.cube = cube; S.base = Cube.clone(cube); S.history = [];
      setFront('F');
      afterChange();
      msg(t('Scanned! Check that the screen cube looks like yours, then press "Solve it step by step".'));
      return;
    }
    startPaint();                       // Cancel goes back to the cube from before the scan
    S.cube = cube;
    showPaintProblems(problems);
    msg(t('Scanned! Some colours look wrong. Tap the stickers that differ from your cube to fix them, then press "Check my cube".'));
    afterChange();
  }

  function stopAll() {
    stopHelp(); stopRepeat();
    if (S.paint != null) endPaint(false);
    msg('');
  }

  function paintGrey() {
    for (const c of S.cube) if (c.s.length > 1) for (const s of c.s) s.c = Cube.GREY;
    afterChange();
  }

  function paintAt(x, y) {
    for (let i = polys.length - 1; i >= 0; i--) {
      const p = polys[i];
      if (!inside(p.pts, x, y)) continue;
      if (!p.st) return;
      if (p.cubie.s.length === 1) { msg(t("The centres can't be painted: they never move. Turn your cube so it matches them.")); return; }
      p.st.c = S.paint;
      msg('');
      afterChange();
      return;
    }
  }

  function inside(pts, x, y) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  function buildPalette() {
    const pal = $('palette');
    pal.innerHTML = '';
    PALETTE.forEach((col, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.background = col;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', colorWord(i));
      b.title = colorWord(i);
      b.dataset.color = i;
      b.innerHTML = '<span class="cnt"></span>';
      b.addEventListener('click', () => { S.paint = i; updatePalette(); });
      pal.appendChild(b);
    });
  }

  function updatePalette() {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const c of S.cube) for (const s of c.s) counts[s.c]++;
    for (const b of $('palette').children) {
      const i = +b.dataset.color;
      b.setAttribute('aria-checked', String(S.paint === i));
      b.querySelector('.cnt').textContent = i === Cube.GREY ? (counts[i] || '') : counts[i] + '/9';
    }
  }

  // ---------- Repeat experiment ----------

  function startRepeat() {
    if (S.paint != null) return;
    const seq = Cube.parseSeq($('rep-seq').value);
    if (!seq || !seq.length) { $('rep-out').textContent = t("Use the letters U D L R F B, with ' for backwards and 2 for a half turn."); return; }
    stopHelp();
    if (busy()) return;
    setFront('F', false);
    const order = Cube.order(seq);
    S.repeat = { seq, order, rep: 0, paused: false, acc: 0, fast: order > 12 };
    $('rep-stop').disabled = false;
    renderRepeat();
  }

  function stopRepeat() {
    if (!S.repeat) return;
    S.repeat = null;
    $('rep-stop').disabled = true;
    $('rep-go').textContent = t('Repeat!');
  }

  function repeatTick(dt) {
    const R = S.repeat;
    if (!R || R.paused || busy()) return;
    if (R.rep >= R.order) {
      const n = R.order, moves = R.order * R.seq.length;
      stopRepeat();
      $('rep-out').innerHTML = t('Back to the start after <strong>{n}</strong> repeats ({m} moves)!', { n: Site.num(n, 0), m: Site.num(moves, 0) });
      return;
    }
    if (!R.fast || R.rep < 2) {
      enqueue(R.seq, { dur: S.speed ? Math.min(S.speed, 0.2) : 0, done: () => { R.rep++; renderRepeat(); } });
      return;
    }
    // Speed up: show many repeats per second, finishing in a few seconds.
    const left = R.order - R.rep;
    const rate = Math.max(3, (R.order - 2) / Math.min(8, Math.max(2, (R.order - 2) * 0.3)));
    R.acc += dt * rate;
    const k = Math.min(left, Math.floor(R.acc));
    if (!k) return;
    R.acc -= k;
    for (let i = 0; i < k; i++) {
      Cube.apply(S.cube, R.seq);
      for (const m of R.seq) S.history.push({ type: 'move', m });
    }
    R.rep += k;
    renderRepeat();
    afterChange();
  }

  function renderRepeat() {
    const R = S.repeat;
    if (!R) return;
    $('rep-out').innerHTML = t('Repeats so far: <strong>{n}</strong>', { n: Site.num(R.rep, 0) }) +
      (R.fast && R.rep >= 2 ? ' · ' + t('fast forward…') : '');
    $('rep-go').textContent = R.paused ? t('Resume') : t('Pause');
  }

  function repeatButton() {
    const R = S.repeat;
    if (!R) { startRepeat(); return; }
    R.paused = !R.paused;
    renderRepeat();
  }

  // ---------- Readouts ----------

  function updateFaceButtons() {
    for (const row of document.querySelectorAll('.face-name')) {
      const abs = Cube.VIEW[S.front][row.dataset.face];
      row.querySelector('.face-dot').style.background = PALETTE[Cube.centerColor(S.cube, abs)];
    }
  }

  function afterChange() {
    const moves = S.history.filter((h) => h.type === 'move');
    $('r-moves').textContent = Site.num(moves.length, 0);
    const last = moves.slice(-30).map((h) => h.m);
    $('history').textContent = last.length ? (moves.length > 30 ? '… ' : '') + last.join(' ') : t('No moves yet.');

    const painting = S.paint != null;
    const problems = painting ? null : Cube.check(S.cube);
    const solved = !painting && Cube.isSolved(S.cube);
    $('r-status').textContent = painting ? t('Painting…') : solved ? t('Solved!') : problems.length ? t('Impossible!') : t('Mixed up');

    // Hidden rules
    const rules = $('rules');
    if (painting || problems.some((p) => !['twist', 'flip', 'parity'].includes(p.code))) {
      rules.innerHTML = `<li>${t('Finish painting to see the hidden rules.')}</li>`;
      $('verdict').textContent = '';
      $('r-rules').textContent = '–';
    } else {
      const inv = Cube.invariants(S.cube);
      const ok = (b) => `<span class="${b ? 'ok' : 'bad'}">${b ? '✓' : '✗'}</span> `;
      const word = (p) => p ? t('odd') : t('even');
      rules.innerHTML = [
        ok(!inv.twist) + (inv.twist === 1 ? t('Corner twists: one third of a turn left over') : inv.twist === 2 ? t('Corner twists: two thirds of a turn left over') : t('Corner twists add up to whole turns')),
        ok(!inv.flip) + (inv.flip ? t('One edge is flipped on its own') : t('Flipped edges come in pairs')),
        ok(inv.cornerParity === inv.edgeParity) + t('Swaps: corners {a}, edges {b}', { a: word(inv.cornerParity), b: word(inv.edgeParity) }),
      ].map((x) => `<li>${x}</li>`).join('');
      const good = !problems.length;
      $('verdict').textContent = good ? t('This cube can be solved.') : t('This cube can never be solved by turning!');
      $('r-rules').innerHTML = good ? `<span class="ok-mark">✓</span> ${t('kept')}` : `✗ ${t('broken')}`;
    }
    if (painting) updatePalette();
    updateFaceButtons();
    S.dirty = true;
    if (!S.anim) draw();
  }

  // ---------- Controls ----------

  function buildFaceButtons() {
    const grid = $('face-buttons');
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) {
      const name = document.createElement('div');
      name.className = 'face-name';
      name.dataset.face = f;
      name.innerHTML = `<span class="face-dot"></span>${t(FACE_WORDS[f])}`;
      grid.appendChild(name);
      for (const m of [f, f + "'", f + '2']) {
        const b = document.createElement('button');
        b.className = 'btn';
        b.textContent = m;
        b.addEventListener('click', () => userMoves([m]));
        grid.appendChild(b);
      }
    }
  }

  function initCount() {
    const fmt = (n) => BigInt(n).toLocaleString(Site.locale);
    const rows = [
      { math: '8 × 7 × 6 × 5 × 4 × 3 × 2 × 1', f: 40320n },
      { math: '3 × 3 × 3 × 3 × 3 × 3 × 3', f: 2187n },
      { math: '12 × 11 × 10 × … × 2 × 1', f: 479001600n },
      { math: '2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2 × 2', f: 2048n },
      { math: '÷ 2', f: null },
    ];
    let total = 1n;
    rows.forEach((r, i) => {
      total = r.f ? total * r.f : total / 2n;
      const lead = r.f ? r.math + ' = ' + fmt(r.f) : r.math;
      $('cm-' + i).innerHTML = `${lead}<br>${t('Total so far:')} <span class="total">${fmt(total)}</span>`;
    });
    $('big-number').textContent = fmt(total);
    const N = Number(total);
    const years = N / 31557600;
    const cube = 0.057, earth = 5.1e14;
    const depth = N * cube * cube / earth * cube;
    const lightYears = N * cube / 9.4607e15;
    $('compare').innerHTML = [
      t('Showing one position every second would take about {y} billion years: around {k} times the age of the Universe.', { y: Site.num(years / 1e9, 0), k: Site.num(years / 13.8e9, 0) }),
      t('One real cube for every position (5.7 cm each) would cover the whole Earth in a layer {d} m deep.', { d: Site.num(depth, 0) }),
      t('Lined up in a row, those cubes would stretch {ly} light-years: far past the nearest stars.', { ly: Site.num(lightYears, 0) }),
    ].map((x) => `<li>${x}</li>`).join('');

    const items = [...document.querySelectorAll('#count-steps li')];
    let shown = 1;
    const render = () => {
      items.forEach((li, i) => li.classList.toggle('hidden', i >= shown));
      $('count-result').hidden = shown < items.length;
      $('count-next').disabled = shown >= items.length;
    };
    $('count-next').addEventListener('click', () => { shown = Math.min(items.length, shown + 1); render(); });
    $('count-all').addEventListener('click', () => { shown = items.length; render(); });
    render();
  }

  // Pointer: drag to turn the view, click to paint.
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved < 4) return;
    S.yawTarget = S.pitchTarget = null;
    S.yaw += dx * 0.009;
    S.pitch = Math.max(-1.45, Math.min(1.45, S.pitch + dy * 0.009));
    S.dirty = true;
  });
  const endDrag = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.moved < 6 && S.paint != null) {
      const r = canvas.getBoundingClientRect();
      paintAt(e.clientX - r.left, e.clientY - r.top);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });

  document.addEventListener('keydown', (e) => {
    const el = e.target, tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const f = e.key.toUpperCase();
    if ('UDLRFB'.includes(f) && f.length === 1) {
      e.preventDefault();
      userMoves([e.shiftKey ? f + "'" : f]);
    }
  });
  Site.onSpace(() => {
    if (S.help) togglePlay();
    else if (S.repeat) repeatButton();
  });

  $('scramble').addEventListener('click', scramble);
  $('undo').addEventListener('click', undo);
  $('reset').addEventListener('click', reset);
  $('view-reset').addEventListener('click', resetView);
  $('labels').addEventListener('change', (e) => { S.labels = e.target.checked; S.dirty = true; draw(); });
  $('speed').addEventListener('change', (e) => { S.speed = +e.target.value; });
  $('solve').addEventListener('click', startHelp);
  $('help-next').addEventListener('click', () => { if (S.help) { S.help.playing = false; S.help.stopAt = null; helpNext(); renderHelp(); } });
  $('help-play').addEventListener('click', togglePlay);
  $('help-step').addEventListener('click', () => { if (S.help && !busy()) { S.help.playing = true; S.help.stopAt = S.help.pos; S.help.wait = 0; renderHelp(); } });
  $('help-stop').addEventListener('click', () => { stopHelp(); setFront('F'); });
  $('paint').addEventListener('click', startPaint);
  $('paint-done').addEventListener('click', paintDone);
  $('paint-grey').addEventListener('click', paintGrey);
  $('paint-cancel').addEventListener('click', () => endPaint(false));
  $('t-twist').addEventListener('click', () => tamper('twist'));
  $('t-flip').addEventListener('click', () => tamper('flip'));
  $('t-swap').addEventListener('click', () => tamper('swap'));
  $('repair').addEventListener('click', repair);
  $('rep-preset').addEventListener('change', (e) => {
    if (e.target.value) $('rep-seq').value = e.target.value;
    else { $('rep-seq').value = ''; $('rep-seq').focus(); }
  });
  $('rep-seq').addEventListener('input', () => { $('rep-preset').value = ''; });
  $('rep-seq').addEventListener('keydown', (e) => { if (e.key === 'Enter') { stopRepeat(); startRepeat(); } });
  $('rep-go').addEventListener('click', repeatButton);
  $('rep-stop').addEventListener('click', () => { stopRepeat(); $('rep-out').textContent = ''; });
  for (const b of document.querySelectorAll('[data-alg]')) {
    b.addEventListener('click', () => {
      if (S.paint != null) return;
      setFront('F', false);
      userMoves(b.dataset.alg.split(' '));
      msg(t('Recipe:') + ' <code>' + b.dataset.alg + '</code>');
      $('scene').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  // Redraw straight away after any control change (the animation loop may be paused in background tabs).
  document.addEventListener('input', () => { if (S.dirty) draw(); });
  document.addEventListener('click', () => { if (S.dirty) draw(); });

  window.RubikPage = { useScan, stopAll };
  buildFaceButtons();
  buildPalette();
  initCount();
  afterChange();
  requestAnimationFrame(frame);
})();
