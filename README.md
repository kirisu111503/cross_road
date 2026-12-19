# ![Slime on Road](docs/readme/slime-on-road.png)

<p align="center">
  <strong>Help Rimuru cross eight busy roads.</strong><br>
  Dash through a gap or fly over traffic on the way back to the meadow.
</p>

<p align="center">
  <a href="#run-locally"><img src="docs/readme/menu-start.png" width="140" alt="Run locally"></a>
  <a href="#controls"><img src="docs/readme/menu-controls.png" width="140" alt="Controls"></a>
  <a href="#power-bubbles"><img src="docs/readme/menu-bubbles.png" width="140" alt="Power bubbles"></a>
  <a href="#offline-play"><img src="docs/readme/menu-offline.png" width="140" alt="Offline play"></a>
</p>

<p align="center">
  <img src="docs/readme/city.jpg" width="32%" alt="Rimuru waiting for a gap at a city crosswalk">
  <img src="docs/readme/countryside.jpg" width="32%" alt="Flying over trucks in the countryside at sunset">
  <img src="docs/readme/forest.jpg" width="32%" alt="Headlights lighting up a forest road at night">
</p>

## <img src="docs/readme/title-play.png" width="42" align="absmiddle" alt="">How to play

**Slime on Road** is a 3D browser game for keyboard and touchscreen. Select **Play** or press <kbd>Enter</kbd> to start with **five hearts, five dashes and three seconds of flight**.

- **Cross eight roads** to reach the checkered line and earn a point. Catch your breath on the grass or sidewalk between roads.
- **Watch the traffic.** Cars get faster as your score rises. Every three levels take you through the city, countryside and forest in a shuffled order.
- **Take a hit** without protection and you lose a heart. You return to the start of the same map with three seconds of immunity. Collected bubbles stay gone.
- **Lose your last heart** and the run ends. Choose **Try again** for a fresh map. Your browser keeps your best score.

## <img src="docs/readme/title-up.png" width="42" align="absmiddle" alt="">Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | Hold <kbd>WASD</kbd> or arrow keys | Hold arrows |
| Jump | Tap <kbd>Space</kbd> | Tap Jump |
| Fly | Hold <kbd>Space</kbd> | Hold Jump |
| Dash | <kbd>Q</kbd> | Tap lightning |
| Look | Drag | Drag |
| Pause / resume | <kbd>Esc</kbd> or <kbd>P</kbd> | Pause / Resume |

Combine directions to move diagonally. Release a camera drag to face forward again.

**Jump** two lanes with a tap. Keep holding to **fly** forward at the top of the jump. You can steer sideways in midair. Release to land and save the time left beside the wings.

Each flight lasts up to three seconds, even if you collect a Fly Boost in midair. You can still jump with an empty flight meter.

**Dash** three lanes for one charge. Try again during the three-second cooldown and the game shows how long to wait. With no charges left, you’ll see **Out of dashes!**

Dash charges and flight time carry over between levels and after a hit. Only their matching bubbles refill them.

## <img src="docs/readme/title-heart.png" width="42" align="absmiddle" alt="">Power bubbles

Every level has **at least one bubble**. Look to either side of the center line in traffic. The odds below apply to each level. Each type can appear once, on its own road.

| Bubble | Odds | Effect |
| --- | ---: | --- |
| <img src="docs/readme/dash.png" width="26" align="absmiddle" alt=""> **Dash** | 80% | Gain one dash, up to five. |
| <img src="docs/readme/slow.png" width="26" align="absmiddle" alt=""> **Slow Traffic** | 60% | Slow vehicles by 30% for five seconds. You keep your speed. |
| <img src="docs/readme/armor.png" width="26" align="absmiddle" alt=""> **Armor** | 40% | Block one hit within ten seconds. |
| <img src="docs/readme/flight.png" width="26" align="absmiddle" alt=""> **Fly Boost** | 30% | Refill your flight meter to three seconds. |
| <img src="docs/readme/immunity.png" width="26" align="absmiddle" alt=""> **Immunity** | 10% | Pass through traffic for three seconds without using armor. |
| <img src="docs/readme/life.png" width="26" align="absmiddle" alt=""> **Life** | 10% | Gain one heart, up to five. |

You’ll always find Dash, Slow Traffic or both. The game rolls for Life and Immunity independently. Hearts, lightning and wings stay on the road if the matching reserve is full. Pausing freezes active timers.

## <img src="docs/readme/title-download.png" width="42" align="absmiddle" alt="">Offline play

The animated taxi appears at startup and when you save an offline copy. It shows **percent complete**, **MB downloaded out of the total** and the number of files ready. Larger files move the bar farther. **Play** appears once the first 3D frame renders. If loading fails, check your connection and choose **Retry**.

| Download | Includes | Approx. size |
| --- | --- | ---: |
| Startup | Ten 3D models and the sky texture | 6.49 MB |
| Offline copy | Startup assets, game code, textures, fonts, audio and guide | 19.80 MB |

**Offline mode is off by default.** To save a copy, open a production build over HTTPS or localhost.

1. Open **Settings → Offline** or select **Offline settings** on the main menu.
2. Select **Offline mode**, review the estimated space needed and choose **Turn on**.
3. Keep the tab open and stay connected until **Ready offline** appears. Choose **Hide** to return to settings while the download continues.
4. Bookmark the game. Reopen the same address in the same browser to play offline.

**To free space**, switch offline mode off and review the estimated space you’ll recover. Confirm with **Turn off** to delete the offline files. Your best score and preferences stay saved. **You’ll need internet to reopen the game.** Choosing **Cancel** in either confirmation leaves your storage unchanged.

## <img src="docs/readme/title-settings.png" width="42" align="absmiddle" alt="">Sound and graphics

Open the gear on the main menu or **Settings** while paused. Your browser remembers your preferences.

- **Sound** lets you preview and adjust music, ambience and effects separately. **Winner sounds** is off by default. Turn it on to hear a jingle when you finish a level.
- **Graphics** offers Low, Medium and High quality, separate controls for shadows and weather, an FPS counter and frame limits of 30, 60, 120 or Unlimited.
- **Time and weather** change as you play. A full day and night takes 90 seconds. Clear skies, rain and fog affect visibility and ambient sound. Traffic follows the same rules in every forecast.

## <img src="docs/readme/title-display.png" width="42" align="absmiddle" alt="">Run locally

The game uses React, Three.js and Vite. You’ll need Node.js, npm and a browser with WebGL 2. Run these commands from the repository root.

```sh
cd cross_road
npm ci --include=optional
npm run dev
```

Open the URL printed by Vite. See the [developer guide](cross_road/README.md) for tests and deployment, or [preview a production build](cross_road/README.md#test-offline-play) to try offline play.

## <img src="docs/readme/title-trophy.png" width="42" align="absmiddle" alt="">Credits

| Team member | Role |
| --- | --- |
| Christian Isiderio | Game director and developer |
| Lance Desoloc | Developer |
| Samantha Bulac | Artist |

<p align="center"><a href="#how-to-play">Back to the starting line ↑</a></p>
