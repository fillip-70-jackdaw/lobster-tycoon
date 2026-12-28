# Lobster Tycoon Development Log

## 2026-12-28 — Feet on the street

### Bug Fixes
- Everybody walked on the ground under the paving, so boots, paws and tourists sank into the road, up to the waist on Stonington's steep streets. They now stand on the street and sidewalk itself, in all five towns

## 2026-12-28 — Easier to go ashore

### Changes
- "Explore the towns" on the title screen puts you straight on the street in Stonington, with the season still ahead of you. With a saved season it picks that up and takes you to the nearest town
- A gold "Go ashore" button appears at every town dock, next to "Tie up"
- "Go ashore" in the menu works anywhere: out in the bay the autopilot takes you in to the nearest town and you step off
- "Go ashore" on the harbor screen is gold too

## 2026-12-28 — Easier steering

### Changes
- The thumb circle is calmer: a dead spot in the middle, a clear "straight ahead," no jitter, and the circle follows a thumb that slides away. A small slip off center used to swing the boat 50 degrees in four seconds; now it's under 10
- A thumb held low makes a hard turn. The boat backs up only when you pull straight down
- The boat eases off the throttle to come round tight
- Ashore, the view comes round half as fast, so holding a side doesn't walk you in circles
- Boat names are painted up on the bow, along the curve of the hull

### Bug Fixes
- In a gale the hull's mirror image looked like something red under the waves. Reflections now break up as the sea builds
- White water no longer hangs in the air under a bow that's lifted off a wave

## 2026-12-28 — The mail boat landing

### Bug Fixes
- The Isle au Haut mail boat's dock in Stonington stood out in the water on its own. It now runs back to the ledge, with a granite landing, and you can walk out to the boat

## 2026-12-27 — Tourists

### New Features
- Bar Harbor is busy: about 130 visitors on a fine day and 190 with a cruise ship in, strolling Main Street, taking pictures, eating ice cream and lining up for lobster rolls. Fewer early, late and in a gale
- A few tourists in every other town, and a couple of lost ones on Matinicus
- Tourists stop you to ask things (55 questions, some only in one town), and you answer. Three answers in a day earn a point of reputation

### Changes
- Chowder is a he everywhere in the game

## 2026-12-26 — A younger captain, and Chowder's eyes

### Changes
- Your fisherman is young, clean-shaven and dark-haired, to fit the story about a grandfather's traps

### Bug Fixes
- Chowder's eyes were buried under his fur. They now sit out at the coat, and the fur around them is short

## 2026-12-26 — Seven days to the Fourth

### New Features
- The first night of a first season has its own card, "You made it!", with what you hauled, landed and earned

### Changes
- The standard season is 7 days, June 28 to July 4 (was 10): a storm on day 3, the races on day 5 and Rick's showdown on day 7. Rick, the star levels, race days and bonus pay are set for it. Fishermen's Day and the second storm are only in longer seasons
- In a first season captains open on day 5 and orders on day 6
- Ten-day seasons in progress, and challenge links for ten days, still play as ten

## 2026-12-26 — Pick your day, and a boat worth saving for

### New Features
- Every ordinary morning offers two cards: a bold trip offshore or a safe job close to home. The goal card and the light then lead you through it, and a bonus is paid when you finish (`choices`, `planGoal`)
- Launch day: buying a boat plays a short scene, and five traps come with the Beals 34
- In a first season the wharf pages open one at a time: jobs on day 3, your wharf on day 4, captains on day 6, orders on day 8
- A tip about the autopilot from day 2, until it has been used once

### Changes
- About half the words on the wharf pages and in messages are gone
- Saving for the boat is the first big goal. A goal that sits for two days makes way for the next, and a full hold says so
- The boat costs $3,000 in a ten-day season (was $2,600)
- Rick earns more in a ten-day season, and chases harder the further you get ahead. The star levels are a little higher

### Bug Fixes
- The first "set three traps" goal had no light, and the button gave no hint to move on
- Rick's total and yours no longer overlap on the nightly chart

## 2026-12-26 — Skill, second chances and people who remember

