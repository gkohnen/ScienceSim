// See the sound: the page. The wave itself is in wave.js, the noises in audio.js.
(() => {
  'use strict';

  const ORANGE = '#ff9f0a', TEAL = '#2ee6c8', WHITE = '#e8ecf8', SOFT = '#aab4d0', BLUE = '#7fb4ff';
  const NOTE_TIME = 8;          // a note stops by itself after this many seconds
  const ANSWER_AFTER = 5;       // seconds of playing before the orange dot is explained
  const MANUAL_TIME = 8;        // sound for each movement of the air slider
  const PUMP_TIME = 16.5, REFILL_TIME = 6;   // sound while the air goes out, and comes back
  const BOLT_TIME = 0.8;        // the lightning fades in and out this long
  const CLAP_LEAD = 0.03;       // audio.js starts a clap this much after "now"
  const PITCH_STEPS = 240;      // the pitch slider: two octaves in equal steps
  const ROWS = 8, DX = 0.04;    // the air: rows of dots, one every 4 cm

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => Site.t(key, vars);
  const num = (x, d = 0) => Site.num(x, d);

  const scene = $('scene'), sctx = scene.getContext('2d');
  const graph = $('graph'), gctx = graph.getContext('2d');

  // ---------- State ----------

  // One frequency and one loudness for the picture and for the sound.
  const state = { tab: 'note', freq: 440, level: 0.25, muted: !!Site.session.get('soundMuted', false) };
  const note = { playing: false, left: 0, played: 0, guess: null, nudged: false, answered: false, key: null, heard: new Set() };
  const echo = { d: 343, order: Wave.newOrder(0), guess: null, nudged: false, started: false, running: false, start: 0, tau: 0, done: false };
  const storm = { phase: 'ready', d: 0, last: 0, start: 0, tau: 0, since: 0, choices: [], guess: null };
  const air = { a: 1, mode: 'idle', tau: 0, left: 0, from: 1, guess: null, nudged: false, answered: false, moon: 0, sound: false };
  const source = Wave.createSource();
  const said = {};

  // The drawn wobble grows more gently than the sound, so a quiet note can still be seen.
  const drawnAmp = (level) => Math.sqrt(level);

  function setFreq(f) {
    state.freq = f;
    source.setFreq(f);
    Speaker.setFreq(f);
    readouts();
  }
  function setLevel(l) {
    state.level = l;
    source.setAmp(drawnAmp(l));
    Speaker.setLevel(l);
  }
  function setAir(a) {
    air.a = a;
    Speaker.setAir(a);
    $('air').value = Math.round(Wave.pumpPosition(a) * 1000);
    const text = a === 0 ? t('none') : Site.pct(a * 100, a >= 0.1 ? 0 : a >= 0.01 ? 1 : 2);
    if ($('air-val').textContent !== text) $('air-val').textContent = text;
    $('air').setAttribute('aria-valuetext', text);
  }

  // The tube tabs: start and end the note, in the picture and in the loudspeaker you hear.
  // The pictures can slow down or stop (a covered window), so the sound also has its own
  // clock: it is always switched off a little after `seconds`, whatever the pictures do.
  let toneClock = 0;
  function toneOn(level, seconds) {
    clearTimeout(toneClock);
    toneClock = setTimeout(Speaker.toneOff, (seconds + 0.5) * 1000);
    Speaker.unlock();
    Speaker.setFreq(state.freq);
    Speaker.setLevel(level);
    Speaker.setAir(state.tab === 'air' ? air.a : 1);
    Speaker.toneOn();
    source.setFreq(state.freq);
    source.setAmp(drawnAmp(level));
    source.on();
  }
  function toneOff() {
    clearTimeout(toneClock);
    Speaker.toneOff();
    source.off();
  }

  // Start a picture together with its sound. `cancelStart` forgets a start still being waited for.
  let startId = 0;
  function cancelStart() { startId++; }
  function startTogether(go) {
    const id = ++startId;
    Speaker.unlock();
    Speaker.whenRunning(() => { if (id === startId) go(); });
  }

  // ---------- Messages ----------

  let shown = '', holdUntil = 0, queue = [];
  function show(lines, hold = 3000) {
    holdUntil = performance.now() + hold;
    const key = lines.join('\n');
    if (key === shown) return;
    shown = key;
    $('msg').replaceChildren(...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
  }
  function clearMessage() {
    queue = [];
    show([], 0);
  }
  // A discovery: said once per visit, and never on top of an answer being read.
  function once(id, text) {
    if (said[id]) return;
    said[id] = true;
    if (performance.now() < holdUntil) queue.push(text);
    else show([text], 4000);
  }
  const verdict = (right) => t(right ? 'You guessed it!' : 'A surprise! Testing is how we find out.');

  // ---------- Guesses, question and main button ----------

  const GUESSES = {
    note: [['all', 'Yes, all the way'], ['half', 'Only halfway'], ['wobble', 'No, it just wobbles']],
    air: [['silent', 'Silent'], ['half', 'Half as loud'], ['bit', 'Only a bit quieter']],
  };
  const current = () => ({ note, echo, storm, air })[state.tab];

  function guessList() {
    if (GUESSES[state.tab]) return GUESSES[state.tab].map(([id, text]) => [id, t(text)]);
    if (state.tab === 'echo') {
      return Wave.echoChoices(echo.d, echo.order).map(({ id, s }) => [id, t('{n} s', { n: num(s, 2) })]);
    }
    if (storm.phase !== 'guess' && storm.phase !== 'revealed') return [];
    return storm.choices.map((km, i) => [String(i), t('{n} km', { n: num(km, 1) })]);
  }

  const locked = () => ({ note: note.answered, air: air.answered, echo: echo.started, storm: storm.phase === 'revealed' })[state.tab];

  function buildGuesses() {
    $('guess').replaceChildren(...guessList().map(([id, text]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn guess-btn';
      b.dataset.guess = id;
      b.textContent = text;
      b.addEventListener('click', () => pick(id));
      return b;
    }));
    refresh();
  }

  function pick(id) {
    if (locked()) return;
    current().guess = id;
    noNudge();
    if (state.tab === 'storm') reveal();
    refresh();
  }

  function noNudge() {
    $('guess').classList.remove('nudge');
    $('guess-hint').textContent = '';
  }

  // First press without a guess: ask for one. The second press goes on.
  function needsGuess() {
    const st = current();
    if (st.guess || st.nudged || locked()) return false;
    st.nudged = true;
    $('guess').classList.add('nudge');
    $('guess-hint').textContent = t('Guess first! Or press the button again.');
    return true;
  }

  function question() {
    if (state.tab === 'note') return t('Will the orange dot travel to the ear?');
    if (state.tab === 'echo') return t('Sound travels 343 m every second. How long until the echo comes back?');
    if (state.tab === 'air') return t('Take away half of the air. How loud is the sound then?');
    if (storm.phase === 'ready') return t('A storm! How far away is it?');
    if (storm.phase === 'counting') return t('Count the seconds until the thunder.');
    return t('How far away was the lightning?');
  }

  function mainText() {
    if (state.tab === 'note') return t(note.playing ? 'Stop' : 'Play the note');
    if (state.tab === 'echo') return t('Clap!');
    if (state.tab === 'storm') {
      return t({ ready: 'Lightning!', counting: 'Stop', guess: 'New storm', revealed: 'New storm' }[storm.phase]);
    }
    if ((air.mode === 'pump' && air.a > 0) || air.mode === 'refill') return t('Stop');
    return t(air.a < 1 ? 'Let the air back in' : 'Take the air away');
  }

  function refresh() {
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    set($('question'), question());
    set($('main'), mainText());
    const st = current();
    for (const b of $('guess').children) {
      b.setAttribute('aria-pressed', String(b.dataset.guess === st.guess));
      b.setAttribute('aria-disabled', String(!!locked()));
    }
    for (const b of $('keys').children) b.setAttribute('aria-pressed', String(b.dataset.key === note.key));
    for (const b of $('quick').children) b.setAttribute('aria-pressed', String(+b.dataset.d === echo.d));
  }

  function readouts() {
    $('r-freq').textContent = t('{n} Hz', { n: num(state.freq) });
    $('r-wave').textContent = t('{n} cm', { n: num(Wave.wavelength(state.freq) * 100) });
    $('r-slow').textContent = t('{n} per second', { n: num(state.freq / Wave.SLOW, 1) });
    const hz = t('{n} wobbles per second (Hz)', { n: num(state.freq) });
    $('pitch-val').textContent = hz;
    $('pitch').setAttribute('aria-valuetext', hz);
  }

  // On a phone the picture may have scrolled away.
  function showStage() {
    const r = $('stage').getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      $('stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---------- Play a note ----------

  function playNote() {
    note.playing = true;
    note.left = NOTE_TIME;
    toneOn(state.level, NOTE_TIME);
    refresh();
  }
  function stopNote() {
    note.playing = false;
    note.played = 0;
    note.key = null;
    toneOff();
    refresh();
  }

  function noteTick(dt) {      // dt: real seconds, so 8 s is always 8 s
    if (!note.playing) return;
    note.left -= dt;
    note.played += dt;
    // Only after a guess (or the second press), so that playing the keys does not give it away.
    if (!note.answered && (note.guess || note.nudged) && note.played >= ANSWER_AFTER) {
      note.answered = true;
      noNudge();
      const lines = [t('The orange dot is still at home! It only wobbles. The wave travels, the air does not.')];
      if (note.guess) lines.unshift(verdict(note.guess === 'wobble'));
      show(lines, 7000);
      refresh();
    }
    if (note.left <= 0) stopNote();
  }

  Wave.KEYS.forEach((k) => {
    const b = document.createElement('button');
    b.type = 'button';
    // A black key sits to the right of C, D, F, G and A.
    b.className = 'key' + ('cdfga'.includes(k.id[0]) && k.id !== 'c5' ? ' black' : '');
    b.dataset.key = k.id;
    b.textContent = t(k.letter);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      note.key = k.id;
      note.heard.add(k.id);
      setFreq(k.f);
      $('pitch').value = Math.round(Math.log(k.f / Wave.F_MIN) / Math.log(Wave.F_MAX / Wave.F_MIN) * PITCH_STEPS);
      playNote();
      if (k.id === 'c5' && note.heard.has('c4')) {
        once('octave', t('The same note, one octave higher: exactly twice as fast. Look: each wave is half as long.'));
      } else if (k.id === 'c4' && note.heard.has('c5')) {
        once('octave', t('The same note, one octave lower: exactly half as fast. Look: each wave is twice as long.'));
      }
    });
    $('keys').appendChild(b);
  });

  $('pitch').addEventListener('input', () => {
    note.key = null;
    setFreq(Wave.F_MIN * (Wave.F_MAX / Wave.F_MIN) ** (+$('pitch').value / PITCH_STEPS));
    once('pitch', t('Higher = faster wobbles. Not bigger!'));
    refresh();
  });
  $('loud').addEventListener('input', () => {
    setLevel(+$('loud').value);
    once('loud', t('Louder = bigger wobbles. Not faster!'));
  });

  // ---------- Echo ----------

  function stopEcho() {
    cancelStart();
    Speaker.cancelBursts();
    if (!echo.done) echo.started = false;      // cut off: the guess is still open
    echo.running = false;
    echo.done = false;
    echo.tau = 0;
  }

  // Also asks the question afresh. `mix`: put the right answer on another button.
  function setDistance(d, mix = false) {
    stopEcho();
    if (mix) echo.order = Wave.newOrder(echo.order);
    echo.d = d;
    echo.guess = null;
    echo.started = false;
    echo.nudged = false;
    noNudge();
    clearMessage();
    $('dist').value = d;
    const text = t('{n} m', { n: num(d, d % 1 ? 1 : 0) });
    $('dist-val').textContent = text;
    $('dist').setAttribute('aria-valuetext', text);
    if (state.tab === 'echo') buildGuesses();
    dirty = true;
  }

  function clap() {
    if (needsGuess()) return;
    noNudge();
    stopEcho();
    clearMessage();
    echo.started = true;
    echo.running = true;
    echo.start = Infinity;      // not yet: the stopwatch waits at 0
    startTogether(() => {
      Speaker.clapAndEcho(Wave.echoTime(echo.d), 0.5);
      echo.start = performance.now();
    });
    refresh();
    showStage();
  }

  function echoTick(now) {
    if (!echo.running) return;
    echo.tau = Math.max(0, (now - echo.start) / 1000 - CLAP_LEAD);
    const total = Wave.echoTime(echo.d);
    if (echo.tau >= total && !echo.done) {
      echo.done = true;
      const vars = { d2: num(2 * echo.d), s: num(total, 2) };
      const text = {
        right: 'You guessed it! There and back is {d2} m.',
        way: 'Almost! You forgot the way back. The sound goes there and back: {d2} m.',
        short: 'Slower than that! The sound goes there and back: {d2} m.',
        long: 'Quicker than that! The sound goes there and back: {d2} m.',
        longer: 'Quicker than that! The sound goes there and back: {d2} m.',
      }[echo.guess] || 'The echo took {s} seconds. There and back is {d2} m.';
      show([t(text, vars)]);
    }
    // Keep going a little, so that "ECHO!" can grow.
    if (echo.tau > total + 0.6) { echo.tau = total + 0.6; echo.running = false; }
  }

  $('dist').addEventListener('input', () => setDistance(+$('dist').value));
  // Mixed only when the slider is let go, so the answers don't jump about while it moves.
  $('dist').addEventListener('change', () => setDistance(+$('dist').value, true));
  for (const b of $('quick').children) {
    const d = +b.dataset.d;
    b.textContent = t('{n} m', { n: num(d, d % 1 ? 1 : 0) });
    b.addEventListener('click', () => setDistance(d, true));
  }

  // ---------- Storm ----------

  function stopStorm() {
    cancelStart();
    Speaker.cancelBursts();
    storm.phase = 'ready';
    storm.guess = null;
    storm.tau = 0;
  }

  function lightning() {
    stopStorm();
    storm.d = Wave.newStorm(Math.random, storm.last);
    storm.last = storm.d;
    storm.choices = Wave.stormChoices(storm.d, Math.random);
    storm.phase = 'counting';
    storm.start = Infinity;     // not yet: no lightning, and the counter waits at 0
    startTogether(() => {
      Speaker.thunder(Wave.thunderTime(storm.d));
      storm.start = performance.now();
    });
    show([t('Count the seconds until the thunder.')], 0);
    buildGuesses();
    showStage();
  }

  function stormTick(now) {
    if (storm.phase === 'counting') {
      storm.tau = Math.max(0, (now - storm.start) / 1000);
      const total = Wave.thunderTime(storm.d);
      if (storm.tau >= total) {
        storm.tau = total;
        storm.phase = 'guess';
        storm.since = now;
        show([t('RUMBLE! The thunder is here. Now guess!')], 0);
        buildGuesses();
      }
    }
  }

  function reveal() {
    storm.phase = 'revealed';
    storm.since = performance.now();
    const km = storm.d / 1000, total = Wave.thunderTime(storm.d);
    const choice = storm.choices[+storm.guess];
    const vars = { s: num(total, 1), km: num(km, 1) };
    let text = 'Not quite. {s} seconds ÷ 3 is about {km} km.';
    if (Math.abs(choice - km) < 0.01) text = 'Yes! {s} seconds ÷ 3 is about {km} km.';
    else if (Math.abs(choice - total) < 0.06) text = 'Not quite: sound needs about 3 seconds for each km. {s} ÷ 3 is about {km} km.';
    show([t(text, vars)]);
  }

  // ---------- No air ----------

  function resetAir() {
    toneOff();
    air.mode = 'idle';
    air.tau = 0;
    air.moon = 0;
    setAir(1);
  }

  const airLevel = () => Math.max(state.level, 0.25);   // too soft to notice anything otherwise
  const MOON_TEXT = 'No air, no sound. The loudspeaker still shakes, but there is nothing to push. That is why the Moon is silent.';

  function halfAnswer() {
    air.answered = true;
    noNudge();
    const lines = [t('Only a bit quieter! Half of the air is gone, and you can still hear it well.')];
    if (air.guess) lines.unshift(verdict(air.guess === 'bit'));
    show(lines);
    refresh();
  }

  function airButton() {
    if ((air.mode === 'pump' && air.a > 0) || air.mode === 'refill') {
      air.mode = 'idle';
      air.sound = false;
      toneOff();
    } else if (air.a < 1) {
      air.mode = 'refill';
      air.tau = 0;
      air.from = Wave.pumpPosition(air.a);
      air.sound = true;
      clearMessage();
      toneOn(airLevel(), REFILL_TIME);
      showStage();
    } else {
      if (needsGuess()) return;
      noNudge();
      air.mode = 'pump';
      air.tau = 0;
      air.sound = true;
      clearMessage();
      toneOn(airLevel(), PUMP_TIME);
      showStage();
    }
    refresh();
  }

  function airTick(dt) {
    if (air.mode === 'pump') {
      const before = air.tau;
      air.tau += dt;
      // 1.5 s with all the air, half of it in 1 s, a 3 s pause, then all the rest in 7 s.
      // Separate steps, not "else": after a pause one frame can pass several of them.
      const half = Wave.pumpPosition(0.5);
      const passed = (s) => before < s && air.tau >= s;
      if (air.tau > 1.5 && air.tau < 2.5) setAir(Math.pow(0.5, air.tau - 1.5));
      if (passed(2.5)) { setAir(0.5); halfAnswer(); }
      if (air.tau > 5.5 && air.tau < 12.5) setAir(Wave.pumpAir(half + (1 - half) * (air.tau - 5.5) / 7));
      if (passed(12.5)) {
        setAir(0);
        show([t(MOON_TEXT)]);
        refresh();
      }
      // Only the sound stops: the drawn loudspeaker goes on shaking.
      if (air.tau >= PUMP_TIME) { Speaker.toneOff(); air.sound = false; air.mode = 'moon'; refresh(); }
    } else if (air.mode === 'refill') {
      air.tau += dt;
      setAir(air.tau >= 3 ? 1 : Wave.pumpAir(air.from * (1 - air.tau / 3)));
      if (air.tau >= REFILL_TIME) { air.mode = 'idle'; air.sound = false; toneOff(); refresh(); }
    } else if (air.mode === 'manual') {
      air.left -= dt;
      if (air.left <= 0) {
        air.mode = air.a === 0 ? 'moon' : 'idle';
        air.sound = false;
        // Without air the drawn loudspeaker goes on, as after the pump.
        if (air.a === 0) Speaker.toneOff();
        else toneOff();
        refresh();
      }
    }
    air.moon = Math.max(0, Math.min(1, air.moon + (air.a === 0 ? dt : -2 * dt)));
  }

  // Moving the slider by hand takes over from the pump.
  $('air').addEventListener('input', () => {
    air.mode = 'manual';
    air.left = MANUAL_TIME;
    air.sound = true;
    setAir(Wave.pumpAir(+$('air').value / 1000));
    toneOn(airLevel(), MANUAL_TIME);
    if (air.a === 0) show([t(MOON_TEXT)]);
    else clearMessage();
    refresh();
  });

  // ---------- Buttons, tabs, sound on or off ----------

  function main() {
    if (state.tab === 'note') {
      if (note.playing) stopNote();
      else if (!needsGuess()) {
        noNudge();
        clearMessage();
        playNote();
        showStage();
      }
    } else if (state.tab === 'echo') clap();
    else if (state.tab === 'storm') {
      if (storm.phase === 'counting') { stopStorm(); clearMessage(); buildGuesses(); }
      else lightning();
    } else airButton();
    dirty = true;
  }

  function stopAll() {
    if (note.playing) stopNote();
    // A finished echo keeps its time and its "ECHO!" on the screen.
    if (echo.running && !echo.done) stopEcho();
    else { echo.running = false; Speaker.cancelBursts(); }
    if (storm.phase === 'counting') { stopStorm(); clearMessage(); }
    if (air.mode !== 'idle') { air.mode = 'idle'; toneOff(); }
    air.sound = false;
    Speaker.toneOff();
    source.off();
    refresh();
    dirty = true;
  }

  function setTab(tab) {
    if (tab === state.tab) return;
    stopAll();
    if (state.tab === 'echo') setDistance(echo.d, true);
    if (state.tab === 'storm') stopStorm();
    state.tab = tab;
    source.reset();
    resetAir();
    setLevel(state.level);
    noNudge();
    clearMessage();
    for (const b of modeBtns) {
      b.setAttribute('aria-checked', String(b.dataset.mode === tab));
      b.tabIndex = b.dataset.mode === tab ? 0 : -1;
    }
    layout();
    buildGuesses();
  }

  // Show only what belongs to this tab.
  function layout() {
    const tube = state.tab === 'note' || state.tab === 'air';
    for (const [name, on] of [['note', state.tab === 'note'], ['echo', state.tab === 'echo'], ['storm', state.tab === 'storm'], ['air', state.tab === 'air'], ['tube', tube]]) {
      for (const el of document.querySelectorAll(`.${name}-only`)) el.hidden = !on;
    }
    graph.hidden = !tube;
    $('ear-bar').hidden = state.tab !== 'air';
    scene.classList.toggle('big', !tube);
    scene.setAttribute('aria-label', t({
      note: 'A loudspeaker pushes the air in a tube towards an ear',
      echo: 'A child, and a cliff further away',
      storm: 'A child looks out of a window at a storm cloud over the hills',
      air: 'A loudspeaker and an ear in a glass jar, with less and less air',
    }[state.tab]));
    dirty = true;
  }

  const modeBtns = [...document.querySelectorAll('.mode-btn')];
  modeBtns.forEach((b, i) => {
    b.addEventListener('click', () => setTab(b.dataset.mode));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const next = modeBtns[(i + d + modeBtns.length) % modeBtns.length];
      next.focus();
      setTab(next.dataset.mode);
    });
  });

  function mute() {
    const text = t(state.muted ? 'Sound is off' : 'Sound is on');
    $('mute-text').textContent = text;
    $('mini-mute').setAttribute('aria-label', text);
    for (const id of ['mute', 'mini-mute']) $(id).setAttribute('aria-pressed', String(state.muted));
    Speaker.setMuted(state.muted);
  }
  // The small one sits on the picture, for phones, where the big one scrolls away.
  for (const id of ['mute', 'mini-mute']) {
    $(id).addEventListener('click', () => {
      state.muted = !state.muted;
      Site.session.set('soundMuted', state.muted);
      Speaker.unlock();
      mute();
    });
  }

  $('main').addEventListener('click', main);
  // Phones only let sound start from a tap: a slider counts when the finger lifts.
  for (const id of ['pitch', 'loud', 'air']) {
    for (const type of ['touchend', 'change', 'keydown']) {
      $(id).addEventListener(type, () => { if (note.playing || air.sound) Speaker.unlock(); }, { passive: true });
    }
  }
  // After a click or tap, let go of the button, so that Space means the main action
  // again. Keyboard users (detail = 0) keep their place.
  document.querySelector('main').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && e.detail > 0) b.blur();
  });
  Site.onSpace(main);

  // Nothing goes on unheard or unseen, and nothing restarts by itself.
  function leave() {
    stopAll();
    Speaker.silence();
    buildGuesses();
  }
  document.addEventListener('visibilitychange', () => { last = null; if (document.hidden) leave(); });
  window.addEventListener('pagehide', leave);

  // ---------- Drawing: helpers ----------

  function fit(canvas, ctx) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { w, h };
  }

  function circle(c, x, y, r, fill) {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fill();
  }
  function line(c, points, color, width = 2) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  }
  function shape(c, points, fill) {
    c.fillStyle = fill;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fill();
  }
  function write(c, text, x, y, { size = 13, color = WHITE, align = 'center', bold = false } = {}) {
    c.font = `${bold ? 800 : 500} ${size}px system-ui, sans-serif`;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  function sky(c, w, h, top, bottom) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  // A simple child standing at (x, y = feet), s = height in pixels. `hands` 0..1: apart to together.
  function child(c, x, y, s, hands = 0) {
    line(c, [[x - 0.1 * s, y], [x, y - 0.3 * s], [x + 0.1 * s, y]], '#5b6b99', 0.11 * s);
    line(c, [[x, y - 0.32 * s], [x, y - 0.6 * s]], '#e8590c', 0.22 * s);
    const hx = x + 0.27 * s, gap = 0.13 * s * (1 - hands);
    line(c, [[x, y - 0.57 * s], [hx, y - 0.52 * s - gap]], '#f2b98a', 0.07 * s);
    line(c, [[x, y - 0.53 * s], [hx, y - 0.48 * s + gap]], '#f2b98a', 0.07 * s);
    circle(c, x, y - 0.79 * s, 0.16 * s, '#f2b98a');
    c.fillStyle = '#6b3f23';
    c.beginPath();
    c.arc(x, y - 0.81 * s, 0.17 * s, Math.PI * 0.85, Math.PI * 1.9);
    c.fill();
    circle(c, x + 0.07 * s, y - 0.8 * s, 0.022 * s, '#1c2230');
  }

  // ---------- Drawing: the tube ----------

  function randomFrom(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = randomFrom(20);
  const dots = [];
  for (let col = 0; col < 2 / DX; col++) {
    for (let row = 0; row < ROWS; row++) {
      dots.push({
        x: (col + 0.5 + (rng() - 0.5) * 0.6) * DX,
        y: (row + 0.5 + (rng() - 0.5) * 0.6) / ROWS,
        rank: rng(),       // decides which dots go first when the air is pumped out
      });
    }
  }

  // Both canvases are as wide as each other, so the graph lines up with the tube.
  function geometry(w) {
    const narrow = w < 560;
    const x0 = narrow ? 42 : 62, x1 = w - (narrow ? 42 : 66);
    const view = narrow ? 1.2 : 2;
    return { x0, x1, view, k: (x1 - x0) / view, narrow };
  }

  // Where the pressure is highest (side = 1) or lowest (side = -1), from left to right.
  function crests(view, side = 1) {
    const found = [];
    const step = 0.01;
    let a = side * source.pAt(0), b = side * source.pAt(step);
    for (let x = 2 * step; x <= view && found.length < 3; x += step) {
      const c = side * source.pAt(x);
      if (b > 0.12 && b >= a && b > c) found.push(x - step);
      a = b;
      b = c;
    }
    return found;
  }

  // The start of one whole wave that fits in the picture: from crest to crest if possible, else
  // from dip to dip. null if the picture doesn't show it (too long, or just changed).
  function oneWave(view, length) {
    for (const x of [...crests(view, 1), ...crests(view, -1)]) {
      if (x + length > view) continue;
      const p = source.pAt(x);
      if (Math.abs(source.pAt(x + length) - p) < 0.12 * Math.abs(p)) return x;
    }
    return null;
  }

  function loudspeaker(c, x, mid, size, push) {
    const face = x + push;
    c.fillStyle = '#39415a';
    c.fillRect(x - 36, mid - size * 0.55, 18, size * 1.1);
    shape(c, [[x - 18, mid - size * 0.25], [face - 3, mid - size * 0.5], [face - 3, mid + size * 0.5], [x - 18, mid + size * 0.25]], '#8a94b0');
    line(c, [[face - 2, mid - size * 0.5], [face + 1, mid], [face - 2, mid + size * 0.5]], ORANGE, 4);
  }

  // An ear seen from the side, facing the sound: round at the top, a small lobe below.
  function ear(c, x, y, s) {
    const at = (px, py) => [x + px * s, y + py * s];
    const curve = (...p) => c.bezierCurveTo(...at(p[0], p[1]), ...at(p[2], p[3]), ...at(p[4], p[5]));
    c.fillStyle = '#f2b98a';
    c.strokeStyle = '#b9774c';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(...at(-0.45, -0.5));
    curve(-0.4, -1.2, 0.8, -1.15, 0.75, -0.35);
    curve(0.72, 0.15, 0.35, 0.25, 0.3, 0.65);
    curve(0.25, 1.15, -0.35, 1.05, -0.35, 0.65);
    curve(-0.3, 0.35, -0.55, 0.1, -0.45, -0.5);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(...at(-0.2, -0.45));
    curve(-0.1, -0.85, 0.5, -0.8, 0.45, -0.3);
    curve(0.4, 0.1, 0.05, 0.05, 0.1, 0.45);
    c.stroke();
    circle(c, ...at(-0.12, 0.12), s * 0.16, '#8a5433');
  }

  function astronaut(c, x, y, s) {
    c.fillStyle = '#c3c9d6';
    c.fillRect(x + s * 0.1, y - s * 0.62, s * 0.2, s * 0.34);
    line(c, [[x - s * 0.1, y - s * 0.02], [x - s * 0.04, y - s * 0.3]], '#e8ecf8', s * 0.13);
    line(c, [[x + s * 0.14, y - s * 0.02], [x + s * 0.06, y - s * 0.3]], '#e8ecf8', s * 0.13);
    line(c, [[x + s * 0.01, y - s * 0.34], [x, y - s * 0.56]], '#e8ecf8', s * 0.3);
    line(c, [[x - s * 0.08, y - s * 0.52], [x - s * 0.24, y - s * 0.34]], '#e8ecf8', s * 0.11);
    circle(c, x, y - s * 0.79, s * 0.2, '#e8ecf8');
    circle(c, x - s * 0.05, y - s * 0.79, s * 0.13, '#d9a441');
  }

  let heard = 0;       // how strongly the wave has arrived at the ear, 0..1
  function drawTube() {
    const { w, h } = fit(scene, sctx);
    if (!w) return;
    const c = sctx, g = geometry(w);
    const top = h * 0.16, bottom = h * 0.83, mid = (top + bottom) / 2;
    const isAir = state.tab === 'air';
    const amount = isAir ? air.a : 1, gain = isAir ? Wave.airGain(air.a) : 1;
    const X = (m) => g.x0 + m * g.k;
    const wob = Wave.VIEW_AMP * g.k;

    sky(c, w, h, '#1b2236', '#101523');
    if (isAir && air.moon > 0) {
      c.globalAlpha = air.moon;
      sky(c, w, h, '#000003', '#05060c');
      const star = randomFrom(7);
      for (let i = 0; i < 70; i++) circle(c, star() * w, star() * h * 0.85, star() * 1.1 + 0.3, '#fff');
      const ex = w * 0.28, ey = top * 0.9, er = Math.max(11, h * 0.07);
      circle(c, ex, ey, er, '#3d8bff');
      circle(c, ex - er * 0.3, ey - er * 0.2, er * 0.4, '#4fae6a');
      circle(c, ex + er * 0.35, ey + er * 0.35, er * 0.3, '#4fae6a');
      line(c, [[ex - er * 0.6, ey + er * 0.45], [ex + er * 0.1, ey + er * 0.15]], '#fff', 2);
      shape(c, [[0, bottom + 2], [w * 0.3, bottom - 3], [w * 0.55, bottom + 4], [w, bottom - 2], [w, h], [0, h]], '#8b8f99');
      for (const [fx, fy, r] of [[0.2, 0.93, 14], [0.63, 0.9, 9], [0.83, 0.95, 17]]) {
        c.fillStyle = '#6e727c';
        c.beginPath();
        c.ellipse(w * fx, h * fy, r, r * 0.3, 0, 0, 2 * Math.PI);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    // The tube; in the last tab, also the glass jar around it all and the pipe to the pump.
    const glass = 1 - (isAir ? air.moon : 0);
    c.globalAlpha = glass;
    c.fillStyle = 'rgba(127, 180, 255, 0.06)';
    c.fillRect(g.x0, top - 4, g.x1 - g.x0, bottom - top + 8);
    line(c, [[g.x0, top - 4], [g.x1, top - 4]], '#56628a', 2);
    line(c, [[g.x0, bottom + 4], [g.x1, bottom + 4]], '#56628a', 2);
    if (isAir) {
      c.strokeStyle = '#9fb4e0';
      c.lineWidth = 2.5;
      c.beginPath();
      if (c.roundRect) c.roundRect(3, 4, w - 6, h * 0.9 - 4, [34, 34, 6, 6]);
      else c.rect(3, 4, w - 6, h * 0.9 - 4);
      c.stroke();
      line(c, [[w * 0.72, h * 0.9], [w * 0.72, h * 0.97], [w - 8, h * 0.97]], '#9fb4e0', 5);
    }
    c.globalAlpha = 1;

    // Faint shading: lighter where the air is pushed together, darker where it is spread out.
    for (let x = g.x0; x < g.x1; x += 4) {
      const p = source.pAt((x + 2 - g.x0) / g.k) * gain;
      if (Math.abs(p) < 0.03) continue;
      c.fillStyle = p > 0 ? `rgba(127, 180, 255, ${0.26 * p})` : `rgba(0, 0, 0, ${-0.3 * p})`;
      c.fillRect(x, top - 3, Math.min(4, g.x1 - x), bottom - top + 6);
    }

    const restX = 0.4 * g.view;
    const coneX = X(0) + source.coneS * wob;
    const radius = g.narrow ? 2 : 2.6;
    c.fillStyle = BLUE;
    c.beginPath();
    for (const d of dots) {
      if (d.x > g.view - 0.015 || d.rank > amount) continue;
      // Leave a little room around the orange dot.
      const y = top + d.y * (bottom - top);
      if (Math.abs(d.x - restX) * g.k < 7 && Math.abs(y - mid) < 9) continue;
      const x = Math.max(coneX + radius, X(d.x) + source.sAt(d.x) * wob);
      c.moveTo(x + radius, y);
      c.arc(x, y, radius, 0, 2 * Math.PI);
    }
    c.fill();

    // The orange dot: where it rests, how far it goes, and where it is now.
    if (amount >= 0.002) {
      const home = X(restX);
      const reach = Math.max(5, drawnAmp(isAir ? airLevel() : state.level) * wob);
      c.strokeStyle = 'rgba(255, 159, 10, 0.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(home, mid, 7, 0, 2 * Math.PI);
      c.stroke();
      const ay = mid - 16;
      line(c, [[home - reach, ay], [home + reach, ay]], ORANGE, 2);
      for (const side of [-1, 1]) {
        line(c, [[home + side * (reach - 4), ay - 4], [home + side * reach, ay], [home + side * (reach - 4), ay + 4]], ORANGE, 2);
      }
      circle(c, home + source.sAt(restX) * wob, mid, 6, ORANGE);
    }

    loudspeaker(c, g.x0, mid, (bottom - top) * 0.75, source.coneS * wob);

    // The ear, and a bar that rises when the wave is there (not on the Moon).
    c.globalAlpha = glass;
    const bx = g.x1 + 5;
    c.fillStyle = '#2d3550';
    c.fillRect(bx, top, 6, bottom - top);
    const tall = (bottom - top) * Math.min(1, heard);
    c.fillStyle = TEAL;
    c.fillRect(bx, bottom - tall, 6, tall);
    c.globalAlpha = 1;
    const ex = (g.x1 + 11 + w) / 2;
    if (isAir && air.moon > 0.5) astronaut(c, Math.min(ex - 2, w - (bottom - top) * 0.8 * 0.32), bottom + 2, (bottom - top) * 0.8);
    else ear(c, ex - 2, mid, g.narrow ? 20 : 30);

    // Ruler (the jar leaves no room for it).
    if (!isAir) {
      const ry = h * 0.92, rx = X(g.view * 0.05), len = 0.5 * g.k;
      line(c, [[rx, ry], [rx + len, ry]], SOFT, 2);
      line(c, [[rx, ry - 4], [rx, ry + 4]], SOFT, 2);
      line(c, [[rx + len, ry - 4], [rx + len, ry + 4]], SOFT, 2);
      write(c, t('50 cm'), rx + len + 8, ry, { size: 12, color: SOFT, align: 'left' });
    }

    // Guides from the crests in the graph below up to the crowded dots.
    if (gain > 0.1) {
      c.setLineDash([3, 4]);
      for (const x of crests(g.view)) line(c, [[X(x), bottom + 4], [X(x), h]], 'rgba(232, 236, 248, 0.4)', 1);
      c.setLineDash([]);
    }
  }

  function drawGraph() {
    const { w, h } = fit(graph, gctx);
    if (!w) return;
    const c = gctx, g = geometry(w);
    const gain = state.tab === 'air' ? Wave.airGain(air.a) : 1;
    const mid = h * 0.52, tall = h * 0.29;
    const X = (m) => g.x0 + m * g.k;

    line(c, [[g.x0, 6], [g.x0, h - 6]], '#56628a', 1);
    c.setLineDash([6, 5]);
    line(c, [[g.x0, mid], [g.x1, mid]], '#7b8499', 1);
    c.setLineDash([]);

    const found = gain > 0.1 ? crests(g.view) : [];
    c.setLineDash([3, 4]);
    for (const x of found) line(c, [[X(x), 0], [X(x), mid - source.pAt(x) * gain * tall]], 'rgba(232, 236, 248, 0.4)', 1);
    c.setLineDash([]);

    const points = [];
    for (let x = g.x0; x <= g.x1; x += 2) points.push([x, mid - source.pAt((x - g.x0) / g.k) * gain * tall]);
    line(c, points, TEAL, 2.5);

    write(c, t('crowded'), g.x0 + 5, 10, { size: 12, color: SOFT, align: 'left' });
    write(c, t('spread out'), g.x0 + 5, h - 9, { size: 12, color: SOFT, align: 'left' });
    // With less air the usual pressure drops too, so there the middle line only means "no sound".
    write(c, t(state.tab === 'air' ? 'flat = silent' : 'normal pressure'), w - 6, h - 9, { size: 12, color: SOFT, align: 'right' });
    line(c, [[g.x1 + 4, h - 16], [g.x1 - 8, mid + 3]], 'rgba(170, 180, 208, 0.6)', 1);

    // One wavelength, only if the picture really shows it.
    const length = Wave.wavelength(state.freq);
    const start = gain > 0.1 ? oneWave(g.view, length) : null;
    if (start !== null) {
      const a = X(start), b = X(start + length), y = 20;
      line(c, [[a, y + 5], [a, y], [b, y], [b, y + 5]], ORANGE, 2);
      const text = t('1 wave = {n} cm', { n: num(length * 100) });
      c.font = '800 13px system-ui, sans-serif';
      const half = c.measureText(text).width / 2;
      // Above the bracket, but clear of the word "crowded" at the left.
      const x = Math.max((a + b) / 2, g.x0 + 12 + c.measureText(t('crowded')).width + half);
      write(c, text, Math.min(x, w - half - 4), 9, { color: ORANGE, bold: true });
    }
  }

  function earBar() {
    const running = source.running || air.sound;
    const db = Wave.airDb(air.a);
    const silent = !(db >= -60);
    const part = silent || !running ? 0 : 1 + db / 60;
    $('ear-fill').style.width = `${Math.round(part * 100)}%`;
    const word = silent ? t('Silent') : '';
    if ($('ear-word').textContent !== word) $('ear-word').textContent = word;
  }

  // ---------- Drawing: echo ----------

  function drawEcho() {
    const { w, h } = fit(scene, sctx);
    if (!w) return;
    const c = sctx;
    const ground = h * 0.8;
    const far = Math.sqrt((echo.d - 20) / 680);     // 0 near .. 1 far
    const cliffX = w * (0.45 + 0.4 * far);
    const cliffH = h * (0.55 - 0.27 * far);
    const childX = Math.max(30, w * 0.1);
    const size = Math.min(84, h * 0.28);

    sky(c, w, h, '#4a7fc4', '#b9dcf5');
    circle(c, w * 0.88, h * 0.13, 16, '#ffe27a');
    shape(c, [[0, ground], [w * 0.25, ground - h * 0.1], [w * 0.55, ground - h * 0.03], [w * 0.8, ground - h * 0.12], [w, ground]], '#8fbf8a');
    c.fillStyle = '#5f9a54';
    c.fillRect(0, ground, w, h - ground);
    const top = ground - cliffH;
    shape(c, [[cliffX, ground], [cliffX + 6, ground - cliffH * 0.55], [cliffX - 1, ground - cliffH * 0.75], [cliffX + 8, top], [w, top - 8], [w, ground]], '#a9825f');
    shape(c, [[cliffX + 8, top], [w, top - 8], [w, top + 2], [cliffX + 7, top + 8]], '#6b9a4c');
    line(c, [[cliffX + 14, ground - cliffH * 0.3], [cliffX + 30, ground - cliffH * 0.55], [cliffX + 24, ground - cliffH * 0.75]], '#7d5c41', 2);

    // Distance along the ground.
    const y = ground + (h - ground) * 0.45;
    line(c, [[childX, y], [cliffX, y]], '#fff', 2);
    line(c, [[childX, y - 5], [childX, y + 5]], '#fff', 2);
    line(c, [[cliffX, y - 5], [cliffX, y + 5]], '#fff', 2);
    write(c, t('{n} m', { n: num(echo.d, echo.d % 1 ? 1 : 0) }), (childX + cliffX) / 2, y + 14, { bold: true });

    const clapping = echo.started && (echo.running || echo.done);
    const clapNow = clapping && echo.tau < 0.15;
    child(c, childX, ground, size, clapNow ? 1 : 0);

    // The sound: rings going to the cliff, then coming back.
    const way = Wave.thunderTime(echo.d);
    const mouthY = ground - size * 0.55, from = childX + size * 0.35;
    if (echo.running && echo.tau < 2 * way) {
      const back = echo.tau > way;
      const part = back ? 2 - echo.tau / way : echo.tau / way;
      const x = from + (cliffX - from) * part;
      const r = h * 0.14;
      c.strokeStyle = back ? '#c94b08' : '#fff';
      for (let i = 0; i < 3; i++) {
        const lag = (back ? 1 : -1) * i * 9;
        const at = x + lag;
        if (at < from - 1 || at > cliffX + 1) continue;
        c.lineWidth = 4 - i;
        c.globalAlpha = 1 - 0.3 * i;
        c.beginPath();
        if (back) c.arc(at + r, mouthY, r, Math.PI * 0.78, Math.PI * 1.22);
        else c.arc(at - r, mouthY, r, -Math.PI * 0.22, Math.PI * 0.22);
        c.stroke();
      }
      c.globalAlpha = 1;
    }

    if (clapping) shout(c, t('CLAP!'), childX + size * 0.3, ground - size - 16, 18, '#fff', 'left', w);
    if (echo.done) shout(c, t('ECHO!'), childX + size * 0.3, ground - size - 42, 24, ORANGE, 'left', w);

    // Stopwatch: real seconds since the clap, stopped when the echo is back.
    const time = echo.started ? Math.min(echo.tau, 2 * way) : 0;
    const cx = w * 0.5 - 36, cy = h * 0.14;
    circle(c, cx, cy, 19, '#fff');
    c.strokeStyle = '#1c2230';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cx, cy, 19, 0, 2 * Math.PI);
    c.stroke();
    line(c, [[cx, cy - 19], [cx, cy - 25]], '#1c2230', 4);
    const angle = (time % 1) * 2 * Math.PI - Math.PI / 2;
    line(c, [[cx, cy], [cx + 14 * Math.cos(angle), cy + 14 * Math.sin(angle)]], ORANGE, 3);
    write(c, t('{n} s', { n: num(time, 2) }), cx + 28, cy, { size: 24, color: '#10192c', align: 'left', bold: true });
  }

  function shout(c, text, x, y, size, color, align, w) {
    c.font = `900 ${size}px system-ui, sans-serif`;
    const width = c.measureText(text).width;
    const left = Math.max(4, Math.min(align === 'left' ? x : x - width / 2, w - width - 4));
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.strokeStyle = '#1c2230';
    c.strokeText(text, left, y);
    c.fillStyle = color;
    c.fillText(text, left, y);
  }

  // ---------- Drawing: storm ----------

  function cloud(c, x, y, s, fill) {
    c.fillStyle = fill;
    c.beginPath();
    for (const [dx, dy, r] of [[-1.1, 0.15, 0.55], [-0.45, -0.2, 0.75], [0.4, -0.3, 0.85], [1.15, 0.1, 0.6], [0.1, 0.2, 0.7]]) {
      c.moveTo(x + (dx + r) * s, y + dy * s);
      c.arc(x + dx * s, y + dy * s, r * s, 0, 2 * Math.PI);
    }
    c.fill();
  }

  function drawStorm(now) {
    const { w, h } = fit(scene, sctx);
    if (!w) return;
    const c = sctx;
    const ground = h * 0.76;
    const cx = w * 0.74, cy = h * 0.27, s = Math.min(48, w * 0.1);
    const bolt = storm.phase !== 'ready' && storm.tau < BOLT_TIME ? Math.sin(Math.PI * storm.tau / BOLT_TIME) : 0;

    sky(c, w, h, '#2a2d55', '#c9785f');
    shape(c, [[0, ground], [w * 0.3, ground - h * 0.13], [w * 0.52, ground - h * 0.05], [w * 0.75, ground - h * 0.17], [w, ground - h * 0.06], [w, ground]], '#3b4a5e');
    c.fillStyle = '#26382f';
    c.fillRect(0, ground, w, h - ground);

    if (bolt) {
      c.globalAlpha = bolt;
      const points = [[cx, cy + s * 0.5], [cx - s * 0.3, cy + (ground - cy) * 0.4], [cx + s * 0.1, cy + (ground - cy) * 0.45], [cx - s * 0.25, ground - h * 0.1]];
      line(c, points, 'rgba(255, 240, 170, 0.4)', 10);
      line(c, points, '#fff5b8', 3.5);
      c.globalAlpha = 1;
    }
    // The cloud gets a little lighter once, never the whole picture.
    cloud(c, cx, cy, s, '#4a4f6b');
    if (bolt) {
      c.globalAlpha = 0.45 * bolt;
      cloud(c, cx, cy, s, '#b9bdd8');
      c.globalAlpha = 1;
    }

    // The house: a child looks out of the lit window.
    const hw = Math.max(92, w * 0.22), top = h * 0.4;
    c.fillStyle = '#7a4f45';
    c.fillRect(0, top, hw, h - top);
    shape(c, [[0, top - h * 0.13], [hw + 14, top + 4], [0, top + 4]], '#4c2f33');
    const wx = hw * 0.18, wy = top + h * 0.09, ww = hw * 0.66, wh = h * 0.29;
    c.fillStyle = '#ffd98a';
    c.fillRect(wx, wy, ww, wh);
    c.save();
    c.beginPath();
    c.rect(wx, wy, ww, wh);
    c.clip();
    child(c, wx + ww * 0.38, wy + wh * 1.35, wh * 1.3, 0.3);
    c.restore();
    c.strokeStyle = '#f4ead8';
    c.lineWidth = 5;
    c.strokeRect(wx, wy, ww, wh);
    line(c, [[wx + ww * 0.7, wy], [wx + ww * 0.7, wy + wh]], '#f4ead8', 3);

    const total = storm.d ? Wave.thunderTime(storm.d) : 0;
    if (storm.phase !== 'ready') {
      // The counter: whole seconds big, tenths small.
      // Rounded like the seconds in the answer, so that both show the same number.
      const tenths = Math.round(storm.tau * 10);
      const whole = Math.floor(tenths / 10), tenth = tenths % 10;
      const x = w * 0.45, y = h * 0.16;
      write(c, num(whole), x, y, { size: 52, align: 'right', bold: true });
      write(c, num(tenth / 10, 1).slice(1), x + 2, y + 10, { size: 22, align: 'left', bold: true, color: SOFT });
      write(c, t('seconds'), x, y + 36, { size: 13, color: SOFT });
    }

    if (storm.phase === 'guess' || storm.phase === 'revealed') {
      const age = (now - storm.since) / 1000;
      const shaking = storm.phase === 'guess' && age < 2.5;
      const nudge = shaking ? Math.sin(age * 45) * 3 : 0;
      shout(c, t('RUMBLE!'), hw + 16 + nudge, h * 0.55, 24, ORANGE, 'left', w);
      for (const y of [h * 0.61, h * 0.66]) {
        const points = [];
        for (let x = hw + 16; x < hw + 112; x += 8) points.push([x + nudge, y + ((x / 8) % 2 < 1 ? -3 : 3)]);
        line(c, points, 'rgba(255, 159, 10, 0.8)', 2);
      }
    }

    if (storm.phase === 'revealed') {
      const from = hw + 6, y = ground + (h - ground) * 0.45, k = (cx - from) / storm.d;
      line(c, [[from, y], [cx, y]], '#fff', 2);
      for (let km = 0; km * 1000 <= storm.d; km++) {
        const x = from + km * 1000 * k;
        line(c, [[x, y - 6], [x, y + 6]], '#fff', 2);
        // Leave the last number out if the total is written nearly on top of it.
        if (cx - x > 42) write(c, num(km), x, y + 17, { size: 12 });
      }
      line(c, [[cx, y - 8], [cx, y + 8]], ORANGE, 3);
      line(c, [[cx, cy + s], [cx, y - 8]], 'rgba(255,255,255,0.35)', 1);
      write(c, t('{n} km', { n: num(storm.d / 1000, 1) }), cx, y + 17, { color: ORANGE, bold: true });
      // The sound coming from the cloud to the house, shown again.
      const part = Math.min(1, (now - storm.since) / 1500);
      const x = cx - (cx - from) * part, r = h * 0.09;
      c.strokeStyle = ORANGE;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x + r, y - 16, r, Math.PI * 0.75, Math.PI * 1.25);
      c.stroke();
    } else if (total) {
      write(c, t('? km'), cx, ground + (h - ground) * 0.5, { color: SOFT, bold: true });
    }
  }

  // ---------- Time ----------

  let last = null, dirty = true;

  // Is anything moving in the picture?
  function moving(now) {
    if (state.tab === 'echo') return echo.running;
    if (state.tab === 'storm') return storm.phase === 'counting' || (storm.phase !== 'ready' && now - storm.since < 2600);
    return source.running || !source.quiet(2.2) || heard > 0.01 || air.mode !== 'idle' ||
      (state.tab === 'air' && air.moon > 0 && air.moon < 1);
  }

  function frame(now) {
    const real = last === null ? 0 : (now - last) / 1000;
    const dt = Math.min(0.05, real);     // for movement: no big jumps after a slow frame
    last = now;
    const tube = state.tab === 'note' || state.tab === 'air';
    if (state.tab === 'note') noteTick(real);
    else if (state.tab === 'echo') echoTick(now);
    else if (state.tab === 'storm') stormTick(now);
    else airTick(real);
    if (queue.length && now >= holdUntil) show([queue.shift()], 4000);
    if (tube) {
      source.advance(dt);
      const g = geometry(scene.clientWidth || 600);
      const gain = state.tab === 'air' ? Wave.airGain(air.a) : 1;
      heard = Math.max(Math.abs(source.pAt(g.view)) * gain, heard - 1.5 * dt);
    }
    if (dirty || moving(now)) {
      dirty = false;
      draw(now);
      // One more picture after the last movement.
      if (moving(now)) dirty = true;
    }
    requestAnimationFrame(frame);
  }

  function draw(now = performance.now()) {
    if (state.tab === 'echo') drawEcho();
    else if (state.tab === 'storm') drawStorm(now);
    else {
      drawTube();
      drawGraph();
      if (state.tab === 'air') earBar();
    }
  }

  // ---------- Start ----------

  setFreq(state.freq);
  setLevel(state.level);
  $('loud').value = state.level;
  $('pitch').value = PITCH_STEPS / 2;
  setAir(1);
  mute();
  setDistance(echo.d);
  layout();
  buildGuesses();
  new ResizeObserver(() => draw()).observe(scene);
  new ResizeObserver(() => draw()).observe(graph);
  requestAnimationFrame(frame);
})();
