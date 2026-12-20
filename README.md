# First Lift

A first-person browser ride above Wengen, Switzerland. This version covers **one minute in the middle of the ascent to Männlichen**. The opposing car crosses at 30 seconds. You can walk around the cabin, pause to frame a picture, or just watch the valley recede. The stations, summit walk, and return trip are not part of this excerpt.

## Run locally

Use Node.js 20.19+ (20.x) or 22.12+, npm, and a desktop browser with hardware-accelerated WebGL 2.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. `npm run build` type-checks the game and creates a static site in `dist`. Use `npm run preview` to serve that build locally, or publish the **contents** of `dist` to a static host such as GitHub Pages. Assets use relative URLs, so a project subpath works. Opening the HTML directly from disk does not work.

Three.js draws the moving world locally. The roughly 17 MB site includes all scenery, textures, and fonts. Web Audio synthesizes the cabin, cable rollers, footsteps, passing car, and camera shutter after a user gesture. There is no backend, account, API key, or live map service.

## Controls

| Action | Controls |
| --- | --- |
| Look around | Drag, or use the arrow keys |
| Walk between windows | W A S D |
| Pause or resume the cableway | P, or the playback button. You can still move and take pictures. |
| Raise or lower the camera | C |
| Zoom in the viewfinder | Scroll, or use the plus and minus buttons |
| Take a photo | Space, or the shutter button |
| Toggle the display / sound / full screen | H / M / F |
| Show controls | ? |

Open the photo thumbnail and choose **Save photo** to keep a PNG without the game controls. Photos stay in the current tab until you save them; reloading or closing the tab clears the album. Nothing is uploaded.

## Scenery and credits

The route follows Swiss Federal Office of Transport [cableway 71.057](https://api3.geo.admin.ch/rest/services/ech/MapServer/ch.bav.seilbahnen-bundeskonzession?lang=en). The camera moves along this alignment in metres, with projected coordinates relative to Swiss LV95 east 2637700, north 1162100. The cable sag, support, cabin details, lighting, sound, and speed profile are approximations. This is an independent recreation, not an official or survey-grade simulator.

**©swisstopo** — Federal Office of Topography. Processed [swissALTI3D](https://www.swisstopo.admin.ch/en/height-model-swissalti3d), [Swiss 3D terrain](https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/layer.json), [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10), [swissBUILDINGS3D 2.0](https://www.swisstopo.admin.ch/en/landscape-model-swissbuildings3d-2-0) and [swissSURFACE3D Raster](https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster). Retain [source attribution](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) when redistributing the scenery.

**Poly Haven** — [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest; [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) by Amal Kumar. Both [CC0](https://polyhaven.com/license). Three.js and Inter license notices are included in `dist\third-party-licenses.txt`.

### Optional scenery rebuild

The ready-to-use files are in `public\wengen`; no Python tools or geodata downloads are needed to play, build, or host the site. To regenerate those files, use Python 3.10+ with NumPy, SciPy, Requests, and Pillow (TIFF and WebP support), then run `python -m tools.bake` from the project root. It downloads and caches source data under `.cache`, simplifies the terrain for this sightline, extracts real roof geometry and tree positions, and generates the texture maps. Some imagery comes from the current edition of SWISSIMAGE and can change over time.