### New Features
- Clean hauls in a row bring up more each time, and long sorting streaks pay more. A miss ends the run
- After a slow day, or when prices are low, someone has freight to move. It's on the Today page and needs no lobsters
- Junie's skiff: three favors in Stonington, and Junie launches a boat that fishes for you
- Help someone twice in Rockland, Camden, Bar Harbor or Matinicus and you have a friend there, with a lasting perk
- Favors pay double in a gale

### Changes
- Races are rarer and bigger: two in the ten-day season besides the regatta, with Rick's money against yours
- The first Rockland contract is small and gives you three days. Suppers are served until half past six, and the kitchens are a little less fussy about freshness
- Rick earns a little more each night, and fishes harder while you're ahead of him

### Bug Fixes
- The guide light in a race to Camden pointed across the ledge, so you couldn't win by following it. It now keeps to deep water everywhere

## 2026-12-26 — Adventures ashore, and a first day that pays

### New Features
- Every town has someone who needs a hand each day (`game/favors.js`): lobsters loose in the street, a delivery against the clock, something lost that Chowder can sniff out, and in Stonington, following Slick Rick without being seen
- The quarry payroll: a treasure hunt that starts with a letter in the Stonington library and goes through four towns
- Tap the autopilot button to travel at 4x speed in fair weather
- The season screen's challenge button opens the phone's share menu

### Changes
- Your first five traps come up full, so the first day earns a few hundred dollars
- Clean hauls are worth a quarter more, and every fifth lobster in a row sorted right pays a bonus
- In the ten-day season Rick starts with less and grows slower, and the night report points to Camden suppers and Rockland contracts while you're behind
- Messages move below a banner and no longer cover it
- Opening a building picks a view with no other house in the way

### Bug Fixes
- Autopilot out of Camden drove onto the ledge by the float and gave up. It now finds its way around
- You could walk underneath the crate-race wharf and get stuck

## 2026-12-26 — Everything up close

### New Features
- The fisherman has a real face, beard and hands, and oilskins that crease. Townspeople get the same, a little simpler
- Chowder has fur, drawn hair by hair when she's near
- Lobsters have smooth, glossy shells with jointed claws, and their legs, feelers and tails move. Rockweed hangs off a trap when it comes up
- Boats push up a bow wave, leave a wake that spreads and fades, and have a lick of foam at the waterline. Everyone else's boats do too
- Waves run up the shore, break into lace and slide back, leaving the rocks dark and wet
- White pines, paper birches and dead spruces among the trees, and all of them bend with the wind
- Fog comes in as banks with clearer water between, cloud shadows cross the bay, and rain rings the water

### Changes
- Hulls are one smooth curve with rounded rails and trunks, streaked and scuffed paint, a little rust, grime at the waterline and a wet deck
- The fastest picture settings leave out the fog banks and cloud shadows and thin Chowder's fur

## 2026-12-26 — A landing page that shows the game

### New Features
- The title plays moments from the game behind it: the harbor, a trap coming up and its lobsters on the gauge, a race with Rick, a lighthouse after dark (`game/reel.js`). It runs on a season of its own, and stays on the harbor for anyone who asks their device for less motion
- A picture of the harbor and a progress bar while the game loads (`game/boot.js`, `game/still/`)
- About the game: a short description and three pictures below the title
- A new preview picture for shared links (`assets/share.jpg`)

### Changes
- The title says what you do and that it's free
- New players get one big button. Tutorial and the original game are smaller, and the daily challenge waits until you've finished a season
- Returning players see their own boat in the harbor, and their boat and cash on the Continue button

## 2026-12-26 — A true chart, a real seabed, and the real lights and buoys

### New Features
- The chart is a true one: the exact coastline in its real proportions, real soundings in feet and depth contours, hills, 571 real buoys, beacons and lights with their numbers and flash patterns, latitude and longitude, a compass rose and a scale in nautical miles. Drag it, pinch or scroll to zoom, or use the buttons (`game/chart.js`, `game/navchart.js`)
- The seabed is the real one, from NOAA's survey, so the depth readout agrees with the chart. Deep water is squeezed for the fishing and shown in true feet
- Every lighthouse is built like the real one and flashes its own pattern and color: Goose Rocks stands in the water on its iron base, Isle au Haut has its footbridge, Saddleback Ledge is bare granite
- 139 of the bay's real buoys ride on the water: red nuns, green cans, and lighted ones that flash at night. Bells, gongs and whistles sound as you pass

