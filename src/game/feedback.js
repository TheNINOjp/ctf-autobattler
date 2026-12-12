// One place that turns game events into what the player sees and hears.
// The simulation only calls feedback.emit("unit_hit", {...}); it never touches pixelfx or audio directly,
// which keeps it deterministic and easy to run headless (e.g. on a PvP server).

/**
 * event -> what to play. Each entry can have:
 *   fx     effect name from FxLayer's EFFECTS (or a function (data) => [name, opts] | null)
 *   sfx    audio slot (or a function (data) => slot)
 *   voice  announcer slot (or a function (data) => slot)
 */
export const FEEDBACK = {
  countdown: { sfx: "countdown_tick", voice: (d) => `vo_${d.n}` },
  match_start: { sfx: "match_start", voice: "vo_fight" },
  unit_spawn: { fx: "spawn", sfx: "unit_spawn" },
  unit_attack: { sfx: "unit_attack" },
  unit_hit: { fx: (d) => [d.crit ? "crit" : "hit", { flip: d.fromRight }], sfx: (d) => (d.crit ? "unit_crit" : "unit_hit") },
  unit_death: { fx: "death", sfx: "unit_death" },
  flag_pickup: { fx: "flag_pickup", sfx: "flag_pickup", voice: (d) => `vo_${d.flagTeam}_flag_taken` },
  flag_drop: { fx: (d) => ["flag_drop", { life: d.returnIn }], sfx: "flag_drop", voice: (d) => `vo_${d.flagTeam}_flag_dropped` },
  flag_return: { fx: "spawn", sfx: "flag_return", voice: (d) => `vo_${d.flagTeam}_flag_returned` },
  flag_capture: { fx: "flag_capture", sfx: "flag_capture", voice: (d) => `vo_${d.team}_scores` },
  overtime: { sfx: "countdown_tick", voice: "vo_overtime" },
  victory: { fx: "victory", sfx: "victory", voice: (d) => `vo_${d.team}_wins` },
};

export class Feedback {
  /** @param {{ fx?: import("../fx/FxLayer.js").FxLayer, audio?: import("../audio/AudioManager.js").AudioManager, width?: number }} o */
  constructor({ fx, audio, width = 480 }) {
    this.fx = fx;
    this.audio = audio;
    this.width = width;
  }

  /** data usually has { x, y, team }; x also pans the sound left/right. Returns the effect it started, if any. */
  emit(event, data = {}) {
    const entry = FEEDBACK[event];
    if (!entry) return null;
    const pick = (v) => (typeof v === "function" ? v(data) : v);

    let effect = null;
    if (entry.fx && this.fx) {
      const chosen = pick(entry.fx);
      const [name, extra] = Array.isArray(chosen) ? chosen : [chosen, {}];
      if (name) effect = this.fx.spawn(name, { x: data.x, y: data.y, team: data.team, ...extra });
    }
    if (this.audio) {
      const pan = data.x != null ? (data.x / this.width) * 1.2 - 0.6 : 0;
      const sfx = pick(entry.sfx);
      if (sfx) this.audio.play(sfx, { pan });
      const voice = pick(entry.voice);
      if (voice) this.audio.play(voice);
    }
    return effect;
  }
}
