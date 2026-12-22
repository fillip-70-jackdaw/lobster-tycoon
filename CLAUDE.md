# Lobster Tycoon

A 3D lobster fishing and business game for the browser, set on a compressed Penobscot Bay. Vanilla JavaScript, no build step.

## What the game is
You start a 30-day summer in Stonington with $1,500, a skiff and ten traps. Steer the boat, set and haul traps, gauge every lobster, sell in five harbors, build up the wharf, hire captains, and finish worth more than Slick Rick. The 2025 original is kept in `classic/`.

## Files
- `index.html`: all screens and HUD markup
- `game/sim.js`: the rules. No DOM and no drawing, runs in Node, exposes `Sim`. The state is plain JSON and all randomness comes from the season's seed, so a seed always gives the same weather, prices and orders. Never use `Math.random()` here.
- `game/world.js`: Three.js rendering, exposes `World`. It reads the state and never changes it.
- `game/main.js`: input, driving, screens, saving, main loop
- `game/audio.js`: synthesized sound
- `game/vendor/three.min.js`: Three.js 0.188.0 bundled as one plain script, so the game also works from `file://`
- World units: x runs east from -800 to 800, z runs south from -600 to 600

## Testing
- `node tests/balance.js` after changing any price, cost or catch rate
- `node tests/playthrough.js 1 31` and `node tests/touch.js` after changing the interface (both need Playwright)
- `node tests/race.js` after changing boat speeds or Rick. A sharp line should win about 95% of races, a sloppy one about a third

## Hosting
lobstertycoon.com, served from `master`. Google Analytics is G-T964PW0X9P.

## Running locally
Open `index.html` in a browser.

## Development log
All work is tracked in `CHANGELOG.md` at the project root. When completing a session or significant milestone, add an entry with:
- **Date and phase/feature name** as the heading
- **Session summary** — one-liner of what was accomplished
- **Features built** — what was added, with file references
- **Bug fixes** — what was broken and how it was fixed
- **Commits** — hash and message for each commit
- **Stats** — lines changed, files touched
