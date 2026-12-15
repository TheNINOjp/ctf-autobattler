// Match flow for Banner Rush: a fixed shop with unlocks, units placed in zones on the field, roguelike card picks,
// the random defense layout and the AI opponent. One Match holds two Players.
// Each round: nextRound() (income, a shared 3-card draw), both players plan and pick a card,
// then makeBattle(), run it, then endRound().

import { Battle, GameMap, Unit, UNITS, SHOP_UNITS, STATIC, CFG, MW, GW, mirror, makeRng, enemyOf, ABILITIES, DEFAULT_ABILITY, STRONG_VS } from "./sim.js";

export const POOL_COPIES = 6; // legacy; the shop is fixed now
export const UNLOCK_COST = 3; // gold to add a new unit type mid-match
export const START_TYPES = 3; // unit types in the free starting lineup
export const BOARD_MAX = 8;
/** Upgrading a unit on the field: ★ -> ★★ and ★★ -> ★★★. */
export const upgradeCost = (b) => (b.star >= 3 ? null : b.star === 1 ? Math.max(2, 2 * UNITS[b.cls].cost) : Math.max(4, 3 * UNITS[b.cls].cost));

// ── zones you drop units into (red side; blue mirrors) ───────
export const ZONES = {
  north: { x: 205, y: 175, r: 46, label: "North lane", kind: "lane" },
  anvil: { x: 222, y: 285, r: 40, label: "Anvil", kind: "lane" },
  south: { x: 205, y: 395, r: 46, label: "South lane", kind: "lane" },
  high: { x: 160, y: 68, r: 46, label: "High road", kind: "lane" },
  flank: { x: 46, y: 168, r: 28, label: "Flank teleporter", kind: "flank" },
  defend: { x: 92, y: 300, r: 58, label: "Defend", kind: "defend" },
  gulch: { x: 232, y: 482, r: 44, label: "Gulch", kind: "gulch" },
};
const SLOT_OFF = [[0, 0], [-18, -16], [-18, 16], [18, -16], [18, 16], [0, -30], [0, 30]];
const HOLD_SPOTS = [[136, 280], [128, 238], [128, 322], [92, 236], [92, 324], [136, 190]];
const PERCH = { high: [[260, 80], [300, 85]], defend: [[110, 330], [100, 230]] };
export const isRaider = (cls) => cls === "dasher" || cls === "breacher";
export const isRanged = (cls) => cls === "lancer" || cls === "arcwright";
const GUARDS = ["bulwark", "warden", "interceptor"]; // units that hold a flag against raiders

/** What a unit does in a zone: {order, route, lane, text}. */
export function roleFor(cls, zone) {
  const z = ZONES[zone];
  if (z.kind === "flank") return { order: "flank", route: "north", lane: null, text: "Flank by drop pod" };
  if (z.kind === "gulch") return isRaider(cls) ? { order: "raid", route: "gulch", lane: "gulch", text: "Raid through the Gulch" } : { order: "hold", route: "gulch", lane: null, post: true, text: "Guard the Gulch" };
  if (z.kind === "defend") return isRanged(cls) ? { order: "overwatch", route: "north", lane: null, text: "Overwatch the base" } : { order: "hold", route: "north", lane: null, text: "Hold the flag" };
  if (isRaider(cls)) return { order: "raid", route: zone, lane: zone, text: `Raid: ${z.label}` };
  if (isRanged(cls) && zone === "high") return { order: "overwatch", route: "high", lane: null, text: "Overwatch from the ridge" };
  return { order: "escort", route: zone, lane: zone, text: `Escort: ${z.label}` };
}

