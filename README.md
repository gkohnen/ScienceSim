# Science Playground

Interactive science simulations for kids. Plain HTML, CSS and JavaScript: no build step, no dependencies.

## Simulations

- **Projectile motion** (`sims/projectile/`): launch a ball with adjustable speed, angle and gravity (Earth, Moon, planets, or a custom value).
- **Pendulum** (`sims/pendulum/`): two pendulums side by side, with stopwatch, swing counter and energy bars.
- **Float or sink?** (`sims/float/`): guess first, then drop blocks into three liquids on any planet; shape 1 kg of steel into a boat and load it until it sinks; and put the planets in an impossibly big bath, with densities computed from `bodies.js`. The physics (`physics.js`) has no drawing, so it can be tested alone.
- **Lift an elephant** (`sims/lift/`): can a child lift an elephant? Guess first, then try a seesaw, pulleys and a ramp on a baby (100 kg) or big (5,000 kg) elephant, with two energy bars that always match. A door seen from above shows the moment of a force: push against a baby elephant or the wind, near the hinge or at the handle. It also goes to other planets and tests Archimedes' claim that he could move the Earth. The physics (`machines.js`) has no drawing, so it can be tested alone; friction is left out.
- **Gear workshop** (`sims/gears/`): why does a bike have gears? Three parts: turn two wheels with teeth, then rows of up to five; ride a bike with six gears over 100 m of hill or flat road, with two energy bars that always match; and build a clock with four wheels. There are two surprises: three wheels that all touch and are stuck, and a chain of up to 18 pairs, each 10 times slower, as a thought experiment. The ratios, bike and clock (`trains.js`) and the tooth shape and meshing (`teeth.js`) have no drawing, so they can be tested alone; `art.js` draws; friction is left out.
- **The particle box** (`sims/particles/`): melt a crystal of round particles under a piston, pull the piston out to make a gas, then squeeze it. The temperature is measured, never set, and stalls during melting; there is a second, open box too. The model (`particles.js`) has no drawing, so it can be tested alone. These are simple round particles, not real water.
- **See the sound** (`sims/sound/`): what is sound, and why is the Moon silent? Four parts: play a note and watch a loudspeaker push the air to and fro, with the pressure graph below; guess how long an echo takes, then clap; find how far away a storm is from the seconds between lightning and thunder; and take the air away until the sound is gone. The picture is 500 times slower than the sound. The physics (`wave.js`) has no drawing, so it can be tested alone; the sound (`audio.js`) is made with Web Audio only, with no audio files and no microphone.
- **Circuit workshop** (`sims/circuits/`): is the electricity used up by the first bulb? A puzzle game with eight puzzles: light a bulb, test mystery objects, compare bulbs in a row and side by side, take one out, make a short circuit (with a fuse), work out a mystery box, and last, a free workshop. You guess first, then close the switch. The solver (`solver.js`, Kirchhoff's laws for any layout), the board (`board.js`) and the puzzles (`puzzles.js`) have no drawing, so they can be tested alone; `art.js` draws.
- **Cannons, rockets and orbits** (`sims/cannon/`): Newton's cannon and a rocket launch, from falling to orbiting to escaping, with an escape-speed challenge.
- **Seasons & day length** (`sims/seasons/`): Earth's orbit and tilt, a day/night globe with continents, and a day-length chart for any latitude.
- **The Moon** (`sims/moon/`): phases on any date, and why we always see the same side.
- **Eclipses** (`sims/eclipses/`): why there is no eclipse every month: the Moon's tilted orbit from the side (easy or true scale), a close-up of each shadow, a "No tilt" switch and every eclipse of the year.
- **The solar system** (`sims/solar-system/`): the planets and Pluto in 3D at their real positions and speeds, with zoom and tilt, and your age on each.
- **Rabbits and foxes** (`sims/rabbits-foxes/`): individual animals and grass simulated in a meadow, with a live population graph; guess first, then use the Remove the foxes, Add foxes and Dry summer buttons. The model (`ecosystem.js`) has no drawing, so it can be tested alone.
- **Hide and survive** (`sims/hide-survive/`): be a hungry bird and tap beetles on bark, moss or sand, or let an automatic bird play many generations; the survivors have young almost like them, so the group's colour shifts although no beetle changes. A strip of samples and a chart of shades follow each generation. The model (`beetles.js`) has no drawing, so it can be tested alone.
- **The Rubik's cube** (`sims/rubiks-cube/`): a 3D cube to turn, the count of its 43 quintillion positions, its hidden rules ("conservation laws"), a repeat-until-it-comes-back experiment, and a step-by-step helper that solves any cube with the beginner's method. You can scan a real cube with the camera (`scan.js`, all in the browser: the video is never recorded or sent) or paint in its colours by hand. You don't have to hold the cube exactly as asked: `holds.js` works out how it was held, and `turnshow.js` draws how to turn it between two pictures. A puzzle picker switches between the 2×2, 3×3, 4×4, 5×5 and the Pyraminx, each with its own solver, scanner, counting and method. The 2×2 also has a second, shortest way (at most 11 moves, `two.js`, from a full table of all 3,674,160 positions). The helper's arrows get their geometry from `arrows.js`, which does no drawing. The 2×2 (corners only) and the 4×4 have no fixed centre, so they are held by their white-blue-red corner. The big cubes (`big.js`) are solved by reduction: centres and edges by 3-cycle recipes, then the 3×3 method. The Pyraminx (`pyra.js`) is scanned as four triangles and solved in at most 11 big turns from a full table.

Shared code lives in `assets/js/`:

- `site.js`: language switch (English, French, Dutch), translation helper `Site.t`, number and date formatting (DD/MM/YYYY), saved settings, "Next experiment" links, the Space-key shortcut.
- `bodies.js`: one table of facts about the Sun, planets, Moon and Pluto (gravity, radius, year, day, moons), used by every page.
- `sky.js`: where the Sun and Moon are, and when and how their shadows cause eclipses.
- `sphere.js`: draws lit, textured globes. `land.js`: continent outlines.

## Before each commit

Run `python3 tools/stamp.py`. It adds a short content hash to every script and stylesheet link (`rubik.js?v=1a2b3c4d`), so a browser never mixes a new page with an old cached script.

## Languages

English is the default. The EN / FR / NL buttons in the header switch language; the choice is remembered in the browser. A link can force a language with `?lang=fr` or `?lang=nl`.
English text lives in each page's HTML and script; French and Dutch live in `i18n.js` next to each page (and `/i18n.js` for the home page, common words in `assets/js/site.js`).

Data: continent outlines from Natural Earth (public domain); Moon map from NASA's Scientific Visualization Studio (public domain); planet orbits from NASA JPL's approximate Keplerian elements.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Adding a simulation

1. Create a folder `sims/<name>/` with an `index.html` that links `../../assets/style.css`.
2. Add a card for it in the root `index.html`.

All links are relative, so the site works both at `https://gkohnen.github.io/` and in a project repository such as `https://gkohnen.github.io/ScienceSim/`.
