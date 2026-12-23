# Fernweh scenery

[Back to Fernweh](../README.md) · [Passenger guide](journeys.md) · [Rebuilding scenery](#optional-scenery-rebuild)

The game renders the four journeys locally in Three.js. The departure screen uses stills captured in the game, not live scenes. `public\postcards` contains four numbered prints and a window view for each of the seven departures. The credits below apply to those images and the README screenshot too.

## Loading and performance

The menu downloads the four small prints and the selected view. Choosing a different place or time changes the view without loading the 3D engine. **Preview** loads the selected journey with lighter passengers. **Full journey** also loads the walkable stations, close-up detail and visitors.

Approximate scenery sizes on a cold cache, including shared textures but excluding code, fonts and menu images:

| Journey | Base scenery | Extra for a full journey |
| --- | ---: | ---: |
| First Lift | 21.9 MB | 9.1 MB |
| East River | 9.3 MB | 4.3 MB |
| Sugarloaf | 14.4 MB | 7.2 MB |
| Polar Night | 8.5 MB | 5.2 MB |

On slower devices, all four journeys can lower the rendering resolution during the ride. Pausing or opening the camera restores full display detail. Print resolution is independent of this adjustment. Web Audio synthesizes the cabin, towers, rollers, doors, station chime, fountain, ridge wind, traffic, water, footsteps, passing car and camera shutter.

## Sources and licences

The [MIT licence](../LICENSE) covers Fernweh's original code, not the third-party materials below. When hosting the game, serve the entire `dist` directory, including `LICENSE.txt`, `third-party-licenses.txt` and all four `credits.txt` files. These notices also apply to the corresponding assets in earlier revisions.

Keep the [Swiss and New York sources and licences](../public/credits.txt), [Rio notices](../public/rio/credits.txt), [Tromsø notices](../public/tromso/credits.txt) and [station and visitor notices](../public/tromso/stops/credits.txt) with the scenery. Each route links to its notices under **Controls → Sources, changes and licences**. When sharing a photo, postcard or recording, retain the visible credit and include the applicable notices with the image or in its accompanying description.

Full journeys use adapted [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) adult models, textures and motion clips. Each model pack embeds the [upstream MIT licence](https://github.com/microsoft/Microsoft-Rocketbox/blob/0943055db6ec570bcef9f2c8b41c9e5467c808f9/LICENSE.md). Keep that notice with the model files, texture atlases and simplified Tromsø passengers. Visitors, gestures and props are fictional.

### Swiss Alps

The route follows Swiss Federal Office of Transport [cableway 71.057](https://api3.geo.admin.ch/rest/services/ech/MapServer/ch.bav.seilbahnen-bundeskonzession?lang=en). Coordinates are in metres relative to Swiss LV95 east 2637700, north 1162100. Terrain, building shapes and vegetation positions derive from geographic data. The walkable village approach, stations, lookout, cable sag, cabin details, speed, lighting and sounds are interpretations, not exact reproductions. The deck is near the upper station, not the separate hike to the summit. Nearby lifts are scenery, not additional playable routes.

**©swisstopo** — Federal Office of Topography. Processed [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d), [Swiss 3D terrain](https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json), [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10), [swissBUILDINGS3D 2.0](https://www.swisstopo.admin.ch/en/landscape-model-swissbuildings3d-2-0) and [swissSURFACE3D Raster](https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster). Retain [source attribution](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) when redistributing the scenery.

The sightlines use [swisstopo gazetteer names and coordinates](https://api3.geo.admin.ch/rest/services/ech/SearchServer?searchText=Eiger&type=locations&origins=gazetteer&sr=2056) matched to the simplified skyline. Extra 2 m survey and aerial data cover the Eiger, Mönch, Jungfrau, Tschuggen and the west wall of the Lauterbrunnen valley. Summit labels describe the actual peaks, not the elevation of an individual mesh vertex.

### New York

The tram follows the terminal coordinates in the [Roosevelt Island Operating Corporation transit feed](https://data.trilliumtransit.com/gtfs/rooseveltisland-ny-us/rooseveltisland-ny-us.zip). [POMA](https://www.poma.net/en/work/airtram-roosevelt-island/) describes the crossing as about 960 m in three minutes. The line profile, tram bodies, synchronized passing, bridge, terminals, terrace, traffic and river activity are artistic interpretations. This is not a timetable, navigation tool, or official representation of the operator.

**NYC Open Data** — NYC Office of Technology and Innovation [building footprints and heights](https://data.cityofnewyork.us/d/5zhs-2jue), [hydrography](https://data.cityofnewyork.us/d/pjs3-c3z5), [roadbeds](https://data.cityofnewyork.us/d/i36f-5ih7), [street centerlines](https://data.cityofnewyork.us/d/inkn-q76z), [open space](https://data.cityofnewyork.us/d/y6ja-fw4f) and NYC Parks [2015 Street Tree Census](https://data.cityofnewyork.us/d/uvpi-gqnh). The game simplifies footprints by distance, interpolates street grades, and generates facades and extra planting locally. These are processed extracts, not live city maps. See the [NYC Open Data terms](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje).

### Rio de Janeiro

The route interprets [both sections of the Sugarloaf cableway](https://bondinho.com.br/en/institucional). Four estimated boarding locations follow roof groups in the municipal survey. The two Urca platforms have different heights and bearings; a continuous promenade connects them. The square uses IPP street segments projected onto the terrain. The historic cabin, buildings, walking paths, line profiles, timing, boats, planting and lighting are artistic interpretations, not a timetable, navigation aid or official representation. Coordinates are metres east and south of 22.95° S, 43.16° W, with sea level at zero.

Terrain is based on [Copernicus DEM GLO-30](https://doi.org/10.5270/ESA-c5d3d65), with local corrections for steep rock profiles, the two station pads and urban areas. Contains modified Copernicus Sentinel data 2026. Land cover uses [ESA WorldCover 2021](https://doi.org/10.5281/zenodo.7254221) and [Data.Rio](https://www.data.rio/). The IPP 2013 building survey supplies nearby footprints and heights. Distant neighborhoods use grouped [Google Research Open Buildings v3](https://sites.research.google/gr/open-buildings/) centres and areas with estimated dimensions. The bay, boats, trees, roof details and facades are rendered locally.

Keep the [Rio data credits, licences and liability notices](../public/rio/credits.txt) with the scenery and derived media. The [WorldDEM-30 licence, Article 6](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf) requires attribution, a liability notice and passing those obligations on to subsequent users. No data provider endorses this game.

The light on the hills, clouds, windows, cabin and water follows one sun direction. The bay samples a lower-resolution reflection of the actual coastline and buildings. Moving wind patches, wakes and shore breaks use the ride clock. Scans from [Poly Haven](https://polyhaven.com/license) supply the street, grass, bark, leaves, rock and beach detail. On the final approach to Urca, the game places shrubs on the rendered rock faces and creates a small contact shadow map from their roots. The planting, nearby roofs, gardens, boats and café are interpretations, not records of what was there on a particular day.

### Tromsø

The [Fjellheisen](https://www.fjellheisen.no/) crossing follows the surveyed cable axis to Storsteinen, 421 m above sea level. The walkable terrace interprets the **pre-renovation** lookout; it is not an indication of present access. See the [operator's construction notice](https://www.fjellheisen.no/viktig-informasjon). Stations, cabin spacing, cable sag, snow, inhabitants and harbour traffic are interpretations. The dusk fades on a compressed winter arc; the station clock, lift and footsteps run in real time. Aurora is an alternative scene, not a forecast.

**[©Kartverket](https://www.kartverket.no/)** — Norwegian Mapping Authority, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Processed elevation and surface grids, N50 Kartdata and Matrikkelen building points. Coordinates are metres east and south of ETRS89 / UTM zone 33N (654880 E, 7730620 N). Keep the credit with images and recordings too. No aerial photography, live vessel feed or map service is used in the game.

### Shared materials

**Poly Haven** ([CC0](https://polyhaven.com/license)) — [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest; [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) by Amal Kumar; [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi; [Aerial Grass Rock](https://polyhaven.com/a/aerial_grass_rock), [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) and [Brown Planks 03](https://polyhaven.com/a/brown_planks_03) by Rob Tuytel; [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) by Dimitrios Savva; [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) by Charlotte Baglioni; [Concrete Wall 007](https://polyhaven.com/a/concrete_wall_007) by Charlotte Baglioni, Dario Barresi and Rico Cilliers. Three.js and Inter license notices are included in `dist\third-party-licenses.txt`.

## Optional scenery rebuild

The ready-to-use files are in `public\wengen`, `public\new-york`, `public\rio` and `public\tromso`. No Python tools or geodata downloads are needed to play, build or host the site. To rebuild assets, run the commands below from the project root using Python 3.10+ with NumPy, SciPy, Requests and Pillow (TIFF and WebP support). Downloads go into `.cache`; never distribute that folder. Some sources change over time.

### Swiss terrain and foliage

`python -m tools.bake` simplifies terrain based on what is visible from the route, extracts roof geometry and tree positions, and generates the texture maps. Some imagery comes from the current edition of SWISSIMAGE. `west.webp` combines the 2024 aerial survey with fine relief from 2025 elevations across a 6 × 8 km area. It follows the terrain rather than the camera, so the ridges shift against one another during the climb.

`terrain.bin` uses a 32-bit vertex count, signed 16-bit horizontal offsets, unsigned 16-bit decimetre elevations and 32-bit triangle indices. Rebuild the terrain and dependent assets together. `tools\daylight.py` calculates sunlight and terrain occlusion offline. After baking the terrain, run `python -m tools.alpine_detail` to pack the CC0 rock, turf, twig and flower scans, canopy shade and cloud field. `canopy.webp` stores the height of shadows cast by roofs and trees, from 900 to 2,100 m. The two halves of `trails.png` encode the village and ridge path edges, aerial roof corrections and local shadows. `spruces.bin` and `verge.bin` place the nearby plants.

The lower cloud layer, light on the cabin and platforms, and shadows across the landscape use the same moving cloud map. The scenery clock follows the ride, including pause and reduced-motion settings.

### Wengen cabin fittings

The passenger car uses `public\wengen\cabin.glb` in both modes. Its curved lining, handrails and door hardware are an interpretation. The frame, glass, doors and suspension still come from the shared cabin code. The game attaches the kickplates to the sliding leaves, hangs the grips from the ceiling rails and draws the current stop and elevation on the signs.

To rebuild just the fittings, use Blender 5.3.1 and [glTF Transform CLI](https://gltf-transform.dev/cli) 4.5.1. With both executables on `PATH`, run this from the repository root:

```powershell
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python .\tools\wengen_cabin.py
```

Alternatively, pass `-- "path\to\gltf-transform.cmd"` after the script name. The script reuses `timber.webp`, bakes contact shading into vertex colours, saves an editable `Wengen.blend` under `.cache\wengen-study`, then packs the texture and compresses the geometry. Only the final GLB ships. Neither tool is needed to play, build or host Fernweh.

### New York streets and river

Use `python -m tools.newyork` followed by `python -m tools.newyork_detail` to regenerate the city. The second command bakes the street wear, leafy sprays and distant crowns from the shipped data. Keep the shared `public\wengen` sky and station textures, `public\rio\ground.webp` and `public\rio\bay\streaks.png` alongside the city. The leaf bake also reads `public\rio\leaves.webp`. Local distances are metres from the Manhattan station, with +Z toward the island and +X uptown. The ground, waterfront, tree roots, grass and traffic lanes share the same elevation surface; regenerate them together. The facade lighting uses a baked afternoon shadow-height map. The city is a snapshot; reprocessing current records may change individual buildings and roads.

`stops.webp` packs the plaza, the island park and a strip of East 60th Street below the tram at 12.5 cm per pixel. `lawns.bin` anchors vegetation to the same grid. The 16 profiles in `lanes.bin` cover the avenues, FDR Drive, West Main Street, a turning lane and three parking stretches. The bridge has its own curved lanes. Traffic, pedestrians and boat passages follow the journey clock rather than live schedules. People crossing Second Avenue use the same signal as the cars.

The river reflects the skyline, bridge, trees and ferries. The long waves also tilt the boats. Simulated wind lanes, smaller wave slopes (`ripples.png`), eddies at the pier and hull-specific wakes break up the reflections. The river shares a wind texture with Rio, not its ocean surf.

### Rio terrain, city and lighting

`python -m tools.rio_land_bake` rebuilds the Rio terrain, relief and forest placement from the public survey and satellite sources listed in the credits and the shared CC0 cliff texture. The elevation samples are nested at 4, 16 and 88 m spacing; the short spacing interpolates the source data, not a 4 m survey. Regenerate the relief and canopy shadow maps if the sun direction changes.

After changing the terrain, run `python -m tools.rio_surfaces` to trace the shore break from the rendered triangles and pack the CC0 scans, leaf atlases and distant forest relief.

`python -m tools.rio_city` rebuilds the street map and `public\rio\blocks.bin` from IPP and Open Buildings point tiles `0099` and `009b` (about 145 MB for the two tiles on first run). Each record stores two signed 16-bit offsets in metres followed by four bytes for width and depth in half metres, orientation in 1/256 of a half turn, and height in metres. The bay uses generated wave and wind textures, a reflection map derived from the shared Poly Haven sky, and the local terrain to position boats and shade the water.

After changing Rio terrain, streets or buildings, run `python -m tools.rio_lighting`. This offline pass derives `horizon.webp` (western horizon slope, warm light spill and contact shading, on the street grid) and `lamps.bin` (signed 16-bit east and south offsets in metres). It uses only the shipped data.

### Visitors

Run `python -m tools.rio_visitors wengen`, `python -m tools.rio_visitors new-york` or `python -m tools.rio_visitors rio` to rebuild one full-ride cast (default: Rio). This uses the same Python environment and the project's Three.js installation to pack indexed skins, clothing and motion from a pinned Rocketbox revision. The original FBX and TGA downloads stay in `.cache\cast`. Ship the generated assets and credits, not the source cache.

### Tromsø terrain, sky and stations

For Tromsø, run `python -m tools.tromso_land` and `python -m tools.tromso_sky` from the project root. The bakes cache Kartverket surveys and Poly Haven scans under `.cache\north`. `ridge.bin` stores quantized heights and a triangle subdivision tree: the buildings, trees and cabin-clearance tests sample the same surface drawn by the game. The closest grid uses 1 m samples; the outermost uses 30 m. Additional 10 m samples capture gullies on the western and northern ridges. The sky bake produces a midspan reflection probe, twilight and star maps and a three-channel field of folded auroral emissions. Keep the shared Swiss and Rio rock textures and the Rio wind and wave textures with the local assets.

`python -m tools.tromso_city` fits roof forms to registered building points, surface heights, larger outlines and street bearings. It also generates the room atlas and road, bridge and quay paths. The two cathedrals, Polaria, bridge structure, boats and traffic are modelled locally. Update the steamer's course if the clearance span in `tromsoCityRoads.ts` changes.

The same command builds `city\harbor.webp` from the central 4 km of the harbour survey. The three channels describe shelter near shore, light spill from mapped quays and shade on the snow from buildings and trees. The water shading is not a depth chart.

`python -m tools.tromso_stops` rebuilds the walking surfaces, station approach and island map. It also uses Node, the project's installed dependencies and the shipped Wengen cast to build simplified preview passengers. The full journey loads those original meshes and adds winter clothing. Retain the [station and visitor notices](../public/tromso/stops/credits.txt).
