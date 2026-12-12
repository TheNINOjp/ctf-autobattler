// A small, deterministic capture-the-flag auto-battle. Placeholder rules so the effects and sounds
// have something to react to; swap in the real game design later.
//
// Everything random comes from the match seed, and the sim only reports what happened through
// `emit(event, data)`, so the same seed + same inputs always plays out the same (handy for PvP replays).

export const W = 480;
export const H = 270;
const FIELD_TOP = 40;
const FIELD_BOTTOM = 250;
const SCORE_TO_WIN = 3;
const RESPAWN = 4;
export const FLAG_RETURN = 10; // a dropped flag goes home on its own after this long
const MATCH_TIME = 180; // then the higher score wins; a tie goes to overtime, where the next capture wins

export const TEAMS = {
  red: { color: "#e0453a", dark: "#7a1c1c", base: { x: 48, y: 145 }, dir: 1 },
  blue: { color: "#3a8ee0", dark: "#1c3f7a", base: { x: W - 48, y: 145 }, dir: -1 },
};

/** Unit archetypes. Auto-battler drafting would pick from these. */
export const CLASSES = {
  runner: { hp: 60, speed: 46, range: 10, damage: 8, cooldown: 0.7, crit: 0.1, role: "attack" },
  brute: { hp: 120, speed: 30, range: 12, damage: 16, cooldown: 1.1, crit: 0.15, role: "defend" },
  archer: { hp: 50, speed: 36, range: 60, damage: 7, cooldown: 0.9, crit: 0.2, role: "support" },
};

