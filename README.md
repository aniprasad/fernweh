# Fernweh

A first-person travel experience for desktop browsers. Choose a place on the title screen:

- **01 — First Lift · Swiss Alps.** Climb from Wengen to the Männlichen panorama deck in the Bernese Oberland on a summer morning. Five minutes each way.
- **02 — East River · New York.** Leave Manhattan's elevated Tramway Plaza, ride alongside the Queensboro Bridge, and look back from the Roosevelt Island terrace. Three minutes each way.
- **03 — Sugarloaf · Rio de Janeiro.** Climb from Praia Vermelha to Pão de Açúcar in daylight or at sunset. Each crossing takes two minutes. Walk across Morro da Urca to change cars on the way up and back.
- **04 — Polar Night · Tromsø.** Take Fjellheisen from Tromsdalen to Storsteinen above the Arctic fjords. Four minutes each way, with a walk out onto the old viewing terrace.

**Start journey** puts you at the departure station. Walk through the gates into the open cabin, then choose the ride action. You can change windows, look around, or pause for a photo. Explore the far stop at your own pace, then board again for the return. The cabins wait for you. In Switzerland, New York and Tromsø, **Quick Ride** is a one-minute stretch in midair. The other cabin passes at the halfway point in both modes.

In **Tromsø**, choose **Polar dusk** (14:05, `?route=tromso`) for the fading light over the mountains, or **Aurora** (18:40, `?route=tromso&time=aurora`) for the northern lights. On the guided ride you'll turn to the side window for the passing car. Looking around, walking or raising the camera gives you control immediately. At Storsteinen, press **E** to walk past the café to the terrace. Look for the ship passing under Tromsøbrua, or turn back to the station wall for a map of the landmarks. Stay as long as you like, then press **E** to return to the car.

In **Rio** (`?route=rio`), watch the palms and the traffic around Praça General Tibúrcio fall away beneath the first car. At Morro da Urca, press **E** to walk past the historic cabin on display to the ocean terrace. Press **E** again to reach the upper cabin, then depart for Pão de Açúcar. Walk up to the 396 m lookout for the view back across the bay. On the return, change to the lower cabin at Urca. You can interrupt either walk with **E** or **WASD**, explore, and pick up the route again. A full round trip with guided walks takes about 14 minutes, plus any time you spend at the stops.

Choose **Daylight** (16:34, the default) or **Sunset** (17:20, `?route=rio&time=sunset`). At sunset the light changes continuously, including while you explore. Head straight up for the last sun over the ridge, then linger at the lookout to see the city light up. On the way down, listen for the insects on Urca and look for the station lights reflected in the glass. **P** pauses the sky as well as the ride. The winter sun arc is compressed for the experience; crossings and the clocks on the platforms and postcards run at normal speed.

**Upper line** keeps the 30-second preview from Morro da Urca to Pão de Açúcar. With Sunset selected it starts at 17:25:20, around the time you would reach that stretch on the full journey. The view turns from Sugarloaf past the descending car to the city and bay. Drag, use the arrow keys, walk or raise the camera to take control during a guided crossing. Reduced motion disables the automatic camera moves in the air. Your album stays with you across both lines.

In **New York**, choose **Daylight** (17:40, the default) or **Blue hour** (20:42) before starting either ride. At blue hour the last light fades over Manhattan, windows light up and the ferries cut through the reflections of the city. The station clocks and postcards follow the selected departure, not the computer's clock.

On full journeys, listen for the platform sounds fading as the doors seal. The cabin swings gently as it accelerates and brakes unless reduced motion is enabled. At blue hour, step back from the window to see the handrail and ceiling lights reflected in the glass. Raise the camera with **C** to cut the glare for photos.

Use **? → Return to menu** to change places or departure time without losing your album. `?route=nyc` opens New York in daylight; `?route=nyc&time=blue-hour` opens the evening version. The Swiss ride stays in the morning.

