// Match flow for Banner Rush: shop, board, orders, gold sinks, the random defense layout and the AI opponent.
// One Match holds two Players. Each round: plan() for both, then makeBattle(), run it, then endRound().

import { Battle, GameMap, Unit, UNITS, SHOP_UNITS, STATIC, CFG, MW, GW, mirror, makeRng, enemyOf } from "./sim.js";

export const POOL_COPIES = 6;
export const BOARD_MAX = 5;
export const SINKS = {
  titan: { cost: 7, name: "Titan", text: "Slow heavy walker with a long lobbed cannon and a stomp. Can't carry. 1 per team, from round 3." },
  mortar: { cost: 4, name: "Base mortar", text: "Fixed pit at the back of your base. Slow long-range shells. Stays all match." },
  turret: { cost: 3, name: "Turret", text: "Fixed gun near your gates. Chips raiders, never slows them. Max 2." },
  pad: { cost: 2, name: "Boost pad", text: "Extra pad at your ramp exit, aimed at the enemy. Max 2." },
  bridge: { cost: 3, name: "Gulch bridge", text: "Ramp from the south lane into the Gulch on your half: a new escape route." },
  gear: { cost: 2, name: "Gear", text: "+25% HP and +15% damage on one unit (max 2 each). Costs 1 more each time." },
  promote: { cost: 6, name: "Promote", text: "Turn a ★★ unit into ★★★." },
};
export const CALLINS = {
  lane_strike: { cost: 3, name: "Lane strike", text: "At 12, 27 and 42 s: a 1.2 s warning ring on the enemy carrier (or nearest raider), then a blast that can knock the flag loose." },
  supply_drop: { cost: 2, name: "Supply drop", text: "At 25 s: your whole team heals half its HP and refills jets." },
  speed_field: { cost: 2, name: "Speed field", text: "Your units run 15% faster this round." },
};
export const TACTICS = {
  overclock: { name: "Overclock", text: "All units start with a 150-energy jet tank." },
  slipstream: { name: "Slipstream", text: "Boost pads on your half give +50%." },
  early_drop: { name: "Early Drop", text: "Your flank pods land 2 s sooner (4 s)." },
  static_ground: { name: "Static Ground", text: "A stasis field on your pad exit for the first 8 s." },
};
export const ORDERS = {
  raid: "Raid: go for the enemy flag along a route",
  flank: "Flank: drop pod into the Gulch at 6 s (max 2)",
  escort: "Escort: follow your nearest raider or carrier",
  hold: "Hold: guard your flag",
  overwatch: "Overwatch: take high ground and shoot (ranged only)",
};
export const ROUTE_NAMES = { north: "North lane", south: "South lane", anvil: "Anvil", high: "High road" };

const STYLES = {
  speed: { want: { dasher: 5, breacher: 4, rigger: 4, lancer: 3, bulwark: 2, interceptor: 2, warden: 1, arcwright: 1 }, raiders: 3, flank: 1, routes: ["north", "south", "high"], tactic: ["slipstream", "early_drop", "overclock"], wish: ["speed_field", "pad", "gear", "bridge", "pad", "promote", "lane_strike", "titan"] },
  control: { want: { bulwark: 5, warden: 4, interceptor: 4, arcwright: 3, lancer: 3, dasher: 3, rigger: 1, breacher: 1 }, raiders: 1, flank: 1, routes: ["anvil", "south", "north"], tactic: ["static_ground", "overclock", "early_drop"], wish: ["mortar", "titan", "turret", "lane_strike", "gear", "turret", "promote"] },
  balanced: { want: { dasher: 4, bulwark: 4, lancer: 3, interceptor: 3, rigger: 3, breacher: 3, warden: 3, arcwright: 2 }, raiders: 2, flank: 1, routes: ["north", "south", "anvil", "high"], tactic: ["static_ground", "slipstream", "early_drop"], wish: ["titan", "turret", "supply_drop", "gear", "mortar", "pad", "promote", "lane_strike"] },
};
export const AI_STYLES = Object.keys(STYLES);

