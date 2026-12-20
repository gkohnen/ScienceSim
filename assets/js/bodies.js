// Shared facts about the Sun, planets, the Moon and Pluto, used by every page.
// One place to keep the numbers, so all pages agree.
//
//   g          surface gravity, m/s² (cloud tops for the giant planets)
//   R          mean radius, km
//   GM         gravitational parameter, km³/s²
//   year       time for one trip around the Sun, Earth days (Moon: around Earth)
//   dayHours   sunrise to sunrise ("solar day"), hours
//   spinHours  one turn on its own axis compared with the stars, hours (negative = spins backwards)
//   moons      known moons (counts as of 2026; astronomers keep finding new ones)
//   color      a colour that looks like the body, for dots and swatches
//
// Sources: NASA planetary fact sheets (nssdc.gsfc.nasa.gov/planetary/factsheet) and
// NASA Science (science.nasa.gov) for the moon counts.
// Names are English; pages translate them with Site.t(body.name).
const BODIES = {
  sun:     { id: 'sun',     name: 'Sun',     g: 274,   R: 695700, GM: 132712440018, year: null,     dayHours: null,   spinHours: 609.12,  moons: null, color: '#ffd75e' },
  mercury: { id: 'mercury', name: 'Mercury', g: 3.70,  R: 2439.7, GM: 22032,        year: 87.969,   dayHours: 4222.6, spinHours: 1407.6,  moons: 0,    color: '#b5aca3' },
  venus:   { id: 'venus',   name: 'Venus',   g: 8.87,  R: 6051.8, GM: 324859,       year: 224.701,  dayHours: 2802.0, spinHours: -5832.5, moons: 0,    color: '#e8c27a' },
  earth:   { id: 'earth',   name: 'Earth',   g: 9.81,  R: 6371,   GM: 398600.4,     year: 365.256,  dayHours: 24,     spinHours: 23.934,  moons: 1,    color: '#4aa3ff' },
  moon:    { id: 'moon',    name: 'Moon',    g: 1.62,  R: 1737.4, GM: 4902.8,       year: 27.322,   dayHours: 708.7,  spinHours: 655.7,   moons: 0,    color: '#c8c8c8' },
  mars:    { id: 'mars',    name: 'Mars',    g: 3.71,  R: 3389.5, GM: 42828,        year: 686.980,  dayHours: 24.66,  spinHours: 24.623,  moons: 2,    color: '#d9603b' },
  jupiter: { id: 'jupiter', name: 'Jupiter', g: 24.79, R: 69911,  GM: 126686534,    year: 4332.589, dayHours: 9.93,   spinHours: 9.925,   moons: 115,  color: '#d8a86f' },
  saturn:  { id: 'saturn',  name: 'Saturn',  g: 10.44, R: 58232,  GM: 37931187,     year: 10759.22, dayHours: 10.7,   spinHours: 10.7,    moons: 293,  color: '#e6d08f' },
  uranus:  { id: 'uranus',  name: 'Uranus',  g: 8.69,  R: 25362,  GM: 5793939,      year: 30688.5,  dayHours: 17.24,  spinHours: -17.24,  moons: 29,   color: '#7fd6dc' },
  neptune: { id: 'neptune', name: 'Neptune', g: 11.15, R: 24622,  GM: 6836529,      year: 60182,    dayHours: 16.11,  spinHours: 16.11,   moons: 16,   color: '#4a6fe0' },
  pluto:   { id: 'pluto',   name: 'Pluto',   g: 0.62,  R: 1188.3, GM: 869.6,        year: 90560,    dayHours: 153.3,  spinHours: -153.3,  moons: 5,    color: '#c9a98a', dwarf: true },
};
