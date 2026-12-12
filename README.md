# CTF Auto-Battler

A capture-the-flag auto-battler for the browser. Two teams of auto-controlled units fight over each other's
flags; first to 3 captures wins (3 minute clock, then overtime where the next capture wins).

This is the starting point: placeholder rules and block sprites, with [pixelfx](https://github.com/patch-gg/pixelfx)
effects and a sound system ready for ElevenLabs audio.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run audio:check
```

## How it fits together

| Path | What |
|---|---|
| `src/game/match.js` | The simulation. Deterministic from a seed, no rendering or audio, reports what happens as events. |
| `src/game/feedback.js` | **The one table** that maps each game event to a pixelfx effect, a sound and an announcer line. |
| `src/fx/FxLayer.js` | pixelfx glue: which pixelfx effect each name uses, team colors, the shared pixel frame. |
| `src/audio/manifest.js` | Every audio slot and its file names. |
| `src/audio/AudioManager.js` | Web Audio playback: volume buses, random takes, pitch spread, cooldowns, announcer queue, music crossfade. |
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