const HOLD_OFF = [[40, 0], [45, -40], [45, 40], [125, 5], [95, -105], [95, 115]];
const OW_SPOTS = { lancer: [[260, 80], [300, 85]], arcwright: [[110, 330], [100, 230]] };
export const TURRET_SLOTS = [[200, 230], [200, 340]];
export const PAD_SLOTS = [[200, 175, 1], [200, 395, 1]];
export const MORTAR_SPOT = [58, 280];
export const TITAN_SPOT = [640, 285];

// random static defenses (red half; blue mirrors)
const SENTRY_SLOTS = [[330, 230], [330, 345], [250, 150], [250, 415], [440, 200], [440, 370]];
const BARRIER_SLOTS = [
  [[9, 20], [10, 20], [11, 20]], [[23, 20], [24, 20], [25, 20]], [[12, 30], [13, 30], [14, 30]],
  [[21, 30], [22, 30], [23, 30]], [[16, 16], [17, 16], [18, 16]], [[18, 16], [19, 16], [20, 16]],
];
const POOL_SLOTS = [[520, 170, 34], [520, 400, 34], [330, 285, 30]];
const SURGE_SLOTS = [[330, 175], [330, 395], [450, 140], [450, 420], [300, 285]];

export function randomLayout(rng) {
  const sentries = rng.sample(SENTRY_SLOTS, rng.choice([1, 1, 2]));
  const bars = rng.sample([...BARRIER_SLOTS.keys()], rng.choice([1, 2, 2]));
  const barriers = [];
  for (const i of bars) for (const [r, c] of BARRIER_SLOTS[i]) barriers.push([r, c], [r, GW - 1 - c]);
  let pools = [];
  if (rng() < 0.6) {
    const p = rng.choice(POOL_SLOTS);
    pools = p[0] === 520 ? [p] : [p, [MW - p[0], p[1], p[2]]];
  }
  const surges = [];
  for (const [x, y] of rng.sample(SURGE_SLOTS, rng.choice([1, 2]))) surges.push([x, y, 1], [MW - x, y, -1]);
  return { sentries, barriers, pools, surges };
}

export function defaultOrder(cls) {
  if (cls === "dasher" || cls === "breacher") return { order: "raid", route: "north" };
  if (cls === "lancer" || cls === "arcwright") return { order: "overwatch", route: "north" };
  if (cls === "rigger") return { order: "escort", route: "north" };
  return { order: "hold", route: "north" };
}
export const canOverwatch = (cls) => cls === "lancer" || cls === "arcwright";

let BID = 0;
export class Player {
  constructor(team, { style = "balanced", human = false, seed = 1 } = {}) {
    this.team = team;
    this.human = human;
    this.style = style;
    this.rng = makeRng(seed);
    this.gold = 6;
    this.board = [];
    this.shop = [];
    this.locked = false;
    this.titan = false; this.mortar = false; this.turrets = []; this.pads = []; this.bridge = false;
    this.gearBought = 0;
    this.callin = null;
    this.tactic = null;
    this.tacticChoices = [];
    this.routeFail = {};
    this.spent = {};
  }

  // ── shop ───────────────────────────────────────────────────
  roll(pool) {
    for (const k of this.shop) if (k) pool[k]++;
    this.shop = [];
    for (let i = 0; i < 5; i++) {
      const avail = Object.keys(pool).filter((k) => pool[k] > 0);
      if (!avail.length) break;
      const k = this.rng.choice(avail);
      pool[k]--;
      this.shop.push(k);
    }
  }
  reroll(pool) {
    if (this.gold < 1) return false;
    this.gold--;
    this.roll(pool);
    return true;
  }
  canBuy(i) {
    const k = this.shop[i];
    if (!k || UNITS[k].cost > this.gold) return false;
    return this.board.length < BOARD_MAX || this.board.some((b) => b.cls === k && b.star < 3);
  }
  buy(i) {
    if (!this.canBuy(i)) return null;
    const k = this.shop[i];
    this.gold -= UNITS[k].cost;
    this.shop[i] = null;
    return this.addUnit(k);
  }
  addUnit(k) {
    const have = this.board.find((b) => b.cls === k && b.star === 1);
    if (have) {
      have.copies++;
      if (have.copies >= 3) { have.star = 2; return { merged: have }; }
      return { added: have };
    }
    const b = { id: ++BID, cls: k, star: 1, copies: 1, gear: 0, ...defaultOrder(k) };
    if (b.order === "raid") {
      const raids = this.board.filter((x) => x.order === "raid").length;
      b.route = ["north", "south", "anvil", "high"][raids % 4];
    }
    this.board.push(b);
    return { added: b };
  }
  sell(id, pool) {
    const i = this.board.findIndex((b) => b.id === id);
    if (i < 0) return;
    const b = this.board[i];
    const copies = b.star === 1 ? b.copies : b.star === 2 ? 3 : 3;
    this.gold += UNITS[b.cls].cost * copies;
    pool[b.cls] += copies;
    this.board.splice(i, 1);
  }

