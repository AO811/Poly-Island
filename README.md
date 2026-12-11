# Poly Isles

**[▶ Play it in your browser](https://poly-isles.vercel.app/)**. It works on desktop and on phones, with nothing to install.

Sail, explore and hunt for treasure on a low-poly island that's generated fresh every day, or rebuilt exactly from a shared link. Built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/), with no game engine and no art or audio files: every mesh, texture and sound is made in code.

![A low-poly island with pine forest, a lighthouse, a jetty and a sailboat](docs/hero.jpg)

| A storm rolls in                                       | Night falls                                                      | View from the lighthouse                                                           | On a phone                                            |
| ------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| ![Rain and grey skies over the island](docs/storm.jpg) | ![The lighthouse beam sweeping the sea at night](docs/night.jpg) | ![Looking across the forest from the lighthouse gallery](docs/lighthouse-view.jpg) | ![Sailing with the touch thumbstick](docs/mobile.jpg) |

## What you can do

- **Sail** a small boat that's pushed by the wind. Your speed depends on your angle to the wind: you're fastest on a beam reach and stall if you point straight into it.
- **Read the currents.** Dashed lanes on the map mark shifting ocean currents that can help or hinder your route between the islands.
- **Go ashore** at the jetty, or drop anchor off any beach, and explore on foot in first person.
- **Race the treasure hunt.** There are 16 to 19 treasures to find, depending on the island, and nothing marks them on the map. Open the map (**M**) to read a clue for each one, like _"Far Isle: buried among the trees, about 15 m south-south-west of the cairn"_:
  - chests buried on every island: walk to the spot, look for a glint in the ground, and press **E** to dig
  - crates drifting at sea: sail into them
  - one chest buried on a sandbar that's only above water at low tide

  Stuck? A hint marks a search area on the map, but adds 30 seconds to your time. The clock starts when you first move. When you've found everything, a result card sums up your run and **Share result** copies it with a link that challenges a friend to beat your time.

- **Play today's island.** Everyone gets the same island each day (by UTC date). You can also roll a random one, or open any island by number.
- **Every island is different.** Each is a forest, highland, volcanic or meadow isle with its own shape: bays and headlands, a ridge of peaks above sea cliffs, or a cone with a crater. Trees gather in groves with open meadows and flowers between them. Each world has landmarks to find, spread across its islands and chosen to suit them: a shipwreck on the beach, a ruined tower on high ground (climb it and light the beacon on top), a fisher's hut or a ring of standing stones.
- **Follow the captain's trail.** A message in a bottle drifts somewhere off the island. Sail up to it and it starts a second hunt, one clue at a time: half of an old map buried near a landmark on one island, the other half on the Far Isle, and finally the captain's chest on another island. The clue to follow is on the map (**M**).
- **Meet the wildlife.** Crabs scuttle along the beaches, deer and rabbits graze in the meadows, goats keep to the high rocks and birds take off as you come near. Dolphins sometimes swim alongside the boat, fireflies come out at night, and everything takes shelter in the rain. Each animal you see goes in the wildlife log in your **journal** (**J**): seven to find, with a hint for each one you haven't seen yet. Raise the **spyglass** (**Z**) to bring far things close: it names the animal or landmark in the middle of the lens, and **F** takes a photo for your journal.
- **Chart the archipelago.** Around the main island lie the Far Isle and three more named islands, one of each type the main island isn't. One is ringed by a reef you can only cross through its channels, and rocky sea stacks stand out at sea as hazards. Islands start as uncharted patches on the map (**M**): sail close to one, or pick it out through the spyglass, and it's drawn in for good. Each has a harbour light that glows at night, so you can find your way between them in the dark.
- **Fish** at the rippling spots in the shallows, from the boat or the shore. Wait for a bite, then strike before it gets away. Six species, from sardines to the legendary golden grouper, are recorded in your **journal** (**J**).
- **Climb the lighthouse** for a view across the island. At night its beam sweeps the sea.

## Game modes

Choose a mode from the start screen or pause menu:

- **Explore:** find the lighthouse, the landmarks, the Far Isle and its cairn, and each island of the archipelago at your own pace. There is no timer.
- **Treasure Hunt:** the timed hunt, with a personal best saved for each island.
- **Storm Run:** race for every treasure in a storm.
- **Fishing Trip:** catch five fish to complete the trip.
- **Daily Challenge:** a shared daily island with a rotating storm, low-tide or four-minute treasure challenge.

Treasure progress is saved separately for each mode; timed modes also keep separate personal bests. Treasure Hunt, Storm Run and Daily Challenge can be shared by link.

**The world keeps changing:**

- **Weather** shifts every couple of minutes between clear, breezy, rain and storms. Storms bring stronger, gusty wind, bigger waves, fog, lightning and thunder. You can see the wind: gusts roll across the trees, and the waves build from whichever way it blows, with whitecaps when it blows hard. The wind turns round between day and night, dropping away at dusk and dawn as it swings.
- **Tides** rise and fall over four minutes. They cover and uncover sandbars, and can strand a boat left too close to shore. There's always a way out into deeper water, and if the tide cuts you off you can swim back to the boat.
- **Day and night:** at night, lanterns light the jetty and the boat, and the moon comes up.

**Your progress is kept in the browser:** treasure found and times separately for every island, plus the fish journal and wildlife log.

## Controls

### Keyboard and mouse

| Key           | Sailing                                     | On foot                                         |
| ------------- | ------------------------------------------- | ----------------------------------------------- |
| **W / ↑**     | Sail (catch the wind)                       | Walk forward                                    |
| **S / ↓**     | Back-paddle                                 | Walk back                                       |
| **A D / ← →** | Steer                                       | Strafe                                          |
| **Mouse**     | –                                           | Look around (click the screen first)            |
| **Shift**     | –                                           | Run                                             |
| **Space**     | –                                           | Jump                                            |
| **E**         | Dock, go ashore, fish                       | Dig, board the boat, climb the lighthouse, fish |
| **M**         | The large map and treasure clues            | The large map and treasure clues                |
| **J**         | Journal (fish and wildlife)                 | Journal (fish and wildlife)                     |
| **Z**         | Spyglass (scroll to zoom, drag to aim)      | Spyglass (scroll to zoom)                       |
| **F**         | Photograph an animal                        | Photograph an animal                            |
| **C**         | Free camera (drag to orbit, scroll to zoom) | Free camera                                     |
| **N**         | Sound on/off                                | Sound on/off                                    |
| **Esc**       | Menu and settings                           | Menu and settings                               |

When **E** can do something, a prompt shows what. You can also click the prompt.

### Touch

- **Left side of the screen:** a thumbstick appears where you touch. Use it to sail or walk; push it all the way to run.
- **Right side:** drag to look around while walking.
- **Tap the prompt** to dock, board, fish or climb. A **Jump** button appears while you're on foot.
- **Tap the map** to enlarge it.

### Settings

Open the menu with **Esc** or the **Menu** button. The settings are:

- **Graphics quality.** Auto picks Low, Medium or High for your device, and drops a level if the frame rate stays low.
- **Volume**
- **Look speed**
- **Day length**
- **Head bob**
- **Frame-rate counter**

Settings are remembered between visits.

## Run it locally

You need [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

```bash
git clone https://github.com/AO811/Poly-Island.git
cd Poly-Island
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

| Command           | What it does                                                                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`   | Build a static site into `dist/`, for any web host                                                                                                                                        |
| `npm run preview` | Serve `dist/` locally to check it                                                                                                                                                         |
| `npm test`        | Run the unit tests ([Vitest](https://vitest.dev/))                                                                                                                                        |
| `npm run e2e`     | Play through the built site in a real browser ([Playwright](https://playwright.dev/)); run `npm run build` first. Add `PW_CHANNEL=msedge` (or `chrome`) to use a browser you already have |
| `npm run lint`    | Check the code with ESLint                                                                                                                                                                |
| `npm run format`  | Format everything with Prettier                                                                                                                                                           |

Every push and pull request runs lint, the format check, the unit tests, the build and the browser test on GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)).

### URL options

| Option           | What it does                                                                                                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?seed=4242`     | Rebuilds island #4242: the same terrain, trees, jetty, lighthouse, treasure and fishing spots. Without it you get today's island                                                                |
| `&v=4`           | Which style of island to build: 1 is the original, 2 adds island types, 3 adds landmarks and the captain's trail, 4 adds the archipelago. New links include it; a link without it opens style 1 |
| `?mode=explore`  | Starts in `explore`, `treasure-hunt`, `storm-run`, `fishing-trip` or `daily-challenge` mode. Defaults to `treasure-hunt`                                                                        |
| `&beat=252`      | A time to beat, in seconds. Share links add this after you've finished a hunt                                                                                                                   |
| `?time=0.9`      | Start at a time of day (0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset)                                                                                                                |
| `?weather=storm` | Start in `clear`, `breezy`, `rain` or `storm` weather                                                                                                                                           |
| `?tide=low`      | Start at `low` or `high` tide (or a number from -1 to 1)                                                                                                                                        |
| `?fps`           | Show the frame-rate counter                                                                                                                                                                     |
| `?play`          | Skip the start screen                                                                                                                                                                           |

## How it works

| File                                                                     | What it does                                                                                                                            |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| [`src/main.js`](src/main.js)                                             | Sets up the renderer and scene, switches between sailing, walking and free camera, and runs the main loop                               |
| [`src/generate.js`](src/generate.js)                                     | Builds a whole world from a seed, in a fixed order so it always comes out the same                                                      |
| [`src/rng.js`](src/rng.js)                                               | Seeded random numbers (mulberry32)                                                                                                      |
| [`src/world.js`](src/world.js)                                           | Island and sandbar shapes (layered Perlin noise with a radial falloff), flat-shaded terrain, and height textures                        |
| [`src/islands.js`](src/islands.js)                                       | Island types (forest, highland, volcanic, meadow): their shapes, colours, plants and groves, and the island styles                      |
| [`src/animals.js`](src/animals.js)                                       | Wildlife: placement by habitat, wandering, grazing, fleeing and flying, dolphins and fireflies; each moving part is one instanced batch |
| [`src/landmarks.js`](src/landmarks.js), [`src/trail.js`](src/trail.js)   | Landmarks (where each kind can stand, and their models) and the captain's trail (where each step goes, its clues and progress)          |
| [`src/spyglass.js`](src/spyglass.js), [`src/photos.js`](src/photos.js)   | The spyglass (zoom, aiming from the deck, what's in the lens, sight lines) and the wildlife photo album                                 |
| [`src/rules.js`](src/rules.js)                                           | Where you can stand, wade, swim and sail, taking the tide into account                                                                  |
| [`src/environment.js`](src/environment.js)                               | Weather, wind, tides, rain, lightning, clouds and birds                                                                                 |
| [`src/water.js`](src/water.js)                                           | Waves moved on the GPU, shallow-water colour, shoreline foam, sky reflection and sun glint                                              |
| [`src/sky.js`](src/sky.js)                                               | Gradient sky dome with sun and moon, stars, overcast skies, and the sun/moon light                                                      |
| [`src/props.js`](src/props.js)                                           | Thousands of trees, bushes, flowers and rocks drawn in batches (instanced), swaying in the wind, plus collision                         |
| [`src/boat.js`](src/boat.js)                                             | Sailing physics: the wind curve, steering, hull collision at several points, rocking on the waves, and the wake                         |
| [`src/player.js`](src/player.js)                                         | First-person walking: mouse look, gravity and jumping, and following the ground                                                         |
| [`src/interactions.js`](src/interactions.js)                             | What **E** does right now: dock, go ashore, dig, board, climb, fish                                                                     |
| [`src/jetty.js`](src/jetty.js), [`src/lighthouse.js`](src/lighthouse.js) | Pick a good spot on the coast and build there                                                                                           |
| [`src/treasure.js`](src/treasure.js), [`src/hunt.js`](src/hunt.js)       | Where treasure goes, buried chests and digging, hints, and the timed hunt                                                               |
| [`src/clues.js`](src/clues.js)                                           | Clues written from the landmarks near each treasure, in compass points and metres                                                       |
| [`src/tips.js`](src/tips.js)                                             | Coaching for new players, such as what to do when you're sailing straight into the wind                                                 |
| [`src/fishing.js`](src/fishing.js)                                       | Fishing spots, bites and catches                                                                                                        |
| [`src/save.js`](src/save.js), [`src/settings.js`](src/settings.js)       | Progress, the fish journal, the wildlife log and settings in `localStorage`; the daily seed; quality presets                            |
| [`src/hud.js`](src/hud.js), [`src/menus.js`](src/menus.js)               | The heads-up display and clue list, start screen, pause menu, journal and result card                                                   |
| [`src/audio.js`](src/audio.js)                                           | All sound, synthesised with the Web Audio API                                                                                           |
| [`src/minimap.js`](src/minimap.js), [`src/touch.js`](src/touch.js)       | The map, and touch controls                                                                                                             |

The tests in [`test/`](test/) check that the game holds together:

- the same seed builds the same world
- every jetty ends in water deep enough for the boat
- the sail curve behaves like a real one
- treasure lands where it can be reached, and every clue leads back to its treasure
- the tide covers and uncovers sandbars for walking and sailing
- hunt times, hints and progress are saved correctly, and old saves still load

[`e2e/smoke.spec.js`](e2e/smoke.spec.js) plays the first minute in a browser: start, set sail, read the clues, take a hint and open the menu, and fails on any console error.

A few techniques that may be useful if you're learning three.js:

- **One batch per tree type.** Each tree type is merged into one geometry and drawn as an `InstancedMesh`, so thousands of trees take a handful of draw calls.
- **Extending built-in materials.** The water and the trees take three's standard material and add shader code via `onBeforeCompile`, so lighting, shadows and fog keep working. The trees use a matching depth material, so their shadows sway too.
- **One wave formula in two places.** The same formula runs in the water's vertex shader and in JavaScript, so the boat, crates and fishing bobbers float on the waves you see. The tide and the weather only change its two inputs: the sea level and the wave height.
- **Quality that doesn't change the world.** Lower settings draw fewer trees, but every tree is still placed. The random numbers are used in the same order at every setting, so the treasure and fishing spots never move.

## License

[MIT](LICENSE) © 2026 Abhik Das