// ── roguelike cards (both players choose from the same three) ─
export const CARDS = {
  overclock: { type: "tactic", name: "Overclock", text: "All your units start with a 150-energy jet tank this round." },
  slipstream: { type: "tactic", name: "Slipstream", text: "Boost pads on your half give +50% this round." },
  early_drop: { type: "tactic", name: "Early Drop", text: "Your flank pods land at 4 s instead of 6 s this round." },
  static_ground: { type: "tactic", name: "Static Ground", text: "A stasis field sits on the enemy's way out of your base for the first 8 s." },
  lane_strike: { type: "callin", name: "Lane Strike", text: "At 12, 27 and 42 s: a warning ring on the enemy carrier, then a blast that can knock the flag loose." },
  supply_drop: { type: "callin", name: "Supply Drop", text: "At 25 s your whole team heals half its HP and refills jets." },
  speed_field: { type: "callin", name: "Speed Field", text: "Your units run 15% faster this round." },
  turret: { type: "building", name: "Turret", text: "A fixed gun on a spot you choose, for the rest of the match. Chips raiders, never slows them. Max 2." },
  mortar: { type: "building", name: "Base Mortar", text: "A mortar pit on a spot you choose in your base, for the rest of the match. Slow long-range shells." },
  pad: { type: "building", name: "Boost Pad", text: "An extra pad aimed at the enemy, on a spot you choose, for the rest of the match. Max 2." },
  bridge: { type: "building", name: "Gulch Bridge", text: "A ramp from the south lane into the Gulch on your half: a new escape route." },
};
// when nothing in the set fits (say, a free-unit set with a full squad), the player takes 2 gold instead
CARDS.pass = { type: "pass", name: "Take 2 gold", text: "Nothing in this set fits your squad, so take 2 gold instead." };
for (const k of SHOP_UNITS) CARDS[`unit_${k}`] = { type: "unit", cls: k, name: `Free ${k[0].toUpperCase()}${k.slice(1)}`, text: "One free unit of this type, placed this round. It doesn't unlock the type in the shop." };
export const TYPE_NAME = { tactic: "Power-up · this round", callin: "Power-up · this round", building: "Building · all match", unit: "Free unit", pass: "Nothing fits" };
/** Each round deals one themed set: free units, then buildings, then power-ups, and around again. */
export const SET_ORDER = ["unit", "building", "power"];
export const SET_NAME = { unit: "Free unit", building: "Building", power: "Power-up" };

// Where each building may go (red half; blue mirrors). You choose the spot when you take the card.
export const BUILD_SPOTS = {
  turret: [[200, 230], [200, 340], [200, 285], [120, 140], [120, 420]],
  mortar: [[58, 280], [90, 170], [90, 400]],
  pad: [[200, 175, 1], [200, 395, 1], [262, 285, 1]],
};
export const BUILD_MAX = { turret: 2, pad: 2, mortar: 1 };

