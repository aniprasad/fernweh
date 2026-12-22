# Working on Fernweh

Fernweh is a static, first-person cable car game. Keep the player in control of where to look, how long to stay and when to depart.

## Local development

- Use Node.js 22.12+ and npm. `npm ci` installs dependencies; `npm run dev` serves the app on loopback.
- `npm test` runs the Node tests in `tests/journey.test.mjs`. `npm run build` type-checks TypeScript and builds `dist`; `npm run preview` serves that build. Reuse a running preview when possible.
- The ready-to-use scenery is checked in. Do not run the optional Python bakes for ordinary UI, gameplay or build work.

## Boundaries

- `src/routes.ts` is the lightweight timetable and link format. Keep the menu in `index.html`, `src/main.ts` and `src/style.css` usable without WebGL. Only import the renderer when a player starts a ride.
- `src/journey.ts` owns movement, transfers and time. `src/ride.ts` owns rendering and scene loading. Use the journey clock, not wall time, for effects that should stop on pause.
- Keep the album local to the tab. Changing journeys must not reload the page or discard unsaved photos.
- Use relative asset URLs so a project subpath works. Keep source notices with scenery and derived images. See [scenery and rebuilds](docs/scenery.md) before changing `public` or `tools`. Do not commit `.cache`, `dist`, dependencies or raw survey downloads.

## Checking changes

For menu or ride changes, check the built app with a cold cache. Switching postcards and times must not request 3D assets. Try a direct departure link, both ride modes, return to the menu and save a postcard. Check keyboard navigation, reduced motion and a narrow window with the album visible.

For rendering changes, compare matching passenger views at the same departure and ride time. Before public release, check Manhattan, the Queensboro Bridge approach, Praia Vermelha and the Urca transfer on integrated graphics. A steady 30 FPS is a target, not a verified minimum.
