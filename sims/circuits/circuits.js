// Circuit workshop: the page. The circuit itself is solved in solver.js and board.js, the
// puzzles are in puzzles.js and the drawing is in art.js.
(() => {
  'use strict';

  const DRAIN_TIME = 5;      // seconds of picture while the battery runs down
  const MELT_TIME = 0.9;     // a fuse melts
  const HEAT_TIME = 2;       // a short-circuited battery gets hot
  const LIFT = 40;           // px: a dragged piece floats this far above a finger
  const BOX_AT = 6, FREE_AT = 7;
  const TOOLS = [['wire', 'Wire'], ['bulb', 'Bulb'], ['battery', 'Battery'], ['switch', 'Switch'],
    ['fuse', 'Fuse'], ['meter', 'Meter'], ['off', 'Take away']];
  // What a new piece from the tray is like.
  const FRESH = {
    wire: { t: 'wire' }, bulb: { t: 'bulb' }, battery: { t: 'battery', f: 1 },
    switch: { t: 'switch', on: false }, fuse: { t: 'fuse', melted: false }, meter: { t: 'meter' },
  };

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);
  const num = (x, d = 0) => Site.num(x, d);
  const canvas = $('board'), ctx = canvas.getContext('2d');
  const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- State ----------

  // phase: 'prep' (put something in) -> 'guess' -> 'act' (guessed, not yet tested) ->
  // 'busy' (draining or melting) -> 'done'.
  const state = {
    puzzle: 0, round: 0, phase: 'guess', guess: null,
    board: {},                    // the board of the puzzle being played
    work: Puzzles.apply(Puzzles.LIST[FREE_AT].rounds[0].board), // the free workshop's board
    symbols: false,
    done: new Set(),              // ids of finished puzzles
    ticked: new Set(),            // ids of met challenges
    tested: new Set(),            // ids of tested objects
  };
  let result = null;              // Board.solve of what is shown
  let anim = null;                // { type: 'drain' | 'melt', time, key, after }
  let charge = 1, hot = 0;
  let hand = null;                // the tray piece in hand
  let drag = null;                // a piece being dragged out of the tray
  let history = [];               // workshop boards, for Undo
  let lines = [];                 // the result shown in the message box
  let note = '';                  // a passing remark in the workshop
  let cursor = null;              // keyboard cursor on the board
  let actedAt = 0;
  let mystery = null;             // puzzle 7: { box, options, shares, lead, choice, open }
  let lastBox = null;

  const puzzle = () => Puzzles.LIST[state.puzzle];
  const kind = () => puzzle().kind;
  const round = () => puzzle().rounds[state.round];
  const board = () => (kind() === 'free' ? state.work : state.board);
  const setBoard = (b) => { if (kind() === 'free') state.work = b; else state.board = b; };
  const choosing = () => state.phase === 'guess' || state.phase === 'act';

  // The edit the child can do by hand now (put in, take out, turn), or null.
  function pendingEdit() {
    if (kind() !== 'rounds') return null;
    const edit = state.phase === 'prep' ? round().prep : choosing() ? round().act : null;
    return edit && edit.do ? edit : null;
  }
  // The piece the tray offers in this puzzle round, if any.
  function roundPiece() {
    if (kind() !== 'rounds') return null;
    const edit = [round().prep, round().act].find((e) => e && e.do === 'place');
    return edit ? edit.piece.t : null;
  }

  // ---------- Keeping the state for this visit ----------

  function save() {
    Site.session.set('circuits', {
      puzzle: state.puzzle, round: state.round, symbols: state.symbols, board: state.work,
      done: [...state.done], ticked: [...state.ticked], tested: [...state.tested],
    });
  }

  // A saved board with anything unknown left out, or null if it is not a board at all.
  function cleanBoard(saved) {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    const out = {};
    for (const key of Board.GAPS) {
      const p = saved[key];
      if (!p || typeof p !== 'object') continue;
      if (p.t === 'object' && Puzzles.OBJECTS.some((o) => o.id === p.obj)) out[key] = { t: 'object', obj: p.obj };
      else if (Object.prototype.hasOwnProperty.call(FRESH, p.t)) {
        const piece = Object.assign({}, FRESH[p.t]);
        if (p.t === 'battery') piece.f = p.f ? 1 : 0;
        if (p.t === 'switch') piece.on = p.on === true;
        if (p.t === 'fuse') piece.melted = p.melted === true;
        if (p.t === 'bulb' && (p.n === 1 || p.n === 2)) piece.n = p.n;
        out[key] = piece;
      }
    }
    return out;
  }

  function restore() {
    const s = Site.session.get('circuits');
    if (!s || typeof s !== 'object') return;
    const known = (list, ids) => new Set(Array.isArray(list) ? list.filter((id) => ids.includes(id)) : []);
    state.done = known(s.done, Puzzles.LIST.map((p) => p.id));
    state.ticked = known(s.ticked, Puzzles.CHALLENGES.map((c) => c.id));
    state.tested = known(s.tested, Puzzles.OBJECTS.map((o) => o.id));
    state.symbols = s.symbols === true;
    state.work = cleanBoard(s.board) || state.work;
    if (Number.isInteger(s.puzzle) && Puzzles.LIST[s.puzzle]) state.puzzle = s.puzzle;
    if (Number.isInteger(s.round) && puzzle().rounds[s.round]) state.round = s.round;
  }

  // ---------- Solving ----------

  function solve() {
    const opts = { resist: Puzzles.resist, dead: charge <= 0 };
    if (kind() === 'box') Object.assign(opts, Puzzles.boxOpts(mystery.box, mystery.lead));
    result = Board.solve(board(), opts);
  }
  const solveOther = (b) => Board.solve(b, { resist: Puzzles.resist });

  // Solve, and let a fuse with too much current melt: one at a time, the one with the most
  // current first. `after` runs when nothing more is going to happen.
  function settle(after) {
    anim = null;
    solve();
    if (!result.overFuses.length) {
      if (after) after();
      return;
    }
    const size = (k) => Math.abs(result.I[k]);
    const key = result.overFuses.reduce((a, b) => (size(b) > size(a) ? b : a));
    anim = { type: 'melt', time: 0, key, after };
    if (calmQuery.matches) endAnimation();
  }

  function endAnimation() {
    const a = anim;
    anim = null;
    if (a.type === 'melt') {
      setBoard(Board.place(board(), a.key, { t: 'fuse', melted: true }));
      settle(a.after);
    } else {
      charge = 0;
      solve();
      a.after();
    }
    refresh();
  }

  // ---------- The flow of the puzzles ----------

  // Start puzzle i at round r.
  function load(i, r = 0) {
    state.puzzle = i;
    state.round = r;
    anim = null;
    charge = 1;
    hot = 0;
    drag = null;
    history = [];
    note = '';
    lines = [];
    if (kind() === 'box') {
      state.board = Board.clone(round().board); // the tester
      newBox();
    }
    else if (kind() === 'free') {
      mystery = null;
      hand = null;
      state.phase = 'act';
      settle(checkChallenges);
    } else {
      mystery = null;
      if (kind() === 'objects' && state.tested.size === Puzzles.OBJECTS.length) state.tested.clear();
      loadRound();
      return;
    }
    refresh();
  }

  function loadRound() {
    const r = round();
    anim = null;
    charge = 1;
    hot = 0;
    lines = [];
    state.guess = null;
    state.board = Board.clone(r.board);
    state.phase = r.prep ? 'prep' : r.question ? 'guess' : 'act';
    hand = roundPiece();
    solve();
    refresh();
  }

  function nudge() {
    $('guess').classList.add('nudge');
    $('guess-hint').textContent = t('Guess first!');
  }

  function pickGuess(id) {
    if (!choosing() || !round().question) return;
    state.guess = id;
    state.phase = 'act';
    refresh();
  }

  function doPrep() {
    state.board = Puzzles.apply(state.board, round().prep);
    state.phase = round().question ? 'guess' : 'act';
    hand = roundPiece();
    solve();
    refresh();
  }

  function doAct() {
    if (!choosing()) return;
    const r = round();
    if (r.question && !state.guess) {
      nudge();
      return;
    }
    // Measure before the battery runs down: the hours go in the answer.
    const before = result;
    state.phase = 'busy';
    if (r.act === 'drain') {
      anim = { type: 'drain', time: 0, hours: before.hours, after: () => finish(before) };
      if (calmQuery.matches) endAnimation();
    } else {
      state.board = Puzzles.apply(state.board, r.act);
      settle(() => finish(result));
    }
    refresh();
  }

  // The round is over: tell what happened.
  function finish(measured) {
    const r = round();
    state.phase = 'done';
    actedAt = performance.now();
    const vars = {
      i: num(measured.battery * 1000),
      a: num(measured.battery),
      h: num(measured.hours),
      h1: num(Board.CAPACITY / (Board.EMF / (Board.R_BULB + Board.R_IN))),
    };
    lines = [];
    if (r.question) lines.push(t(state.guess === r.answer ? r.right : r.wrong));
    lines.push(...r.lines.map((line) => t(line, vars)));
    if (kind() === 'objects') {
      state.tested.add(r.object);
      if (state.tested.size === Puzzles.OBJECTS.length) {
        state.done.add(puzzle().id);
        lines.push(t(puzzle().done));
      }
    } else if (state.round === puzzle().rounds.length - 1) state.done.add(puzzle().id);
    refresh();
    showResult();
  }

  function nextStep() {
    const rounds = puzzle().rounds;
    if (kind() === 'objects' && state.tested.size < rounds.length) {
      for (let i = 1; i <= rounds.length; i++) {
        const r = (state.round + i) % rounds.length;
        if (!state.tested.has(rounds[r].object)) { state.round = r; break; }
      }
      loadRound();
    } else if (kind() === 'rounds' && state.round < rounds.length - 1) {
      state.round++;
      loadRound();
    } else load(state.puzzle + 1);
    showQuestion();
  }

  // The one big button, and the Space key.
  function main() {
    if (state.phase === 'busy' || anim && kind() !== 'free') return;
    if (kind() === 'free') toggleAll();
    else if (kind() === 'box') boxMain();
    else if (state.phase === 'prep') doPrep();
    else if (choosing()) doAct();
    // A quick second tap must not skip the answer.
    else if (performance.now() - actedAt > 500) nextStep();
  }

  function mainText() {
    if (kind() === 'free') {
      const open = Object.values(state.work).some((p) => p.t === 'switch' && !p.on);
      const any = Object.values(state.work).some((p) => p.t === 'switch');
      return open || !any ? t('Close the switch!') : t('Open the switch');
    }
    if (kind() === 'box') {
      if (mystery.open) return t('Next puzzle');
      if (mystery.choice !== null) return t('Open the box!');
      const pair = Puzzles.PAIRS.find((p) => !(p in mystery.shares));
      if (!pair) return t('Open the box!');
      return t({ AB: 'Test A and B', AC: 'Test A and C', BC: 'Test B and C' }[pair]);
    }
    if (state.phase === 'prep') return t(round().prepText);
    if (state.phase !== 'done') return t(round().actText);
    if (kind() === 'objects') return t(state.tested.size < Puzzles.OBJECTS.length ? 'Next object' : 'Next puzzle');
    return t(state.round < puzzle().rounds.length - 1 ? 'Next question' : 'Next puzzle');
  }

  // ---------- Tapping the board (also with Enter and Delete) ----------

  function tapGap(key, takeAway = false) {
    if (!key) return;
    if (kind() === 'free') {
      workshopTap(key, takeAway);
      return;
    }
    if (kind() === 'box' || state.phase === 'busy') return;
    const edit = pendingEdit(), piece = state.board[key];
    if (edit && edit.key === key && (!takeAway || edit.do === 'remove')) {
      if (state.phase === 'prep') doPrep();
      else doAct();
    } else if (!takeAway && piece && piece.t === 'switch') {
      if (state.phase === 'prep') {
        $('guess-hint').textContent = t('First put bulb 2 in.');
      } else if (state.phase === 'done') {
        state.board[key] = { t: 'switch', on: !piece.on };
        settle();
        refresh();
      } else if (round().question && !state.guess) nudge();
      else if (round().act === 'close') doAct();
    }
  }

  // ---------- The mystery box ----------

  function newBox() {
    const { box, options } = Puzzles.pickBox(Math.random, lastBox);
    lastBox = box.id;
    mystery = { box, options, shares: {}, lead: null, choice: null, open: false };
    state.phase = 'guess';
    lines = [];
    hand = null;
    solve();
    buildBox();
  }

  function testPair(pair) {
    mystery.lead = pair;
    mystery.shares[pair] = Puzzles.testBox(mystery.box, pair);
    solve();
    refresh();
  }

  function boxMain() {
    if (mystery.open) {
      if (performance.now() - actedAt > 500) nextStep();
      return;
    }
    const pair = Puzzles.PAIRS.find((p) => !(p in mystery.shares));
    if (mystery.choice !== null) openBox();
    else if (pair) testPair(pair);
    else {
      $('drawings').classList.add('nudge');
      $('guess-hint').textContent = t('First choose one of the drawings.');
    }
  }

  function openBox() {
    mystery.open = true;
    mystery.lead = mystery.lead || 'AB';
    state.phase = 'done';
    state.done.add(puzzle().id);
    actedAt = performance.now();
    const right = mystery.options[mystery.choice] === mystery.box;
    lines = [
      t(right ? 'You found it! That is what was inside.' : 'Not this time. The tick shows what was inside.'),
      t('Testing from outside tells you how something is wired, without opening it.'),
    ];
    solve();
    refresh();
  }

  // A wiring in words, for screen readers.
  function wiringText(box) {
    const end = (p) => (p === 'M' ? t('the middle') : p);
    return box.parts.map((p) => t(p.t === 'bulb' ? 'a bulb from {a} to {b}' : 'a wire from {a} to {b}',
      { a: end(p.a), b: end(p.b) })).join('; ');
  }

  function buildBox() {
    $('tests').replaceChildren(...Puzzles.PAIRS.map((pair) => {
      const b = button('btn test', () => { if (kind() === 'box') testPair(pair); });
      b.dataset.pair = pair;
      return b;
    }));
    $('drawings').replaceChildren(...mystery.options.map((option, i) => {
      const b = button('drawing', () => {
        if (mystery.open) return;
        mystery.choice = i;
        noNudge();
        refresh();
      });
      b.setAttribute('aria-label', t('Drawing {n}: {parts}', { n: i + 1, parts: wiringText(option) }));
      b.appendChild(document.createElement('canvas'));
      return b;
    }));
  }

  function drawDrawings() {
    if (kind() !== 'box') return;
    [...$('drawings').children].forEach((b, i) => {
      const c = b.firstChild, w = c.clientWidth, h = c.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1, g = c.getContext('2d');
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      Art.mini(g, w, h, mystery.options[i], { symbols: state.symbols });
    });
  }

  // ---------- The free workshop ----------

  // Every change goes through here, so that it can be undone.
  function change(next, keep = true) {
    if (JSON.stringify(next) === JSON.stringify(state.work)) return;
    if (keep) {
      history.push(Board.clone(state.work));
      if (history.length > 100) history.shift();
    }
    state.work = next;
    note = '';
    settle(checkChallenges);
    refresh();
  }

  function workshopTap(key, takeAway) {
    const piece = state.work[key];
    if (takeAway || hand === 'off') {
      change(Board.remove(state.work, key));
      return;
    }
    if (piece && piece.t === 'switch') change(Board.place(state.work, key, { t: 'switch', on: !piece.on }));
    else if (piece && piece.t === 'battery') change(Board.turned(state.work, key));
    else if (piece && piece.melted && (!hand || hand === 'fuse')) change(Board.place(state.work, key, FRESH.fuse));
    else if (hand) {
      if (!piece || piece.t !== hand) change(Board.place(state.work, key, FRESH[hand]));
    } else if (!piece) {
      note = t('First tap a piece under the board, then tap a place.');
      refresh();
    }
  }

  function toggleAll() {
    const switches = Object.keys(state.work).filter((k) => state.work[k].t === 'switch');
    if (!switches.length) {
      note = t('Add a switch first.');
      refresh();
      return;
    }
    const close = switches.some((k) => !state.work[k].on);
    change(switches.reduce((b, k) => Board.place(b, k, { t: 'switch', on: close }), state.work));
  }

  function undo() {
    if (!history.length) return;
    state.work = history.pop();
    note = '';
    settle(checkChallenges);
    refresh();
  }

  function checkChallenges() {
    for (const c of Puzzles.CHALLENGES) {
      if (state.ticked.has(c.id) || !c.check(state.work, result, solveOther)) continue;
      state.ticked.add(c.id);
      note = t('Challenge done!');
    }
    if (state.ticked.size === Puzzles.CHALLENGES.length) state.done.add(puzzle().id);
  }

  // What the workshop says about the board as it is now.
  function workshopLines() {
    const out = note ? [note] : [];
    const pieces = Object.values(state.work);
    const lit = result.bulbs.filter((b) => b.share > 0.02);
    if (!pieces.length) out.push(t('The board is empty. Tap a piece under the board, then tap a place.'));
    else if (result.shorted) out.push(t('Short circuit! The current has a path with no bulb. A real battery would get very hot.'));
    else if (lit.length === 1) out.push(t('One bulb is on. The loop is closed.'));
    else if (lit.length) out.push(t('{n} bulbs are on.', { n: num(lit.length) }));
    else if (!result.battery && batteriesCancel()) out.push(t('The batteries push against each other, so nothing flows.'));
    else if (!result.battery) out.push(t('Nothing flows. Electricity needs a closed loop: from the battery and back again.'));
    else out.push(t('Current flows, but no bulb is bright enough to see.'));
    if (pieces.some((p) => p.melted)) out.push(t('The fuse has melted. Tap it to put a new one in.'));
    if (result.bulbs.some((b) => b.share > 4)) out.push(t('A real bulb would burn out.'));
    return out;
  }

  // A closed loop with no current: would turning one battery round start it?
  const batteriesCancel = () => Object.keys(state.work).some((k) =>
    state.work[k].t === 'battery' && solveOther(Board.turned(state.work, k)).battery > 0);

  // ---------- Building the page ----------

  function button(className, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.addEventListener('click', onClick);
    return b;
  }
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  // Rebuild a list of buttons only when it really changes, so focus and drags survive.
  const built = {};
  function rebuild(id, signature, make) {
    if (built[id] === signature) return;
    built[id] = signature;
    $(id).replaceChildren(...make());
  }

  function buildPuzzleRow() {
    $('puzzles').replaceChildren(...Puzzles.LIST.map((p, i) => {
      const b = button('puzzle-btn', () => { load(i); showQuestion(); });
      b.setAttribute('role', 'radio');
      b.textContent = i + 1;
      b.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const n = (i + d + Puzzles.LIST.length) % Puzzles.LIST.length;
        $('puzzles').children[n].focus();
        load(n);
      });
      return b;
    }));
  }

  function toolButton(id, name) {
    const b = button('tool', () => {
      // A drag ends with a click too: that one does not count.
      if (performance.now() - dragEnded < 300 || kind() !== 'free') return;
      hand = hand === id ? null : id;
      note = '';
      refresh();
    });
    b.dataset.tool = id;
    if (id === 'off') {
      const icon = document.createElement('span');
      icon.className = 'icon';
      icon.textContent = '✕';
      icon.setAttribute('aria-hidden', 'true');
      b.appendChild(icon);
    } else {
      const c = document.createElement('canvas'), dpr = window.devicePixelRatio || 1;
      c.width = 48 * dpr;
      c.height = 32 * dpr;
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The bulb sits high on its wire: move it down a little.
      g.translate(24, state.symbols || id !== 'bulb' ? 16 : 20);
      Art.piece(g, FRESH[id], 44, { symbols: state.symbols });
      b.appendChild(c);
      dragFrom(b, id);
    }
    b.appendChild(document.createTextNode(t(name)));
    return b;
  }

  function buildTray() {
    const free = kind() === 'free', piece = roundPiece();
    $('tray').hidden = !free && !piece;
    if ($('tray').hidden) {
      built.tray = '';
      return;
    }
    rebuild('tray', [free ? 'free' : piece, state.symbols].join(), () => {
      if (!free) {
        const tip = document.createElement('p');
        tip.className = 'tray-tip';
        tip.textContent = t('Tap the glowing place, or drag the piece there.');
        return [toolButton(piece, TOOLS.find((x) => x[0] === piece)[1]), tip];
      }
      const back = button('tool', undo);
      back.id = 'undo';
      back.innerHTML = '<span class="icon" aria-hidden="true">↶</span>';
      back.appendChild(document.createTextNode(t('Undo')));
      return [...TOOLS.map(([id, name]) => toolButton(id, name)), back];
    });
    for (const b of $('tray').querySelectorAll('button')) {
      if (b.id === 'undo') b.setAttribute('aria-disabled', String(!history.length));
      else {
        const usable = free || !!pendingEdit() && pendingEdit().do === 'place';
        b.setAttribute('aria-pressed', String(usable && hand === b.dataset.tool));
        b.setAttribute('aria-disabled', String(!usable));
        // The tip goes once the piece is in, but its room stays, so the page doesn't jump.
        if (!free) $('tray').querySelector('.tray-tip').style.visibility = usable ? '' : 'hidden';
      }
    }
  }

  function buildGuesses() {
    const options = (kind() === 'rounds' || kind() === 'objects') && round().options || [];
    rebuild('guess', options.length ? state.puzzle + ':' + state.round : '', () => options.map(({ id, text }) => {
      const b = button('btn guess-btn', () => pickGuess(id));
      b.dataset.guess = id;
      b.textContent = t(text);
      return b;
    }));
    for (const b of $('guess').children) {
      b.setAttribute('aria-pressed', String(b.dataset.guess === state.guess));
      b.setAttribute('aria-disabled', String(!choosing()));
    }
  }

  function buildThings() {
    $('things').hidden = kind() !== 'objects';
    if ($('things').hidden) return;
    rebuild('things', 'all', () => Puzzles.OBJECTS.map((o, i) => {
      const b = button('thing', () => {
        if (kind() !== 'objects') return;
        state.round = i;
        loadRound();
        showQuestion();
      });
      b.append(document.createElement('b'), t(o.name));
      return b;
    }));
    [...$('things').children].forEach((b, i) => {
      const o = Puzzles.OBJECTS[i], tried = state.tested.has(o.id), conducts = Number.isFinite(o.ohms);
      b.firstChild.textContent = tried ? (conducts ? '✓' : '✕') : '';
      b.setAttribute('aria-pressed', String(state.round === i));
      const name = t(o.name);
      b.setAttribute('aria-label', !tried ? name
        : t(conducts ? '{name}: lets the electricity through' : '{name}: stops the electricity', { name }));
    });
  }

  function refreshBox() {
    const on = kind() === 'box';
    $('tests').hidden = $('drawings').hidden = !on;
    $('another').hidden = !(on && mystery.open);
    if (!on) return;
    for (const b of $('tests').children) {
      const pair = b.dataset.pair, share = mystery.shares[pair];
      const glow = share === undefined || share <= 0.02 ? 0 : Math.min(1, Math.sqrt(share));
      b.innerHTML = '';
      const value = document.createElement('span');
      const lamp = document.createElement('i');
      lamp.style.setProperty('--glow', glow);
      value.append(lamp, share === undefined ? '?' : Site.pct(share * 100));
      b.append(pair[0] + ' – ' + pair[1], value);
      b.setAttribute('aria-pressed', String(mystery.lead === pair));
    }
    [...$('drawings').children].forEach((b, i) => {
      const right = mystery.open && mystery.options[i] === mystery.box;
      b.setAttribute('aria-pressed', String(mystery.choice === i));
      b.classList.toggle('right', right);
      b.classList.toggle('wrong', mystery.open && !right && mystery.choice === i);
    });
  }

  function questionText() {
    if (kind() === 'free') return t('Build your own circuit. Can you do the challenges?');
    if (kind() === 'box') return t('What is hidden in the box? Test it, then choose a drawing.');
    if (state.phase === 'prep') return t('Put bulb 2 in. Then guess.');
    return t(round().question || 'Now fill the gap.');
  }

  // ---------- Readouts ----------

  const current = (amps) => (Math.round(amps * 1000) >= 1000 ? t('{n} A', { n: num(amps, 1) }) : t('{n} mA', { n: num(amps * 1000) }));

  function hoursText(h) {
    if (charge <= 0) return t('{n} h', { n: num(0) });
    if (!Number.isFinite(h)) return '–';
    return h < 1 ? t('less than 1 h') : t('{n} h', { n: num(h) });
  }

  function readouts() {
    // Nothing is measured before the test, so the answer is not given away.
    const hidden = kind() === 'box' ? !mystery.lead
      : kind() !== 'free' && state.phase !== 'busy' && state.phase !== 'done';
    const bulbs = result.bulbs.map((b) => {
      const n = board()[b.key].n, share = Site.pct(b.share * 100);
      return n ? t('bulb {n}: {share}', { n: num(n), share }) : share;
    });
    setText($('r-current'), hidden ? '–' : current(result.battery));
    setText($('r-bright'), hidden || !bulbs.length ? '–' : bulbs.join(' · '));
    setText($('r-hours'), hidden ? '–' : hoursText(result.hours));
  }

  // ---------- Refresh everything that is not the canvas ----------

  function noNudge() {
    $('guess').classList.remove('nudge');
    $('drawings').classList.remove('nudge');
    $('guess-hint').textContent = '';
  }

  let shown = '';
  function message(list) {
    const key = list.join('\n');
    if (key === shown) return;
    shown = key;
    $('msg').replaceChildren(...list.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }

  function refresh() {
    noNudge();
    [...$('puzzles').children].forEach((b, i) => {
      const p = Puzzles.LIST[i], done = state.done.has(p.id), on = i === state.puzzle;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('done', done);
      const vars = { n: i + 1, title: t(p.title) };
      b.setAttribute('aria-label', t(done ? 'Puzzle {n}: {title} (done)' : 'Puzzle {n}: {title}', vars));
    });
    setText($('puzzle-title'), (state.puzzle + 1) + '. ' + t(puzzle().title));
    setText($('question'), questionText());
    setText($('main'), mainText());
    $('main').setAttribute('aria-disabled', String(state.phase === 'busy'));
    setText($('symbols'), t(state.symbols ? 'Show pictures' : 'Show symbols'));
    $('symbols').setAttribute('aria-pressed', String(state.symbols));
    const free = kind() === 'free';
    $('again').hidden = free;
    $('empty').hidden = !free;
    $('challenge-box').hidden = !free;
    $('to-workshop').hidden = !((kind() === 'rounds' || kind() === 'objects') &&
      state.phase === 'done' && state.done.has(puzzle().id));
    if (free) {
      rebuild('challenges', 'all', () => Puzzles.CHALLENGES.map((c) => {
        const li = document.createElement('li');
        li.textContent = t(c.text);
        return li;
      }));
      [...$('challenges').children].forEach((li, i) => {
        const done = state.ticked.has(Puzzles.CHALLENGES[i].id);
        li.classList.toggle('done', done);
        li.setAttribute('aria-label', t(done ? '{text} (done)' : '{text} (to do)', { text: li.textContent }));
      });
    }
    buildGuesses();
    buildTray();
    buildThings();
    refreshBox();
    $('msg').dataset.kind = kind();
    message(free ? workshopLines() : lines);
    readouts();
    canvas.classList.toggle('sliding', free && hand === 'wire');
    $('clock').hidden = !(anim && anim.type === 'drain');
    save();
    drawDrawings();
    wake();
  }

  // On a phone the board stays on top: bring the new question out from under it.
  function showQuestion() {
    const stage = $('stage');
    if (getComputedStyle(stage).position !== 'sticky') return;
    const gap = $('question').getBoundingClientRect().top - stage.getBoundingClientRect().bottom;
    if (gap < 0) window.scrollBy(0, gap - 14);
  }

  // On a low phone the answer can start below the screen: scroll it into view, but never so far
  // that the big button slips under the board.
  function showResult() {
    const stage = $('stage');
    if (getComputedStyle(stage).position !== 'sticky') return;
    const missing = $('msg').getBoundingClientRect().bottom + 8 - window.innerHeight;
    const room = $('main').getBoundingClientRect().top - stage.offsetHeight - 8;
    const by = Math.min(missing, room);
    if (by > 0) window.scrollBy({ top: by, behavior: calmQuery.matches ? 'auto' : 'smooth' });
  }

  // ---------- Dragging from the tray ----------

  let dragEnded = -1000;

  function canvasPoint(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  function dragFrom(b, id) {
    let start = null;
    b.addEventListener('pointerdown', (e) => {
      if (b.getAttribute('aria-disabled') === 'true' || e.button) return;
      start = [e.clientX, e.clientY];
      try { b.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    });
    b.addEventListener('pointermove', (e) => {
      if (!start || !drag && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 8) return;
      const [px, py0] = canvasPoint(e), py = py0 - (e.pointerType === 'mouse' ? 0 : LIFT);
      drag = { piece: FRESH[id], px, py, key: Art.gapAt(view, px, py) };
      wake();
    });
    b.addEventListener('pointerup', () => {
      const d = drag;
      start = drag = null;
      if (!d) return;
      dragEnded = performance.now();
      if (kind() === 'free') {
        if (d.key) change(Board.place(state.work, d.key, FRESH[id]));
      } else {
        const edit = pendingEdit();
        if (edit && edit.do === 'place' && d.key === edit.key) tapGap(d.key);
      }
      wake();
    });
    b.addEventListener('pointercancel', () => { start = drag = null; wake(); });
  }

  // ---------- Touching the board ----------

  let down = null;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    cursor = null;
    const [x, y] = canvasPoint(e);
    down = { x, y, point: Art.pointAt(view, x, y), laid: false, moved: false };
    if (kind() === 'free' && hand === 'wire') {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    }
    wake();
  });

  // With the wire in hand, sliding from point to point lays wires.
  canvas.addEventListener('pointermove', (e) => {
    if (!down) return;
    const [x, y] = canvasPoint(e);
    if (Math.hypot(x - down.x, y - down.y) > 12) down.moved = true;
    if (kind() !== 'free' || hand !== 'wire') return;
    const next = Art.pointAt(view, x, y);
    if (next === null || next === down.point) return;
    if (down.point !== null) {
      const a = Math.min(down.point, next), b = Math.max(down.point, next);
      const key = Board.GAPS.find((k) => { const [p, q] = Board.ends(k); return p === a && q === b; });
      if (key && !state.work[key]) {
        // One Undo takes back the whole slide.
        change(Board.place(state.work, key, FRESH.wire), !down.laid);
        down.laid = true;
      }
    }
    down.point = next;
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const [x, y] = canvasPoint(e), d = down;
    down = null;
    if (!d.laid && !d.moved) tapGap(Art.gapAt(view, x, y));
  });
  canvas.addEventListener('pointercancel', () => { down = null; });

  // ---------- The board with a keyboard ----------

  // Rows of places from top to bottom: flat ones, then upright ones, and so on.
  function moveCursor(dx, dy) {
    const { x, y, d } = Board.parse(cursor);
    let row = 2 * y + (d === 'v' ? 1 : 0), col = x;
    row = Math.max(0, Math.min(2 * Board.NY - 2, row + dy));
    col = Math.max(0, Math.min(row % 2 ? Board.NX - 1 : Board.NX - 2, col + dx));
    cursor = Board.key(col, Math.floor(row / 2), row % 2 ? 'v' : 'h');
  }

  function sayWhere() {
    const { x, y, d } = Board.parse(cursor), p = board()[cursor];
    let what = t('empty');
    if (p) {
      if (p.t === 'object') what = t(Puzzles.OBJECTS.find((o) => o.id === p.obj).name);
      else if (p.t === 'switch') what = t(p.on ? 'closed switch' : 'open switch');
      else if (p.t === 'fuse' && p.melted) what = t('melted fuse');
      else what = t(TOOLS.find((x2) => x2[0] === p.t)[1]);
    }
    const edit = pendingEdit();
    const vars = { row: y + 1, col: x + 1, what };
    let text = t(d === 'h' ? 'Row {row}, place {col}, lying flat: {what}.' : 'Row {row}, place {col}, standing up: {what}.', vars);
    if (edit && edit.key === cursor) text += ' ' + t('This is the glowing place.');
    $('where').textContent = text;
  }

  canvas.addEventListener('keydown', (e) => {
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const acts = e.key === 'Enter' || e.key === 'Delete' || e.key === 'Backspace';
    if (!arrow && !acts) return;
    e.preventDefault();
    if (!cursor) cursor = (pendingEdit() || {}).key || Board.GAPS[0];
    else if (arrow) moveCursor(...arrow);
    else if (!e.repeat) tapGap(cursor, e.key !== 'Enter');
    sayWhere();
    wake();
  });
  canvas.addEventListener('blur', () => { cursor = null; wake(); });

  // ---------- Drawing ----------

  const phases = {};
  let view = Art.view(343, 1), frameId = 0, last = null;

  function fit() {
    const w = canvas.clientWidth, dpr = window.devicePixelRatio || 1;
    if (!w) return false;
    view = Art.view(w, dpr);
    const W = Math.round(w * dpr), H = Math.round(view.H * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    return true;
  }

  function draw() {
    if (!fit()) return;
    const readings = {};
    for (const k in board()) if (board()[k].t === 'meter') readings[k] = current(Math.abs(result.I[k]));
    const edit = pendingEdit();
    Art.board(ctx, view, {
      board: board(), result, symbols: state.symbols, phases, charge, hot, readings,
      spots: edit ? [edit.key] : [],
      showGaps: kind() === 'free' && (!!drag || !!hand && hand !== 'off'),
      cursor,
      ghost: drag,
      melting: anim && anim.type === 'melt' ? anim.time / MELT_TIME : 0,
      meltingKey: anim && anim.type === 'melt' ? anim.key : null,
      box: kind() === 'box' ? { lead: mystery.lead, open: mystery.open, box: mystery.box } : null,
      calm: calmQuery.matches,
    });
  }

  // Move things on by dt seconds. Returns true while something still moves. The fuse and the
  // clock keep real time on a slow device; the dots take small steps.
  function step(passed) {
    const dt = Math.min(0.1, passed);
    const calm = calmQuery.matches;
    const target = result.shorted ? 1 : 0;
    if (calm) hot = target;
    else if (hot < target) hot = Math.min(target, hot + dt / HEAT_TIME);
    else hot = Math.max(target, hot - dt / HEAT_TIME);
    if (anim) {
      anim.time += Math.min(1, passed);
      const length = anim.type === 'melt' ? MELT_TIME : DRAIN_TIME;
      if (anim.type === 'drain') {
        const done = Math.min(1, anim.time / length);
        charge = Math.max(0.001, 1 - done);
        setText($('clock'), t('{n} h later', { n: num(anim.hours * done) }));
      }
      if (anim.time >= length) endAnimation();
    }
    if (calm) return !!anim;
    Art.advance(phases, result, dt);
    return !!anim || hot > 0 || !!pendingEdit() || Object.values(result.I).some((i) => Math.abs(i) > 1e-6);
  }

  function frame(now) {
    frameId = 0;
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    const moving = step(dt);
    draw();
    if (moving && !document.hidden) wake();
    else last = null;
  }

  // Ask for a picture. The loop goes on by itself while something moves.
  function wake() {
    if (!frameId && !document.hidden) frameId = requestAnimationFrame(frame);
  }

  // ---------- Start ----------

  $('main').addEventListener('click', main);
  $('again').addEventListener('click', () => {
    if (kind() === 'objects') state.tested.clear();
    load(state.puzzle);
    showQuestion();
  });
  $('another').addEventListener('click', () => { load(BOX_AT); showQuestion(); });
  $('empty').addEventListener('click', () => change({}));
  $('symbols').addEventListener('click', () => {
    state.symbols = !state.symbols;
    refresh();
  });
  $('to-workshop').addEventListener('click', () => {
    const copy = Board.clone(state.board), before = Board.clone(state.work);
    load(FREE_AT);
    change(copy);
    history = JSON.stringify(before) === JSON.stringify(copy) ? [] : [before];
    refresh();
    window.scrollTo(0, 0);
  });
  // After a click or tap, let go of the button, so that Space means the main action
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('main').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });
  Site.onSpace(main);
  document.addEventListener('visibilitychange', () => {
    last = null;
    down = drag = null;
    wake();
  });
  calmQuery.addEventListener('change', wake);

  restore();
  buildPuzzleRow();
  load(state.puzzle, state.round);
  new ResizeObserver(() => { draw(); wake(); }).observe(canvas);
  new ResizeObserver(drawDrawings).observe($('drawings'));
})();