const STYLES = {
  speed: { want: { dasher: 5, breacher: 4, rigger: 4, lancer: 3, bulwark: 2, interceptor: 2, warden: 1, arcwright: 1 }, raiders: 4, flank: 1, cap: 8, upgrade: false, abil: ["sprint", "second_wind", "slick", "blast_jump", "hunter", "long_barrel", "boost_pad", "pad_crew", "jet_fuel", "quick_wells", "snare_darts", "drag_round", "rapid_battery", "armored"], routes: ["north", "south", "high", "gulch"], cards: ["speed_field", "slipstream", "pad", "bridge", "early_drop", "overclock", "supply_drop", "lane_strike", "turret", "mortar", "static_ground"], titan: false },
  control: { want: { bulwark: 5, warden: 4, interceptor: 4, arcwright: 3, lancer: 3, dasher: 3, rigger: 1, breacher: 1 }, raiders: 1, flank: 1, cap: 6, gulchGuard: true, upgrade: true, abil: ["phase_skin", "armored", "anchor", "bodyguard", "gravity_well", "stasis_field", "tether", "long_leash", "spotter", "heavy_round", "concussion_shell", "tar_shell", "field_medic"], routes: ["anvil", "south", "north"], cards: ["mortar", "turret", "lane_strike", "static_ground", "supply_drop", "overclock", "early_drop", "bridge", "pad", "speed_field", "slipstream"], titan: true },
  // test-only: an all-in Dasher rush, used by scripts/swarm-check.mjs
  swarm: { want: { dasher: 9, breacher: 0, rigger: 0, lancer: 1, bulwark: 0, interceptor: 0, warden: 0, arcwright: 0 }, raiders: 6, flank: 2, cap: 8, upgrade: false, abil: ["sprint", "second_wind"], routes: ["north", "south", "high", "gulch", "anvil"], cards: ["speed_field", "slipstream", "early_drop", "overclock", "supply_drop", "pad", "bridge", "lane_strike", "turret", "mortar", "static_ground"], titan: false },
  balanced: { want: { dasher: 4, bulwark: 4, lancer: 3, interceptor: 3, rigger: 3, breacher: 3, warden: 3, arcwright: 2 }, raiders: 2, flank: 1, cap: 7, gulchGuard: true, upgrade: true, abil: ["phase_skin", "blast_jump", "repulsor_bash", "shockwave", "gravity_well", "tether", "drag_round", "concussion_shell", "cluster", "boost_pad", "knockout"], routes: ["north", "south", "anvil", "high"], cards: ["turret", "lane_strike", "supply_drop", "mortar", "early_drop", "pad", "static_ground", "overclock", "speed_field", "bridge", "slipstream"], titan: true },
};
export const AI_STYLES = Object.keys(STYLES).filter((k) => k !== "swarm");