### Changes
- The colors showing lobster sign on the water blend smoothly instead of in blocks
- Hurricane Sound is now West Penobscot, which is where that ground really lies
- Sheltered water reaches a little farther south, and a gale fills the boat a little slower, to suit the real depths
- Lighthouse beams fade as they swing past you

### Fixes
- A trap close to a harbor can be tapped on the chart

## 2026-12-26 — The real bay, and truer towns

### New Features
- The whole bay comes from real map data: Penobscot Bay from Port Clyde to Mount Desert, with Islesboro, Vinalhaven, North Haven, Isle au Haut, Swan's Island and the rest in their true shapes (`tools/bake-bay.py`, `game/bay.js`). It is squeezed to game scale and opened up around the five towns
- Lighthouses stand where they really stand. The chart names the waters and islands and has a compass rose
- Bar Harbor faces north onto Frenchman Bay, as it does in life
- Rockland, Camden and Bar Harbor have many more of their real streets. Buildings take their size, shape and direction from the real footprints, churches stand on their own lots, and shops carry the names of the real shops nearest
- A street sign over the little map names the street you're on, Stonington included (`tools/name-streets.py`)

### Changes
- Bar Harbor is a much longer trip and pays more. Several fishing grounds moved to their real waters
- Shops have windows and doors at the back and on open sides
- Hills behind the towns are rounded and wooded

### Fixes
- The autopilot no longer cuts across a shoal to reach a trap on the far side

## 2026-12-23 — Hauling by hand

### Changes
- Hauling a trap looks like work: he pulls the line in hand over hand from the block, slower as the weight comes on, then takes the trap in both hands and sets it on the rail. While you sort, one hand steadies the trap and the other picks, tosses and keeps. Elbows bend, and hands stay on what they hold (`reach` in `looks.js`, `work` in `world.js`)
- The line runs through the block to his hands and the deck, and it's thinner. The trap swings in lower
- He stands clear of the skiff's seat, and the skiff's crates sit to starboard so they aren't under his feet

### Fixes
- Sailboats keep farther off, so a boom no longer swings across the view while you haul

## 2026-12-22 — A faster start, surprises in the traps, and a safety net

### New Features
- First-time visitors get one "Start fishing" button and open beside a trap that's ready to haul. Short cards explain the haul and the helm, then get out of the way
- Six surprises can come up with a trap, about one haul in seven: a message in a bottle, a trap somebody lost, a giant to let go, a snagged line, a thieving seal, an octopus
- Rare colors: blue, red, yellow, calico and albino, about one lobster in a hundred (the real odds are shown). A catch book keeps them from season to season; it's in the menu, on the results page and on the title screen
- If the browser drops the 3D picture, the season is saved and the picture comes back lighter, or one tap reloads right where you were. A page that died on screen starts lighter next time
- Anonymous counts in Google Analytics: `season_start`, `first_haul`, `first_steer`, `first_minute`, `first_set`, `first_sale`, `day_N_done`, `season_end`, `tutorial_done`, `rare_lobster`, `picture_lost`, `picture_back`, `page_died`

### Changes
- The first star of a 10-day season is at $4,000, down from $5,000
- The aquarium asks about any rare color, and pays $400 in a 10-day season

## 2026-12-22 — Town jobs, sails, seals and the Fourth of July

### New Features
- Lobsters lose value every hour in the hold, faster on hot days. The hold's freshness shows by the gauge and on the market screen, and sets what you're paid. A new Live well slows it down, and the tank keeps what you put in it
- Each town has a job. Rockland's packing plant signs bulk contracts at one flat price for any grade or age, with a bonus and a fine. A Camden kitchen wants a few lively Selects by 5 pm most nights. Bar Harbor pays nearly half again, for far more lobster, on cruise ship days. Matinicus is an offshore base: the best bottom in the bay, and your catch keeps overnight, but a gale costs you money and the next morning
- "Around the bay" on the Today page lists what every town wants
- Sloops and schooners sail out of every harbor and 26 more lie at anchor. A cruise ship anchors off Bar Harbor on ship days (`game/life.js`)
- Seals haul out on 25 ledges, slide off when you come close, and pop up to look at you
- Chowder the dog follows you from the first step in every town, walking where you walked, and rides in the boat
- The season now ends on the Fourth of July (June 25 or June 5 to July 4) with fireworks off the town pier, lobster included

