# Fernweh

**Take a window seat. Bring home a postcard.**

Fernweh is a first-person cable car game for desktop browsers. Cross the East River at blue hour or climb above Tromsø under the northern lights. Change windows, step off at the far station and take your time finding a photograph. The cabin waits for you.

**[Play Fernweh](https://aniprasad.github.io/fernweh/)** in a desktop browser with WebGL 2 and hardware acceleration enabled. No installation or account needed.

**You don't need a dedicated graphics card.** Your browser can use your computer's built-in graphics instead. [How smoothly it runs](#graphics-and-performance) depends on your device.

**Mobile support is limited.** You can tap the controls and drag to look around, but walking freely requires a keyboard (**WASD**). Performance on phones and tablets hasn't been tested.

[![Fernweh's departure screen: a red cabin passes above Wengen, with four selectable postcards along the window](docs/departures.webp)](https://aniprasad.github.io/fernweh/)

## Take a ride

1. Pick a postcard and a departure. **Preview** puts you in midair for one minute, or 30 seconds on Rio's upper line. **Full journey** starts at the station and includes the ride back.
2. Press **E** to follow the path, board and depart. Drag to look around, or use **WASD** to walk on your own.
3. Press **C** to raise the camera and **Space** to take a photo. Open the thumbnail to save a PNG or stamped postcard.

Press **?** for controls or **Return to menu**. Your album travels between rides in the same tab. **Save your favourites before reloading or closing it.** Nothing is uploaded.

## Four journeys, seven departures

| Journey | Route | Departure | Cabin time each way |
| --- | --- | --- | --- |
| First Lift · Swiss Alps | Wengen → Männlichen | 08:15 Morning | 5 min |
| East River · New York | Manhattan → Roosevelt Island | 17:40 Daylight or 20:42 Blue hour | 3 min |
| Sugarloaf · Rio de Janeiro | Praia Vermelha → Morro da Urca → Pão de Açúcar | 16:34 Daylight or 17:20 Sunset | 2 × 2 min, plus the transfer walk |
| Polar Night · Tromsø | Tromsdalen → Storsteinen | 14:05 Polar dusk or 18:40 Aurora | 4 min |

These are in-game times, not live schedules. The address bar follows your selection, so you can bookmark a departure. See the [passenger guide](docs/journeys.md) for the summit telescope, river walk, transfers, camera and shortcuts.

## Graphics and performance

Your connection affects how quickly the [scenery downloads](docs/scenery.md#loading-and-performance). Hardware acceleration lets your browser use a graphics processor (GPU) to draw the ride. In our tests, using the CPU alone was too slow to play.

Fernweh aims for a steady **30 frames per second (FPS)**, not a guaranteed minimum. If the frame rate stays low, all four journeys can automatically lower the resolution without removing scenery. Pause with **P** or open the camera with **C** to restore normal detail.

On an **NVIDIA Quadro P620 at 1280 × 720**, the four default departures averaged **44–51 FPS in Preview** and **38–47 FPS during the guided walk to the cabin**. These are short samples from one PC, not full-trip benchmarks: 12 seconds per route and mode after a 3-second warm-up in headless Chromium 143. Integrated graphics haven't been measured.

**If the ride stutters**, check that hardware acceleration is on in your browser settings and try a smaller browser window.

## Run locally

With **Node.js 22.12+** and npm, run these commands from the project folder:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The opening screen uses stills from the game. Three.js and the selected scenery load only when you start a journey or preview. All the scenery is included; no API keys, backend or live map service needed.

`npm test` runs the journey tests. `npm run build` type-checks the project and creates a static site in `dist`. Use `npm run preview` to serve it locally. Opening `index.html` directly from disk won't work.

The [Pages workflow](.github/workflows/pages.yml) tests and builds pushes to `main` in the public Fernweh repository, then publishes only `dist`. It skips documentation-only changes and doesn't run on pull requests.

## License and credits

Fernweh's original game code, tests and scenery tools are available under the [MIT License](LICENSE). That grant does not relicense third-party software, fonts, models, geographic data, scenery or images derived from them.

These are independent interpretations of real places. The [scenery guide](docs/scenery.md) explains what comes from surveys, what was imagined, and how to rebuild the assets.

Keep the source notices with the scenery, screenshots and recordings: [©swisstopo and NYC Open Data](public/credits.txt) · [Rio: Copernicus, ESA, IPP and Google Open Buildings](public/rio/credits.txt) · [Tromsø: ©Kartverket](public/tromso/credits.txt) · [Stations and visitors](public/tromso/stops/credits.txt).
