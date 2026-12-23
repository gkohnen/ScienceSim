// Test mode for the camera scanner, only with ?scandebug=1 in the address. It keeps in memory
// what the scanner used during a scan, so that it can be saved as one file on this device and
// we can find out why real scans go wrong. Nothing is stored or sent, and scan.js behaves the
// same with or without it: its hooks only hand over what it has already worked out.
(() => {
  'use strict';

  if (new URLSearchParams(location.search).get('scandebug') !== '1') return;

  const t = Site.t;
  const SETTINGS = ['exposureMode', 'exposureTime', 'exposureCompensation', 'whiteBalanceMode',
    'colorTemperature', 'iso', 'brightness', 'contrast', 'saturation', 'focusMode'];
  const CAPABILITIES = ['exposureMode', 'whiteBalanceMode', 'focusMode'];

  let rec = null;          // the recording of the last scan
  let active = false;      // is that scan still going on?
  let saved = 0;           // files saved during this page visit

  const only = (from, keys) => keys.reduce((out, k) => {
    if (from && from[k] !== undefined) out[k] = from[k];
    return out;
  }, {});
  const copy = (colours) => colours.map((f) => Array.from(f));

  // Never a hook that can break a scan.
  const safe = (fn) => (...args) => {
    try { fn(...args); } catch (e) { console.warn('Scan test mode:', e); }
  };

  // Only a rough name, never the whole user agent.
  function browser() {
    const ua = navigator.userAgent;
    const name = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge'
      : /Firefox\/|FxiOS\//.test(ua) ? 'Firefox'
        : /OPR\/|SamsungBrowser\//.test(ua) ? 'other'
          : /Chrome\/|CriOS\//.test(ua) ? 'Chrome'
            : /Safari\//.test(ua) ? 'Safari' : 'other';
    // An iPad can call itself a Mac, but a Mac has no touch screen.
    const mobile = /Mobi|Android|iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    return { name, device: mobile ? 'mobile' : 'desktop' };
  }

  // ---------- Screen ----------

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };

  const box = el('div', 'panel scan-debug');
  const shots = el('div', 'scan-debug-shots');
  const save = el('button', 'btn', t('Save this scan'));
  const remove = el('button', 'btn', t('Delete'));

  function hide() {
    box.hidden = true;
    shots.textContent = '';
  }

  function show() {
    shots.textContent = '';
    const faces = rec.puzzle === 'pyra' ? 4 : 6;
    for (const p of rec.presses) {
      if (p.back) continue;
      const fig = el('figure', p.accepted ? '' : 'refused');
      const img = el('img');
      img.src = p.picture;
      img.alt = t(faces === 4 ? 'Face {n} of 4' : 'Face {n} of 6', { n: p.step + 1 });
      const caption = el('figcaption', '', String(p.step + 1));
      if (!p.accepted) caption.textContent += ' ✕ ' + t('refused');
      if (p.retaken) { fig.className = 'refused'; caption.textContent += ' ↺ ' + t('retaken'); }
      fig.append(img, caption);
      shots.appendChild(fig);
    }
    box.hidden = false;
  }

  function download() {
    if (!rec) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(rec)], { type: 'application/json' }));
    const a = el('a');
    a.href = url;
    a.download = `scan-${rec.puzzle}-${++saved}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // After a click with a mouse or a finger, let go of the button, so that Space doesn't press it again.
  const press = (button, fn) => button.addEventListener('click', safe((e) => {
    if (e.detail) button.blur();
    fn();
  }));

  safe(() => {
    hide();
    const buttons = el('div', 'buttons');
    buttons.append(save, remove);
    box.append(el('h2', '', t('Test mode')),
      el('p', 'hint', t('These are the pictures the scanner used. They may show your room. They stay on this device: nothing is sent.')),
      shots, buttons);
    document.querySelector('.stage').after(box);
    document.querySelector('#scan-box .scan-side').prepend(el('div', 'scan-debug-flag', t('Test mode')));

    press(save, download);
    press(remove, () => { rec = null; active = false; hide(); });
    // Cancelled (also by choosing another puzzle): show what there is, if anything.
    document.getElementById('scan-cancel').addEventListener('click', safe(() => {
      if (!active) return;
      active = false;
      if (rec.presses.some((p) => !p.back)) show(); else rec = null;
    }));
  })();

  // The picture now in use for a step.
  const taken = (step) => rec.presses.filter((p) => !p.back && p.accepted && !p.retaken && p.step === step).pop();

  // ---------- Hooks called by scan.js ----------

  window.ScanDebug = {
    start: safe((puzzle, size) => {
      hide();
      rec = { version: 2, puzzle, language: Site.lang, size, browser: browser(), camera: null, presses: [], result: null };
      active = true;
    }),

    camera: safe((video, stream, mirrored) => {
      if (!active) return;
      const track = stream && stream.getVideoTracks()[0];
      const settings = (track && track.getSettings && track.getSettings()) || {};
      const can = (track && track.getCapabilities && track.getCapabilities()) || {};
      rec.camera = {
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        frameRate: settings.frameRate ?? null,
        facingMode: settings.facingMode ?? null,
        mirrored,
        settings: only(settings, SETTINGS),
        capabilities: only(can, CAPABILITIES),
      };
    }),

    // One press of "Got it". refusal: { seen, want } colour names, or null if accepted.
    // work holds the picture that was just sampled.
    press: safe((step, samples, pose, quick, work, refusal, lamp) => {
      if (!active) return;
      const last = rec.presses[rec.presses.length - 1];
      const entry = {
        step,
        accepted: !refusal,
        warning: refusal,
        pose: only(pose, ['cx', 'cy', 'side', 'ang', 'score']),
        samples: copy(samples),
        quick: samples.map((rgb) => quick(rgb)),
        light: lamp ? lamp.t : null,          // the lamp divided out for what was shown
        picture: work.toDataURL('image/png'),
      };
      if (!refusal && last && !last.back && !last.accepted && last.step === step) entry.afterRefusal = true;
      rec.presses.push(entry);
    }),

    // A sticker (its place in the picture) corrected by hand on the last picture of a step.
    fix: safe((step, cell, color) => {
      const p = active && taken(step);
      if (p) (p.corrections = p.corrections || []).push({ cell, color });
    }),

    // The picture of a step is thrown away, to be taken again.
    retake: safe((step) => {
      if (!active) return;
      const p = taken(step);
      if (p) p.retaken = true;
      rec.presses.push({ step, back: true });
    }),

    sorted: safe((before, after) => {
      if (active) rec.result = { before: copy(before), after: copy(after), final: null, problems: null };
    }),

    // The end of the scan: the final colours per step, and the puzzle handed to useScan,
    // checked the same way as there.
    done: safe((colours, puzzle, result) => {
      if (!active) return;
      active = false;
      const N = rec.puzzle;
      let problems;
      if (N === 'pyra') problems = Pyra.check(Pyra.placed(puzzle) ? puzzle : Pyra.normalize(puzzle));
      else problems = N > 3 ? Big.check(puzzle, N) : Cube.check(puzzle, N);
      const { hold, status, doubt } = result;
      rec.result = Object.assign(rec.result || {}, { final: copy(colours), problems: problems.map((p) => p.code), status, hold, doubt });
      show();
    }),
  };
})();