// random static defenses (red half; blue mirrors)
const SENTRY_SLOTS = [[330, 230], [330, 345], [250, 150], [250, 415], [440, 200], [440, 370]];
const BARRIER_SLOTS = [
  [[9, 20], [10, 20], [11, 20]], [[23, 20], [24, 20], [25, 20]], [[12, 30], [13, 30], [14, 30]],
  [[21, 30], [22, 30], [23, 30]], [[16, 17], [17, 17], [18, 17]], [[18, 17], [19, 17], [20, 17]],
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

let BID = 0;
export class Player {
  constructor(team, { style = "balanced", human = false, seed = 1 } = {}) {
    this.team = team;
    this.human = human;
    this.style = style;
    this.rng = makeRng(seed);
    this.gold = 4;
    this.board = [];
    this.unlocked = new Set();
    this.mortars = []; this.turrets = []; this.pads = []; this.bridge = false;
    this.pendingBuild = null;
    this.abilities = { ...DEFAULT_ABILITY };
    this.callin = null;
    this.tactic = null;
    this.card = null;
    this.routeFail = {};
    this.picks = [];
  }

  // ── shop: a fixed list of unit types; unlocked types cost their base price ──
  countOf(cls) { return this.board.filter((b) => b.cls === cls).length; }
  canBuy(cls) {
    return this.unlocked.has(cls) && UNITS[cls].cost <= this.gold && this.board.length < BOARD_MAX;
  }
  /** Buy one unit of an unlocked type. zone: where it was dropped (null = pick a sensible zone). */
  buy(cls, zone = null) {
    if (!this.canBuy(cls)) return null;
    this.gold -= UNITS[cls].cost;
    return this.addUnit(cls, zone);
  }
  canUnlock(cls) { return SHOP_UNITS.includes(cls) && !this.unlocked.has(cls) && this.gold >= UNLOCK_COST; }
  unlock(cls) {
    if (!this.canUnlock(cls)) return false;
    this.gold -= UNLOCK_COST;
    this.unlocked.add(cls);
    return true;
  }
  /** The free starting lineup: these types are unlocked and one of each starts on the field. */
  setLineup(types) {
    this.unlocked = new Set(types.slice(0, START_TYPES));
    this.board = [];
    for (const k of this.unlocked) this.addUnit(k);
  }
  addUnit(k, zone = null) {
    let z = zone && this.zoneOk(zone) ? zone : this.defaultZone(k);
    if (!this.zoneOk(z)) z = this.overflowZone(k);
    const b = { id: ++BID, cls: k, star: 1, spent: UNITS[k].cost, zone: z };
    this.board.push(b);
    return { added: b };
  }
  defaultZone(cls) {
    if (isRaider(cls)) {
      const count = (z) => this.board.filter((b) => b.zone === z && isRaider(b.cls)).length;
      return ["north", "south", "anvil"].sort((a, c) => count(a) - count(c))[0];
    }
    if (cls === "lancer") return "high";
    if (cls === "rigger") {
      const r = this.board.find((b) => isRaider(b.cls) && ZONES[b.zone].kind === "lane");
      return r ? r.zone : "north";
    }
    return "defend";
  }
  /** Where a unit goes when the Defend zone is full: ranged units to the ridge, others escort the busiest raid lane. */
  overflowZone(cls) {
    if (isRanged(cls)) return "high";
    const lanes = ["north", "south", "anvil"].map((z) => [z, this.board.filter((b) => b.zone === z && isRaider(b.cls)).length]);
    return lanes.sort((a, c) => c[1] - a[1])[0][0];
  }
  zoneOk(zone) {
    if (!ZONES[zone]) return false;
    if (zone === "flank") return this.board.filter((b) => b.zone === "flank").length < 2;
    if (zone === "defend" && CFG.defendMax) return this.board.filter((b) => b.zone === "defend").length < CFG.defendMax;
    return true;
  }
  /** Units placed in an earlier round are committed: they can't be moved or sold, only upgraded. */
  lockBoard() { for (const b of this.board) b.fixed = true; }
  move(id, zone) {
    const b = this.board.find((x) => x.id === id);
    if (!b || b.fixed || b.zone === zone || !this.zoneOk(zone)) return false;
    b.zone = zone;
    return true;
  }
  sell(id) {
    const i = this.board.findIndex((b) => b.id === id);
    if (i < 0) return 0;
    const b = this.board[i];
    if (b.fixed) return 0;
    const refund = b.spent;
    this.gold += refund;
    this.board.splice(i, 1);
    return refund;
  }
  built(kind) { return kind === "turret" ? this.turrets : kind === "pad" ? this.pads : this.mortars; }
  /** Spot indexes still open for a building kind. */
  freeSpots(kind) {
    const have = this.built(kind);
    return BUILD_SPOTS[kind].map((p, i) => i).filter((i) => !have.some((q) => q[0] === BUILD_SPOTS[kind][i][0] && q[1] === BUILD_SPOTS[kind][i][1]))
      .filter((i) => kind === "pad" || !this.turrets.concat(this.mortars).some((q) => Math.hypot(q[0] - BUILD_SPOTS[kind][i][0], q[1] - BUILD_SPOTS[kind][i][1]) < 30));
  }
  placeBuilding(i) {
    const kind = this.pendingBuild;
    if (!kind || !this.freeSpots(kind).includes(i)) return false;
    this.built(kind).push(BUILD_SPOTS[kind][i]);
    this.pendingBuild = null;
    return true;
  }
  canUpgrade(b) { const c = upgradeCost(b); return c != null && this.gold >= c; }
  upgrade(id) {
    const b = this.board.find((x) => x.id === id);
    if (!b || !this.canUpgrade(b)) return false;
    const c = upgradeCost(b);
    this.gold -= c; b.spent += c; b.star++;
    return true;
  }
  setAbility(cls, key) {
    if (!ABILITIES[cls]?.some(([k]) => k === key)) return false;
    this.abilities[cls] = key;
    return true;
  }

  // ── cards ──────────────────────────────────────────────────
  canPick(card, choices = null) {
    if (card === "pass") return !choices || !choices.some((c) => c !== "pass" && this.canPick(c));
    if (CARDS[card]?.type === "unit") return this.board.length < BOARD_MAX;
    if (BUILD_MAX[card]) return this.built(card).length < BUILD_MAX[card] && this.freeSpots(card).length > 0;
    if (card === "bridge") return !this.bridge;
    return true;
  }
  pick(card) {
    if (this.card || !this.canPick(card)) return false;
    this.card = card;
    this.picks.push(card);
    const t = CARDS[card].type;
    if (t === "tactic") this.tactic = card;
    else if (t === "callin") this.callin = card;
    else if (BUILD_MAX[card]) this.pendingBuild = card; // placed on a spot of the player's choice
    else if (card === "bridge") this.bridge = true;
    else if (t === "pass") this.gold += 2;
    else if (t === "unit") { const r = this.addUnit(CARDS[card].cls); r.added.spent = 0; this.freeUnit = r.added.id; }
    return true;
  }

  startPlan() {
    this.callin = null; this.tactic = null; this.card = null; this.freeUnit = null;
  }

  // ── AI ─────────────────────────────────────────────────────
  aiPickCard(choices) {
    const pref = STYLES[this.style].cards;
    const want = this.want ?? STYLES[this.style].want;
    const rank = (c) => (CARDS[c].type === "unit" ? -(want[CARDS[c].cls] - 1.2 * this.countOf(CARDS[c].cls)) : pref.indexOf(c));
    const ok = choices.filter((c) => this.canPick(c)).sort((a, b) => rank(a) - rank(b));
    if (ok.length) this.pick(ok[0]);
    else this.pick("pass");
    if (this.card && CARDS[this.card].type === "unit") this.aiZones();
    if (this.pendingBuild) {
      const free = this.freeSpots(this.pendingBuild);
      this.placeBuilding(free[Math.floor(this.rng() * free.length)]);
    }
  }

  /** Pre-match: pick one ability per unit type, leaning on the drafter's style. */
  aiSetup() {
    const st = STYLES[this.style];
    // each AI gets a per-match taste on top of its style, so lineups differ from match to match
    this.taste = Object.fromEntries(SHOP_UNITS.map((k) => [k, this.rng() * 2.5]));
    const w = (k) => (st.want[k] + this.taste[k]) ** 2;
    const draw = (list) => {
      let r = this.rng() * list.reduce((a, k) => a + w(k), 0);
      for (const k of list) if ((r -= w(k)) <= 0) return k;
      return list[list.length - 1];
    };
    // one raider and one flag guard, then the rest drawn by weight (not just the top picks)
    const lineup = [draw(SHOP_UNITS.filter(isRaider)), draw(GUARDS)];
    while (lineup.length < START_TYPES) lineup.push(draw(SHOP_UNITS.filter((k) => !isRaider(k) && !lineup.includes(k))));
    this.setLineup(lineup);
    const lean = STYLES[this.style].abil;
    for (const [cls, list] of Object.entries(ABILITIES)) {
      const keys = list.map(([k]) => k);
      const liked = keys.filter((k) => lean.includes(k));
      this.abilities[cls] = liked.length && this.rng() < 0.75 ? this.rng.choice(liked) : this.rng.choice(keys);
    }
  }

  aiPlan(pool, rnd) {
    const st = STYLES[this.style];
    const saving = false;
    // scout: weigh types that counter what the enemy fielded last round
    const foe = this.foe?.board ?? [];
    const want = {};
    for (const k of SHOP_UNITS) {
      const hits = foe.filter((b) => STRONG_VS[k]?.includes(b.cls)).length;
      const threat = foe.filter((b) => STRONG_VS[b.cls]?.includes(k)).length;
      want[k] = st.want[k] + (this.taste?.[k] ?? 0) + Math.min(4, Math.max(0, hits - 1.5) * 0.9) - Math.min(2, threat * 0.4);
    }
    this.want = want;
    const byWant = [...SHOP_UNITS].sort((a, b) => want[b] - want[a]);
    // unlock one new type now and then, when there's gold to also field it
    // facing a raider rush, grow the squad past the style's usual size to fit counters
    const cap = foe.filter((b) => isRaider(b.cls)).length >= 4 ? BOARD_MAX : st.cap;
    if (rnd >= 2 && this.board.length < cap) {
      const pickU = byWant.find((k) => !this.unlocked.has(k) && want[k] >= 3);
      const urgent = pickU && want[pickU] >= 5;
      if (pickU && this.gold >= UNLOCK_COST + UNITS[pickU].cost + (urgent ? 0 : 1) && (urgent || this.rng() < 0.6)) this.unlock(pickU);
    }
    // each copy already fielded makes another of that type less appealing, so squads mix
    const fresh = (c) => want[c] - 1.2 * this.countOf(c);
    while (!saving && this.board.length < cap) {
      const k = [...SHOP_UNITS].sort((a, b) => fresh(b) - fresh(a)).find((c) => this.canBuy(c) && (want[c] >= 3 || this.board.length < 3));
      if (!k) break;
      this.buy(k);
    }
    const pref = ["dasher", "breacher", "interceptor", "bulwark", "lancer", "arcwright", "warden", "rigger"];
    if (!saving && (st.upgrade || this.board.length >= cap)) {
      for (let pass = 0; pass < 2; pass++) {
        for (const b of [...this.board].sort((a, c) => pref.indexOf(a.cls) - pref.indexOf(c.cls))) this.upgrade(b.id);
      }
    }
    this.aiZones();
  }

  aiZones() {
    const base = STYLES[this.style];
    // facing a raider rush: keep fewer raiders home-bound and post a Gulch guard
    const rush = (this.foe?.board ?? []).filter((b) => isRaider(b.cls)).length >= 4;
    const st = rush ? { ...base, raiders: Math.min(base.raiders, 2), gulchGuard: true } : base;
    const routes = st.routes.filter((r) => (this.routeFail[r] || 0) < 2);
    const rs = routes.length ? routes : st.routes;
    let raiders = 0, flank = 0;
    const pref = ["dasher", "breacher", "interceptor", "rigger", "bulwark", "warden", "lancer", "arcwright"];
    let firstLane = null;
    // committed units keep their zone; count them first so new ones fill the gaps
    for (const b of this.board) if (b.fixed && isRaider(b.cls) && ["north", "south", "anvil", "high", "gulch", "flank"].includes(b.zone)) {
      raiders++; if (b.zone === "flank") flank++; else firstLane ??= b.zone;
    }
    for (const b of this.board) if (!b.fixed) b.zone = null;
    for (const b of [...this.board].sort((a, c) => pref.indexOf(a.cls) - pref.indexOf(c.cls))) {
      if (b.fixed) continue;
      const k = b.cls;
      if (isRaider(k) && raiders < st.raiders + 2) {
        if (flank < st.flank && raiders >= 1) { b.zone = "flank"; flank++; }
        else { b.zone = rs[raiders % rs.length]; firstLane ??= b.zone; }
        raiders++;
      } else if (isRaider(k) || k === "rigger") b.zone = firstLane ?? "north";
      else if (k === "lancer") b.zone = "high";
      else { b.zone = this.zoneOk("defend") ? "defend" : isRanged(k) ? "high" : firstLane ?? "north"; }
    }
    if (st.gulchGuard && this.board.length >= 5) {
      const g = !this.board.some((b) => b.zone === "gulch" && !isRaider(b.cls)) && this.board.find((b) => !b.fixed && b.zone === "defend" && !isRanged(b.cls));
      if (g) g.zone = "gulch";
    }
  }

  /** Where each board unit stands at the start of a battle (world coords for this team). */
  layoutPositions() {
    const pos = new Map();
    const byZone = {};
    for (const b of this.board) (byZone[b.zone] ??= []).push(b);
    for (const [zone, list] of Object.entries(byZone)) {
      const z = ZONES[zone];
      let holds = 0, perches = 0, slot = 0;
      for (const b of list) {
        const role = roleFor(b.cls, zone);
        let p;
        if (role.order === "hold" && !role.post) p = HOLD_SPOTS[holds++ % HOLD_SPOTS.length];
        else if (role.order === "overwatch") { const s = PERCH[zone === "high" ? "high" : "defend"]; p = s[perches++ % s.length]; }
        else { const o = SLOT_OFF[slot++ % SLOT_OFF.length]; p = [z.x + o[0], z.y + o[1]]; }
        pos.set(b.id, mirror(p, this.team));
      }
    }
    return pos;
  }

  /** Board entries -> sim Units for one battle. */
  makeUnits(layout) {
    const units = [];
    const pos = this.layoutPositions();
    for (const b of this.board) {
      const role = roleFor(b.cls, b.zone);
      units.push(new Unit({ team: this.team, cls: b.cls, order: role.order, route: role.route, lane: role.lane, star: b.star, gear: 0, ab: this.abilities[b.cls], home: pos.get(b.id), uid: `${this.team[0]}_${b.cls}${b.id}` }));
    }
    this.mortars.forEach((p, i) => units.push(new Unit({ team: this.team, cls: "mortar", order: "static", home: mirror(p, this.team), uid: `${this.team[0]}_mortar${i}` })));
    this.turrets.forEach((p, i) => units.push(new Unit({ team: this.team, cls: "turret", order: "static", home: mirror(p, this.team), uid: `${this.team[0]}_turret${i}` })));
    layout.sentries.forEach((p, i) => units.push(new Unit({ team: this.team, cls: "sentry", order: "static", home: mirror(p, this.team), uid: `${this.team[0]}_sentry${i}` })));
    return units;
  }
}

export class Match {
  constructor({ seed = (Math.random() * 2 ** 31) | 0, aiStyle = "balanced" } = {}) {
    this.seed = seed;
    this.cardRng = makeRng(seed * 31 + 7);
    this.layout = randomLayout(makeRng(seed * 13 + 5));
    this.pool = Object.fromEntries(SHOP_UNITS.map((k) => [k, POOL_COPIES]));
    this.players = {
      red: new Player("red", { human: true, seed: seed * 7 + 1 }),
      blue: new Player("blue", { style: aiStyle, seed: seed * 7 + 2 }),
    };
    this.players.red.foe = this.players.blue; this.players.blue.foe = this.players.red;
    this.score = { red: 0, blue: 0 };
    this.round = 0;
    this.lastCaps = { red: 0, blue: 0 };
    this.history = [];
    this.winner = null;
    this.cards = [];
    this.players.blue.aiSetup();
    this.players.red.setLineup(["dasher", "bulwark", "lancer"]); // default until the player picks
  }

  get sudden() { return this.round === 5; }

  drawCards() {
    const r = this.cardRng;
    const of = (type) => Object.keys(CARDS).filter((k) => CARDS[k].type === type);
    const power = [...of("tactic"), ...of("callin")];
    this.set = this.sudden ? "power" : SET_ORDER[(this.round - 1) % SET_ORDER.length];
    if (this.set === "unit") return r.sample(of("unit"), 3);
    if (this.set === "building") return r.sample(of("building"), 3);
    return r.sample(power, 3);
  }

  /** Start the Plan phase of the next round: pay income, roll shops, draw the shared cards, let the AI plan. */
  nextRound() {
    this.round++;
    if (this.round > 1) {
      for (const t of ["red", "blue"]) {
        const o = enemyOf(t);
        this.players[t].gold += 6 + 2 * this.lastCaps[t] + (this.score[t] < this.score[o] ? 1 : 0);
      }
    }
    this.cards = this.drawCards();
    const ai = this.players.blue, me = this.players.red;
    if (this.sudden) {
      for (const p of [me, ai]) { p.callin = null; p.tactic = null; p.card = null; }
      ai.aiZones();
    } else {
      me.startPlan();
      ai.startPlan();
      ai.aiPlan(this.pool, this.round);
    }
    ai.aiPickCard(this.cards);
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
    for (const t of ["red", "blue"]) this.players[t].lockBoard();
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
