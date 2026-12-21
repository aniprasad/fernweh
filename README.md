# Fernweh

A first-person travel experience for desktop browsers. **01 — First Lift** follows the Wengen–Männlichen cableway in Switzerland's Bernese Oberland on a summer morning.

**Start journey** puts you outside Wengen station. Walk through the gates into the open cabin, then choose **Ride to Männlichen**. The doors close and the climb takes five minutes. You can change windows, look down at the village, or pause for a photo. At the upper station, walk to the panorama deck and stay as long as you like. Board again to return to Wengen. Both stations wait for you, and you can repeat the trip without reloading.

**Quick Ride** is the original one-minute stretch in midair. The other cabin passes at the halfway point in both modes.

Look for the yellow-billed Alpine chough on Wengen's railing, walkers on the hillside paths, and birds circling over the valley. Wind moves the spruce crowns, meadow grasses and clouds. Pausing the ride also pauses the scenery; the system's reduced-motion setting stills these ambient movements.

## Run locally

Use Node.js 22.12+ with npm and a desktop browser with hardware-accelerated WebGL 2.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. `npm test` exercises the journey and walking rules. `npm run build` type-checks the game and creates a static site in `dist`. Use `npm run preview` to serve that build locally. Assets use relative URLs, so a project subpath works. Opening the HTML directly from disk does not work.

Three.js draws the moving world locally. The full site is about 25 MB, including scenery, textures, and fonts. The stations, nearby meadow and close-up imagery load only when you start the full journey. Web Audio synthesizes the cabin, rollers, doors, station chime, outdoor ambience, footsteps, passing car and camera shutter. No backend, account, API key or live map service is needed.

## Controls

| Action | Controls |
| --- | --- |
| Look around | Drag, or use the arrow keys |
| Walk freely | W A S D |
| Follow the path, stop walking or depart | E or the suggested action. Moving manually interrupts a guided walk. |
| Pause or resume the cableway | P, or the playback button. You can still move and take pictures. |
| Raise or lower the camera | C |
| Zoom in the viewfinder | Scroll, or use the plus and minus buttons |
| Take a photo | Space, or the shutter button |
| Toggle the display / sound / full screen | H / M / F |
| Show controls or return to the menu | ? or the keyboard icon |

Open the thumbnail to see your album. Pick any frame in the filmstrip or use the left and right arrow keys. **Save photo** keeps the original PNG without game controls. **Save postcard** adds a paper border, a Fernweh postmark, the location, elevation and the time on the in-game station clock. The album persists between rides in the same tab; reloading or closing the tab clears it. Nothing is uploaded.

## Scenery and credits

The route follows Swiss Federal Office of Transport [cableway 71.057](https://api3.geo.admin.ch/rest/services/ech/MapServer/ch.bav.seilbahnen-bundeskonzession?lang=en). Coordinates are in metres relative to Swiss LV95 east 2637700, north 1162100. Terrain, building shapes and vegetation positions derive from geographic data. The walkable village approach, stations, lookout, cable sag, cabin details, speed, lighting and sounds are interpretations, not exact reproductions. The deck is near the upper station, not the separate hike to the summit. Nearby lifts are scenery, not additional playable routes.

**©swisstopo** — Federal Office of Topography. Processed [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d), [Swiss 3D terrain](https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json), [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10), [swissBUILDINGS3D 2.0](https://www.swisstopo.admin.ch/en/landscape-model-swissbuildings3d-2-0) and [swissSURFACE3D Raster](https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster). Retain [source attribution](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) when redistributing the scenery.

**Poly Haven** ([CC0](https://polyhaven.com/license)) — [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest; [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) by Amal Kumar; [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi; [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock), [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) and [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel; [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) by Dimitrios Savva; [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) by Charlotte Baglioni; [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) by Charlotte Baglioni, Dario Barresi and Rico Cilliers. Three.js and Inter license notices are included in `dist\third-party-licenses.txt`.

### Optional scenery rebuild

The ready-to-use files are in `public\wengen`; no Python tools or geodata downloads are needed to play, build, or host the site. To regenerate those files, use Python 3.10+ with NumPy, SciPy, Requests, and Pillow (TIFF and WebP support), then run `python -m tools.bake` from the project root. It downloads and caches source data under `.cache`, simplifies terrain based on what is visible from the route, extracts roof geometry and tree positions, and generates the texture maps. Some imagery comes from the current edition of SWISSIMAGE and can change over time.

`terrain.bin` uses a 32-bit vertex count, signed 16-bit horizontal offsets, unsigned 16-bit decimetre elevations and 32-bit triangle indices. Rebuild the terrain and dependent assets together. `tools\daylight.py` calculates sunlight and terrain occlusion off-line; the runtime adds moving cabin shadows, small cloud and waterfall motions, and distance-dependent atmospheric color. Their clock follows the ride, including pause and reduced-motion settings.
