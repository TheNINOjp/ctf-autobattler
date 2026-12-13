# CTF Auto-Battler: Banner Rush (playtest build)

A capture-the-flag auto-battler for the browser. You (red) draft a squad against an AI drafter (blue), give each
unit an order and a route, then watch them play capture the flag on Cinder Ridge v2.2. First to 3 captures wins;
a match is up to 4 rounds, then Sudden Flag.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (relative paths, so it can be hosted anywhere)
node scripts/sim-check.mjs 20   # headless AI-vs-AI matches with the real game code, prints scoring stats
```

## What's in the playtest build

- **Plan:** shared shop (5 cards, reroll 1 gold, lock), up to 5 units, 3 copies merge to ★★. Orders: Raid (North
  lane, South lane, Anvil, High road), Flank (drop pod at 6 s, max 2), Escort, Hold, Overwatch (Lancer, Arcwright).
- **Late-game gold sinks:** Titan (7, from round 3), base mortar (4), turrets (3), extra boost pads (2), Gulch
  bridge (3), gear (2, +1 each time), promote ★★ to ★★★ (6), and one call-in per round: lane strike (3), supply
  drop (2), speed field (2). Tactic cards: Overclock, Slipstream, Early Drop, Static Ground.
- **Random static defenses:** every match rolls a mirrored layout of sentries, cover walls, a slow pool and surge
  pads.
- **Battle:** 60 s, hands off, with pause and 1×/2×/4× speed, skip to end, a play-by-play feed and a round recap.
- **AI opponents:** speed, control and balanced drafters (the same drafting logic used in the design sims).
- **Sudden Flag:** next capture wins. Only call-ins are for sale. At 60 s everyone gets Overdrive (+30% speed),
  and at 150 s it's a draw.

The rules and numbers follow the design doc's Cinder Ridge v2.2 tuning; `src/game/sim.js` is a port of the Python
playtest sim and gives the same scoring rates (about 0.8 captures per round).

## How it fits together

| Path | What |
|---|---|
| `src/game/sim.js` | The battle sim: map grid, pathing, momentum physics, projectiles, flags, signatures, call-ins. Deterministic from a seed, no rendering or audio, reports what happens as events. |
| `src/game/match.js` | Match flow: shop, pool, squad and orders, gold sinks, random defense layout, AI drafters, income, Sudden Flag. |
| `src/render/renderer.js` | Flat vector canvas renderer: baked terrain, units, shots, trails, effects. |
| `src/main.js` | UI and game loop: Plan, Reveal, Battle and Recap screens. |
| `src/audio/synth.js` | Placeholder sounds made in code, used for any audio slot that has no file yet. |
| `src/audio/manifest.js` | Every audio slot and its file names. Real files in `public/audio/` replace the placeholder sounds. |
| `src/audio/AudioManager.js` | Web Audio playback: volume buses, random takes, pitch spread, cooldowns, announcer queue, music crossfade. |
| `src/fx/FxLayer.js`, `src/game/feedback.js` | pixelfx glue from the starter. Not used by the vector renderer yet. |
| `public/audio/` | Where your audio files go. See [docs/AUDIO.md](docs/AUDIO.md). |

## pixelfx

[pixelfx](https://github.com/patch-gg/pixelfx) (MIT) draws pixel art effects in code, no images. It's installed
from GitHub, pinned to a commit in `package.json`. To swap an effect, browse the
[gallery](https://patch-gg.github.io/pixelfx/), import it in `src/fx/FxLayer.js` and point a name at it:

```js
import * as frostNova from "pixelfx/fx/ice/frost-nova";
export const EFFECTS = { ..., freeze: { mod: frostNova } };
```

Then trigger it from `feedback.js` or with `fx.spawn("freeze", { x, y, team })`. Effects marked `teamPalette`
are recolored red or blue automatically.

## Audio

Drop ElevenLabs exports into `public/audio/sfx`, `voice` and `music` using the names in
[docs/AUDIO.md](docs/AUDIO.md). Until then, `npm run dev` plays a short blip for each empty slot so you can hear
where sounds will go.