  // ── gold sinks ─────────────────────────────────────────────
  sinkCost(item) {
    if (item === "gear") return 2 + this.gearBought;
    return (SINKS[item] || CALLINS[item]).cost;
  }
  canSink(item, rnd, sudden = false) {
    if (sudden && !CALLINS[item]) return false;
    const cost = this.sinkCost(item);
    if (cost > this.gold) return false;
    switch (item) {
      case "titan": return !this.titan && rnd >= 3;
      case "mortar": return !this.mortar;
      case "turret": return this.turrets.length < 2;
      case "pad": return this.pads.length < 2;
      case "bridge": return !this.bridge;
      case "gear": return this.board.some((b) => b.gear < 2);
      case "promote": return this.board.some((b) => b.star === 2);
      default: return CALLINS[item] ? !this.callin : false;
    }
  }
  buySink(item, rnd, target = null, sudden = false) {
    if (!this.canSink(item, rnd, sudden)) return false;
    const cost = this.sinkCost(item);
    if (item === "gear") {
      const b = this.board.find((x) => x.id === target && x.gear < 2) || this.board.filter((x) => x.gear < 2).sort((a, c) => a.gear - c.gear)[0];
      if (!b) return false;
      b.gear++;
      this.gearBought++;
    } else if (item === "promote") {
      const b = this.board.find((x) => x.id === target && x.star === 2) || this.board.find((x) => x.star === 2);
      if (!b) return false;
      b.star = 3;
    } else if (item === "titan") this.titan = true;
    else if (item === "mortar") this.mortar = true;
    else if (item === "turret") this.turrets.push(TURRET_SLOTS[this.turrets.length]);
    else if (item === "pad") this.pads.push(PAD_SLOTS[this.pads.length]);
    else if (item === "bridge") this.bridge = true;
    else this.callin = item;
    this.gold -= cost;
    this.spent[item] = (this.spent[item] || 0) + cost;
    return true;
  }

  startPlan(pool, rnd) {
    this.callin = null;
    if (!this.locked) this.roll(pool);
    this.locked = false;
    const keys = Object.keys(TACTICS);
    this.tacticChoices = this.rng.sample(keys, 3);
    this.tactic = this.tacticChoices[0];
  }

  // ── AI ─────────────────────────────────────────────────────
  aiPlan(pool, rnd) {
    const st = STYLES[this.style];
    let earlySinks = rnd >= 3 && this.board.length >= BOARD_MAX;
    const saving = earlySinks && !this.titan && st.wish.slice(0, 2).includes("titan") && this.gold < SINKS.titan.cost + 2;
    if (saving) earlySinks = false;
    if (earlySinks) {
      const keep = Math.min(3, this.gold);
      this.gold -= keep;
      this.aiSinks(rnd, false, false);
      this.gold += keep;
    }
    let rerolls = 0;
    while (!saving) {
      let bought = false;
      const order = this.shop.map((k, i) => [k, i]).filter(([k]) => k).sort((a, b) => st.want[b[0]] - st.want[a[0]]);
      for (const [k, i] of order) {
        const have = this.board.some((b) => b.cls === k);
        if (this.canBuy(i) && (st.want[k] >= 3 || this.board.length < 3 || have)) {
          this.buy(i);
          bought = true;
          break;
        }
      }
      if (!bought) {
        if (this.gold >= 2 && rerolls < 2 && this.board.length < BOARD_MAX) { this.reroll(pool); rerolls++; continue; }
        break;
      }
    }
    if (!earlySinks) this.aiSinks(rnd, false, true);
    else if (!this.callin) for (const c of Object.keys(CALLINS)) if (this.buySink(c, rnd)) break;
    this.tactic = this.rng.choice(st.tactic);
    this.aiOrders();
  }

