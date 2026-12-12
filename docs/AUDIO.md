# Adding your ElevenLabs audio

The game already plays every sound it needs. Each one is an empty **slot** until you drop a file in.
Empty slots stay silent in a production build and play a short debug blip in `npm run dev`, so you can
hear exactly when each hook fires before the real audio exists.

## 1. Export from ElevenLabs

| What | ElevenLabs tool | Format |
|---|---|---|
| Hits, swings, pickups, stings (`sfx/`) | Sound Effects | MP3 (the default download) |
| Announcer lines (`voice/`) | Text to Speech | MP3 |
| Background loops (`music/`) | Music | MP3 |

Each slot in [`src/audio/manifest.js`](../src/audio/manifest.js) has a `prompt` with a starting idea for what
to generate. Pick one announcer voice and use it for every `vo_*` line so it sounds like one person.

Tips:
- Trim silence off the start of SFX, or hits will feel late.
- For music, ask for a seamless loop and check the loop point; the game loops the whole file.
- Export 2 or 3 takes of anything that repeats a lot (hits, swings, deaths). The game picks one at random.

## 2. Name the files and drop them in

Put each file in `public/audio/<folder>/` with the exact name below. Names are lowercase with underscores.
Numbered slots (`_01`, `_02`, ...) are takes of the same sound; you can fill just `_01` and add the rest later.

### `public/audio/sfx/`
| File | Plays when |
|---|---|
| `countdown_tick.mp3` | each second of the 3-2-1 countdown, and when overtime starts |
| `match_start.mp3` | the match starts |
| `victory.mp3` | a team wins |
| `defeat.mp3` | reserved for the losing player's screen in PvP |
| `unit_spawn_01.mp3`, `unit_spawn_02.mp3` | a unit spawns or respawns |
| `unit_attack_01.mp3` … `unit_attack_03.mp3` | a unit swings or shoots |
| `unit_hit_01.mp3` … `unit_hit_03.mp3` | a unit takes a normal hit |
| `unit_crit_01.mp3`, `unit_crit_02.mp3` | a unit takes a critical hit |
| `unit_death_01.mp3`, `unit_death_02.mp3` | a unit is knocked out |
| `flag_pickup.mp3` | someone grabs a flag |
| `flag_drop.mp3` | a flag carrier dies and drops it |
| `flag_return.mp3` | a dropped flag goes back to its base |
| `flag_capture.mp3` | a team scores |
| `ui_click.mp3` | a button is clicked |
| `ui_hover.mp3` | the mouse moves over a button |

### `public/audio/voice/` (announcer)
| File | Line |
|---|---|
| `vo_3.mp3`, `vo_2.mp3`, `vo_1.mp3` | "Three!", "Two!", "One!" |
| `vo_fight.mp3` | "Capture the flag... FIGHT!" |
| `vo_red_flag_taken.mp3`, `vo_blue_flag_taken.mp3` | "Red flag taken!" / "Blue flag taken!" |
| `vo_red_flag_dropped.mp3`, `vo_blue_flag_dropped.mp3` | "Red flag dropped!" / "Blue flag dropped!" |
| `vo_red_flag_returned.mp3`, `vo_blue_flag_returned.mp3` | "Red flag returned." / "Blue flag returned." |
| `vo_red_scores.mp3`, `vo_blue_scores.mp3` | "Red team scores!" / "Blue team scores!" |
| `vo_overtime.mp3` | "Overtime! Next capture wins!" |
| `vo_red_wins.mp3`, `vo_blue_wins.mp3` | "Red team wins!" / "Blue team wins!" |

Voice lines never talk over each other: a more important line (higher `priority`) cuts off a less important
one, and equal ones wait their turn. Music dips while the announcer speaks.

### `public/audio/music/`
| File | Plays |
|---|---|
| `music_menu.mp3` | reserved for the menu screen |
| `music_battle.mp3` | from "FIGHT!" until someone wins |
| `music_victory.mp3` | after a win |

## 3. Check

```bash
npm run audio:check
```

It lists every slot with ✓ (has a file) or · (empty), and warns about files in `public/audio/` that no slot
uses, which is almost always a typo in the name. In the game, the **Audio files** panel on the right shows the
same thing. With `npm run dev` running, the page reloads by itself when you add a file.

Other formats work too (`.wav`, `.ogg`, `.m4a`): just change the file name in `manifest.js`.

## Adding a new sound

1. Add a slot to `src/audio/manifest.js`, e.g. `unit_heal: { bus: "sfx", files: ["sfx/unit_heal.mp3"] }`.
2. Play it from a game event in `src/game/feedback.js` (`sfx: "unit_heal"`), or anywhere with `audio.play("unit_heal")`.
3. Drop in the file.

Per-slot knobs: `volume`, `pitch` (random pitch spread so repeats don't sound identical), `cooldown` and
`maxVoices` (stop eight simultaneous hits from clipping), `priority` (voice), `loop` (music).