### Changes
- The 2025 game is a button on the title screen, and stays playable at `/classic/`
- New link preview picture
- Prices: Stonington .9, Rockland 1.05, Bar Harbor 1.22 on ordinary days. First three star marks for a short season are now $5,000, $10,000 and $16,500
- The last day is clear, and is called the Fourth of July. The showdown with Rick is still on
- Petting Chowder: the fisherman kneels and strokes her back while the camera swings round to show it

### Fixes
- Chowder's walk: jointed legs, paws that stay planted instead of sliding, a walk, trot and gallop to match her speed, and an even pace behind you
- Stonington's power lines fade out with distance instead of drawing black scribbles over the town
- On phones the harbor screen shows the harbor again: the camera aims at the part above the panel (beside it in landscape), and the panel is shorter. Cast off is the main button in the morning, turning in after noon
- After the season, "keep fishing" no longer turns the leaves orange behind the results

## 2026-12-22 — The four towns take their real shape

### Changes
- Rockland, Camden, Bar Harbor and Matinicus now follow real map data: shoreline, hills, streets, ordinary buildings and where each landmark stands (`game/shores.js`, made by `tools/bake-towns.py` from OpenStreetMap and USGS heights)
- Matinicus is a ragged island with its harbor on the east side, not a rectangle. Matinicus Rock moved a little farther out
- Camden wraps around its harbor, Rockland's breakwater runs from Jameson Point, and Bar Harbor's Shore Path follows the shore
- The mountains slope up behind the towns instead of standing over them like a wall
- Known liberties: distances shrink toward the edge of each town, Jameson Point and Curtis Island are pulled in close, and Bar Harbor is turned to face south so its pier meets the bay

## 2026-12-22 — Go ashore in every harbor

### New Features
- Rockland, Camden, Bar Harbor and Matinicus are real towns now, modelled on their landmarks and open to walk around (`game/harbors.js`)
- Rockland: the Strand Theatre, the Farnsworth with its EAT sign, the CMCA, brick Main Street, and the granite breakwater, which you can walk to the lighthouse
- Camden: the Opera House, the library and its amphitheatre, Megunticook Falls, the Congregational church, windjammers, Curtis Island Light and the Mount Battie tower
- Bar Harbor: the Criterion, St. Saviour's, the Jesup library, the Village Green, Agamont Park, the Bar Harbor Inn, the Shore Path and Balance Rock
- Matinicus: the church, the one-room school, the tiny library, the post office, fish houses, and the twin towers on Matinicus Rock
- A coast passport: 19 landmarks to stamp. Finishing a town pays $150 and 3 reputation; finishing all four unlocks Lighthouse white boat paint
- One good deal a day in each town: Rockland's cooker, Camden's schooner cook and Bar Harbor's lobster roll cart pay half again for one grade; Matinicus sells five used traps at $25
- Sixteen new locals, places to eat in every town, and exact storm times in the breakwater keeper's logbook

### Improvements
- Street lamps and shop windows light the ground in every harbor, not only Stonington
- Brick looks finer up close and no longer shimmers from across the street
- `tests/towns.js` walks each new town and opens every door

---

## 2026-12-22 — Rough water and a 10-day summer

### New Features
- Offshore runs: every two days the lobsters crawl on one offshore ground. Traps there fill in a few hours, with bigger lobsters, until Rick arrives on the second day (`runOn` in `game/sim.js`)
- Weather that moves in: gales and fog arrive partway through the day. The forecast gives a window; radar gives the time. The clock bar shows it
- Taking on water: a gale offshore fills the boat. Slow down, reach the islands or dump half the catch. A swamped boat loses its catch, half the traps on deck and $250. Bigger boats and bilge pumps help, and the islands are always safe
- A 10-day summer is the main season, with upgrades at half price and its own star levels. 30 days is still there. Each has its own best score, and the daily challenge is now 10 days
- Big days: two storms, the lobster boat races, Fishermen's Day (Stonington pays 60% more) and a last-day bet with Rick on the biggest landing
- A "Today" page at the wharf: forecast, where they're running, and what's coming