  aiSinks(rnd, sudden, leftover) {
    const st = STYLES[this.style];
    if (!sudden && this.board.length < BOARD_MAX && rnd < 3) return;
    for (const item of st.wish) {
      if (sudden && !CALLINS[item]) continue;
      if (item === "titan" && !this.titan && rnd >= 3 && this.gold < SINKS.titan.cost && this.style !== "speed" && !sudden) break;
      this.buySink(item, rnd, null, sudden);
    }
    if (leftover && !this.callin) for (const c of ["lane_strike", "supply_drop", "speed_field"]) if (this.buySink(c, rnd, null, sudden)) break;
  }

  aiOrders() {
    const st = STYLES[this.style];
    const routes = st.routes.filter((r) => (this.routeFail[r] || 0) < 2);
    const rs = routes.length ? routes : st.routes;
    let raiders = 0, flank = 0;
    const pref = ["dasher", "breacher", "interceptor", "rigger", "bulwark", "warden", "lancer", "arcwright"];
    for (const b of [...this.board].sort((a, c) => pref.indexOf(a.cls) - pref.indexOf(c.cls))) {
      const k = b.cls;
      if ((k === "dasher" || k === "breacher") && raiders < st.raiders) {
        if (flank < st.flank && raiders >= 1) { b.order = "flank"; flank++; }
        else { b.order = "raid"; b.route = rs[raiders % rs.length]; }
        raiders++;
      } else if (k === "dasher" || k === "breacher" || k === "rigger") b.order = "escort";
      else if (canOverwatch(k)) b.order = "overwatch";
      else b.order = "hold";
    }
  }

  /** Board entries -> sim Units for one battle. */
  makeUnits(layout) {
    const units = [];
    let holds = 0;
    const ows = {};
    for (const b of this.board) {
      let home = null;
      if (b.order === "overwatch" && canOverwatch(b.cls)) {
        const spots = OW_SPOTS[b.cls];
        home = spots[(ows[b.cls] || 0) % spots.length];
        ows[b.cls] = (ows[b.cls] || 0) + 1;
      } else if (b.order === "hold") {
        const o = HOLD_OFF[holds++ % HOLD_OFF.length];
        home = [Math.min(140, CFG.standX + o[0]), 280 + o[1]];
      }
      units.push(new Unit({ team: this.team, cls: b.cls, order: b.order === "overwatch" && !canOverwatch(b.cls) ? "hold" : b.order, route: b.route, star: b.star, gear: b.gear, home: home ? mirror(home, this.team) : null, uid: `${this.team[0]}_${b.cls}${b.id}` }));
    }
    if (this.titan) units.push(new Unit({ team: this.team, cls: "titan", order: "siege", home: mirror(TITAN_SPOT, this.team), uid: `${this.team[0]}_titan` }));
    if (this.mortar) units.push(new Unit({ team: this.team, cls: "mortar", order: "static", home: mirror(MORTAR_SPOT, this.team), uid: `${this.team[0]}_mortar` }));
    this.turrets.forEach((p, i) => units.push(new Unit({ team: this.team, cls: "turret", order: "static", home: mirror(p, this.team), uid: `${this.team[0]}_turret${i}` })));
    layout.sentries.forEach((p, i) => units.push(new Unit({ team: this.team, cls: "sentry", order: "static", home: mirror(p, this.team), uid: `${this.team[0]}_sentry${i}` })));
    return units;
  }
}

