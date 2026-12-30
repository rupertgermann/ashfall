# Ashfall

Snowboard down an erupting volcano with a wall of ash at your back. Jump over lava, steer around steaming vents and clear the marked impact zones before the rocks land.

**[Play Ashfall in your browser](https://rupertgermann.github.io/ashfall/)** · [Download the offline game](https://github.com/rupertgermann/ashfall/releases/latest/download/Ashfall.html) · [Watch 30 seconds of gameplay](https://github.com/rupertgermann/ashfall/releases/download/v1.0.0/ashfall.mp4) · [Support](#support)

[![Ashfall. A snowboarder in turquoise with the erupting summit behind her.](public/social.jpg)](https://rupertgermann.github.io/ashfall/)

## Play

Open [the game](https://rupertgermann.github.io/ashfall/) in a browser with WebGL 2. Click **Start run** or press **Enter**. To play offline, download [Ashfall.html](https://github.com/rupertgermann/ashfall/releases/latest/download/Ashfall.html) and open the saved file in your browser. It includes the whole game.

The rider lowers her goggles as you set off toward the fjord. The rear-view mirror at the top shows the erupting summit and the ash chasing you. Hold **Q** for a full view uphill and release it to face downhill again.

The ash gap shows how many metres you have left between you and the cloud. A hit knocks you off balance and costs speed. Tuck on clear snow to recover your lead. The cloud accelerates near the finish.

![The fjord ahead and the eruption in the rear-view mirror](media/descent.jpg)

## Keep riding

Crater Ridge starts at 2,500 m. Escape and choose **Next level** or press **Enter** to ride Glacier Pass. Each new route adds 250 m until you reach 5 km at level 11. There’s no final level. The bends and hazards keep changing, the gaps get tighter and the ash gets faster. Tuck on clear stretches, especially in the final quarter.

![The rider waves after reaching safety, with Glacier Pass unlocked](media/escaped.jpg)

The five regions take you past a fjord, a glacier lagoon, a forest valley, a black-sand coast and an archipelago under the northern lights. A retry or replay keeps the same layout so you can learn the turns. On the title screen, use the arrows to choose an unlocked route.

The game saves your highest unlocked level, best time for each route and sound preference in browser storage. When storage is unavailable, you can still unlock and replay levels until you close or reload the page.

## Controls

| Action | Keyboard |
| --- | --- |
| Start, advance or retry | Enter |
| Select an unlocked level on the title screen | ← / → |
| Carve left or right | A / D or ← / → |
| Jump | Space |
| Tuck | W or ↑ |
| Brake | S or ↓ |
| Look back | Hold Q |
| Pause or resume | Esc or P |
| Restart | R |
| Toggle sound | M |
| Toggle full screen | F |

On touchscreens, hold an arrow to carve and use the buttons on the right to brake, tuck or jump. Hold the eye button to look uphill.

## Run from source

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev` and open the local address Vite prints.

- `npm test` covers the riding physics, collisions, course generation, unlocks, records and camera views.
- `npm run build` checks TypeScript and creates both the static site in `dist/` and the portable `dist/Ashfall.html`.
- `npm run preview` serves the built site locally.

## Art and sound

Three.js renders the rider, terrain, lava, flying fragments and moving ash. ImageGen supplied the [summit, ash and five downhill panoramas](ART.md). The Sound plugin supplied the volcanic ambience. Web Audio adds wind, the board cutting through snow, incoming rocks and impacts.

The preview cuts between highlights of actual gameplay with scripted keyboard input. The build includes the Three.js and font licenses in `dist/THIRD-PARTY-NOTICES.txt` and in the standalone file.

## Support

Support development on [Patreon](https://patreon.com/rupertgermann) or [Buy Me a Coffee](https://buymeacoffee.com/rupertgermann).
