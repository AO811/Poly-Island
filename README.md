# Poly Island

Sail, explore and hunt for treasure on a low-poly island that's generated fresh every time, or rebuilt exactly from a shared link. Built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/), with no game engine and no art or audio files: every mesh, texture and sound is made in code.

![A low-poly island with pine forest, a lighthouse, a jetty and a sailboat](docs/hero.jpg)

| Night falls | View from the lighthouse | On a phone |
| --- | --- | --- |
| ![The lighthouse beam sweeping the sea at night](docs/night.jpg) | ![Looking across the forest from the lighthouse gallery](docs/lighthouse-view.jpg) | ![Sailing with the touch thumbstick](docs/mobile.jpg) |

## What you can do

- **Sail** a small boat that's pushed by the wind. Your speed depends on your angle to the wind: you're fastest on a beam reach and stall if you point straight into it.
- **Go ashore** at the jetty, or drop anchor off any beach, and explore on foot in first person.
- **Find treasure:** 7 chests hidden on land and 5 crates drifting at sea. Gold beams help you spot them.
- **Fish** at the rippling spots in the shallows, from the boat or the shore. Wait for a bite, then strike before it gets away.
- **Climb the lighthouse** for a view across the island. At night its beam sweeps the sea.
- **Share an island:** every island has a number, and the link in your address bar rebuilds that exact island for anyone who opens it.

The day/night cycle runs about 90 seconds. At night, lanterns light the jetty and the boat, and the moon comes up. The trees sway with the same wind that drives the boat. All sound is generated live: surf that grows louder near the shore, wind, a creaking hull, and footsteps that sound different on sand, grass, wood and metal.

## Controls

### Keyboard and mouse

| Key | Sailing | On foot |
| --- | --- | --- |
| **W / ↑** | Sail (catch the wind) | Walk forward |
| **S / ↓** | Back-paddle | Walk back |
| **A D / ← →** | Steer | Strafe |
| **Mouse** | – | Look around (click the screen first) |
| **Shift** | – | Run |
| **Space** | – | Jump |
| **E** | Dock, go ashore, fish | Board the boat, climb the lighthouse, fish |
| **M** | Toggle the large map | Toggle the large map |
| **C** | Free camera (drag to orbit, scroll to zoom) | Free camera |
| **N** | Sound on/off | Sound on/off |

When **E** can do something, a prompt shows what. You can also click the prompt.

### Touch

- **Left side of the screen:** a thumbstick appears where you touch. Use it to sail or walk; push it all the way to run.
- **Right side:** drag to look around while walking.
- **Tap the prompt** to dock, board, fish or climb. A **Jump** button appears while you're on foot.
- **Tap the map** to enlarge it.

## Run it locally

You need [Node.js](https://nodejs.org/) 20.19+ or 22.12+.

```bash
git clone https://github.com/AO811/Poly-Island.git
cd Poly-Island
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

To build a static version, for any web host:

```bash
npm run build     # outputs to dist/
npm run preview   # serves dist/ locally to check it
```

### Sharing and URL options

- `?seed=4242` rebuilds island #4242: the same terrain, jetty, lighthouse, trees, treasure and fishing spots. The **Share island** button copies the link for you.
- `?time=0.9` starts at a given time of day (0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset).

## How it works

| File | What it does |
| --- | --- |
| [`src/main.js`](src/main.js) | Sets up the scene, switches between sailing, walking and free camera, handles interactions, the HUD and the main loop |
| [`src/rng.js`](src/rng.js) | Seeded random numbers (mulberry32), so a seed always produces the same island |
| [`src/world.js`](src/world.js) | Island shape (layered Perlin noise with a radial falloff), flat-shaded terrain, and a height texture for shaders |
| [`src/water.js`](src/water.js) | Waves moved on the GPU, shallow-water colour, shoreline foam, sky reflection and sun glint |
| [`src/sky.js`](src/sky.js) | Gradient sky dome with sun and moon, stars, and the sun/moon light |
| [`src/props.js`](src/props.js) | Thousands of trees and rocks drawn in batches (instanced), swaying in the wind, plus collision for walking |
| [`src/boat.js`](src/boat.js) | Sailing physics: how speed depends on the wind angle, steering, rocking on the waves, and the wake |
| [`src/player.js`](src/player.js) | First-person walking: mouse look, gravity and jumping, and following the ground |
| [`src/jetty.js`](src/jetty.js), [`src/lighthouse.js`](src/lighthouse.js) | Pick a good spot on each island's coast and build there |
| [`src/treasure.js`](src/treasure.js), [`src/fishing.js`](src/fishing.js) | Treasure and fishing |
| [`src/audio.js`](src/audio.js) | All sound, synthesised with the Web Audio API |
| [`src/minimap.js`](src/minimap.js), [`src/touch.js`](src/touch.js) | The map, and touch controls |

A few techniques that may be useful if you're learning three.js:

- **One batch per tree type.** Each tree type is merged into one geometry and drawn as an `InstancedMesh`, so thousands of trees take a handful of draw calls.
- **Extending built-in materials.** The water and the trees take three's standard material and add shader code via `onBeforeCompile`, so lighting, shadows and fog keep working. The trees use a matching depth material, so their shadows sway too.
- **One wave formula in two places.** The same formula runs in the water's vertex shader and in JavaScript, so the boat, crates and fishing bobbers float on the waves you see.

## License

[MIT](LICENSE) © 2026 Abhik Das
