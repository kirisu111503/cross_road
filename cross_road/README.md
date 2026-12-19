# Slime on Road developer guide

The game runs in the browser with React 18, Three.js and Vite. See the [player guide](../README.md) for controls, scoring, power bubbles and offline play.

## Start the development server

Run all commands in this guide from the `cross_road/` application directory, alongside [package.json](package.json). Use a browser with WebGL 2. The project has been tested with Node.js 24 and npm.

```sh
npm ci --include=optional
npm run dev
```

Open the local address printed by Vite. The main menu lives at `/`. The in-game guide and credits share `/about-game`.

**Windows and WSL** use different native Rollup and esbuild packages. If you develop in Ubuntu on a Windows drive, run both commands in Ubuntu. When switching operating systems or troubleshooting a missing native module, stop Vite and run `npm ci --include=optional` in the target environment. Keep the lockfile. Vite uses polling on Windows drives mounted in WSL.

## Check a change

| Command | Purpose |
| --- | --- |
| `npm test` | Run the Node test suite for gameplay, pickups, weather, audio, frame timing, settings and download progress. |
| `npm run lint` | Check JavaScript and JSX with ESLint. |
| `npm run build` | Generate the production site in `dist/`, including the service worker. |
| `npm run preview` | Serve the production build locally. |

The [test suite](src/game.test.js) uses seeded random values to check course layouts and pickup rates. It simulates 10,000 levels to check that every level has a pickup and that observed frequencies stay close to the configured chances.

## Test offline play

Use a production build. Development mode leaves service worker installation disabled.

```sh
npm run build
npm run preview
```

1. Open the printed localhost URL in a fresh browser profile. Confirm that the startup screen reaches **Play** without installing an offline copy.
2. Open **Settings → Offline**, select **Offline mode** and choose **Cancel**. Check that the switch stays off.
3. Repeat and choose **Turn on**. Check the percentage, MB received and saved file count. Choose **Hide** and keep the tab open until **Ready offline** appears.
4. Close the game tab and stop the preview server. Reopen the same URL in the same browser. Verify that the game starts, music plays, and the guide and credits load.
5. Turn offline mode off. Check the estimated space to be freed, cancel once, then confirm removal. Verify that the offline files are gone and that the best score and preferences remain.

To exercise failure recovery, interrupt a file transfer during installation. The game should remove the partial download and let the player try again after reconnecting.

## Loading and storage

The two loading screens share [LoadingScreen.jsx](src/objects/LoadingScreen.jsx) and locally drawn [pixel art](src/art/loading.js). Both use file sizes from the build. The MB figures reflect the original file data, including bytes read from cache. Network compression and browser storage overhead can change the actual transfer and disk usage.

- **Startup** uses [gameAssets.js](src/gameAssets.js) to list the required models and sky texture. [world.js](src/world.js) reports bytes as they arrive and counts a file as ready after decoding. The menu enables Play after the first frame renders. Keep the file list in the order expected by the scene loader when replacing assets.
- **Offline installation** uses [vite.config.js](vite.config.js) to inventory the built files, calculate their total size and generate a versioned `sw.js`. [offline-worker.js](src/offline-worker.js) streams progress to the page, saves each response and writes `index.html` last to mark a complete copy. It also serves audio byte ranges for playback and seeking.
- **Offline removal** uses [useOfflineGame.js](src/useOfflineGame.js) to estimate the space used, unregister the game worker and remove caches whose names start with `slime-on-road-`. The registration and cached files indicate whether offline play is available.

The browser stores the high score in `slime.best`, preferences in `slime.options`, volume levels in `slime.volumes` and the mute switch in `slime.muted`. Removing the offline copy preserves these values. Clearing site data can remove both the offline copy and saved preferences.

## Gameplay and rendering

| Area | Implementation |
| --- | --- |
| Simulation | [game.js](src/game.js) generates roads, advances traffic, applies movement and collisions, and handles respawns. [Scene.jsx](src/Scene.jsx) connects input, the HUD and the simulation at 120 fixed steps per second. |
| Pickups | [powers.js](src/powers.js) defines chances, effects, charge limits and notices. [powerBubbles.js](src/powerBubbles.js) renders the bubbles, ground markers and collection effects. |
| World | [world.js](src/world.js), [environments.js](src/environments.js) and [atmosphere.js](src/atmosphere.js) build the 3D scene, scenery, lighting and weather effects. |
| Weather and audio | [weather.js](src/weather.js) schedules the day and weather cycles. [ambience.js](src/ambience.js) mixes traffic, birds, crickets, wind and rain based on the environment, time and weather. |
| Preferences | [Settings.jsx](src/objects/Settings.jsx), [preferences.js](src/preferences.js), [volumes.js](src/volumes.js) and [frameTiming.js](src/frameTiming.js) manage the audio mix, rendering presets and frame pacing. |

A run starts at a random time of day. The day and night cycle lasts 90 seconds. Clear skies, rain and fog rotate every 16–26 seconds with four-second transitions. The forecast uses a separate random sequence so weather changes never alter the traffic layout. Pausing freezes the simulation and its timers.

Sound defaults to 35% music, 70% ambience and 60% effects. Winner sounds start off. The graphics defaults are High quality, shadows and weather enabled, an unlimited gameplay frame rate and a hidden FPS counter. The main menu runs at up to 30 FPS. Lower presets reduce 3D resolution, view distance and particle counts while keeping the controls sharp.

## Deploy the production build

Serve the contents of `dist/` at the site root over HTTPS. Serve `/sw.js` and static assets directly and route visits to `/about-game` to `index.html`. The app uses root-relative asset paths. To pick up an updated offline build, visit while online and close all game tabs after the update downloads so the new worker can activate.