const DEFAULT_ROSTER = ["runner", "runner", "brute", "archer"];

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Match {
  constructor({ seed = 1, rosters = { red: DEFAULT_ROSTER, blue: DEFAULT_ROSTER }, emit = () => {} } = {}) {
    this.rand = rng(seed);
    this.emit = emit;
    this.time = 0;
    this.phase = "countdown"; // countdown -> playing -> over
    this.clock = MATCH_TIME; // seconds of play left
    this.overtime = false;
    this.countdown = 3;
    this.score = { red: 0, blue: 0 };
    this.winner = null;
    this.flags = {};
    this.units = [];
    let id = 0;
    for (const [team, t] of Object.entries(TEAMS)) {
      this.flags[team] = { team, x: t.base.x, y: t.base.y, carrier: null, home: true, droppedAt: 0 };
      rosters[team].forEach((cls, i) => {
        const c = CLASSES[cls];
        this.units.push({
          id: id++, team, cls, ...c, maxHp: c.hp,
          x: t.base.x + t.dir * 14, y: t.base.y + (i - 1.5) * 22,
          alive: true, respawnAt: 0, nextAttack: 0, target: null, hurt: 0,
        });
      });
    }
  }

  enemyOf(team) {
    return team === "red" ? "blue" : "red";
  }

  update(dt) {
    this.time += dt;
    if (this.phase === "countdown") {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after > 0) this.emit("countdown", { n: after });
      if (this.countdown <= 0) {
        this.phase = "playing";
        this.emit("match_start", {});
      }
      return;
    }
    if (this.phase === "over") return;
    this.clock = Math.max(0, this.clock - dt);
    if (this.clock === 0 && !this.overtime) {
      if (this.score.red !== this.score.blue) return this.#win(this.score.red > this.score.blue ? "red" : "blue");
      this.overtime = true;
      this.emit("overtime", {});
    }

    for (const u of this.units) {
      u.hurt = Math.max(0, u.hurt - dt);
      if (!u.alive) {
        if (this.time >= u.respawnAt) this.#respawn(u);
        continue;
      }
      this.#think(u);
      this.#move(u, dt);
      this.#fight(u);
    }
    this.#flags();
  }

  #respawn(u) {
    const base = TEAMS[u.team].base;
    Object.assign(u, { alive: true, hp: u.maxHp, x: base.x + TEAMS[u.team].dir * 10, y: base.y + (this.rand() - 0.5) * 40 });
    this.emit("unit_spawn", { x: u.x, y: u.y, team: u.team });
  }

  /** Pick where to go: carry the flag home, chase our flag's thief, grab theirs, or guard. */
  #think(u) {
    const mine = this.flags[u.team], theirs = this.flags[this.enemyOf(u.team)];
    const base = TEAMS[u.team].base;
    if (theirs.carrier === u) u.goal = base;
    else if (mine.carrier) u.goal = mine.carrier;
    else if (!mine.home && u.role !== "attack") u.goal = mine;
    else if (u.role === "defend") u.goal = { x: base.x + TEAMS[u.team].dir * 70, y: base.y };
    else u.goal = theirs.carrier ?? theirs;

    // anyone close enough to hit becomes the target, otherwise keep walking
    let best = null, bestD = Infinity;
    for (const e of this.units) {
      if (!e.alive || e.team === u.team) continue;
      const d = dist(u, e);
      if (d < bestD) (best = e), (bestD = d);
    }
    // runners and flag carriers only swing at what's in reach and keep running; others go looking for a fight
    const runs = u.role === "attack" || theirs.carrier === u;
    u.runs = runs;
    u.target = best && bestD < (runs ? u.range : Math.max(u.range, 50)) ? best : null;
  }

  #move(u, dt) {
    const carrying = this.flags[this.enemyOf(u.team)].carrier === u;
    const to = u.runs || !u.target ? u.goal : dist(u, u.target) > u.range ? u.target : null;
    if (!to) return;
    const dx = to.x - u.x, dy = to.y - u.y, d = Math.hypot(dx, dy);
    if (d < 1) return;
    const sp = u.speed * (carrying ? 1.1 : 1) * dt;
    u.x += (dx / d) * Math.min(sp, d);
    u.y = Math.max(FIELD_TOP, Math.min(FIELD_BOTTOM, u.y + (dy / d) * Math.min(sp, d)));
  }

  #fight(u) {
    const e = u.target;
    if (!e || dist(u, e) > u.range + 2 || this.time < u.nextAttack) return;
    u.nextAttack = this.time + u.cooldown;
    const crit = this.rand() < u.crit;
    const dmg = Math.round(u.damage * (crit ? 2 : 1) * (0.85 + this.rand() * 0.3));
    this.emit("unit_attack", { x: u.x, y: u.y, team: u.team, cls: u.cls });
    e.hp -= dmg;
    e.hurt = 0.15;
    this.emit("unit_hit", { x: e.x, y: e.y - 6, team: e.team, damage: dmg, crit, fromRight: u.x > e.x });
    if (e.hp <= 0) this.#kill(e);
  }

  #kill(u) {
    u.alive = false;
    u.respawnAt = this.time + RESPAWN;
    this.emit("unit_death", { x: u.x, y: u.y, team: u.team });
    for (const f of Object.values(this.flags))
      if (f.carrier === u) {
        f.carrier = null;
        f.droppedAt = this.time;
        this.emit("flag_drop", { x: f.x, y: f.y, flagTeam: f.team, team: f.team, returnIn: FLAG_RETURN });
      }
  }

  #flags() {
    for (const f of Object.values(this.flags)) {
      const home = TEAMS[f.team].base;
      if (f.carrier) {
        f.x = f.carrier.x;
        f.y = f.carrier.y - 12;
        continue;
      }
      if (!f.home && this.time - f.droppedAt > FLAG_RETURN) this.#returnFlag(f);
      for (const u of this.units) {
        if (!u.alive || dist(u, f) > 8) continue;
        if (u.team !== f.team) {
          f.carrier = u;
          f.home = false;
          this.emit("flag_pickup", { x: f.x, y: f.y, team: u.team, flagTeam: f.team });
          break;
        }
        if (!f.home) {
          this.#returnFlag(f);
          break;
        }
      }
    }
    // a carrier scores by reaching their own base while their own flag is home (in overtime, even if it isn't)
    for (const [team, t] of Object.entries(TEAMS)) {
      const enemyFlag = this.flags[this.enemyOf(team)];
      const c = enemyFlag.carrier;
      if (c && (this.flags[team].home || this.overtime) && dist(c, t.base) < 10) {
        this.score[team]++;
        this.emit("flag_capture", { x: t.base.x, y: t.base.y, team });
        enemyFlag.carrier = null;
        this.#returnFlag(enemyFlag, true);
        if (this.score[team] >= SCORE_TO_WIN || this.overtime) return this.#win(team);
      }
    }
  }

  #win(team) {
    this.phase = "over";
    this.winner = team;
    this.emit("victory", { x: W / 2, y: H / 2 + 40, team });
  }

  #returnFlag(f, silent = false) {
    const home = TEAMS[f.team].base;
    Object.assign(f, { x: home.x, y: home.y, home: true, carrier: null });
    if (!silent) this.emit("flag_return", { x: f.x, y: f.y, flagTeam: f.team, team: f.team });
  }
}