### Improvements
- Overnight gales now take traps mostly from open water, not from the shallows
- Seasons saved earlier, and challenge links sent earlier, still run 30 days
- `tests/storm.js` checks the risk and reward; `tests/balance.js` plays both lengths and has a player who chases the runs

---

## 2026-12-22 — Lobster Tycoon 2: wider streets and a tutorial

### New Features
- The game is now called Lobster Tycoon 2, with a shorter line on the title screen
- Tutorial on the title screen and in the menu: 13 short steps from steering to shopping, on a practice day that is never saved (`LESSONS` in `game/main.js`, `tests/tutorial.js`)

### Improvements
- Stonington's streets are about 55% wider. About 30 buildings and parked trucks stood on the pavement, the Opera House among them; `tools/widen-streets.js` bends the streets around the landmarks and sets houses back. Four alleys and six houses are gone
- Neighbors walk on the side of the street, and no trucks park downtown

---

## 2026-12-22 — Circles in the sky, houses in the water

### Bug Fixes
- Black circles in the sky on iPhone: the rim of each lighthouse beam raised a negative number to a power, which some graphics chips turn into "not a number". The finishing passes now also ignore such pixels
- About two dozen Stonington houses stood in the bay at the edges of town, where the mapped land runs out. They are gone, and houses in the other harbors need dry, fairly level ground
- Gulls no longer fill the screen when they fly past the camera
- White dots near the boat are smaller and fade out up close
- The skiff's name is on its sides, where the outboard doesn't hide it

---

## 2026-12-22 — Grass, people, light and reflections

### Session Summary
The buildings had outrun everything around them. The land, trees, people, boats, water and light were rebuilt to match. No rules changed.

### New Features
- Ground: painted per pixel. Turf, pink and grey ledge with lichen, the black tide band and rockweed (`game/looks.js`, `land`)
- Grass blades around you ashore, with lupines, daisies, beach roses, bayberry and ferns
- Spruces with real boughs and birches with leaves near you, simple ones in the distance. Branches thin out when they would hide the captain
- People and the dog: rounded bodies, faces, folds in cloth, elbows, knees and a proper walk
- Light: soft corner shadows, glow around lamps, sun haze at dawn and dusk
- Water reflects the boats, wharf and town
- Yards: pickups, trap piles, laundry, gardens, dories full of flowers, woodpiles, lawn chairs, gulls on roofs and pilings
- Boats: names on the stern, weathered paint, radar, antennas, rope and buoys; moored boats match

### Performance
- `World.look` steps quality down through seven levels when frames run slow and remembers it for two weeks. Town is drawn in blocks, forest in smaller tiles

### Bug Fixes
- Bright sky no longer shows through the water where the bottom drops away steeply
- A road no longer runs out over the water at the ferry landing

---

## 2026-12-22 — The Opera House as it looks today

### Session Summary
Rebuilt the Opera House from 2025 photographs.

### Bug Fixes
- The Opera House had shop windows, evenly spaced upstairs windows and a cupola from the 1912 photo. It now has the nearly blank green wall, the bold "OPERA HOUSE." sign, white clapboards below, granite ledge, flagpole, side entrance with green railings, and the auditorium on its concrete wall (`makeStonington` in `game/world.js`)
- You go in by the side door, as you do in town

---

## 2026-12-22 — Realistic buildings, the Harbor Cafe and lights at night

### Session Summary
Rebuilt every building with real siding, roofs, windows and trim, guided by the period photos on the town's 2022 historic map.

### Features Built
- **Buildings:** clapboard, cedar shingle, granite, brick and roof shingles; sash windows with curtains and rooms behind them; paneled doors, stone steps, porches, dormers, corner boards and shutters (`cottage`, `mansard`, `shopfront` in `game/world.js`). The other harbors get them too
- **Harbor Cafe:** replaces the diner, in Central Hall beside the Town Hall, where the real one is listed. Two-story bay windows and double doors come from the old photo
- **Trading Post:** rebuilt as a false-front store with a porch, after the ones that stood on Main Street
- **Opera House, Town Hall, library, Noyes house, Oceanview House, churches, fire station** rebuilt in more detail
- **Night:** windows come on one by one at dusk, with porch lights, shop lights and street lamps that light the streets and the water (`makeLampLight`)
- Smoother, connected streets with utility poles and wires. A better Big Larry

