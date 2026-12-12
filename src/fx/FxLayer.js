// pixelfx glue: named game effects, team colors, and one frame that everything draws into.
//
//   const fx = new FxLayer(480, 270);
//   fx.spawn("hit", { x, y, team: "red", flip: true });
//   const beam = fx.spawn("flag_beam", { x, y, team: "blue" });  // loops until beam.stop()
//   each frame: fx.update(dt); fx.begin(); fx.drawBack(); ...your sprites...; fx.drawFront(); fx.present(ctx, bg);
//
// To use a different pixelfx effect, import it below and point a name at it. Browse them all at
// https://patch-gg.github.io/pixelfx/ (ids match src/fx/<category>/<name>.js in the package).

import { createFrame, clearFrame, createFx, composite } from "pixelfx";
import * as hitSpark from "pixelfx/fx/impacts/hit-spark";
import * as critHit from "pixelfx/fx/impacts/crit-hit";
import * as poof from "pixelfx/fx/spawn/poof";
import * as spawnPortal from "pixelfx/fx/spawn/spawn-portal";
import * as collectBurst from "pixelfx/fx/pickups/collect-burst";
import * as lootBeam from "pixelfx/fx/pickups/loot-beam";
import * as keyGlint from "pixelfx/fx/pickups/key-glint";
import * as cartoonPow from "pixelfx/fx/explosions/cartoon-pow";
import * as confetti from "pixelfx/fx/ui/confetti";
import * as damageNumber from "pixelfx/fx/ui/damage-number";

/** Game name -> pixelfx module (+ default options). `teamPalette` recolors it per team. */
export const EFFECTS = {
  hit: { mod: hitSpark },
  crit: { mod: critHit },
  death: { mod: poof },
  spawn: { mod: spawnPortal, teamPalette: true },
  flag_pickup: { mod: collectBurst, teamPalette: true },
  flag_beam: { mod: lootBeam, teamPalette: true, opts: { light: 0.7 } },
  flag_drop: { mod: keyGlint, teamPalette: true },
  flag_capture: { mod: cartoonPow },
  victory: { mod: confetti },
  damage: { mod: damageNumber },
};

/** Dark-to-bright ramps; pixelfx resamples them to each effect's palette length. */
export const TEAM_PALETTES = {
  red: ["#1a0508", "#4a0b12", "#8c1420", "#d42a2e", "#ff5a4a", "#ff9a86", "#ffd8cc", "#ffffff"],
  blue: ["#0a1030", "#142a66", "#1f4fae", "#2f86e6", "#5cc4ff", "#a8e8ff", "#e6fbff", "#ffffff"],
};

export class FxLayer {
  constructor(width, height) {
    this.w = width;
    this.h = height;
    this.frame = createFrame(width, height);
    this.image = new ImageData(width, height);
    this.live = new Set();
    this.seed = 1;
  }

  /**
   * Start an effect by game name. o: { x, y, team, flip, angle, seed, palette, ...the effect's own options }.
   * Returns the pixelfx instance; call .stop() to end a loop early.
   */
  spawn(name, o = {}) {
    const def = EFFECTS[name];
    if (!def) {
      console.warn(`[fx] unknown effect "${name}"`);
      return null;
    }
    const { team, life, ...rest } = o;
    const opts = { seed: this.seed++, ...def.opts, ...rest };
    if (def.teamPalette && team && !rest.palette) opts.palette = TEAM_PALETTES[team];
    const inst = createFx(def.mod, opts);
    inst.life = life ?? def.life ?? Infinity;
    this.live.add(inst);
    return inst;
  }

  update(dt) {
    for (const fx of this.live) {
      fx.update(dt);
      if (fx.t >= fx.life) fx.stop();
      if (fx.done()) this.live.delete(fx);
    }
  }

  begin() {
    clearFrame(this.frame);
  }

  drawBack() {
    for (const fx of this.live) fx.draw(this.frame, "back");
  }

  drawFront() {
    for (const fx of this.live) fx.draw(this.frame, "front");
  }

  /** Fill a solid rectangle into the frame (for placeholder sprites). color: "#rrggbb". */
  rect(x, y, w, h, color) {
    const c = hexToAbgr(color), f = this.frame;
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(f.w, Math.round(x + w)), y1 = Math.min(f.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) f.color.fill(c, yy * f.w + x0, yy * f.w + x1);
  }

  /** Composite color + light over a background color and blit to the canvas. */
  present(ctx, background = "#000000", shake = [0, 0]) {
    composite(this.frame, this.image.data, hexToAbgr(background));
    ctx.putImageData(this.image, Math.round(shake[0]), Math.round(shake[1]));
  }
}

/** "#rrggbb" -> the 0xAABBGGRR number pixelfx frames store. */
export function hexToAbgr(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff)) >>> 0;
}
