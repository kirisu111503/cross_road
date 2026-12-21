# Slime on Road developer guide

![React 18](../docs/readme/stack-react.svg)
![Three.js r171](../docs/readme/stack-three.svg)
![Vite 6](../docs/readme/stack-vite.svg)
![Node.js 24](../docs/readme/stack-node.svg)

Slime on Road runs entirely in the browser. React handles menus and input, a JavaScript simulation advances the game at **120 Hz**, and Three.js draws the world. Vite builds a static site with an optional offline copy.

[Quick start](#quick-start) · [Tech stack](#tech-stack) · [Architecture](#architecture) · [Tests](#tests) · [Storage](#loading-and-storage) · [Offline testing](#test-offline-play) · [Deployment](#deployment) · [Player guide](../README.md)

## Quick start

Use **Node.js 24**, **npm 11** and a browser with **WebGL 2**. From the repository root, enter the application directory and start Vite.

```sh
cd cross_road
npm ci --include=optional
npm run dev
```

Open the URL Vite prints. The menu and game share `/`. The guide and credits use `/about-game`. Run the remaining commands from this directory, next to [package.json](package.json).

<details>
<summary><strong>Switching between Windows and WSL</strong></summary>

Stop Vite and run `npm ci --include=optional` in the environment where you’ll run the game. Rollup and esbuild need platform-specific binaries. Keep the lockfile. Vite automatically polls for changes on Windows drives mounted in WSL.

</details>

## Tech stack

Package versions below come from [package-lock.json](package-lock.json). Tests and builds passed with Node.js 24.18.0 and npm 11.16.0.

| Layer | Tools | Role in the game |
| --- | --- | --- |
| UI | JavaScript, JSX, React and React DOM 18.3.1 | Menus, settings, HUD and touch input |
| Routes | React Router DOM 7.1.1 | Browser history and the nested guide route |
| 3D | Three.js 0.171.0, WebGL 2 | Load GLB models and draw traffic, scenery and effects |
| 2D | Canvas 2D, SVG, CSS, Press Start 2P 5.3.1 | Draw the logo, loading art, icons and pixel text |
| Audio | Web Audio API, HTML audio | Generate ambience and play music and effects |
| Data | IndexedDB, Web Crypto, Web Storage, Service Worker API, Cache Storage | Save progress, scores, settings and offline files |
| Build | Vite 6.0.6, React plugin 4.3.4 | Serve the app, split bundles and build the worker |
| Tests | Node.js test runner, ESLint 9.15.0 | Test game logic and lint JS and JSX |

## Architecture

[main.jsx](src/main.jsx) mounts React. [App.jsx](src/App.jsx) defines the routes. [HomePage.jsx](src/objects/HomePage.jsx) loads the world once, draws the first frame and passes the same world to [Scene.jsx](src/Scene.jsx) when the player starts a run.

```text
Keyboard / touch
  │
  ▼
Scene.jsx
  ├─ game.js ─┬─ powers.js
  │           └─ weather.js
  ├─ React HUD
  ├─ world.js ── WebGL 2
  └─ ambience.js
```

**Simulation and rendering have separate clocks.** On each animation frame, `Scene.jsx` accumulates elapsed time and calls `step()` in increments of 1/120 second. [frameTiming.js](src/frameTiming.js) can skip draws to meet the FPS limit. Keep movement, cooldowns and collision checks in the simulation so they behave consistently at every frame rate. Pausing freezes simulation timers.

### Where to make a change

| Task | Start here |
| --- | --- |
| Change movement, traffic, collisions or respawns | [game.js](src/game.js) owns the rules. [Scene.jsx](src/Scene.jsx) translates keyboard and touch input. |
| Tune pickup odds or effects | [powers.js](src/powers.js) defines placement, limits and notices. [powerBubbles.js](src/powerBubbles.js) draws coins, bubbles, markers and collection effects. |
| Adjust progression | [upgrades.js](src/upgrades.js) defines level limits, prices and gameplay benefits. [Upgrades.jsx](src/objects/Upgrades.jsx) previews the same values. |
| Manage redeem codes | [redeem.js](src/redeem.js) matches salted PBKDF2-SHA-256 hashes to rewards. Keep plaintext codes out of source and tests. Use HTTPS or localhost for Web Crypto. Offline validation and local saves cannot enforce account-wide claim limits. |
| Change the skin shop | [skins.js](src/skins.js) defines the catalog, prices and ownership rules. [slimeSkins.js](src/slimeSkins.js) builds the models used for shop previews, the menu and gameplay. |
| Tune skin effects | [skinEffects.js](src/skinEffects.js) draws the equipped skin’s trail, jump bursts and dash streaks using game time and distance traveled. |
| Change death animations | [deathEffects.js](src/deathEffects.js) draws the same frames for the shop and game. During play, the hit timer controls the animation. |
| Add scenery or change lighting | [world.js](src/world.js) owns the renderer. [environments.js](src/environments.js) builds the maps. [atmosphere.js](src/atmosphere.js) draws weather effects. |
| Adjust weather or audio | [weather.js](src/weather.js) schedules the forecast. [ambience.js](src/ambience.js) mixes traffic, wildlife, wind and rain. [volumes.js](src/volumes.js) sets channel levels. [aliceVoice.js](src/aliceVoice.js) plays Alice’s lines from [alice-audio](public/audio/alice-audio). |
| Update Alice’s mouth animation | After adding or replacing an OGG recording, run `node scripts/alice-mouth.mjs` from this directory with FFmpeg installed. Commit the generated [timing data](src/aliceMouthTracks.js) with the audio. Playback follows the voice clip’s current time and works offline. |
| Change the interface | [Controls.jsx](src/objects/Controls.jsx) contains the icons and toolbar. [Settings.jsx](src/objects/Settings.jsx) edits options defined in [preferences.js](src/preferences.js). |
| Replace startup assets | Keep [gameAssets.js](src/gameAssets.js) in the order [world.js](src/world.js) expects. Place models and textures in [public/](public/). Restart Vite after changing file sizes. |

<details>
<summary><strong>Runtime defaults and timing</strong></summary>

- **Classic** counts eight-road rounds. The traffic multiplier rises from 1.0 to 2.2 over 12 wins. **Unlimited Road** uses the base stats from `statsFor()` and a constant traffic multiplier of 1.1. Each eight-road section gets its own setting from Classic’s shuffle. The renderer builds the scenery ahead, blends lighting across boundaries and disposes of retired sections.
- **Graphics** starts on High with shadows and weather enabled, no gameplay FPS cap and the FPS counter hidden. The menu caps rendering at 30 FPS. Lower presets reduce 3D resolution, view distance and particle counts while keeping the interface sharp.
- **Audio** starts at 35% music, 70% ambience and 60% effects. Winner sounds are off.
- **Weather** starts at a random time of day. A full cycle takes 90 seconds. Clear skies, rain and fog rotate every 16–26 seconds with four-second transitions. The forecast has its own random sequence so it cannot alter traffic layouts.
- **Seasonal maps** use a five-map shuffle with two slots for Haunted Hill in October and November or Snow Village in December and one each for City, Countryside and Forest. Each new round or section checks the local date. The shuffle resets on October 1, December 1 and January 1, preserving generated streets. Haunted Hill opens the season on October 1 and Snow Village takes over on December 1. Each also opens the first run on its holiday, October 31 or December 25.

</details>

## Tests

Run these checks before submitting a change.

```sh
npm test
npm run lint
npm run build
```

The [test suite](src/game.test.js) uses `node:test` and `node:assert/strict`. It covers gameplay, weather, audio, preferences, frame pacing and loading progress.

To isolate the pickup distribution test, run `node --test --test-name-pattern="every level has pickups" src/game.test.js`.

This test generates 10,000 levels. Each must contain at least one pickup, and the measured frequency for each type must be within two percentage points of its expected rate. Dash and Slow Traffic share a roll to guarantee coverage. Life and Immunity roll independently at 10% each.

## Loading and storage

Both downloads use [LoadingScreen.jsx](src/objects/LoadingScreen.jsx) and [locally drawn artwork](src/art/loading.js). Progress uses file bytes, including bytes read from cache. Compression and browser storage overhead can change the actual network transfer and disk usage.

### Startup

[Vite](vite.config.js) measures the ten models and sky texture listed in [gameAssets.js](src/gameAssets.js). The loader tracks bytes as they arrive and counts files after decoding. The menu enables **Play** after the first 3D frame.

### Offline installation

The `offline-game` plugin in [vite.config.js](vite.config.js) inventories the production files, injects a storage estimate into the HTML and generates `dist/sw.js` with a versioned file list. [offline-worker.js](src/offline-worker.js) reports progress, caches responses and writes `/index.html` last as the completion marker. It also handles MP3 and OGG byte ranges for audio seeking.

### Protected local progress

[useProgress.js](src/useProgress.js) saves coins, upgrades, owned and equipped skins and claim IDs together in IndexedDB. The first successful load imports the existing `slime.progress` or legacy `slime.coins` balance once. The game verifies the replacement before removing the old entries. An older save has no integrity check, so its original contents cannot be authenticated during import.

[progressSave.js](src/progressSave.js) uses AES-GCM with a fresh IV for each write and a non-extractable key stored in the same browser. Each transaction commits the current revision and two copies together. A damaged copy can be read from its matching backup. If neither verifies, saving stops to preserve the existing data. Purchases recheck the latest verified balance and retry on concurrent updates from another tab.

Use HTTPS or localhost with IndexedDB enabled. This protects against casual save edits. Someone who controls the browser can still change the running game or restore an entire older database. Trusted balances and rewards would require server validation.

### Removal and saved preferences

[useOfflineGame.js](src/useOfflineGame.js) estimates the saved size, unregisters the worker and deletes caches with the `slime-on-road-` prefix. Offline status comes from the registration and cache contents. Removing the copy preserves IndexedDB progress and these `localStorage` entries.

| Key | Value |
| --- | --- |
| `slime.best` | Most rounds won in Classic |
| `slime.bestRows` | Farthest row reached in Unlimited Road |
| `slime.progressMigrated` | Marks the one-time move to protected storage |
| `slime.options` | Graphics settings, winner sounds, mobile movement style and separate portrait and landscape positions, sizes and opacity levels for movement, Jump and Dash |
| `slime.volumes` | Music, ambience and effects levels |
| `slime.muted` | Master mute switch |

Clearing site data can remove both the offline files and these preferences.

## Test offline play

Use a production preview on localhost. The development server disables service worker installation.

```sh
npm run build
npm run preview
```

1. **First visit.** Open the printed URL in a fresh browser profile. Check that **Play** appears and no game worker registers.
2. **Cancel.** Open **Settings → Offline**, select **Offline mode** and check the storage estimate. Choose **Cancel** and confirm the switch stays off.
3. **Install.** Choose **Turn on**. Check the percentage, downloaded and total MB, and saved file count. Choose **Hide** and keep the tab open until **Ready offline** appears.
4. **Reopen offline.** Close the game tab and stop the preview server. Reopen the same URL in the same browser. Verify gameplay, music, the guide and credits.
5. **Remove.** Switch offline mode off. Check the space estimate and connection warning. Cancel once, then confirm removal. Verify that the game worker and caches are gone and that the score and preferences remain.

To test recovery, restart the preview and interrupt a file transfer during installation. The worker should discard the partial cache and allow a retry after reconnecting.

## Deployment

Publish the contents of `dist/` at the **site root over HTTPS**. Asset URLs and the worker scope start at `/`.

- Serve `/sw.js` and static files directly. Route browser visits to `/about-game` to `/index.html`.
- When adding a new asset format, check the extension filter in [vite.config.js](vite.config.js) so the offline build includes it.
- To pick up a new offline build, visit while online and let the update download. Close all game tabs so the new worker can activate, then reopen the game.