### Removed
- The railcar diner and the candlepin lanes

---

## 2026-12-22 — Going ashore

### Session Summary
Tie up at Stonington and walk the town: a shop, a diner, two mini-games, neighbors and a dog.

### Features Built
- **On foot:** the captain walks the real streets, piers and wharf, with solid walls, a follow camera that rises over roofs, and a town map that points the way (`game/town.js`, `game/world.js`)
- **Trading Post:** fresh bait, foul-weather gear, hats, oilskins, boat paint and buoy colors
- **The Galley diner:** coffee, chowder and pie, each with an effect for the day
- **Candlepin Lanes and the lobster-crate race:** one-button mini-games with a small daily prize
- **Opera House:** a nightly tall-tale contest. **Library:** grandfather's logbooks, tomorrow's weather, best bottom and best price
- **Big Larry**, a giant fiberglass lobster, ten neighbors to talk to, a dog who follows you, and ten hidden buoys that unlock gold buoy colors
- The Trading Post, diner, lanes, Big Larry and the crate race are made up; the Opera House and library stand where the real ones do

### Balance
- Daily prizes total $160 at most. Older saves pick up the new fields on load (`ashore` in `game/sim.js`)

### Tests
- `node tests/ashore.js`: visits every door by touch, wanders for ten minutes, and measures how hard the mini-games are

---

## 2026-12-22 — The real Stonington

### Session Summary
Rebuilt the home harbor from real map data, with its landmarks, streets and islands.

### Features Built
- **Real harbor:** shoreline, hills, streets, piers and building footprints, squeezed to the game's scale (`game/harbor.js`, made by `tools/bake-harbor.py` from OpenStreetMap and USGS heights)
- **Landmarks:** Opera House, Town Hall, Central Hall, Public Library, Inn on the Harbor, Dr. Noyes's house, Oceanview House, churches, Fish Pier, ferry landing and mail boat, the Stonecutter (`makeStonington` in `game/world.js`)
- **Islands:** 18 real islands with their real outlines, named on the boat's panel and the chart. Crotch Island has its quarry, Mark Island its square lighthouse
- **Moored fleet:** 14 lobster boats to steer around
- Trees draw with about 40% fewer triangles
- OpenStreetMap credit in the menu

### Balance
- Rick's race speed lowered slightly to suit the twistier water (`game/sim.js`)
- Saved seasons move any gear left on new land to the nearest water (`settle`)

---

## 2026-12-22 — One perfect minute: new light, water, hauling and races

### Session Summary
Reworked the core minute of play: leave at sunrise, haul a trap, and race the catch to a buyer.

### Features Built
- **Rush runs:** once a day a buyer radios in at nearly double the market, and Slick Rick races you there. Freshness drops with time and with every ledge you hit. Rick gets faster each time you win (`game/sim.js`, `game/main.js`)
- **Hauling:** close-up camera, straining rope, the trap bursting out and swinging over the rail, lobsters thrashing inside, and lobsters thrown back or into the crate (`game/world.js`)
- **Maine traps:** yellow wire mesh with knitted heads, bait bag, escape vent, runners and bridle (`trapModel` in `game/world.js`)
- **Captain:** jointed figure who steers, hauls hand over hand and cheers
- **Light:** softer sunrise and sunset, haze that glows toward the sun, mist on the water
- **Water:** clear shallows with kelp, boulders and rippling light, foam webs, surf on the ledges, boat shadow
- **Boats:** davit, bait barrels, fenders, buoys and coiled rope

### Tests
- `node tests/race.js`: how often three skill levels beat Rick
- `tests/playthrough.js` now races too

---

## 2026-12-22 — Lobster Tycoon, rebuilt as a new 3D game

### Session Summary
A completely new game that takes only its theme, places and characters from the original. You steer a boat around a 3D Penobscot Bay, haul and set your own traps, and build a business over a 30-day summer. The original moved to `classic/`.

