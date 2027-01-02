# Ashfall

**Help Ashley outrun the ash.**

The volcano is erupting, a wall of ash is rolling down behind her and the only way out is down. Jump lava and cracks, dodge falling trees and avalanches, spin off ramps and bring stranded people down with you. Every run is new, and the daily route is the same for everyone.

**[Play Ashfall in your browser](https://rupertgermann.github.io/ashfall/)** · [Download the offline game](https://github.com/rupertgermann/ashfall/releases/latest/download/Ashfall.html) · [Watch 27 seconds of gameplay](https://rupertgermann.github.io/ashfall/gameplay.mp4) · [Support](#support)

[![Ashfall. Ashley, a snowboarder in turquoise, with the erupting summit behind her.](public/social.jpg)](https://rupertgermann.github.io/ashfall/)

## Meet Ashley

Turquoise jacket, long braid, one board. Ashley could ride straight for safety, but there are people stuck on this mountain and she isn't leaving without them.

- **Get down.** Kilometres of lava, falling rock and opening cracks lie between her and safety.
- **Escape the avalanche.** When the bank rumbles, carve away from it.
- **Leave no one behind.** Ride through a cyan beacon and that person follows her to the finish.
- **Don't let the ash catch Ash.** Every clean spin off a ramp pushes the cloud back.

[![Play the gameplay video. Ashley jumps over a lava pool on the daily route.](media/gameplay.jpg)](https://rupertgermann.github.io/ashfall/gameplay.mp4)

Click the picture to watch, or [download the video in full HD](https://github.com/rupertgermann/ashfall/releases/download/v2.0.0/ashfall-2.0.mp4).

## Play

Open [the game](https://rupertgermann.github.io/ashfall/) in a browser with WebGL 2. Click **Start run** or press **Enter**. To play offline, download [Ashfall.html](https://github.com/rupertgermann/ashfall/releases/latest/download/Ashfall.html) and open the saved file in your browser. It includes the whole game.

Ashley lowers her goggles as you set off toward the fjord. The rear-view mirror at the top shows the erupting summit and the ash chasing you. Hold **Q** for a full view uphill and release it to face downhill again.

The ash gap shows how many metres you have left between you and the cloud. A hit knocks her off balance and costs speed. Tuck on clear snow to recover your lead. The cloud accelerates near the finish.

**Red means danger. Cyan is yours to take.**

- Red zones show where a rock, a tree or an avalanche is about to land. Get out of them.
- Fallen trees and cracks can be jumped or carved around. Avalanches can't be jumped.
- Cyan ramps launch you over the lava behind them. Steer in the air to spin and let go to land. A clean landing pushes the ash back 4 m, plus 8 m for each full turn. Landing sideways costs speed.
- Cyan beacons mark stranded people. Ride through to save them and they follow you to the finish. Each level remembers the most people you brought down. Others are already fleeing down the trail, so steer around them.

![A burning rock falls into a red zone while a stranded person waits in a cyan beacon](media/descent.jpg)

## Keep riding

Crater Ridge starts at 2,500 m. Escape and choose **Next level** or press **Enter** to ride Glacier Pass. Each new route adds 250 m until you reach 5 km at level 11. There’s no final level. The gaps get tighter and the ash gets faster. Tuck on clear stretches, especially in the final quarter.

The five regions take you past a fjord, a glacier lagoon, a forest valley, a black-sand coast and an archipelago under the northern lights. Every run of a level, including a retry, gets new bends and hazards, so you can’t memorise the way down. On the title screen, use the arrows to choose an unlocked route.

Choose **Daily route** on the title screen to ride the same mountain as everyone else. It changes at midnight UTC and stays the same when you retry, so times and rescues are comparable. Choose **Share** at the finish to send your result to friends. You don't need to unlock anything first.

![Ashley and the people she saved wave after the daily route, with 7 of 7 saved](media/escaped.jpg)

The game saves your highest unlocked level, best time and most people saved for each level and daily route, and sound settings in browser storage. When storage is unavailable, you can still unlock and replay levels until you close or reload the page.

## Controls

| Action | Keyboard |
| --- | --- |
| Start, advance or retry | Enter |
| Select an unlocked level on the title screen | ← / → |
| Carve left or right, spin after a ramp | A / D or ← / → |
| Jump | Space |
| Tuck | W or ↑ |
| Brake | S or ↓ |
| Look back | Hold Q |
| Pause or resume | Esc or P |
| Restart | R |
| Toggle all sound | M |
| Toggle music | N |
| Toggle full screen | F |

Drag the slider next to the note button to set the music volume. It appears on the title screen, while paused and after a run.

On touchscreens, hold an arrow to carve and use the buttons on the right to brake, tuck or jump. Hold the eye button to look uphill.

## Run from source

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev` and open the local address Vite prints.

- `npm test` covers the riding physics, collisions, tricks, the board's track, course generation, daily routes, unlocks, records, camera views and sound on muted iPhones.
- `npm run build` checks TypeScript and creates both the static site in `dist/` and the portable `dist/Ashfall.html`.
- `npm run preview` serves the built site locally.

## Art and sound

Three.js renders Ashley, terrain, lava, flying fragments and moving ash. ImageGen supplied the [summit, ash and five downhill panoramas](ART.md).

Three instrumental tracks take turns from run to run: [Redline](public/redline.webm) brings punk and nu metal, [Slipstream](public/slipstream.webm) techno and house, [Faultline](public/faultline.webm) metal. YuE2 generated them locally in Remiqora. Each track was encoded directly from WAV to stereo Opus at a target of 64 kbit/s. WebM lets Safari on iOS 18.1 decode the tracks through Web Audio. The Sound plugin supplied the volcanic ambience. Web Audio adds wind, the board cutting through snow, incoming rocks and impacts.

The preview cuts between highlights of actual gameplay with scripted keyboard input. The build includes the Three.js and font licenses in `dist/THIRD-PARTY-NOTICES.txt` and in the standalone file.

## Support

Support development on [Patreon](https://patreon.com/rupertgermann) or [Buy Me a Coffee](https://buymeacoffee.com/rupertgermann).
