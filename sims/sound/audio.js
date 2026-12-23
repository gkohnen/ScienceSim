// See the sound: what comes out of the real loudspeaker. Web Audio only: no audio files,
// no microphone. Safe for small ears: quiet, no sudden jumps, and a hard limit.
const Speaker = (() => {
  'use strict';

  const LIMIT = 0.25;      // nothing ever leaves above this (1 = the loudest a device can do)
  const TONE_MAX = 0.2;    // the note with the "Soft/Loud" slider fully up
  const CLAP_PEAK = 0.2;
  const THUNDER_PEAK = 0.15;

  // Time constants of the smooth changes, s. A sudden jump would be heard as a click.
  const SMOOTH = 0.015, ON = 0.04, OFF = 0.03;
  const PITCH = 0.008, PITCH_DONE = 0.08;   // after 80 ms the note is set to exactly f
  const FADE = 0.006, FADE_DONE = 0.04;     // cancelled claps and thunder
  const AHEAD = 0.03;                       // bursts start this much later, so none is cut short

  const clamp01 = (x) => (x > 0 ? Math.min(x, 1) : 0);   // also turns NaN into 0

  // ---------- Noise for the clap and the thunder ----------

  // Small seeded random generator (mulberry32): the same clap every time.
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A second-order filter run over the samples in place ('low', 'high' or 'band' pass).
  function filter(data, rate, type, f, q) {
    const w = 2 * Math.PI * f / rate, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'low') { b1 = 1 - cos; b0 = b2 = b1 / 2; }
    else if (type === 'high') { b1 = -(1 + cos); b0 = b2 = -b1 / 2; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      data[i] = y;
    }
  }

  // 0 to 1 with no corner, for x from 0 to 1.
  const raised = (x) => (1 - Math.cos(Math.PI * clamp01(x))) / 2;

  // Filtered noise with its loudness shape built in, scaled so its highest sample is `peak`.
  // Doing this here, not with filter nodes, makes the peak certain on every browser.
  function noise(ctx, { seed, seconds, filters, shape, peak }) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.ceil(seconds * rate), rate);
    const data = buffer.getChannelData(0);
    const rng = random(seed);
    for (let i = 0; i < data.length; i++) data[i] = 2 * rng() - 1;
    for (const [type, f, q] of filters) filter(data, rate, type, f, q);
    let top = 0;
    for (let i = 0; i < data.length; i++) {
      data[i] *= shape(i / rate);
      top = Math.max(top, Math.abs(data[i]));
    }
    for (let i = 0; i < data.length; i++) data[i] *= peak / top;
    data[data.length - 1] = 0;
    return buffer;
  }

  const clapNoise = (ctx) => noise(ctx, {
    seed: 7, seconds: 0.2, peak: CLAP_PEAK,
    filters: [['band', 1200, 0.9]],
    // 5 ms rise, quick dying away, and down to nothing at the end.
    shape: (t) => raised(t / 0.005) * Math.exp(-Math.max(0, t - 0.005) / 0.025) * raised((0.2 - t) / 0.02),
  });

  const THUNDER = 2.8;   // s
  const bump = (t, at, width) => Math.exp(-(((t - at) / width) ** 2));
  const thunderNoise = (ctx) => noise(ctx, {
    seed: 11, seconds: THUNDER, peak: THUNDER_PEAK,
    filters: [['high', 80, 0.7], ['low', 500, 0.7], ['low', 500, 0.7]],
    // Slow rise, three swells, long soft end.
    shape: (t) => raised(t / 0.25)
      * (0.35 + 0.65 * bump(t, 0.35, 0.3) + 0.5 * bump(t, 1.1, 0.3) + 0.3 * bump(t, 1.85, 0.3))
      * raised((THUNDER - t) / 1),
  });

  // ---------- The graph ----------

  // Straight inside ±LIMIT (0.25 is exactly one of the points), flat outside.
  function clipCurve() {
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      curve[i] = Math.max(-LIMIT, Math.min(LIMIT, i / 2048 - 1));
    }
    return curve;
  }

  // Works on any BaseAudioContext, so a test with an OfflineAudioContext runs exactly the live code.
  // `start` holds values that are set at once, before anything can be heard.
  function build(ctx, destination = ctx.destination, start = {}) {
    let freq = start.freq > 0 ? start.freq : 440;
    let level = start.level === undefined ? 0.25 : clamp01(start.level);
    let air = start.air === undefined ? 1 : clamp01(start.air);
    let muted = !!start.muted;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const tone = ctx.createGain(), levelGain = ctx.createGain(), airGain = ctx.createGain();
    const mix = ctx.createGain(), mute = ctx.createGain();
    const clip = ctx.createWaveShaper();
    clip.curve = clipCurve();

    osc.frequency.value = freq;
    tone.gain.value = 0;
    levelGain.gain.value = level * TONE_MAX;
    airGain.gain.value = air;
    mute.gain.value = muted ? 0 : 1;

    osc.connect(tone);
    tone.connect(levelGain);
    levelGain.connect(airGain);
    airGain.connect(mix);
    mix.connect(mute);
    mute.connect(clip);
    clip.connect(destination);
    osc.start();

    const clapBuffer = clapNoise(ctx), thunderBuffer = thunderNoise(ctx);

    // What each parameter was last asked to do. Where cancelAndHoldAtTime is missing this tells
    // us its value right now; param.value isn't kept up to date in every browser.
    const plans = new Map();
    function valueAt(param, t) {
      const plan = plans.get(param);
      if (!plan) return param.value;
      if (t >= plan.end) return plan.to;
      return plan.to + (plan.from - plan.to) * Math.exp(-Math.max(0, t - plan.t0) / plan.tc);
    }

    // Every change goes through here: hold where we are, then glide to the new value.
    function glide(param, to, tc, exactAfter) {
      const t = ctx.currentTime;
      const from = valueAt(param, t);
      if (param.cancelAndHoldAtTime) {
        param.cancelAndHoldAtTime(t);
      } else {
        param.cancelScheduledValues(t);
        param.setValueAtTime(from, t);
      }
      param.setTargetAtTime(to, t, tc);
      if (exactAfter) param.setValueAtTime(to, t + exactAfter);
      plans.set(param, { from, to, t0: t, tc, end: exactAfter ? t + exactAfter : Infinity });
    }

    // Claps and thunder that are playing or still to come.
    const bursts = new Set();

    function burst(buffer, when, loudness) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffer;
      gain.gain.value = clamp01(loudness);   // a new, still silent node: no jump to hear
      src.connect(gain);
      gain.connect(mix);
      const item = { src, gain };
      bursts.add(item);
      src.onended = () => {
        bursts.delete(item);
        plans.delete(gain.gain);
        gain.disconnect();
      };
      src.start(when);
    }

    const soon = (delay) => ctx.currentTime + AHEAD + (delay > 0 ? delay : 0);
    const clap = (delay = 0, loudness = 1) => burst(clapBuffer, soon(delay), loudness);

    return {
      osc,
      output: clip,
      setFreq(f) {
        if (!(f > 0 && Number.isFinite(f))) return;
        freq = f;
        glide(osc.frequency, freq, PITCH, PITCH_DONE);
      },
      setLevel(l) {
        level = clamp01(l);
        glide(levelGain.gain, level * TONE_MAX, SMOOTH);
      },
      setAir(a) {
        air = clamp01(a);
        glide(airGain.gain, air, SMOOTH);
      },
      setMuted(b) {
        muted = !!b;
        glide(mute.gain, muted ? 0 : 1, SMOOTH);
      },
      toneOn() { glide(tone.gain, 1, ON); },
      toneOff() { glide(tone.gain, 0, OFF); },
      clap,
      // Both times come from the same "now", so the gap between them is exactly `delay`.
      clapAndEcho(delay, echoLevel = 0.5) {
        const t = soon(0);
        burst(clapBuffer, t, 1);
        burst(clapBuffer, t + (delay > 0 ? delay : 0), echoLevel);
      },
      thunder(delay = 0) { burst(thunderBuffer, soon(delay), 1); },
      cancelBursts() {
        const stop = ctx.currentTime + FADE_DONE;
        for (const { src, gain } of bursts) {
          glide(gain.gain, 0, FADE);
          try { src.stop(stop); } catch (e) { /* already stopped */ }
        }
        bursts.clear();
      },
    };
  }

  // ---------- The live loudspeaker ----------

  // Remembered until there is an AudioContext, which needs a tap or a key press.
  const wanted = { freq: 440, level: 0.25, air: 1, muted: false };
  let ctx = null, graph = null, sleeper = 0;

  // Must be called inside a tap or key press. False: no sound here, the page carries on silently.
  function unlock() {
    clearTimeout(sleeper);
    try {
      if (!graph || ctx.state === 'closed') {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return false;
        ctx = new Context();
        graph = build(ctx, ctx.destination, wanted);
      }
      if (ctx.state !== 'running') {   // 'suspended', or 'interrupted' on iPhone and iPad
        const promise = ctx.resume();
        if (promise) promise.catch(() => {});
      }
      return true;
    } catch (e) {
      ctx = null;
      graph = null;
      return false;
    }
  }

  // Calls fn as soon as the sound really runs, so that a picture and its sound start together:
  // waking up the loudspeaker can take a moment. Without sound it doesn't wait longer than `limit`.
  function whenRunning(fn, limit = 600) {
    if (!graph || ctx.state === 'running') { fn(); return; }
    const waking = ctx;
    let timer = 0;
    const go = () => {
      clearTimeout(timer);
      waking.removeEventListener('statechange', check);
      fn();
    };
    const check = () => { if (waking.state === 'running') go(); };
    timer = setTimeout(go, limit);
    waking.addEventListener('statechange', check);
  }

  // Sound trouble must never stop the page.
  function play(name, ...args) {
    if (!graph) return;
    try { graph[name](...args); } catch (e) { /* stay silent */ }
  }

  // Stop everything, then let the audio hardware rest.
  function silence() {
    if (!graph) return;
    play('toneOff');
    play('cancelBursts');
    clearTimeout(sleeper);
    sleeper = setTimeout(() => {
      if (ctx && ctx.state === 'running') {
        const promise = ctx.suspend();
        if (promise) promise.catch(() => {});
      }
    }, 300);   // ten time constants of OFF: the note has really faded away
  }

  return {
    LIMIT,
    TONE_MAX,
    build,
    unlock,
    whenRunning,
    silence,
    get live() { return graph; },
    get ctx() { return ctx; },
    setFreq(f) {
      if (!(f > 0 && Number.isFinite(f))) return;
      wanted.freq = f;
      play('setFreq', f);
    },
    setLevel(l) { wanted.level = clamp01(l); play('setLevel', wanted.level); },
    setAir(a) { wanted.air = clamp01(a); play('setAir', wanted.air); },
    setMuted(b) { wanted.muted = !!b; play('setMuted', wanted.muted); },
    toneOn() { play('toneOn'); },
    toneOff() { play('toneOff'); },
    clap(delay, level) { play('clap', delay, level); },
    clapAndEcho(delay, echoLevel) { play('clapAndEcho', delay, echoLevel); },
    thunder(delay) { play('thunder', delay); },
    cancelBursts() { play('cancelBursts'); },
  };
})();