### Features Built
- **3D world:** moving sea with depth color and foam, day and night, fog, rain and gales, five harbor towns, lighthouses, gulls, porpoises, traffic (`game/world.js`)
- **Fishing:** set traps by depth, bottom and season; timed winch haul; measure each lobster on the gauge and keep, release or notch it (`game/main.js`, `game/sim.js`)
- **Business:** prices that fall as you sell, chefs' orders, three boats, gear, six wharf upgrades that appear on the pier, captains you assign to fishing grounds, loans (`game/sim.js`)
- **Rival:** Slick Rick sets traps, takes over grounds, retaliates, and can be bought out (`game/sim.js`)
- **Chart:** harbors, prices, grounds, autopilot (`game/main.js`)
- **Seasons:** star ranking, a daily shared challenge, challenge links (`?seed=…&beat=…`), autosave, play on after day 30
- **Sound:** all synthesized, no audio files (`game/audio.js`)
- **Controls:** keyboard and mouse, or touch with a joystick

### Bug Fixes
- The original crashed on day 4 to 6 in 20 of 20 simulated seasons, because captain traits were looked up as seller types. Fixed in `classic/js/main.js`; 20 of 20 now finish.

### Tests
- `node tests/balance.js`: simulated seasons at three skill levels
- `node tests/playthrough.js <seed> <days>`: plays a season through the real interface
- `node tests/touch.js`: phone controls with real touches

### Stats
About 1,250 lines of game code in 6 files, plus bundled Three.js 0.188.0 and two fonts.

---

## 2026-02-10 — Coastal Map Visual Overhaul (Farmville/Pokemon-Inspired)

### Session Summary
Overhauled the coastal map visuals to feel warm, inviting, and game-like — inspired by Farmville and Pokemon map aesthetics. CSS-only changes plus minor SVG gradient tweaks.

### Features Built

#### Ocean — From Dead to Alive
- Base color lifted from `#0d1f30` to `#122d4a`
- Shallow water gradients shifted from cold gray-blue to warmer turquoise tones with higher opacity
- Wave lines brightened (`rgba(80, 140, 190, 0.12)`) with opacity increased to 0.8
- New sparkle glint animation: 7 tiny radial-gradient dots with `sparkle-glint` keyframes (4s cycle)
- Files: `css/style.css`

#### Coastline Glow
- Brighter stroke `rgba(180, 220, 255, 0.7)` at width 1.3 (was 0.5 opacity, 0.8 width)
- Two `drop-shadow` CSS filters for blue-white bloom along coast edge
- Files: `css/style.css`

#### Land — Lush Green
- SVG gradient stops brightened: `#4a8a5a` / `#3a7048` / `#2d5a3a`
- Texture pattern circle opacities increased (0.03→0.05 etc.)
- Files: `index.html`

#### Port Markers — More Game-Like
- Unlocked ports: 44px → 48px
- Locked ports: opacity 0.4→0.55, brighter border, labels visible at 0.35 opacity, `locked-port-pulse` animation (3s breathe)
- Current port: warmer gradient (`#ffe082`→`#ffca28`→`#ffa000`), larger glow radii (24/48px)
- Files: `css/style.css`

#### Route Lines
- Active routes: warmer `rgba(255, 200, 110, 0.45)`, width 2→2.5
- Locked routes: more visible `rgba(120, 150, 180, 0.25)`
- Files: `css/style.css`

#### Reputation Filters — Less Punishing
- Dock Nobody: `saturate(0.85) brightness(0.95)` (was 0.7/0.9), port glow 0.3→0.4
- Local Regular: `saturate(0.9) brightness(0.98)` (was 0.85/0.95)
- Files: `css/style.css`

#### Vignette & Border — Softened
- Background `#0f2035`, border `#2a4a60`, reduced inset shadows and overlays
- Files: `css/style.css`

#### Accessibility
- Sparkle and locked-port-pulse added to `prefers-reduced-motion: reduce`
- Sparkle slowed to 6s on mobile
- Files: `css/style.css`

### Bug Fixes
None — visual-only changes.

### Commits
1. `f343f75` — Add vibrant coastal map visual overhaul inspired by Farmville/Pokemon

### Stats
- ~130 lines changed across 2 files (`css/style.css`, `index.html`)
- No JS changes

---

## 2026-02-08 — Phase 1: Viral Sharing & Growth Foundation

### Session Summary
Set up a multi-agent team (developer, product manager, marketer, orchestrator) and executed Phase 1 of a viral growth strategy.

