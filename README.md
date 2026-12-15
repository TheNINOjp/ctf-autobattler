# CTF Auto-Battler: Banner Rush (playtest build)

A capture-the-flag auto-battler for the browser. You (red) build a squad against an AI drafter (blue) by dragging
troopers onto the map, pick one free roguelike card each round, then watch them play capture the flag on Cinder
Ridge v2.2. First to 3 captures wins; a match is up to 4 rounds, then Sudden Flag. Everything is on one screen and
it works with touch on phones in landscape.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (relative paths, so it can be hosted anywhere)
node scripts/sim-check.mjs 20   # headless AI-vs-AI matches with the real game code, prints scoring stats
```

## What's in the playtest build

- **One screen:** the map on top, a bar along the bottom with the fixed shop (all 8 unit types), your card,
  and gold with Ready at the bottom right. Score and clock sit at the top center; the battle feed at bottom left.
- **Placement is the order:** drag a shop card into a zone (North lane, Anvil, South lane, High road, the Gulch, the Flank
  teleporter, or Defend). Raiders in a lane raid it, anyone else escorts there, the teleporter (max 2) drops units
  by pod into the enemy Gulch, Defend holds the flag, and Lancer and Arcwright overwatch from Defend or the High road.
  Tap a card to drop it in a sensible spot. Placed units stay on the field between rounds: drag to move, drag onto
  the bar to sell (full refund), tap to upgrade ★ → ★★ (2× cost, min 2) → ★★★ (3× cost, min 4). No merging, and
  the squad cap is 8, so a swarm of cheap units is a real option.
- **Squad setup:** before the match you pick one of four abilities for each unit type (`ABILITIES` in `sim.js`).
- **Characters:** units are drawn as people with class-specific hair, hats and gear, plus a role badge (Raider,
  Guard, Sniper, Artillery, Support, Siege) over each one.
- **Fixed shop with unlocks:** before round 1 you pick a free starting lineup of 3 unit types (one of each starts on the
  field). Any other type costs 3 gold to unlock, once; after that each unit costs its base price. Up to 8 units on the field, any mix.
  Dasher costs 2. Income is 6 gold a round, +2 per capture, +1 when behind.
- **The Gulch:** the bottom route is a zone like the High road. Raiders placed there raid through it; anyone else guards it,
  and a carrier only escapes home through the Gulch when no enemy guards it.
- **Counterplay instead of caps:** each unit deals +75% damage to the types it counters (`STRONG_VS` in sim.js):
  guards and Arcwrights beat raiders, raiders dive snipers and support, Lancers and Breachers crack heavies.
  Against raiders the bonus is anti-swarm: it scales with how many raiders run together, and a squad that is mostly raiders (3 or
  more) takes all of it everywhere and loses its flag-carrier perks. A lone raider in a mixed squad takes none.
  The AI scouts your last squad and unlocks or buys counters, and trades spare raiders for guards against a rush.
- **Duel arena (⚔):** pick two units (ability and stars too) and watch them fight one on one in the Anvil.
- **Lane spread:** raiders on the same route take different lines across the lane instead of running single file.
 each round both players choose from the same three free cards, one tactic (Overclock,
  Slipstream, Early Drop, Static Ground), one call-in (Lane Strike, Supply Drop, Speed Field) and one building
  (Turret, Base Mortar, Boost Pad, Gulch Bridge; buildings stay all match). Sudden Flag deals three tactics or
  call-ins. Nothing in the shop sells these any more.
- **Buildings on chosen spots:** taking a Turret, Base Mortar or Boost Pad card shows glowing spots on your half;
  tap one to build there.
- **Duels:** everyone except the Dasher stops to fight nearby enemies at a comfortable range, circling them;
  defenders leash to their post, raiders only fight what's in their way, carriers never stop.
- **Random static defenses:** every match rolls a mirrored layout of sentries, cover walls, a slow pool and surge
  pads.
- **Battle:** 60 s, hands off, with pause and 1×/2×/4× speed, skip to end, a play-by-play feed and a round recap.
- **AI opponents:** speed, control and balanced drafters (the same drafting logic used in the design sims).
- **Sudden Flag:** next capture wins. No shop, but you can move units and pick a card. At 60 s everyone gets Overdrive (+30% speed),
  and at 150 s it's a draw.

The rules and numbers follow the design doc's Cinder Ridge v2.2 tuning; `src/game/sim.js` is a port of the Python
playtest sim and gives the same scoring rates (about 0.8 captures per round).

## How it fits together

| Path | What |
|---|---|
| `src/game/sim.js` | The battle sim: map grid, pathing, momentum physics, projectiles, flags, signatures, call-ins. Deterministic from a seed, no rendering or audio, reports what happens as events. |
| `src/game/match.js` | Match flow: fixed shop and unlocks, zones and roles, cards, building spots, random defense layout, AI drafters, income, Sudden Flag. |
| `src/render/renderer.js` | Flat vector canvas renderer: baked terrain with rocks and lava cracks, units, shots, trails, effects.
| `src/render/sprites.js` | The trooper sprites from the art-direction mock, cached per team, class, pose and facing. | |
| `src/main.js` | UI and game loop: card pick, bottom bar, drag and drop (mouse and touch), Reveal, Battle and Recap. |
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
