// Shared helpers for every page: language (English, French, Dutch), number and
// date formatting, saved settings, the language switch, "next experiment" links
// and the Space-key shortcut.
//
// Load it at the END of <body>, before the page's own i18n.js and script:
//   <script src="../../assets/js/site.js"></script>
//   <script src="i18n.js"></script>        (calls Site.addStrings({ fr: {...}, nl: {...} }))
//   <script src="page.js"></script>
//
// Translating:
//   HTML  <h2 data-i18n="moon.when">When?</h2>              innerHTML replaced (may contain tags)
//         <canvas data-i18n-attr="aria-label:moon.topAria">  attributes, "attr:key|attr2:key2"
//         English stays in the HTML; dictionaries hold French and Dutch only.
//   JS    Site.t('Full Moon')                               the English text is the key
//         Site.t('{n} trips around Earth', { n: 3 })        {name} placeholders
//   Missing translations fall back to English, so a page never breaks.
const Site = (() => {
  'use strict';

  const LANGS = ['en', 'fr', 'nl'];
  const LOCALES = { en: 'en-GB', fr: 'fr-FR', nl: 'nl-NL' };
  const KEY = 'sciencesim.';

  // ---------- Saved settings (stay in this browser only) ----------

  const prefs = {
    get(name, fallback = null) {
      try {
        const v = localStorage.getItem(KEY + name);
        return v === null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(name, value) {
      try { localStorage.setItem(KEY + name, JSON.stringify(value)); } catch { /* private mode */ }
    },
  };

  // Settings shared between pages during one visit only (this browser tab), such as
  // the date being explored: picked on the Seasons page, carried to the Moon page.
  const session = {
    get(name, fallback = null) {
      try {
        const v = sessionStorage.getItem(KEY + name);
        return v === null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(name, value) {
      try { sessionStorage.setItem(KEY + name, JSON.stringify(value)); } catch { /* private mode */ }
    },
  };

  // ---------- Language ----------

  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(fromUrl)) prefs.set('lang', fromUrl);
  let lang = prefs.get('lang', 'en');
  if (!LANGS.includes(lang)) lang = 'en';
  document.documentElement.lang = lang;
  const locale = LOCALES[lang];

  const dict = { fr: {}, nl: {} };

  function t(key, vars) {
    let s = (dict[lang] && dict[lang][key]) ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  }

  function applyI18n(root = document) {
    if (lang === 'en') return;
    for (const el of root.querySelectorAll('[data-i18n]')) {
      const s = dict[lang][el.dataset.i18n];
      if (s !== undefined) el.innerHTML = s;
    }
    for (const el of root.querySelectorAll('[data-i18n-attr]')) {
      for (const pair of el.dataset.i18nAttr.split('|')) {
        const [attr, key] = pair.split(':').map((x) => x.trim());
        const s = dict[lang][key];
        if (s !== undefined) el.setAttribute(attr, s);
      }
    }
  }

  // Add translations and translate the page right away (scripts sit at the end of
  // <body>, so the HTML is already there).
  function addStrings(strings) {
    for (const l of ['fr', 'nl']) Object.assign(dict[l], strings[l] || {});
    applyI18n();
  }

  // ---------- Numbers and dates ----------

  const numFormats = new Map();
  // Fixed number of decimals, with the right decimal comma/point and thousands separator.
  function num(x, digits = 0) {
    if (!Number.isFinite(x)) return '–';
    let f = numFormats.get(digits);
    if (!f) {
      f = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
      numFormats.set(digits, f);
    }
    // Avoid "-0".
    const s = f.format(x);
    return /^-0([.,]0*)?$/.test(s) ? s.slice(1) : s;
  }
  // "85 %" in French, "85%" otherwise.
  const pct = (x, digits = 0) => num(x, digits) + (lang === 'fr' ? '\u00a0%' : '%');
  const pad2 = (n) => String(n).padStart(2, '0');
  // DD/MM/YYYY, or DD/MM with year = false. Uses the date's UTC fields when utc = true.
  function date(d, { year = true, utc = false } = {}) {
    const D = utc ? d.getUTCDate() : d.getDate();
    const M = (utc ? d.getUTCMonth() : d.getMonth()) + 1;
    const Y = utc ? d.getUTCFullYear() : d.getFullYear();
    return pad2(D) + '/' + pad2(M) + (year ? '/' + Y : '');
  }
  // 24-hour clock, HH:MM.
  const time = (d, utc = false) =>
    pad2(utc ? d.getUTCHours() : d.getHours()) + ':' + pad2(utc ? d.getUTCMinutes() : d.getMinutes());
  // Month names in the current language (index 0 = January).
  const monthNames = (style = 'short') =>
    Array.from({ length: 12 }, (_, m) =>
      new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2000, m, 15))));

  // ---------- The site's pages ----------

  const script = document.currentScript;
  const root = script ? new URL('../../', script.src).href : './';

  const SIMS = [
    { id: 'projectile',   path: 'sims/projectile/',   title: 'Projectile motion',           blurb: 'Launch a ball on Earth, the Moon or other planets. Why does it fly in a curve?', next: ['cannon', 'pendulum', 'float', 'particles'] },
    { id: 'pendulum',     path: 'sims/pendulum/',     title: 'Pendulum',                    blurb: 'What makes a swing faster or slower: the string, the weight, or the angle?', next: ['projectile', 'cannon', 'rabbits-foxes', 'lift', 'sound', 'gears'] },
    { id: 'float',        path: 'sims/float/',        title: 'Float or sink?',              blurb: 'Why does a huge steel ship float when a small steel ball sinks?', next: ['projectile', 'solar-system', 'rabbits-foxes', 'particles', 'lift'] },
    { id: 'lift',         path: 'sims/lift/',         title: 'Lift an elephant',            blurb: 'Can a child lift an elephant?', next: ['float', 'pendulum', 'gears'] },
    { id: 'gears',        path: 'sims/gears/',        title: 'Gear workshop',               blurb: 'Why does a bike have gears?', next: ['lift', 'pendulum'] },
    { id: 'particles',    path: 'sims/particles/',    title: 'The particle box',            blurb: 'What really happens when ice melts?', next: ['projectile', 'solar-system', 'hide-survive', 'sound', 'circuits'] },
    { id: 'sound',        path: 'sims/sound/',        title: 'See the sound',               blurb: 'What is sound, and why is the Moon silent?', next: ['pendulum', 'particles', 'circuits'] },
    { id: 'circuits',     path: 'sims/circuits/',     title: 'Circuit workshop',            blurb: 'Is the electricity used up by the first bulb?', next: ['particles', 'sound'] },
    { id: 'cannon',       path: 'sims/cannon/',       title: 'Cannons, rockets and orbits', blurb: "Why doesn't the Moon fall? How fast must you go to escape a planet?", next: ['solar-system', 'projectile'] },
    { id: 'seasons',      path: 'sims/seasons/',      title: 'Seasons & day length',        blurb: 'Why are winter days short and summer days long?', next: ['moon', 'solar-system'] },
    { id: 'moon',         path: 'sims/moon/',         title: 'The Moon',                    blurb: 'Why does the Moon change shape, and always show us the same side?', next: ['seasons', 'eclipses', 'cannon', 'sound'] },
    { id: 'eclipses',     path: 'sims/eclipses/',     title: 'Eclipses',                    blurb: "Why isn't there an eclipse every month?", next: ['moon', 'solar-system'] },
    { id: 'solar-system', path: 'sims/solar-system/', title: 'The solar system',            blurb: 'How long is a year on Jupiter? How old would you be on Pluto?', next: ['cannon', 'seasons', 'float', 'eclipses'] },
    { id: 'rabbits-foxes', path: 'sims/rabbits-foxes/', title: 'Rabbits and foxes',       blurb: 'If you love rabbits, should you remove the foxes?', next: ['pendulum', 'float', 'hide-survive'] },
    { id: 'hide-survive', path: 'sims/hide-survive/', title: 'Hide and survive',        blurb: 'How can a whole group of beetles change colour if no beetle ever does?', next: ['rabbits-foxes', 'particles'] },
    { id: 'rubiks-cube',  path: 'sims/rubiks-cube/',  title: "The Rubik's cube",            blurb: 'How many ways can you mix it up? Find its hidden rules and learn to solve it.', next: ['pendulum', 'projectile'] },
  ];

  // ---------- Common translations ----------

  addStrings({
    fr: {
      'Science Playground': 'Le terrain de jeu des sciences',
      'Language': 'Langue',
      '← All simulations': '← Toutes les simulations',
      'Next experiment': 'Prochaine expérience',
      "What's going on?": 'Que se passe-t-il ?',
      'Try this!': 'Essaie ceci !',
      'For older scientists': 'Pour les scientifiques plus âgés',
      'Play': 'Lecture', 'Pause': 'Pause', 'Resume': 'Reprendre', 'Reset': 'Réinitialiser',
      'Zoom in': 'Zoomer', 'Zoom out': 'Dézoomer', 'Fit': 'Tout voir', 'Show everything': 'Tout montrer',
      'All units are metric.': 'Toutes les unités sont métriques.',
      // Bodies
      'Sun': 'Soleil', 'Mercury': 'Mercure', 'Venus': 'Vénus', 'Earth': 'Terre', 'Moon': 'Lune',
      'Mars': 'Mars', 'Jupiter': 'Jupiter', 'Saturn': 'Saturne', 'Uranus': 'Uranus',
      'Neptune': 'Neptune', 'Pluto': 'Pluton', 'Custom': 'Personnalisé',
      // Pages
      'Projectile motion': 'Le lancer de balle',
      'Pendulum': 'Le pendule',
      'Float or sink?': 'Flotte ou coule\u00a0?',
      'Why does a huge steel ship float when a small steel ball sinks?':
        'Pourquoi un énorme bateau en acier flotte-t-il, alors qu’une petite bille en acier coule\u00a0?',
      'Lift an elephant': 'Soulever un éléphant',
      'Can a child lift an elephant?': 'Un enfant peut-il soulever un éléphant\u00a0?',
      'Gear workshop': 'L’atelier des engrenages',
      'Why does a bike have gears?': 'Pourquoi un vélo a-t-il des vitesses\u00a0?',
      'The particle box': 'La boîte à particules',
      'What really happens when ice melts?': 'Que se passe-t-il vraiment quand la glace fond\u00a0?',
      'See the sound': 'Regarde le son',
      'What is sound, and why is the Moon silent?':
        'Qu’est-ce que le son, et pourquoi la Lune est-elle silencieuse\u00a0?',
      'Circuit workshop': 'L’atelier des circuits',
      'Is the electricity used up by the first bulb?':
        'La première ampoule consomme-t-elle l’électricité\u00a0?',
      'Cannons, rockets and orbits': 'Canons, fusées et orbites',
      'Seasons & day length': 'Les saisons et la durée du jour',
      'The Moon': 'La Lune',
      'Eclipses': 'Les éclipses',
      "Why isn't there an eclipse every month?": 'Pourquoi n’y a-t-il pas une éclipse chaque mois\u00a0?',
      'The solar system': 'Le système solaire',
      'Rabbits and foxes': 'Lapins et renards',
      'If you love rabbits, should you remove the foxes?':
        'Si tu aimes les lapins, faut-il enlever les renards\u00a0?',
      'Hide and survive': 'Bien caché, bien vivant',
      'How can a whole group of beetles change colour if no beetle ever does?':
        'Comment tout un groupe de scarabées peut-il changer de couleur si aucun scarabée n’en change jamais\u00a0?',
      "The Rubik's cube": 'Le Rubik’s Cube',
      'How many ways can you mix it up? Find its hidden rules and learn to solve it.':
        'De combien de façons peut-on le mélanger ? Découvre ses règles cachées et apprends à le résoudre.',
      'Launch a ball on Earth, the Moon or other planets. Why does it fly in a curve?':
        'Lance une balle sur la Terre, la Lune ou d’autres planètes. Pourquoi vole-t-elle en courbe ?',
      'What makes a swing faster or slower: the string, the weight, or the angle?':
        'Qu’est-ce qui fait balancer plus vite ou plus lentement : la ficelle, le poids ou l’angle ?',
      "Why doesn't the Moon fall? How fast must you go to escape a planet?":
        'Pourquoi la Lune ne tombe-t-elle pas ? À quelle vitesse faut-il aller pour quitter une planète ?',
      'Why are winter days short and summer days long?':
        'Pourquoi les jours sont-ils courts en hiver et longs en été ?',
      'Why does the Moon change shape, and always show us the same side?':
        'Pourquoi la Lune change-t-elle de forme, et nous montre-t-elle toujours la même face ?',
      'How long is a year on Jupiter? How old would you be on Pluto?':
        'Combien dure une année sur Jupiter ? Quel âge aurais-tu sur Pluton ?',
    },
    nl: {
      'Science Playground': 'Wetenschapsspeeltuin',
      'Language': 'Taal',
      '← All simulations': '← Alle simulaties',
      'Next experiment': 'Volgend experiment',
      "What's going on?": 'Wat gebeurt er?',
      'Try this!': 'Probeer dit!',
      'For older scientists': 'Voor oudere wetenschappers',
      'Play': 'Afspelen', 'Pause': 'Pauze', 'Resume': 'Verder', 'Reset': 'Opnieuw',
      'Zoom in': 'Inzoomen', 'Zoom out': 'Uitzoomen', 'Fit': 'Alles', 'Show everything': 'Alles tonen',
      'All units are metric.': 'Alle eenheden zijn metrisch.',
      'Sun': 'Zon', 'Mercury': 'Mercurius', 'Venus': 'Venus', 'Earth': 'Aarde', 'Moon': 'Maan',
      'Mars': 'Mars', 'Jupiter': 'Jupiter', 'Saturn': 'Saturnus', 'Uranus': 'Uranus',
      'Neptune': 'Neptunus', 'Pluto': 'Pluto', 'Custom': 'Zelf kiezen',
      'Projectile motion': 'Een bal werpen',
      'Pendulum': 'De slinger',
      'Float or sink?': 'Drijven of zinken?',
      'Why does a huge steel ship float when a small steel ball sinks?':
        'Waarom blijft een reusachtig stalen schip drijven, terwijl een kleine stalen kogel zinkt?',
      'Lift an elephant': 'Een olifant optillen',
      'Can a child lift an elephant?': 'Kan een kind een olifant optillen?',
      'Gear workshop': 'De tandwielwerkplaats',
      'Why does a bike have gears?': 'Waarom heeft een fiets versnellingen?',
      'The particle box': 'De deeltjesdoos',
      'What really happens when ice melts?': 'Wat gebeurt er echt als ijs smelt?',
      'See the sound': 'Zie het geluid',
      'What is sound, and why is the Moon silent?': 'Wat is geluid, en waarom is het stil op de maan?',
      'Circuit workshop': 'De stroomwerkplaats',
      'Is the electricity used up by the first bulb?': 'Raakt de elektriciteit op in het eerste lampje?',
      'Cannons, rockets and orbits': 'Kanonnen, raketten en banen',
      'Seasons & day length': 'Seizoenen en daglengte',
      'The Moon': 'De maan',
      'Eclipses': 'Verduisteringen',
      "Why isn't there an eclipse every month?": 'Waarom is er niet elke maand een verduistering?',
      'The solar system': 'Het zonnestelsel',
      'Rabbits and foxes': 'Konijnen en vossen',
      'If you love rabbits, should you remove the foxes?':
        'Als je van konijnen houdt, moet je dan de vossen weghalen?',
      'Hide and survive': 'Verstopt en overleefd',
      'How can a whole group of beetles change colour if no beetle ever does?':
        'Hoe kan een hele groep kevers van kleur veranderen als geen enkele kever dat ooit doet?',
      "The Rubik's cube": 'De Rubiks kubus',
      'How many ways can you mix it up? Find its hidden rules and learn to solve it.':
        'Op hoeveel manieren kun je hem door elkaar draaien? Ontdek zijn verborgen regels en leer hem oplossen.',
      'Launch a ball on Earth, the Moon or other planets. Why does it fly in a curve?':
        'Werp een bal op de aarde, de maan of andere planeten. Waarom vliegt hij in een boog?',
      'What makes a swing faster or slower: the string, the weight, or the angle?':
        'Waardoor slingert iets sneller of trager: het touw, het gewicht of de hoek?',
      "Why doesn't the Moon fall? How fast must you go to escape a planet?":
        'Waarom valt de maan niet? Hoe snel moet je gaan om aan een planeet te ontsnappen?',
      'Why are winter days short and summer days long?':
        'Waarom zijn de dagen kort in de winter en lang in de zomer?',
      'Why does the Moon change shape, and always show us the same side?':
        'Waarom verandert de maan van vorm, en zien we altijd dezelfde kant?',
      'How long is a year on Jupiter? How old would you be on Pluto?':
        'Hoe lang duurt een jaar op Jupiter? Hoe oud zou jij zijn op Pluto?',
    },
  });

  // ---------- Header: language switch ----------

  const header = document.querySelector('.site-header .wrap');
  if (header) {
    const brandText = header.querySelector('.brand');
    if (brandText && lang !== 'en') {
      const last = [...brandText.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent.trim());
      // \u00ad: a hidden hyphen, shown only if the long Dutch word has to break on a small phone.
      const name = t('Science Playground').replace('Wetenschapsspeel', 'Wetenschaps\u00adspeel');
      if (last) last.textContent = ' ' + name + ' ';
    }
    const box = document.createElement('div');
    box.className = 'lang-switch';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', t('Language'));
    for (const l of LANGS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = l.toUpperCase();
      b.lang = l;
      b.title = { en: 'English', fr: 'Français', nl: 'Nederlands' }[l];
      b.setAttribute('aria-pressed', String(l === lang));
      b.addEventListener('click', () => {
        if (l === lang) return;
        prefs.set('lang', l);
        const url = new URL(location.href);
        url.searchParams.delete('lang');
        location.href = url.href;
      });
      box.appendChild(b);
    }
    header.appendChild(box);
  }

  // ---------- "Next experiment" links and footer ----------

  const current = document.body.dataset.sim;
  const sim = SIMS.find((s) => s.id === current);
  const footer = document.querySelector('.site-footer');
  if (sim && footer) {
    const sec = document.createElement('section');
    sec.className = 'wrap next-sims';
    sec.innerHTML = `<h2>${t('Next experiment')}</h2><div class="next-grid"></div>`;
    const grid = sec.querySelector('.next-grid');
    for (const id of sim.next) {
      const s = SIMS.find((x) => x.id === id);
      const a = document.createElement('a');
      a.className = 'next-card';
      a.href = root + s.path;
      a.innerHTML = `<strong>${t(s.title)} →</strong><span>${t(s.blurb)}</span>`;
      grid.appendChild(a);
    }
    footer.parentNode.insertBefore(sec, footer);
  }
  if (footer) {
    for (const a of footer.querySelectorAll('a[data-home]')) a.textContent = t('← All simulations');
  }
  // Translate the "/ Page title" breadcrumb.
  const crumb = document.querySelector('.breadcrumb');
  if (crumb && sim && lang !== 'en') crumb.textContent = '/ ' + t(sim.title);

  // ---------- Space key ----------

  // Calls fn when Space is pressed, unless the user is typing or on a button/select.
  function onSpace(fn) {
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      const el = e.target;
      const tag = el.tagName;
      if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA' || el.isContentEditable ||
          (tag === 'INPUT' && el.type !== 'range' && el.type !== 'checkbox' && el.type !== 'radio')) return;
      e.preventDefault();
      fn(e);
    });
  }

  return { lang, locale, t, addStrings, applyI18n, num, pct, date, time, monthNames, prefs, session, onSpace, SIMS, root };
})();
