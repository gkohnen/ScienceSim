// The puzzles of the Circuit workshop, with no drawing: the starting boards, the
// questions and answers, the hidden wirings of the mystery box and the challenges
// for the free workshop. The English texts are also the translation keys.
const Puzzles = (() => {
  'use strict';

  // ---------- Building boards ----------

  const WIRE = { t: 'wire' };
  const BATTERY = { t: 'battery', f: 1 };
  const METER = { t: 'meter' };
  const FUSE = { t: 'fuse', melted: false };
  const OPEN = { t: 'switch', on: false };
  const CLOSED = { t: 'switch', on: true };
  const bulb = (n) => (n ? { t: 'bulb', n } : { t: 'bulb' });

  const place = (key, piece) => ({ do: 'place', key, piece });
  const removeAt = (key) => ({ do: 'remove', key });
  const turnAt = (key) => ({ do: 'turn', key });

  // The board after a prep or an act. 'drain' leaves the board as it is: the page
  // solves it with { dead: true }.
  function apply(board, edit) {
    if (!edit || edit === 'drain') return Board.clone(board);
    if (edit === 'close') {
      const next = Board.clone(board);
      for (const k in next) if (next[k].t === 'switch') next[k].on = true;
      return next;
    }
    if (edit.do === 'place') return Board.place(board, edit.key, edit.piece);
    if (edit.do === 'remove') return Board.remove(board, edit.key);
    return Board.turned(board, edit.key);
  }
  const result = (round) => apply(apply(round.board, round.prep), round.act);

  // A copy of the board with this piece in each of these gaps.
  const fill = (board, keys, piece = WIRE) =>
    keys.reduce((b, k) => Board.place(b, k, piece), board);

  // The common left side of the loop: the battery between two wires.
  const LEFT = fill(Board.place({}, '0,1,v', BATTERY), ['0,0,v', '0,2,v']);

  // Puzzle 1: one bulb, with one wire missing (4,2,v).
  const LOOP = Board.place(
    Board.place(
      fill(LEFT, ['0,0,h', '2,0,h', '3,0,h', '4,0,v', '3,3,h', '2,3,h', '1,3,h', '0,3,h']),
      '1,0,h', OPEN),
    '4,1,v', bulb());
  const LOOP_WHOLE = Board.place(LOOP, '4,2,v', WIRE);

  // Puzzle 3: two bulbs in a row, bulb 2 not yet in (3,3,h).
  let ROW = fill(LEFT, ['2,0,h', '4,0,v', '4,2,v', '2,3,h', '0,3,h']);
  ROW = Board.place(ROW, '0,0,h', OPEN);
  ROW = Board.place(ROW, '3,0,h', bulb(1));
  ROW = fill(ROW, ['1,0,h', '4,1,v', '1,3,h'], METER);

  // Puzzle 4: two bulbs side by side, bulb 2 not yet in (4,1,v).
  let SIDE = fill(LEFT, ['1,0,h', '2,0,h', '3,0,h', '2,0,v', '2,2,v', '4,0,v', '4,2,v',
    '0,3,h', '1,3,h', '2,3,h', '3,3,h']);
  SIDE = Board.place(SIDE, '0,0,h', OPEN);
  SIDE = Board.place(SIDE, '2,1,v', bulb(1));

  // Puzzle 5: the same two circuits, complete and switched on.
  const ROW_ON = apply(Board.place(fill(ROW, ['1,0,h', '4,1,v', '1,3,h']), '3,3,h', bulb(2)), 'close');
  const SIDE_ON = apply(Board.place(SIDE, '4,1,v', bulb(2)), 'close');

  // Puzzle 6: one bulb, with room for a wire right beside it (3,1,v).
  let SHORT = fill(LEFT, ['1,0,h', '2,0,v', '2,2,v', '1,3,h', '0,3,h', '2,1,h', '2,2,h']);
  SHORT = Board.place(SHORT, '0,0,h', CLOSED);
  SHORT = Board.place(SHORT, '2,1,v', bulb());
  const FUSED = Board.place(SHORT, '1,0,h', FUSE);

  // Puzzle 7: the tester for the mystery box.
  const TESTER = fill(Board.place(LEFT, '0,0,h', bulb()), ['0,3,h']);

  // ---------- Mystery objects ----------

  const OBJECTS = [
    { id: 'coin',    name: 'Coin',           ohms: 0.001 },
    { id: 'wood',    name: 'Wooden stick',   ohms: Infinity },
    { id: 'clip',    name: 'Paper clip',     ohms: 0.02 },
    { id: 'plastic', name: 'Plastic ruler',  ohms: Infinity },
    { id: 'lead',    name: 'Pencil lead',    ohms: 5 },
    { id: 'rubber',  name: 'Rubber',         ohms: Infinity },
    { id: 'foil',    name: 'Aluminium foil', ohms: 0.001 },
    { id: 'glass',   name: 'Glass marble',   ohms: Infinity },
  ];
  // Pass this to Board.solve as opts.resist.
  const resist = (id) => {
    const o = OBJECTS.find((x) => x.id === id);
    return o ? o.ohms : Infinity;
  };

  const yesNo = () => [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }];

  const objectRounds = OBJECTS.map((o) => {
    const conducts = Number.isFinite(o.ohms);
    let right = 'You were right! No light: it stops the electricity.';
    let wrong = 'Surprise! No light: it stops the electricity.';
    if (o.id === 'lead') {
      right = 'You were right! It lets some through: the bulb is dimmer.';
      wrong = 'Surprise! It lets some through: the bulb is dimmer.';
    } else if (conducts) {
      right = 'You were right! It lets the electricity through.';
      wrong = 'Surprise! It lets the electricity through.';
    }
    return {
      object: o.id,
      board: Board.place(LOOP_WHOLE, '2,3,h', { t: 'object', obj: o.id }),
      question: 'Does it let the electricity through?',
      options: yesNo(),
      answer: conducts ? 'yes' : 'no',
      act: 'close',
      actText: 'Close the switch!',
      right,
      wrong,
      lines: o.id === 'lead' ? ['Pencil lead is graphite, not a metal and not really lead.'] : [],
    };
  });

  // ---------- The puzzles ----------

  const loop1 = {
    board: LOOP,
    question: 'Will the bulb light when you close the switch?',
    options: yesNo(),
    answer: 'no',
    act: 'close',
    actText: 'Close the switch!',
    right: 'You were right! It stays dark.',
    wrong: 'Surprise! It stays dark.',
    lines: ['Look for the gap: one wire is missing, so the loop is not closed.'],
  };
  const loop2 = {
    board: result(loop1),
    act: place('4,2,v', WIRE),
    actText: 'Put the wire in',
    lines: [
      'The bulb lights up!',
      'Electricity needs a closed loop: out of the battery, through the bulb and back again.',
    ],
  };

  const whichBulb = () => [
    { id: 'first', text: 'Bulb 1' },
    { id: 'second', text: 'Bulb 2' },
    { id: 'same', text: 'The same' },
  ];
  const row1 = {
    board: ROW,
    prep: place('3,3,h', bulb(2)),
    prepText: 'Put bulb 2 in',
    question: 'Which bulb will be brighter?',
    options: whichBulb(),
    answer: 'same',
    act: 'close',
    actText: 'Close the switch!',
    right: 'You were right! They are the same.',
    wrong: 'Surprise! They are the same.',
    lines: [
      'All three meters show {i} mA. The first bulb does not use up any electricity.',
      'What a bulb takes is energy. Watch the dots: they come out less full, but just as many come out.',
      'Both are dimmer than one bulb alone: they share the battery’s push.',
    ],
  };
  const row2 = {
    board: result(row1),
    question: 'Now turn the battery round. Which bulb will be brighter?',
    options: whichBulb(),
    answer: 'same',
    act: turnAt('0,1,v'),
    actText: 'Turn the battery round',
    right: row1.right,
    wrong: row1.wrong,
    lines: ['The dots go the other way, but both bulbs still get the same current.'],
  };

  const side1 = {
    board: SIDE,
    prep: place('4,1,v', bulb(2)),
    prepText: 'Put bulb 2 in',
    question: 'How bright will each bulb be, compared with one bulb alone?',
    options: [
      { id: 'dim', text: 'Dimmer' },
      { id: 'same', text: 'The same' },
      { id: 'bright', text: 'Brighter' },
    ],
    answer: 'same',
    act: 'close',
    actText: 'Close the switch!',
    right: 'You were right! Almost exactly the same.',
    wrong: 'Surprise! Almost exactly the same.',
    lines: [
      'Each bulb has its own path to the battery, so each one gets the full push.',
      'But look at the battery: it now gives twice the current.',
    ],
  };
  const side2 = {
    board: result(side1),
    question: 'Two bulbs are on. How long will the battery last, compared with one bulb?',
    options: [
      { id: 'long', text: 'Longer' },
      { id: 'same', text: 'Just as long' },
      { id: 'short', text: 'Less long' },
    ],
    answer: 'short',
    act: 'drain',
    actText: 'Run the battery down!',
    right: 'You were right! It is empty sooner.',
    wrong: 'Surprise! It is empty sooner.',
    lines: [
      'It lasts about {h} hours. With one bulb it would be about {h1} hours.',
      'The bulbs side by side stay bright, but they empty the battery faster.',
    ],
  };

  const takeOut = 'Take bulb 2 out. Will bulb 1 stay on?';
  const remove1 = {
    board: ROW_ON,
    question: takeOut,
    options: yesNo(),
    answer: 'no',
    act: removeAt('3,3,h'),
    actText: 'Take bulb 2 out',
    right: 'You were right! Bulb 1 goes out too.',
    wrong: 'Surprise! Bulb 1 goes out too.',
    lines: ['In a row there is only one loop. One gap stops everything.'],
  };
  const remove2 = {
    board: SIDE_ON,
    question: takeOut,
    options: yesNo(),
    answer: 'yes',
    act: removeAt('4,1,v'),
    actText: 'Take bulb 2 out',
    right: 'You were right! Bulb 1 stays on.',
    wrong: 'Surprise! Bulb 1 stays on.',
    lines: [
      'Side by side, each bulb has its own loop.',
      'Lamps at home are side by side too. That is why you can switch one off and keep the others on.',
    ],
  };

  const short1 = {
    board: SHORT,
    question: 'Put a wire right beside the bulb. What will the bulb do?',
    options: [
      { id: 'bright', text: 'Get brighter' },
      { id: 'same', text: 'Stay the same' },
      { id: 'out', text: 'Go out' },
    ],
    answer: 'out',
    act: place('3,1,v', WIRE),
    actText: 'Put the wire in',
    right: 'You were right! The bulb goes out.',
    wrong: 'Surprise! The bulb goes out.',
    lines: [
      'This is a short circuit. Almost all the current takes the easy path, with no bulb: about {a} A!',
      'The energy now heats the battery and the wires. A real battery can get hot enough to burn you.',
    ],
  };
  const short2 = {
    board: FUSED,
    question: 'Now there is a fuse. What will happen with the extra wire?',
    options: [
      { id: 'stop', text: 'All the current stops' },
      { id: 'huge', text: 'The current stays huge' },
    ],
    answer: 'stop',
    act: place('3,1,v', WIRE),
    actText: 'Put the wire in',
    right: 'You were right! The fuse melts.',
    wrong: 'Surprise! The fuse melts.',
    lines: [
      'A fuse is a thin wire that melts when the current is too big. Then the loop is open and the current stops.',
      'At home, a fuse or a circuit breaker does this job.',
    ],
  };

  const LIST = [
    { id: 'loop', title: 'Light one bulb', kind: 'rounds', rounds: [loop1, loop2] },
    { id: 'objects', title: 'Mystery objects', kind: 'objects', rounds: objectRounds,
      done: 'All the metals let the electricity through. So does graphite. Wood, plastic, rubber and glass do not.' },
    { id: 'row', title: 'Two bulbs in a row', kind: 'rounds', rounds: [row1, row2] },
    { id: 'side', title: 'Two bulbs side by side', kind: 'rounds', rounds: [side1, side2] },
    { id: 'remove', title: 'Take one bulb out', kind: 'rounds', rounds: [remove1, remove2] },
    { id: 'short', title: 'Short circuit', kind: 'rounds', rounds: [short1, short2] },
    { id: 'box', title: 'Mystery box', kind: 'box', rounds: [{ board: TESTER }] },
    { id: 'free', title: 'Free workshop', kind: 'free', rounds: [{ board: result(loop2) }] },
  ];

  // ---------- Mystery box ----------

  // Terminals A, B, C are extra points 20, 21, 22; M (inside the box) is 23.
  const NODE = { A: 20, B: 21, C: 22, M: 23 };
  const PAIRS = ['AB', 'AC', 'BC'];

  const BOXES = (() => {
    const list = [];
    const w = (p) => ({ a: p[0], b: p[1], t: 'wire' });
    const l = (p) => ({ a: p[0], b: p[1], t: 'bulb' });
    const add = (id, parts) => list.push({ id, parts });
    for (const p of PAIRS) add('bulb-' + p, [l(p)]);
    for (const p of PAIRS) add('wire-' + p, [w(p)]);
    for (const p of PAIRS) for (const q of PAIRS) if (p !== q) add('wire-' + p + '-bulb-' + q, [w(p), l(q)]);
    // Two bulbs meeting at one terminal: any two of the three pairs.
    add('meet-A', [l('AB'), l('AC')]);
    add('meet-B', [l('AB'), l('BC')]);
    add('meet-C', [l('AC'), l('BC')]);
    for (const p of PAIRS) add('row-' + p, [l([p[0], 'M']), l(['M', p[1]])]);
    for (const p of PAIRS) add('side-' + p, [l(p), l(p)]);
    return list;
  })();

  // Board.solve options: the box's insides (p0, p1, ... in the order of box.parts),
  // plus the two leads if a pair is given. The drawing code uses these ids.
  function boxOpts(box, pair) {
    const edges = box.parts.map((p, i) => ({
      id: 'p' + i, a: NODE[p.a], b: NODE[p.b], R: p.t === 'wire' ? Board.R_WIRE : Board.R_BULB,
    }));
    if (pair) {
      // From points (1,0) and (1,3) of the tester to the two terminals.
      edges.push({ id: 'lead1', a: Board.ends('1,0,h')[0], b: NODE[pair[0]], R: Board.R_WIRE });
      edges.push({ id: 'lead2', a: Board.ends('1,2,v')[1], b: NODE[pair[1]], R: Board.R_WIRE });
    }
    return { nodes: 4, edges };
  }

  const testBox = (box, pair) => Board.solve(TESTER, boxOpts(box, pair)).bulbs[0].share;

  let measured = null; // share of the tester bulb in the three tests, per box
  const tests = (box) => {
    if (!measured) {
      measured = {};
      for (const b of BOXES) measured[b.id] = PAIRS.map((p) => testBox(b, p));
    }
    return measured[box.id];
  };
  const differ = (x, y) => tests(x).some((s, i) => Math.abs(s - tests(y)[i]) >= 0.10);
  const agree = (x, y) => tests(x).some((s, i) => Math.abs(s - tests(y)[i]) <= 0.02);

  function shuffle(list, random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // A hidden wiring and four answers. All four can be told apart by testing.
  // As many wrong answers as possible agree with the box in one of the tests, so
  // that one test is not enough. (No triangle of bulbs in the pool: one test gives it away.)
  function pickBox(random = Math.random, lastId) {
    const choices = BOXES.filter((b) => b.id !== lastId);
    const box = choices[Math.floor(random() * choices.length)];
    const others = shuffle(BOXES.filter((b) => differ(b, box)), random);
    // Those that agree come first. Try each as the first pick, add greedily, and
    // keep the set with the most agreeing answers.
    others.sort((x, y) => agree(y, box) - agree(x, box));
    let best = null, bestScore = -1;
    for (let start = 0; start < others.length && bestScore < 3; start++) {
      const picked = [others[start]];
      for (const b of others) {
        if (picked.length === 3) break;
        if (picked.every((p) => differ(p, b))) picked.push(b);
      }
      const score = picked.filter((b) => agree(b, box)).length;
      if (picked.length === 3 && score > bestScore) { best = picked; bestScore = score; }
    }
    return { box, options: shuffle([box, ...best], random) };
  }

  // ---------- Challenges for the free workshop ----------

  const DARK = 0.02; // a bulb with this share or less looks dark
  const lit = (r) => r.bulbs.filter((b) => b.share > DARK);
  const keysOf = (board, t) => Object.keys(board).filter((k) => board[k].t === t);

  const CHALLENGES = [
    { id: 'bright', text: 'Make a bulb shine brighter than normal.',
      check: (board, r) => r.bulbs.some((b) => b.share > 2) },
    { id: 'cancel', text: 'Use two batteries, but keep the bulb dark.',
      check(board, r, solveFn) {
        const batteries = keysOf(board, 'battery');
        const dark = r.bulbs.filter((b) => b.share <= DARK).map((b) => b.key);
        if (batteries.length < 2 || !dark.length) return false;
        return batteries.some((k) => lit(solveFn(Board.turned(board, k)))
          .some((b) => dark.includes(b.key)));
      } },
    { id: 'control', text: 'Two bulbs on, and a switch that turns only one of them off.',
      check(board, r, solveFn) {
        const on = lit(r).map((b) => b.key);
        if (on.length < 2) return false;
        return keysOf(board, 'switch').filter((k) => board[k].on).some((k) => {
          const open = Board.place(board, k, Object.assign({}, board[k], { on: false }));
          const still = lit(solveFn(open)).map((b) => b.key);
          const left = on.filter((b) => still.includes(b)).length;
          return left > 0 && left < on.length;
        });
      } },
    { id: 'mixed', text: 'Three bulbs on: one bright, two dim.',
      check(board, r) {
        const s = lit(r).map((b) => b.share).sort((x, y) => x - y);
        return s.length === 3 && s[1] - s[0] <= 0.03 * s[1] && s[2] > 3 * s[1];
      } },
    { id: 'fuse', text: 'Make a fuse melt.',
      check: (board) => keysOf(board, 'fuse').some((k) => board[k].melted) },
  ];

  return {
    LIST, OBJECTS, resist, apply, TESTER, PAIRS, BOXES, testBox, boxOpts, pickBox, CHALLENGES,
  };
})();