On a full New York trip, look left at the ticket machines on the way in. The display follows a commuter’s taps. Below the tram, pedestrians wait for Second Avenue traffic to stop. On the island terrace, press **R** or choose **Walk to river** for a one-minute stroll past the park to the pier. Watch the ferry wakes break up the reflections of the bridge and Midtown. The sound of tires gives way to water against the pier, and distant engines follow the boats. Press **E** to head back to the tram. The promenade is an imagined connection to the real riverbank.

Look for the yellow-billed Alpine chough on Wengen's railing, the clay courts below the departing car and hikers following the hillside paths. Wind moves the spruce branches, meadow grasses and clouds. Cloud shadows cross the valley, chalets and forest together. Pausing the ride also pauses the scenery; the system's reduced-motion setting stills these ambient movements.

At the Männlichen lookout, select **Telescope** or press **T** to walk to the instrument. Drag to pan or use the left and right arrows to move between eight summits. The pin marks the visible crest; the readout shows the summit elevation and approximate horizontal distance. Take a photo with **Space**. Press **Esc** or walk away to return to the deck.

## Graphics and performance

Use a desktop browser with **WebGL 2 and hardware acceleration** enabled. Even on a hosted site, Three.js renders each frame on your device. A dedicated graphics card isn't required, but without hardware acceleration the ride may stutter or fail to start.

On slower devices, East River, Sugarloaf and Polar Night can lower the resolution during the ride. Pausing or opening the camera restores full display detail. Print resolution is independent of this adjustment.

**Before publishing:** Check the Manhattan departure, Queensboro Bridge approach, Praia Vermelha and the Urca transfer on a laptop with integrated graphics. A steady 30 FPS is the target, not a verified minimum.

## Run locally

Use Node.js 22.12+ with npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. `npm test` exercises the journey and walking rules. `npm run build` type-checks the game and creates a static site in `dist`. Use `npm run preview` to serve that build locally. Assets use relative URLs, so a project subpath works. Opening the HTML directly from disk does not work.

Only the selected route loads. On a cold cache, **First Lift** loads about 20.5 MB of scenery and **East River** about 9.3 MB, including shared textures but excluding code and fonts. **Start journey** adds about 9.1 MB in Switzerland (stations, nearby plants, imagery and visitors) or 4.3 MB in New York (commuters). **Sugarloaf** loads about 14.4 MB of scenery, then about 7.2 MB for full-journey surfaces, gardens and visitors. **Polar Night** loads about 8.2 MB, then another 5.2 MB for the stations and visitors.

Quick previews use lighter passengers, not the full visitor packs. All four places share materials, movement and camera code. Web Audio synthesizes the cabin, towers, rollers, doors, station chime, fountain, ridge wind, traffic, water, footsteps, passing car and camera shutter. No backend, account, API key or live map service is needed.

## Controls

| Action | Controls |
| --- | --- |
| Look around | Drag, or use the arrow keys |
| Walk freely | W A S D |
| Follow the path, stop walking or depart | E or the suggested action. Moving manually interrupts a guided walk. |
| Pause or resume the cableway | P, or the playback button. You can still move and take pictures. |
| Raise or lower the camera | C |
| Zoom in the viewfinder | Scroll, or use the plus and minus buttons |
| Change photo resolution | Q or the Screen / Print selector |
| Use the summit telescope / change peak / leave | T / left or right arrow / Esc |
| Walk to the East River from the island terrace | R |
| Take a photo | Space, or the shutter button |
| Toggle the display / sound / full screen | H / M / F |
| Show controls or return to the menu | ? or the keyboard icon |

**Screen** uses the current drawing buffer. **Print** renders the same view in four tiles, up to 3840 × 2160 at 16:9. Other shapes keep their original aspect ratio within the same pixel budget and a 3840-pixel long edge. Print capture takes longer and uses more memory; choose Screen on smaller devices.

