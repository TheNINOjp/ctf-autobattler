// Every sound the game can play, by key. This file is the single list of audio slots.
//
// Drop your ElevenLabs exports into public/audio/<bus>/ using the file names below.
// A slot can list several files: the game picks one at random each time (no immediate repeats),
// so exporting 2–3 takes of a hit or footstep keeps it from sounding robotic.
// Missing files are fine: the slot stays silent (or plays a debug blip in dev) until you add them.
//
// Fields:
//   bus        "sfx" | "voice" | "music"  (each bus has its own volume slider)
//   files      paths under public/audio/
//   volume     0..1 base gain for this slot (default 1)
//   pitch      random playback-rate jitter, e.g. 0.06 = ±6% (sfx only, default 0)
//   cooldown   seconds before this slot can play again (stops spam when 8 units hit at once)
//   maxVoices  how many copies of this slot can ring at once (default 4)
//   priority   voice lines only: a higher-priority line cuts off a lower one; equal ones queue
//   loop       music only
//   prompt     what to ask ElevenLabs for (see docs/AUDIO.md)

const v = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${String(i + 1).padStart(2, "0")}.mp3`);

export const AUDIO_MANIFEST = {
  // ── match flow ───────────────────────────────────────────────
  countdown_tick: { bus: "sfx", files: ["sfx/countdown_tick.mp3"], volume: 0.8, prompt: "short digital countdown beep, arcade, clean" },
  match_start: { bus: "sfx", files: ["sfx/match_start.mp3"], prompt: "arcade match start horn with a punchy drum hit, 1.5 seconds" },
  victory: { bus: "sfx", files: ["sfx/victory.mp3"], prompt: "triumphant 8-bit fanfare sting, 3 seconds" },
  defeat: { bus: "sfx", files: ["sfx/defeat.mp3"], prompt: "short sad descending retro game jingle, 2 seconds" },

  // ── units ────────────────────────────────────────────────────
  unit_spawn: { bus: "sfx", files: v("sfx/unit_spawn", 2), volume: 0.6, pitch: 0.05, cooldown: 0.05, prompt: "magical teleport-in whoosh with a soft sparkle, short" },
  unit_attack: { bus: "sfx", files: v("sfx/unit_attack", 3), volume: 0.5, pitch: 0.08, cooldown: 0.04, maxVoices: 6, prompt: "quick sword swing whoosh, pixel game, very short" },
  unit_hit: { bus: "sfx", files: v("sfx/unit_hit", 3), volume: 0.6, pitch: 0.1, cooldown: 0.03, maxVoices: 6, prompt: "punchy hit impact, small creature taking damage, retro game, very short" },
  unit_crit: { bus: "sfx", files: v("sfx/unit_crit", 2), volume: 0.8, pitch: 0.05, cooldown: 0.08, prompt: "heavy critical hit impact with a metallic ring, crunchy" },
  unit_death: { bus: "sfx", files: v("sfx/unit_death", 2), volume: 0.7, pitch: 0.06, cooldown: 0.06, prompt: "cartoon poof as a small fighter is knocked out, short" },

  // ── flags ────────────────────────────────────────────────────
  flag_pickup: { bus: "sfx", files: ["sfx/flag_pickup.mp3"], prompt: "bright flag grab chime, rising, alarm-like, 1 second" },
  flag_drop: { bus: "sfx", files: ["sfx/flag_drop.mp3"], prompt: "cloth flag dropping on the ground with a soft thud" },
  flag_return: { bus: "sfx", files: ["sfx/flag_return.mp3"], prompt: "magical rewind whoosh as an item teleports back home" },
  flag_capture: { bus: "sfx", files: ["sfx/flag_capture.mp3"], prompt: "big score sting, crowd cheer and chime, 2 seconds" },

  // ── ui ───────────────────────────────────────────────────────
  ui_click: { bus: "sfx", files: ["sfx/ui_click.mp3"], volume: 0.5, cooldown: 0.03, prompt: "soft UI button click, clean" },
  ui_hover: { bus: "sfx", files: ["sfx/ui_hover.mp3"], volume: 0.3, cooldown: 0.03, prompt: "very soft UI tick, subtle" },

  // ── announcer (ElevenLabs text-to-speech) ────────────────────
  vo_fight: { bus: "voice", files: ["voice/vo_fight.mp3"], priority: 3, prompt: "\"Capture the flag... FIGHT!\"" },
  vo_3: { bus: "voice", files: ["voice/vo_3.mp3"], priority: 2, prompt: "\"Three!\"" },
  vo_2: { bus: "voice", files: ["voice/vo_2.mp3"], priority: 2, prompt: "\"Two!\"" },
  vo_1: { bus: "voice", files: ["voice/vo_1.mp3"], priority: 2, prompt: "\"One!\"" },
  vo_red_flag_taken: { bus: "voice", files: ["voice/vo_red_flag_taken.mp3"], priority: 1, prompt: "\"Red flag taken!\"" },
  vo_blue_flag_taken: { bus: "voice", files: ["voice/vo_blue_flag_taken.mp3"], priority: 1, prompt: "\"Blue flag taken!\"" },
  vo_red_flag_dropped: { bus: "voice", files: ["voice/vo_red_flag_dropped.mp3"], priority: 1, prompt: "\"Red flag dropped!\"" },
  vo_blue_flag_dropped: { bus: "voice", files: ["voice/vo_blue_flag_dropped.mp3"], priority: 1, prompt: "\"Blue flag dropped!\"" },
  vo_red_flag_returned: { bus: "voice", files: ["voice/vo_red_flag_returned.mp3"], priority: 1, prompt: "\"Red flag returned.\"" },
  vo_blue_flag_returned: { bus: "voice", files: ["voice/vo_blue_flag_returned.mp3"], priority: 1, prompt: "\"Blue flag returned.\"" },
  vo_red_scores: { bus: "voice", files: ["voice/vo_red_scores.mp3"], priority: 2, prompt: "\"Red team scores!\"" },
  vo_blue_scores: { bus: "voice", files: ["voice/vo_blue_scores.mp3"], priority: 2, prompt: "\"Blue team scores!\"" },
  vo_overtime: { bus: "voice", files: ["voice/vo_overtime.mp3"], priority: 2, prompt: "\"Overtime! Next capture wins!\"" },
  vo_red_wins: { bus: "voice", files: ["voice/vo_red_wins.mp3"], priority: 3, prompt: "\"Red team wins!\"" },
  vo_blue_wins: { bus: "voice", files: ["voice/vo_blue_wins.mp3"], priority: 3, prompt: "\"Blue team wins!\"" },

  // ── music (ElevenLabs Music) ─────────────────────────────────
  music_menu: { bus: "music", files: ["music/music_menu.mp3"], loop: true, volume: 0.6, prompt: "chill chiptune menu loop, 90 bpm, seamless loop" },
  music_battle: { bus: "music", files: ["music/music_battle.mp3"], loop: true, volume: 0.5, prompt: "energetic chiptune battle loop, 140 bpm, driving drums, seamless loop" },
  music_victory: { bus: "music", files: ["music/music_victory.mp3"], loop: true, volume: 0.6, prompt: "upbeat celebratory chiptune loop, short" },
};

/** Every file path the manifest refers to, deduplicated. */
export function manifestFiles(manifest = AUDIO_MANIFEST) {
  return [...new Set(Object.values(manifest).flatMap((s) => s.files))];
}