export class Match {
  constructor({ seed = (Math.random() * 2 ** 31) | 0, aiStyle = "balanced" } = {}) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.layout = randomLayout(makeRng(seed * 13 + 5));
    this.pool = Object.fromEntries(SHOP_UNITS.map((k) => [k, POOL_COPIES]));
    this.players = {
      red: new Player("red", { human: true, seed: seed * 7 + 1 }),
      blue: new Player("blue", { style: aiStyle, seed: seed * 7 + 2 }),
    };
    this.score = { red: 0, blue: 0 };
    this.round = 0;
    this.lastCaps = { red: 0, blue: 0 };
    this.history = [];
    this.winner = null;
    this.players.red.board.push({ id: ++BID, cls: "dasher", star: 1, copies: 1, gear: 0, order: "raid", route: "north" });
    this.players.blue.board.push({ id: ++BID, cls: "dasher", star: 1, copies: 1, gear: 0, order: "raid", route: "north" });
  }

  get sudden() { return this.round === 5; }

  /** Start the Plan phase of the next round: pay income, roll shops, let the AI plan. */
  nextRound() {
    this.round++;
    if (this.round > 1) {
      for (const t of ["red", "blue"]) {
        const o = enemyOf(t);
        this.players[t].gold += 5 + 2 * this.lastCaps[t] + (this.score[t] < this.score[o] ? 1 : 0);
      }
    }
    const ai = this.players.blue, me = this.players.red;
    if (this.sudden) {
      me.callin = null; ai.callin = null; me.tactic = null; ai.tactic = null;
      ai.aiSinks(this.round, true, true);
      ai.aiOrders();
    } else {
      me.startPlan(this.pool, this.round);
      ai.startPlan(this.pool, this.round);
      ai.aiPlan(this.pool, this.round);
    }
  }

  makeBattle(emit) {
    const units = [...this.players.red.makeUnits(this.layout), ...this.players.blue.makeUnits(this.layout)];
    const block = units.filter((u) => STATIC.has(u.cls)).map((u) => [Math.floor(u.home[1] / 16), Math.floor(u.home[0] / 16)]);
    const bridges = ["red", "blue"].filter((t) => this.players[t].bridge);
    const map = new GameMap({ barriers: this.layout.barriers, bridges, block });
    const extraPads = [...this.layout.surges];
    for (const t of ["red", "blue"]) for (const [x, y, d] of this.players[t].pads) { const [mx] = mirror([x, y], t); extraPads.push([mx, y, t === "red" ? d : -d]); }
    const r = this.players.red, b = this.players.blue;
    this.battle = new Battle({
      units, map, seed: this.seed * 100 + this.round, score: { ...this.score }, sudden: this.sudden,
      tactics: { red: r.tactic, blue: b.tactic }, callins: { red: r.callin, blue: b.callin },
      extraPads, pools: this.layout.pools, emit,
    });
    return this.battle;
  }

  /** After the battle: bank captures, decide whether the match is over. */
  endRound() {
    const caps = { ...this.battle.caps };
    for (const t of ["red", "blue"]) this.score[t] += caps[t];
    for (const u of this.battle.units) {
      if (u.team !== "blue" || u.order !== "raid") continue;
      const p = this.players.blue;
      p.routeFail[u.route] = u.stats.grabs === 0 ? (p.routeFail[u.route] || 0) + 1 : 0;
    }
    this.lastCaps = caps;
    const mvp = [...this.battle.units].filter((u) => !STATIC.has(u.cls)).sort((a, b) => score(b) - score(a))[0];
    const rec = { round: this.round, caps, score: { ...this.score }, mvp: mvp ? { uid: mvp.uid, team: mvp.team, cls: mvp.cls, stats: { ...mvp.stats } } : null };
    this.history.push(rec);
    if (this.score.red >= CFG.winCaps || this.score.blue >= CFG.winCaps || this.sudden || (this.round === 4 && this.score.red !== this.score.blue)) {
      this.winner = this.score.red > this.score.blue ? "red" : this.score.blue > this.score.red ? "blue" : "draw";
    }
    return rec;
  }
}

function score(u) {
  return u.stats.caps * 100 + u.stats.grabs * 20 + u.stats.kills * 15 + u.stats.returns * 15 + u.stats.dmg * 0.05;
}