Open the thumbnail to see your album. Pick any frame in the filmstrip or use the left and right arrow keys. **Save photo** keeps the original PNG without game controls or peak labels. **Save postcard** adds a paper border, a Fernweh postmark, the location, elevation and the time on the in-game station clock. The album persists between rides in the same tab; reloading or closing the tab clears it. Nothing is uploaded.

## Scenery and credits

Keep the [Swiss and New York sources and licences](public/credits.txt), [Rio notices](public/rio/credits.txt) and [Tromsø notices](public/tromso/credits.txt) with the scenery. Each route links to its notices under **Controls → Sources, changes and licences**. Full journeys use adapted [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) adult models, textures and motion clips. Each model pack embeds the MIT licence. Visitors, gestures and props are fictional.

### Swiss Alps

The route follows Swiss Federal Office of Transport [cableway 71.057](https://api3.geo.admin.ch/rest/services/ech/MapServer/ch.bav.seilbahnen-bundeskonzession?lang=en). Coordinates are in metres relative to Swiss LV95 east 2637700, north 1162100. Terrain, building shapes and vegetation positions derive from geographic data. The walkable village approach, stations, lookout, cable sag, cabin details, speed, lighting and sounds are interpretations, not exact reproductions. The deck is near the upper station, not the separate hike to the summit. Nearby lifts are scenery, not additional playable routes.

**©swisstopo** — Federal Office of Topography. Processed [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d), [Swiss 3D terrain](https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json), [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10), [swissBUILDINGS3D 2.0](https://www.swisstopo.admin.ch/en/landscape-model-swissbuildings3d-2-0) and [swissSURFACE3D Raster](https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster). Retain [source attribution](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) when redistributing the scenery.

The sightlines use [swisstopo gazetteer names and coordinates](https://api3.geo.admin.ch/rest/services/ech/SearchServer?searchText=Eiger&type=locations&origins=gazetteer&sr=2056) matched to the simplified skyline. Extra 2 m survey and aerial data cover the Eiger, Mönch, Jungfrau and Tschuggen. Summit labels describe the actual peaks, not the elevation of an individual mesh vertex.

### New York

The tram follows the terminal coordinates in the [Roosevelt Island Operating Corporation transit feed](https://data.trilliumtransit.com/gtfs/rooseveltisland-ny-us/rooseveltisland-ny-us.zip). [POMA](https://www.poma.net/en/work/airtram-roosevelt-island/) describes the crossing as about 960 m in three minutes. The line profile, tram bodies, synchronized passing, bridge, terminals, terrace, traffic and river activity are artistic interpretations. This is not a timetable, navigation tool, or official representation of the operator.

**NYC Open Data** — NYC Office of Technology and Innovation [building footprints and heights](https://data.cityofnewyork.us/d/5zhs-2jue), [hydrography](https://data.cityofnewyork.us/d/pjs3-c3z5), [roadbeds](https://data.cityofnewyork.us/d/i36f-5ih7), [street centerlines](https://data.cityofnewyork.us/d/inkn-q76z), [open space](https://data.cityofnewyork.us/d/y6ja-fw4f) and NYC Parks [2015 Street Tree Census](https://data.cityofnewyork.us/d/uvpi-gqnh). The game simplifies footprints by distance, interpolates street grades, and generates facades and extra planting locally. These are processed extracts, not live city maps. See the [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje).

### Rio de Janeiro

The route interprets [both sections of the Sugarloaf cableway](https://bondinho.com.br/en/institucional). Four estimated boarding locations follow roof groups in the municipal survey. The two Urca platforms have different heights and bearings; a continuous promenade connects them. The square uses IPP street segments projected onto the terrain. The historic cabin, buildings, walking paths, line profiles, timing, boats, planting and lighting are artistic interpretations, not a timetable, navigation aid or official representation. Coordinates are metres east and south of 22.95° S, 43.16° W, with sea level at zero.

Terrain is based on [Copernicus DEM GLO-30](https://doi.org/10.5270/ESA-c5d3d65), with local corrections for steep rock profiles, the two station pads and urban areas. Contains modified Copernicus Sentinel data 2026. Land cover uses [ESA WorldCover 2021](https://doi.org/10.5281/zenodo.7254221) and [Data.Rio](https://www.data.rio/). The IPP 2013 building survey supplies nearby footprints and heights. Distant neighborhoods use grouped [Google Research Open Buildings v3](https://sites.research.google/gr/open-buildings/) centres and areas with estimated dimensions. The bay, boats, trees, roof details and facades are rendered locally.

Keep the [Rio data credits, licences and liability notices](public/rio/credits.txt) with the scenery and derived media. The static build includes this document under **Controls → Sources, changes and licences**.

The light on the hills, clouds, windows, cabin and water follows one sun direction. The bay samples a lower-resolution reflection of the actual coastline and buildings. Moving wind patches, wakes and shore breaks use the ride clock. Scans from [Poly Haven](https://polyhaven.com/license) supply the street, grass, bark, leaves, rock and beach detail. The one-metre canopy shade, nearby roofs, gardens, boats and café are interpretations, not records of what was there on a particular day.

### Tromsø

The [Fjellheisen](https://www.fjellheisen.no/) crossing follows the surveyed cable axis to Storsteinen, 421 m above sea level. The walkable terrace interprets the **pre-renovation** lookout; it is not an indication of present access. See the [operator's construction notice](https://www.fjellheisen.no/viktig-informasjon). Stations, cabin spacing, cable sag, snow, inhabitants and harbour traffic are interpretations. The dusk fades on a compressed winter arc; the station clock, lift and footsteps run in real time. Aurora is an alternative scene, not a forecast.

**[©Kartverket](https://www.kartverket.no/)** — Norwegian Mapping Authority, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Processed elevation and surface grids, N50 Kartdata and Matrikkelen building points. Coordinates are metres east and south of ETRS89 / UTM zone 33N (654880 E, 7730620 N). Keep the credit with images and recordings too. No aerial photography, live vessel feed or map service is used in the game.

### Shared materials

**Poly Haven** ([CC0](https://polyhaven.com/license)) — [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest; [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) by Amal Kumar; [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi; [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock), [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) and [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel; [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) by Dimitrios Savva; [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) by Charlotte Baglioni; [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) by Charlotte Baglioni, Dario Barresi and Rico Cilliers. Three.js and Inter license notices are included in `dist\third-party-licenses.txt`.

### Optional scenery rebuild

The ready-to-use files are in `public\wengen`, `public\new-york`, `public\rio` and `public\tromso`; no Python tools or geodata downloads are needed to play, build, or host the site. To regenerate the Swiss scenery use Python 3.10+ with NumPy, SciPy, Requests, and Pillow (TIFF and WebP support), then run `python -m tools.bake` from the project root. It downloads and caches source data under `.cache`, simplifies terrain based on what is visible from the route, extracts roof geometry and tree positions, and generates the texture maps. Some imagery comes from the current edition of SWISSIMAGE and can change over time.

`terrain.bin` uses a 32-bit vertex count, signed 16-bit horizontal offsets, unsigned 16-bit decimetre elevations and 32-bit triangle indices. Rebuild the terrain and dependent assets together. `tools\daylight.py` calculates sunlight and terrain occlusion offline. After baking the terrain, run `python -m tools.alpine_detail` to pack the CC0 rock, turf, twig and flower scans, canopy shade and cloud field. The two halves of `trails.png` encode the village and ridge path edges, aerial roof corrections and local shadows. `spruces.bin` and `verge.bin` place the nearby plants. The scenery clock follows the ride, including pause and reduced-motion settings.

Use `python -m tools.newyork` followed by `python -m tools.newyork_detail` to regenerate the city. The second command bakes the street wear, leafy sprays and distant crowns from the shipped data. Keep the shared `public\wengen` sky and station textures, `public\rio\ground.webp` and `public\rio\bay\streaks.png` alongside the city. The leaf bake also reads `public\rio\leaves.webp`. Local distances are metres from the Manhattan station, with +Z toward the island and +X uptown. The ground, waterfront, tree roots, grass and traffic lanes share the same elevation surface; regenerate them together. The facade lighting uses a baked afternoon shadow-height map. The city is a snapshot; reprocessing current records may change individual buildings and roads.

`stops.webp` packs the plaza, the island park and a strip of East 60th Street below the tram at 12.5 cm per pixel. `lawns.bin` anchors vegetation to the same grid. The 16 profiles in `lanes.bin` cover the avenues, FDR Drive, West Main Street, a turning lane and three parking stretches. The bridge has its own curved lanes. Traffic, pedestrians and boat passages follow the journey clock rather than live schedules. People crossing Second Avenue use the same signal as the cars.

The river reflects the skyline, bridge, trees and ferries. The long waves also tilt the boats. Simulated wind lanes, smaller wave slopes (`ripples.png`), eddies at the pier and hull-specific wakes break up the reflections. The river shares a wind texture with Rio, not its ocean surf.

`python -m tools.rio_land_bake` rebuilds the Rio terrain, relief and forest placement from the public survey and satellite sources listed in the credits and the shared CC0 cliff texture. The elevation samples are nested at 4, 16 and 88 m spacing; the short spacing interpolates the source data, not a 4 m survey. Regenerate the relief and canopy shadow maps if the sun direction changes.

After changing the terrain, run `python -m tools.rio_surfaces` to trace the shore break from the rendered triangles and pack the CC0 scans, leaf atlases and distant forest relief.

Run `python -m tools.rio_visitors wengen`, `python -m tools.rio_visitors new-york` or `python -m tools.rio_visitors rio` to rebuild one full-ride cast (default: Rio). This uses the same Python environment and the project's Three.js installation to pack indexed skins, clothing and motion from a pinned Rocketbox revision. The original FBX and TGA downloads stay in `.cache\cast`. Ship the generated assets and credits, not the source cache.

`python -m tools.rio_city` rebuilds the street map and `public\rio\blocks.bin` from IPP and Open Buildings point tiles `0099` and `009b` (about 145 MB for the two tiles on first run). Each record stores two signed 16-bit offsets in metres followed by four bytes for width and depth in half metres, orientation in 1/256 of a half turn, and height in metres. The bay uses generated wave and wind textures, a reflection map derived from the shared Poly Haven sky, and the local terrain to position boats and shade the water.

After changing Rio terrain, streets or buildings, run `python -m tools.rio_lighting`. This offline pass derives `horizon.webp` (western horizon slope, warm light spill and contact shading, on the street grid) and `lamps.bin` (signed 16-bit east and south offsets in metres). It uses only the shipped data.

For Tromsø, run `python -m tools.tromso_land` and `python -m tools.tromso_sky` from the project root. The bakes cache Kartverket surveys and Poly Haven scans under `.cache\north`. `ridge.bin` stores quantized heights and a triangle subdivision tree: the buildings, trees and cabin-clearance tests sample the same surface drawn by the game. The closest grid uses 1 m samples; the outermost uses 30 m. Additional 10 m samples capture gullies on the western and northern ridges. The sky bake produces a midspan reflection probe, twilight and star maps and a three-channel field of folded auroral emissions. Keep the shared Swiss and Rio rock textures and the Rio wind and wave textures with the local assets.

`python -m tools.tromso_city` fits roof forms to registered building points, surface heights, larger outlines and street bearings. It also generates the room atlas and road, bridge and quay paths. The two cathedrals, Polaria, bridge structure, boats and traffic are modelled locally. Update the steamer's course if the clearance span in `tromsoCityRoads.ts` changes.

`python -m tools.tromso_stops` rebuilds the walking surfaces, station approach and island map. It also uses Node, the project's installed dependencies and the shipped Wengen cast to build simplified preview passengers. The full journey loads those original meshes and adds winter clothing. Retain the [station and visitor notices](public/tromso/stops/credits.txt).