### Agent Team Setup
- Created `.claude/agents/developer.md` (Sonnet — full tool access)
- Created `.claude/agents/product-manager.md` (Haiku — read-only + web)
- Created `.claude/agents/marketer.md` (Haiku — read + write + web search)
- Created `.claude/agents/orchestrator.md` (Sonnet — read-only, coordination)
- Created `CLAUDE.md` with project context for all agents

### Strategy & Planning
- **PM + Marketer brainstorm:** Identified top 10 high-ROI features for virality
- Both agents converged on same top 5: share card, challenge links, dramatic moments, rival personalities, leaderboard
- Defined 3-phase rollout: Phase 1 (sharing), Phase 2 (viral loops), Phase 3 (long-term engine)

### Features Built

#### End-of-Run Share Card
- Certificate-style scorecard shown at season end (replaces old duplicate stats screen)
- Shows: final cash, stars, rank, nickname, best day, lbs traded, rival stats, tagline
- Share button (Web Share API on mobile, clipboard fallback on desktop)
- Copy Score button with pre-formatted tweet text
- Files: `index.html`, `css/style.css`, `js/main.js`

#### Dramatic Moment Banners
- 5 banner types: JACKPOT DAY (gold), MEGA HAUL (blue), RIVAL HEIST (red), BIG SALE (green), SPOILAGE ALERT (amber)
- Reusable `showDramaticBanner()` function with queue system
- Initially centered (blocked gameplay) — repositioned to top-of-screen notification style
- Duration reduced from 3.8s to 2.5s, pointer-events: none
- Files: `index.html`, `css/style.css`, `js/main.js`

#### Unified Notification System
- Consolidated 3 separate notification systems (toasts, helper tips, achievement popups) into single `#toast-container`
- All notifications now stack in one column on the right side
- Tips render as gold-bordered toasts with 💡 icon
- Achievements render as tier-colored toasts (bronze/silver/gold/platinum)
- No more overlapping or pile-ups
- Files: `css/style.css`, `js/main.js`

### Bug Fixes

#### Boat Arrival Frequency
- **Problem:** Boats only spawned at day start via RNG. With 1 slot + foggy weather (0.4 modifier), zero boats 64% of the time.
- **Fix:** If zero boats spawned and weather isn't stormy, guarantee one boat. Storms still = 0 boats.
- File: `js/main.js`

#### Season-End Screen Duplication
- **Problem:** Season-end stats and share card showed the same data twice.
- **Fix:** Cleared old stats display, made share card the hero content of the game-over modal.
- Files: `index.html`, `css/style.css`, `js/main.js`

### Marketing Materials Created

#### Reddit Launch Posts
- `marketing/reddit-incremental-games.md` — 415 words, "world's first lobster dealer simulation" angle
- `marketing/reddit-webgames.md` — 160 words, concise with link at top
- Validated against subreddit norms, rewritten from original 1,350-word version

#### Influencer & Press Research
- `marketing/influencer-outreach.md` — 11 YouTubers/streamers (5K-500K subs) + 10 press outlets
- Key targets: Nookrium, Retromation, Splattercat, Northernlion, InterndotGif

#### Outreach Templates
- `marketing/outreach-templates.md` — 3 email templates (small creator, medium creator, press)
- All under 150 words with personalization placeholders

#### Community Strategy
- `marketing/community-strategy.md` — Discord servers, itch.io listing, Twitter/X plan, 2-week timeline

### Commits
1. `1dfd0df` — Add viral sharing features, dramatic banners, and unified notifications
2. `60df88d` — Add influencer research, outreach templates, and community strategy

### Stats
- ~1,270 lines of game code added/modified across 3 files
- ~660 lines of marketing content across 5 files
- 4 agent config files + CLAUDE.md created

---

## Backlog (Future Phases)

### Phase 2 — Viral Loops & Retention
- [ ] "Beat My Score" challenge links (seed-based deterministic replay)
- [ ] Expanded rival personalities (emotional arcs, head-to-head tracker)
- [ ] Daily challenges / bounties system

### Phase 3 — Long-Term Engine
- [ ] Leaderboard (global rankings, monthly resets)
- [ ] Prestige cosmetics (New Game+ rewards)
- [ ] SEO / blog content for organic search
