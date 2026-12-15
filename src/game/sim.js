// Banner Rush battle sim: a fixed-step physics sim of one Battle on Cinder Ridge v2.2.
// Ported from the Python playtest sim (design/cinder-ridge-v2/sim/sim.py) with the v2.2 tuning.
// Deterministic from a seed. It never touches rendering or audio: it reports what happens with emit().

export const DT = 1 / 30;
export const TILE = 16;
export const GW = 65, GH = 35;
export const MW = GW * TILE, MH = GH * TILE; // 1040 x 560
export const WALL = 9;

export const CFG = {
  battleLen: 60,
  respawnBase: 4, respawnPerCap: 1,
  podTime: 6, podUnfold: 1, podRedeployExtra: 3,
  friction: 0.3, glideFriction: 0.1,
  slopeAcc: 90, dropBonusPerLevel: 20,
  padBoost: 80,
  carrierCap: 1.0, // carrier top speed vs normal (was 0.85: carriers were caught too easily)
  flagReturn: 10,
  pushDrop: 150,
  speedScale: 1.25,
  standX: 110,
  spawn: [38, 395],
  grabSurge: 60, grabShield: 2.5, // grab shield: half damage, can't be knocked loose, slips through enemies
  winCaps: 3,
  titanRespawn: 12,
  strikeWarn: 1.2, strikeDmg: 50, strikeR: 40, strikePush: 150, strikeTimes: [12, 27, 42],
  supplyT: 25, speedField: 1.15,
  // counter bonus: flat vs most types; vs raiders it scales with pack size up to raiderCounterMult
  counterMult: 1.75, raiderCounterMult: 1.75,
  swarmFrom: 3, swarmStep: 0.25, // each raider a team fields past swarmFrom adds this share of the raider counter bonus to all its raiders
  raiderCounterLone: 0.15, // share of the raider counter bonus a lone raider takes (a pack of 4 takes all of it)
  carrierArmor: 0.8, // damage taken while carrying the flag
  perksFromStandOnly: false,
  perkPackMax: 99, // carrier perks only while at most this many raiders (carrier included) run together
  grabHealTo: 1, // grabbing the flag heals the carrier to at least this share of max HP
  carrierHitFloor: 0.85, // a flag carrier that gets hit slows to this share of its base speed (others: 0.6)
  grabSteady: true, // while the grab shield is up, pushes can't knock the flag loose and enemies don't block
  defendMax: 3, // most units a player may put in the Defend zone (0 = no limit), so locked defenses can't stack forever
};

export const STAR = { 1: 1.0, 2: 1.6, 3: 2.3 };
export const CAPS = { light: 2.8, medium: 2.4, heavy: 2.0, titan: 1.6, static: 0 };
export const MASS = { light: 1, medium: 2, heavy: 4, titan: 8, static: 1000 };
export const RADIUS = { light: 7, medium: 8, heavy: 10, titan: 14, static: 10 };

// cost, weight, hp, speed, weapon, interval, range, aim spread (deg)
export const UNITS = {
  dasher:      { cost: 2, weight: "light", hp: 60, speed: 50, weapon: "ricochet", interval: 0.8, range: 90, aim: 4 },
  breacher:    { cost: 3, weight: "medium", hp: 85, speed: 42, weapon: "pulse", interval: 1.4, range: 120, aim: 4 },
  bulwark:     { cost: 2, weight: "heavy", hp: 140, speed: 32, weapon: "grenade", interval: 1.6, range: 110, aim: 6 },
  warden:      { cost: 2, weight: "medium", hp: 80, speed: 42, weapon: "shard", interval: 1.2, range: 80, aim: 5 },
  interceptor: { cost: 3, weight: "medium", hp: 90, speed: 44, weapon: "needle", interval: 1.0, range: 90, aim: 4 },
  lancer:      { cost: 3, weight: "light", hp: 55, speed: 46, weapon: "lance", interval: 2.2, range: 240, aim: 1.2 },
  arcwright:   { cost: 3, weight: "heavy", hp: 110, speed: 32, weapon: "shell", interval: 3.0, range: 280, aim: 5 },
  rigger:      { cost: 2, weight: "medium", hp: 75, speed: 42, weapon: "canister", interval: 1.5, range: 100, aim: 5 },
  titan:       { cost: 7, weight: "titan", hp: 240, speed: 24, weapon: "cannon", interval: 5.0, range: 280, aim: 4 },
  turret:      { cost: 3, weight: "static", hp: 120, speed: 0, weapon: "dart", interval: 0.8, range: 130, aim: 4 },
  mortar:      { cost: 4, weight: "static", hp: 200, speed: 0, weapon: "mortar", interval: 4.0, range: 430, aim: 6 },
  sentry:      { cost: 0, weight: "static", hp: 50, speed: 0, weapon: "sdart", interval: 1.5, range: 100, aim: 4 },
};
// Counterplay: each unit deals bonus damage to the types it counters. A rough triangle:
// guards and splash beat raiders, raiders dive the back line, snipers and breachers crack heavies.
export const COUNTER_MULT = CFG.counterMult;
export const STRONG_VS = {
  dasher: ["lancer", "arcwright", "rigger"],
  breacher: ["bulwark", "warden", "turret"],
  bulwark: ["dasher", "breacher"],
  warden: ["dasher", "breacher"],
  interceptor: ["dasher", "lancer"],
  lancer: ["bulwark", "arcwright", "interceptor"],
  arcwright: ["dasher", "warden", "rigger"],
  rigger: ["interceptor"],
  turret: ["dasher"],
};
// Each unit type has 4 abilities; players pick one per type in the pre-match setup. The first is the default.
export const ABILITIES = {
  dasher: [
    ["phase_skin", "Phase Skin", "The first hit taken while carrying the flag passes through."],
    ["sprint", "Sprinter", "Runs 12% faster all the time."],
    ["slick", "Slick Exit", "Grabbing the flag leaves a 3 s stasis puddle that slows chasers."],
    ["second_wind", "Second Wind", "Respawns 2 s faster."],
  ],
  breacher: [
    ["blast_jump", "Blast Jump", "A +90 speed burst every 6 s while raiding."],
    ["demolition", "Demolition", "Pulse discs deal +60% damage to turrets, sentries and mortars."],
    ["knockout", "Knockout Disc", "Pulse discs push 60% harder: easier to knock carriers loose."],
    ["armored", "Plated", "+30% HP, 8% slower."],
  ],
  bulwark: [
    ["repulsor_bash", "Repulsor Bash", "A 180 push on one nearby enemy every 6 s."],
    ["bodyguard", "Bodyguard", "Allies within 50 px take 25% less damage."],
    ["anchor", "Anchor", "+20% HP and barely moves when pushed."],
    ["shockwave", "Shockwave", "The bash hits every enemy within 50 px, every 9 s."],
  ],
  warden: [
    ["gravity_well", "Gravity Well", "Pulls raiders into a well for 5 s. Every 12 s."],
    ["stasis_field", "Stasis Field", "A big field that strips extra speed for 6 s. Every 10 s."],
    ["quick_wells", "Quick Wells", "Small 3 s wells every 6 s."],
    ["shard_storm", "Shard Storm", "No wells, but fires 6 shards instead of 4."],
  ],
  interceptor: [
    ["tether", "Tether", "Leashes a fast target or carrier for 2.5 s. Every 9 s."],
    ["long_leash", "Long Leash", "Tethers from further away and holds for 4 s. Every 12 s."],
    ["hunter", "Carrier Hunter", "+40% damage against flag carriers."],
    ["snare_darts", "Snare Darts", "No tether, but every hit bleeds 15% of the target's speed."],
  ],
  lancer: [
    ["drag_round", "Drag Round", "Every 3rd bolt cuts the target's speed by 40%."],
    ["heavy_round", "Heavy Round", "+35% damage, fires 20% slower."],
    ["long_barrel", "Long Barrel", "+25% range."],
    ["spotter", "Spotter", "Hits mark the target: it takes 20% more damage from everyone for 3 s."],
  ],
  arcwright: [
    ["concussion_shell", "Concussion Shell", "Every 3rd shell knocks the flag loose."],
    ["cluster", "Cluster Shells", "+50% blast radius, 15% less damage."],
    ["tar_shell", "Tar Shell", "Every 3rd shell leaves a tar pool for 5 s that caps enemy speed."],
    ["rapid_battery", "Rapid Battery", "Fires 35% faster, 20% less damage."],
  ],
  rigger: [
    ["boost_pad", "Boost Pad", "Drops a boost pad on its lane and lobs heal canisters."],
    ["field_medic", "Field Medic", "No pad, but heals 60% more and twice as often."],
    ["jet_fuel", "Jet Fuel", "Drops a pad; allies within 80 px refill jets 3× faster."],
    ["pad_crew", "Pad Crew", "Drops boost pads on both the north and south lanes."],
  ],
};
export const DEFAULT_ABILITY = Object.fromEntries(Object.entries(ABILITIES).map(([k, v]) => [k, v[0][0]]));
const MODS = {
  sprint: { spd: 1.12 }, second_wind: { resp: -2 }, knockout: { push: 1.6 }, armored: { hp: 1.3, spd: 0.92 },
  anchor: { hp: 1.2, pushIn: 0.3 }, heavy_round: { dmg: 1.35, int: 1.2 }, long_barrel: { rng: 1.25 },
  cluster: { splash: 1.5, dmg: 0.85 }, rapid_battery: { int: 0.65, dmg: 0.8 }, field_medic: { heal: 1.6, healInt: 0.5 },
};
const BASE_MODS = { hp: 1, spd: 1, rng: 1, int: 1, dmg: 1, push: 1, splash: 1, pushIn: 1, resp: 0, heal: 1, healInt: 1 };

export const SHOP_UNITS = ["dasher", "breacher", "bulwark", "warden", "interceptor", "lancer", "arcwright", "rigger"];
export const STATIC = new Set(["turret", "mortar", "sentry"]);
export const NOCARRY = new Set(["titan", "turret", "mortar", "sentry"]);

// speed, gravity, damage, splash, push, lobbed, pellets
export const WEAPONS = {
  ricochet: [190, 0, 9, 6, 20, false, 1],
  pulse: [170, 0, 20, 16, 120, false, 1],
  grenade: [150, 220, 18, 18, 60, true, 1],
  shard: [130, 160, 4, 0, 10, false, 4],
  needle: [260, 30, 3, 0, 15, false, 3],
  lance: [340, 40, 24, 0, 40, false, 1],
  shell: [160, 300, 30, 26, 140, true, 1],
  canister: [140, 220, 6, 20, 0, true, 1],
  tether: [220, 120, 4, 0, 0, false, 1],
  dart: [230, 0, 7, 0, 0, false, 1],
  sdart: [230, 0, 5, 0, 0, false, 1],
  cannon: [170, 260, 26, 30, 120, true, 1],
  mortar: [110, 300, 24, 30, 90, true, 1],
};

// ── random numbers ───────────────────────────────────────────
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = () => next();
  r.uniform = (a, b) => a + (b - a) * next();
  r.gauss = (mu, sd) => {
    const u = Math.max(1e-9, next()), v = next();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  r.int = (n) => Math.floor(next() * n);
  r.choice = (arr) => arr[Math.floor(next() * arr.length)];
  r.sample = (arr, k) => {
    const a = arr.slice();
    const out = [];
    for (let i = 0; i < k && a.length; i++) out.push(a.splice(Math.floor(next() * a.length), 1)[0]);
    return out;
  };
  return r;
}

const hypot = Math.hypot;
export const mirror = (p, team) => (team === "red" ? [p[0], p[1]] : [MW - p[0], p[1]]);
export const enemyOf = (team) => (team === "red" ? "blue" : "red");

// ── map ──────────────────────────────────────────────────────
export const ROUTES = {
  north: [[200, 175], [520, 175], [840, 175]],
  south: [[200, 395], [520, 395], [840, 395]],
  anvil: [[200, 285], [330, 285], [520, 285], [720, 285], [840, 285]],
  high: [[110, 100], [880, 70], [935, 135]],
  flank: [[936, 472], [936, 405]],
  gulch: [[300, 485], [520, 490], [740, 485], [936, 472], [936, 405]],
};
export const POD = { red: [740, 480], blue: [300, 480] };
const EDGE_EXTRA = { walk: 0, drop: 0, jet1: 0.6, jet2: 1.2, vent: 0.2 };
const NB8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];

export const BASE_PADS = [
  [300, 175, 1], [740, 175, -1], [300, 395, 1], [740, 395, -1],
  [420, 205, 1], [620, 205, -1], [420, 370, 1], [620, 370, -1],
  [300, 100, 1], [740, 100, -1],
];

/** The terrain grid for one match: base map + random cover walls + bought bridges + fixed-gun cells. */
export class GameMap {
  constructor({ barriers = [], bridges = [], block = [] } = {}) {
    this.barriers = barriers;
    this.bridges = new Set(bridges);
    this.block = new Set(block.map(([r, c]) => r * GW + c));
    this.lv = new Float32Array(GW * GH);
    this.ramp = new Uint8Array(GW * GH);
    this.special = new Map();
    this.build();
    // cells that touch a wall or a cliff face cost a little more, so paths keep off corners
    this.pen = new Float32Array(GW * GH);
    for (let i = 0; i < GW * GH; i++) {
      if (this.lv[i] === WALL) continue;
      const r = Math.floor(i / GW), c = i % GW;
      let blocked = 0;
      for (const [dr, dc] of NB8) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= GH || cc < 0 || cc >= GW) continue;
        const b = rr * GW + cc;
        if (!this.edgeOk(i, b, false) && !this.edgeOk(b, i, false)) blocked++;
      }
      this.pen[i] = blocked ? 0.35 + 0.08 * blocked : 0;
    }
    this.nb = [];
    this.rev = Array.from({ length: GW * GH }, () => []);
    for (let i = 0; i < GW * GH; i++) {
      this.nb[i] = this.neighbors(i);
      for (const [b, kind, w] of this.nb[i]) this.rev[b].push([i, kind, w]);
    }
    this.fields = new Map();
  }

  build() {
    const { lv, ramp } = this;
    for (let r = 0; r < GH; r++) {
      for (let c = 0; c < GW; c++) {
        const x = c * TILE + 8, y = r * TILE + 8;
        let l;
        if (y < 120) l = 3;
        else if (y < 432) {
          if (c <= 8 || c >= 56) l = 2;
          else {
            l = 0;
            if (x >= 400 && x < 640 && y >= 240 && y < 330) l = 1;
          }
        } else if (y < 448) l = WALL;
        else l = -1;
        lv[r * GW + c] = l;
      }
    }
    const set = (r, c, l) => { ramp[r * GW + c] = 1; lv[r * GW + c] = l; };
    for (const rows of [[10, 11, 12], [23, 24, 25]]) for (const r of rows) for (const c of [9, 10, 11, 53, 54, 55]) set(r, c, 1);
    for (let r = 15; r < 21; r++) for (const c of [23, 24, 40, 41]) set(r, c, 0.5);
    for (const [r, c] of this.barriers) lv[r * GW + c] = WALL;
    for (const team of this.bridges) {
      const cols = team === "red" ? [22, 23, 24] : [40, 41, 42];
      for (const c of cols) for (const [r, l] of [[26, 0], [27, -0.5], [28, -1]]) set(r, c, l);
    }
    // side gates: base down into the Gulch
    for (const cols of [[5, 6, 7], [57, 58, 59]]) for (const c of cols) for (const [r, l] of [[26, 1.5], [27, 0.5], [28, -0.5]]) set(r, c, l);
    // links
    const link = (a, b, kind) => {
      const k = a[0] * GW + a[1];
      if (!this.special.has(k)) this.special.set(k, []);
      this.special.get(k).push([b[0] * GW + b[1], kind]);
    };
    for (const c of [12, 13, 51, 52]) { link([7, c], [6, c], "jet2"); link([6, c], [7, c], "drop"); }
    for (const c of [20, 21, 44, 45]) link([6, c], [7, c], "drop");
    for (const c of [13, 14, 50, 51]) link([28, c], [26, c], "vent");
  }

  cellOf(x, y) {
    const r = Math.min(GH - 1, Math.max(0, Math.floor(y / TILE)));
    const c = Math.min(GW - 1, Math.max(0, Math.floor(x / TILE)));
    return r * GW + c;
  }
  levelAt(x, y) { return this.lv[this.cellOf(x, y)]; }
  center(i) { return [(i % GW) * TILE + 8, Math.floor(i / GW) * TILE + 8]; }
  isRamp(i) { return this.ramp[i] === 1; }

  edgeOk(a, b, jets = true) {
    const la = this.lv[a], lb = this.lv[b];
    const sp = this.special.get(a);
    if (sp) for (const [t, kind] of sp) if (t === b) return kind;
    if (lb === WALL || la === WALL || this.block.has(b)) return null;
    const d = lb - la;
    if (Math.abs(d) <= 0.51 || ((this.ramp[a] || this.ramp[b]) && Math.abs(d) <= 1.01)) return "walk";
    if (d < 0) return -d <= 1.01 ? "drop" : null;
    if (d <= 1.01 && jets) return "jet1";
    return null;
  }

  neighbors(a) {
    const r = Math.floor(a / GW), c = a % GW;
    const out = [];
    for (const [dr, dc] of NB8) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr >= GH || cc < 0 || cc >= GW) continue;
      const b = rr * GW + cc;
      if (dr && dc) {
        if (!this.edgeOk(a, (r + dr) * GW + c) || !this.edgeOk(a, r * GW + c + dc)) continue;
      }
      const kind = this.edgeOk(a, b);
      if (kind) out.push([b, kind, (dr && dc ? 1.414 : 1) + this.pen[b]]);
    }
    const sp = this.special.get(a);
    if (sp) for (const [b, kind] of sp) if (Math.abs(Math.floor(b / GW) - r) > 1) out.push([b, kind, 2]);
    return out;
  }

  /** Dijkstra distance from every cell to the goal cell (cached). */
  fieldTo(goal, noJets = false) {
    const key = noJets ? -1 - goal : goal;
    let f = this.fields.get(key);
    if (f) return f;
    f = new Float64Array(GW * GH).fill(1e9);
    f[goal] = 0;
    const heap = new MinHeap();
    heap.push(0, goal);
    while (heap.size) {
      const [d, b] = heap.pop();
      if (d > f[b]) continue;
      for (const [a, kind, w] of this.rev[b]) {
        if (noJets && (kind === "jet1" || kind === "jet2")) continue;
        const nd = d + w + EDGE_EXTRA[kind];
        if (nd < f[a]) { f[a] = nd; heap.push(nd, a); }
      }
    }
    this.fields.set(key, f);
    return f;
  }

  /** True if a body of radius r can slide in a straight line from (x0,y0) to (x1,y1) on walk/drop edges. */
  clearLine(x0, y0, x1, y1, r) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    if (L < 1) return true;
    const px = -dy / L, py = dx / L;
    const n = Math.ceil(L / 4);
    for (const o of [0, r, -r]) {
      let prev = this.cellOf(x0 + px * o, y0 + py * o);
      if (o && prev !== this.cellOf(x0, y0) && !this.edgeOk(this.cellOf(x0, y0), prev, false)) return false;
      for (let i = 1; i <= n; i++) {
        const cell = this.cellOf(x0 + (dx * i) / n + px * o, y0 + (dy * i) / n + py * o);
        if (cell === prev) continue;
        if (!this.edgeOk(prev, cell, false)) return false;
        prev = cell;
      }
    }
    return true;
  }

  walkableGoal(x, y) {
    let cell = this.cellOf(x, y);
    if (this.lv[cell] === WALL) cell -= GW;
    return cell;
  }
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = [k[0], v[0]];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let m = i;
        const l = 2 * i + 1, r = l + 1;
        if (l < n && k[l] < (m === i ? lk : k[m])) m = l;
        if (r < n && k[r] < (m === i ? lk : k[m])) m = r;
        if (m === i) break;
        k[i] = k[m]; v[i] = v[m]; i = m;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

// ── entities ─────────────────────────────────────────────────
let UID = 0;
export class Unit {
  constructor({ team, cls, order = "hold", route = "north", star = 1, gear = 0, home = null, uid = null, lane = null, ab = null }) {
    this.uid = uid ?? `${team[0]}_${cls}${++UID}`;
    this.team = team; this.cls = cls; this.order = order; this.route = route;
    this.star = star; this.gear = gear; this.lane = lane;
    this.ab = ab ?? DEFAULT_ABILITY[cls] ?? null;
    this.m = { ...BASE_MODS, ...(MODS[this.ab] || {}) };
    this.markedUntil = 0;
    this.home = home ?? mirror(CFG.spawn, team);
    this.x = this.home[0]; this.y = this.home[1];
    this.vx = 0; this.vy = 0;
    this.hp = 0; this.maxhp = 0; this.alive = true; this.respawnAt = 0; this.unfoldUntil = 0;
    this.energy = 100; this.cd = 0; this.sigCd = 0; this.shots = 0;
    this.carrying = false; this.phaseUsed = false; this.wp = 0;
    this.tether = null; this.lastPad = -1; this.shieldUntil = 0; this.escape = false; this.escapeWp = 0; this.ringUsed = false;
    this.spdMult = 1; this.hurtT = -9; this.face = team === "red" ? 0 : Math.PI;
    this.stats = { dmg: 0, kills: 0, deaths: 0, grabs: 0, caps: 0, returns: 0, top: 0 };
  }
  get def() { return UNITS[this.cls]; }
  get weight() { return UNITS[this.cls].weight; }
  get isStatic() { return STATIC.has(this.cls); }
  get base() { return UNITS[this.cls].speed * CFG.speedScale * this.spdMult; }
  get mass() { return MASS[this.weight]; }
  get rad() { return RADIUS[this.weight]; }
  cap() { return CAPS[this.weight] * this.base * (this.carrying ? CFG.carrierCap : 1); }
  speed() { return hypot(this.vx, this.vy); }
}

class Flag {
  constructor(team, stand) {
    this.team = team; this.stand = stand;
    this.x = stand[0]; this.y = stand[1]; this.vx = 0; this.vy = 0;
    this.state = "home"; this.carrier = null; this.looseT = 0; this.noPick = new Map();
  }
}

// ── battle ───────────────────────────────────────────────────
export class Battle {
  /**
   * @param {object} o
   *   units: Unit[] (both teams), map: GameMap, seed, score: {red, blue} match score before this round,
   *   tactics: {red, blue}, callins: {red, blue}, extraPads: [[x,y,dir]], pools: [[x,y,r]], sudden: bool, emit(kind, data)
   */
  constructor({ units, map, seed = 1, score = { red: 0, blue: 0 }, tactics = {}, callins = {}, extraPads = [], pools = [], sudden = false, duel = false, emit = () => {} }) {
    this.duel = duel; // duel arena: no respawns, ends when one side is down (or at 60 s)
    this.rng = makeRng(seed);
    this.map = map;
    this.t = 0;
    this.units = units;
    this.shots = [];
    this.flags = { red: new Flag("red", [CFG.standX, 280]), blue: new Flag("blue", [MW - CFG.standX, 280]) };
    this.caps = { red: 0, blue: 0 };
    this.matchCaps = { ...score };
    this.tactics = { red: null, blue: null, ...tactics };
    this.callins = { red: null, blue: null, ...callins };
    this.sudden = sudden;
    this.emitFn = emit;
    this.events = [];
    this.fields = [];
    this.strikes = [];
    this.pads = BASE_PADS.map((p) => p.slice());
    this.over = false;
    this.orb = { red: new Unit({ team: "red", cls: "sentry", order: "static", uid: "r_orbital" }), blue: new Unit({ team: "blue", cls: "sentry", order: "static", uid: "b_orbital" }) };
    for (const u of units) {
      u.hp = u.maxhp = UNITS[u.cls].hp * STAR[u.star] * (1 + 0.25 * u.gear) * u.m.hp;
      u.alive = true; u.carrying = false; u.phaseUsed = false; u.wp = 0; u.escape = false; u.escapeWp = 0;
      u.energy = this.tactics[u.team] === "overclock" ? 150 : 100;
      u.cd = this.rng.uniform(0, 0.5); u.sigCd = this.rng.uniform(0, 2); u.tether = null;
      u.vx = u.vy = 0; u.spdMult = u.m.spd; u.shots = 0; u.lastPad = -1; u.markedUntil = 0;
      u.face = u.team === "red" ? 0 : Math.PI;
      u.stats = { dmg: 0, kills: 0, deaths: 0, grabs: 0, caps: 0, returns: 0, top: 0 };
      if (u.order === "flank") {
        u.alive = false;
        u.respawnAt = CFG.podTime - (this.tactics[u.team] === "early_drop" ? 2 : 0);
      } else {
        // everyone starts where they were placed in Plan; the Titan walks out from its base
        [u.x, u.y] = u.order === "siege" ? mirror([150, 285], u.team) : u.home;
      }
    }
    for (const [team, c] of Object.entries(this.callins)) {
      if (c === "speed_field") for (const u of units) if (u.team === team && !u.isStatic) u.spdMult *= CFG.speedField;
    }
    for (const p of extraPads) this.pads.push(p.slice(0, 3));
    for (const [x, y, r] of pools) this.fields.push({ kind: "tar", x, y, r, until: 1e9, team: null });
    for (const team of ["red", "blue"]) {
      if (this.tactics[team] === "static_ground") {
        const [x, y] = mirror([330, 285], team);
        this.fields.push({ kind: "stasis", x, y, r: 28, until: 8, team });
      }
    }
    for (const u of units) {
      if (u.cls !== "rigger" || u.ab === "field_medic") continue;
      const lanes = u.ab === "pad_crew" ? [175, 395] : [u.route !== "south" ? 175 : 395];
      for (const ly of lanes) {
        const [x, y] = mirror([380, ly], u.team);
        if (!this.pads.some((p) => p[0] === x && p[1] === y)) this.pads.push([x, y, u.team === "red" ? 1 : -1]);
      }
    }
    this.padUsed = new Map();
  }

  emit(kind, data = {}) {
    const e = { t: Math.round(this.t * 100) / 100, kind, ...data };
    this.events.push(e);
    this.emitFn(kind, e);
  }
  enemies(u) { return this.units.filter((v) => v.team !== u.team && v.alive); }
  friends(u) { return this.units.filter((v) => v.team === u.team && v.alive && v !== u); }
  stand(team) { return team === "red" ? [CFG.standX, 280] : [MW - CFG.standX, 280]; }

  los(x0, y0, x1, y1, alt) {
    const n = Math.floor(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 6) + 1;
    for (let i = 1; i < n; i++) {
      const l = this.map.levelAt(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
      if (l === WALL && alt < 2) return false;
      if (l !== WALL && l > alt) return false;
    }
    return true;
  }

  goalFor(u) {
    const ef = this.flags[enemyOf(u.team)], of = this.flags[u.team];
    const stand = this.stand(u.team);
    if (of.state === "loose" && hypot(of.x - u.x, of.y - u.y) < 220 && !u.carrying) return [of.x, of.y];
    if (u.carrying) {
      if (u.escape) {
        const pts = [mirror([MW - 100, 470], u.team), mirror([100, 470], u.team), mirror([100, 400], u.team)];
        while (u.escapeWp < pts.length) {
          const [wx, wy] = pts[u.escapeWp];
          if (hypot(wx - u.x, wy - u.y) < 26) u.escapeWp++;
          else return [wx, wy];
        }
      }
      return stand;
    }
    if (u.order === "raid" || u.order === "flank") {
      if (ef.state === "loose") return [ef.x, ef.y];
      if (ef.state === "carried") {
        if (of.state === "carried") return [of.carrier.x, of.carrier.y];
        const c = ef.carrier;
        return this.spread(u, c.x - (u.team === "red" ? 12 : -12), c.y, u.team === "red" ? 1 : -1, 0);
      }
      const route = ROUTES[u.order === "raid" ? u.route : "flank"];
      while (u.wp < route.length) {
        const [wx, wy] = mirror(route[u.wp], u.team);
        if (hypot(wx - u.x, wy - u.y) < 28) u.wp++;
        else {
          const [px, py] = u.wp ? mirror(route[u.wp - 1], u.team) : [u.x, u.y];
          return u.wp < route.length - 1 ? this.spread(u, wx, wy, wx - px, wy - py) : [wx, wy];
        }
      }
      return [ef.x, ef.y];
    }
    if (u.order === "hold") {
      // Gulch guards stay on post: they only jump a carrier that comes within reach of the Gulch
      if (of.state === "carried" && (u.route !== "gulch" || hypot(of.carrier.x - u.home[0], of.carrier.y - u.home[1]) < 220)) return [of.carrier.x, of.carrier.y];
      return u.home;
    }
    if (u.order === "escort") {
      if (of.state === "carried" && hypot(of.carrier.x - u.x, of.carrier.y - u.y) < 260) return [of.carrier.x, of.carrier.y];
      // 1) a teammate has the flag and is near: run beside it
      const carrier = this.friends(u).find((v) => v.carrying);
      if (carrier && hypot(carrier.x - u.x, carrier.y - u.y) < 360) return this.wingSpot(u, carrier);
      // 2) a raider in your own lane: run beside it
      let m = null, best = 1e9;
      for (const v of this.friends(u)) {
        if (v.order !== "raid" || (u.lane && v.route !== u.lane)) continue;
        const d = hypot(v.x - u.x, v.y - u.y);
        if (d < best) { best = d; m = v; }
      }
      // only run with a raider that is close; don't trek back to meet one that just respawned
      if (m && best < 200) return this.wingSpot(u, m);
      // 3) nobody close to escort: push up your own lane and hold midfield (never walk back to spawn)
      const route = ROUTES[u.lane] ?? ROUTES[u.route] ?? ROUTES.north;
      const [px, py] = mirror(route[Math.min(1, route.length - 1)], u.team);
      return [px + (u.team === "red" ? 70 : -70), py];
    }
    if (u.order === "siege") {
      if (of.state === "carried" && hypot(of.carrier.x - u.x, of.carrier.y - u.y) < 250) return [of.carrier.x, of.carrier.y];
      return u.home;
    }
    return u.home;
  }

  /** Raiders on the same route spread across the lane instead of running single file:
   *  each takes its own side offset, square to the direction of travel (centre, right, left, ...). */
  spread(u, x, y, dx, dy) {
    const mates = this.units.filter((v) => v.team === u.team && v.alive && !v.carrying && (v.order === "raid" || v.order === "flank") && v.route === u.route && v.order === u.order);
    if (mates.length < 2) return [x, y];
    mates.sort((a, b) => (a.uid < b.uid ? -1 : 1));
    const i = mates.indexOf(u);
    const off = [0, 18, -18, 32, -32, 9, -9, 25][i % 8];
    if (!off) return [x, y];
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    const lv = this.map.levelAt(x, y);
    for (const k of [1, 0.6, 0.3]) {
      const qx = x + nx * off * k, qy = y + ny * off * k;
      const l = this.map.levelAt(qx, qy);
      if (l !== WALL && Math.abs(l - lv) < 0.3) return [qx, qy];
    }
    return [x, y];
  }

  /** Where an escort should run next to a friendly runner: behind and off to one side of its motion. */
  wingSpot(u, m) {
    const sp = m.speed();
    let dx, dy;
    if (sp > 10) { dx = m.vx / sp; dy = m.vy / sp; } else { dx = u.team === "red" ? 1 : -1; dy = 0; }
    const side = (parseInt(u.uid.replace(/\D/g, ""), 10) || 0) % 2 ? 1 : -1;
    const x = m.x - dx * 30 - dy * side * 24, y = m.y - dy * 30 + dx * side * 24;
    const l = this.map.levelAt(x, y);
    return l === WALL || Math.abs(l - this.map.levelAt(m.x, m.y)) > 0.6 ? [m.x - dx * 34, m.y - dy * 34] : [x, y];
  }

  /** Duels: who (if anyone) this unit should stop and fight. Dashers never stop; carriers never stop. */
  engageTarget(u) {
    if (u.order === "duel") {
      let best = null, bd = 1e9;
      for (const v of this.enemies(u)) { const d = hypot(v.x - u.x, v.y - u.y); if (!v.isStatic && d < bd) { bd = d; best = v; } }
      return best;
    }
    if (u.cls === "dasher" || u.carrying || u.isStatic || u.cls === "titan" || u.order === "overwatch") return null;
    if (this.t < (u.engCheck || 0)) return u.eng && u.eng.alive ? u.eng : null;
    u.engCheck = this.t + 0.4;
    const ud = UNITS[u.cls];
    const reach = Math.min(220, Math.max(110, ud.range * u.m.rng * 1.1));
    const anchor = u.order === "hold" ? u.home : null;
    let best = null, bs = 1e9;
    for (const v of this.units) {
      if (v.team === u.team || !v.alive || v.isStatic) continue;
      const d = hypot(v.x - u.x, v.y - u.y);
      const keep = u.eng === v ? reach * 1.5 : reach;
      if (d > keep) continue;
      if (anchor && hypot(v.x - anchor[0], v.y - anchor[1]) > 170) continue;
      // raiders on a run only fight what is right in their way
      if ((u.order === "raid" || u.order === "flank") && d > 80) continue;
      const sc = d - (v.carrying ? 400 : 0) + (v.cls === "dasher" ? 60 : 0) - (u.eng === v ? 40 : 0);
      if (sc < bs) { bs = sc; best = v; }
    }
    u.eng = best;
    return best;
  }

  /** Spot to hold while fighting v: at a comfortable range, circling slowly. */
  duelSpot(u, v) {
    const pref = { bulwark: 26, warden: 60, interceptor: 66, breacher: 72, rigger: 80, lancer: 190, arcwright: 210 }[u.cls] ?? 70;
    let dx = u.x - v.x, dy = u.y - v.y;
    const d = hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const side = (parseInt(u.uid.replace(/\D/g, ""), 10) || 0) % 2 ? 1 : -1;
    const a = 0.55 * side; // strafe
    const rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
    return [v.x + rx * pref, v.y + ry * pref];
  }

  step() {
    if (this.over) return;
    const t = this.t;
    for (const u of this.units) {
      if (!u.alive && t >= u.respawnAt && !u.isStatic) {
        u.alive = true; u.hp = u.maxhp; u.vx = u.vy = 0; u.wp = 0; u.energy = 100; u.tether = null;
        if (u.order === "flank") {
          [u.x, u.y] = POD[u.team];
          u.unfoldUntil = t + CFG.podUnfold;
          this.emit("pod_land", { unit: u.uid, team: u.team, x: u.x, y: u.y });
        } else {
          [u.x, u.y] = u.order === "siege" ? mirror([150, 285], u.team) : mirror(CFG.spawn, u.team);
          if (t > 0.1) this.emit("unit_spawn", { unit: u.uid, team: u.team, x: u.x, y: u.y });
        }
      }
    }
    this.fields = this.fields.filter((f) => f.until > t);
    this.runCallins();
    for (const u of this.units) if (u.alive && !u.isStatic) this.thinkAndMove(u);
    this.collide();
    for (const u of this.units) if (u.alive && t >= u.unfoldUntil) this.combat(u);
    this.moveShots();
    this.flagLogic();
    this.t += DT;
    if (this.duel) {
      for (const tm of ["red", "blue"]) if (!this.units.some((u) => u.team === tm && u.alive && !u.isStatic)) { this.winnerTeam = enemyOf(tm); this.finish("duel"); }
      if (this.t >= 60) this.finish("time");
      return;
    }
    if (this.t >= CFG.battleLen && !this.sudden) this.finish("time");
    if (Math.max(this.matchCaps.red, this.matchCaps.blue) >= CFG.winCaps) this.finish("win");
    if (this.sudden && (this.caps.red || this.caps.blue)) this.finish("sudden");
    // Sudden Flag standoff breaker: at 60 s everyone runs 30% faster; at 150 s it's a draw
    if (this.sudden && !this.overdrive && this.t >= 60) {
      this.overdrive = true;
      for (const u of this.units) if (!u.isStatic) u.spdMult *= 1.3;
      this.emit("overdrive", {});
    }
    if (this.sudden && this.t >= 150) this.finish("time");
  }

  finish(why) {
    if (this.over) return;
    this.over = true;
    this.emit("battle_end", { why, caps: { ...this.caps } });
  }

  thinkAndMove(u) {
    const t = this.t, map = this.map;
    if (t < u.unfoldUntil) return;
    let [gx, gy] = this.goalFor(u);
    const of = this.flags[u.team];
    const chasing = of.state === "carried" && (u.order === "hold" || u.order === "escort") && !(u.order === "hold" && u.route === "gulch" && hypot(of.carrier.x - u.home[0], of.carrier.y - u.home[1]) >= 220);
    const foe = chasing ? null : this.engageTarget(u);
    u.dueling = !!foe;
    if (foe) [gx, gy] = this.duelSpot(u, foe);
    let cur = map.cellOf(u.x, u.y);
    if (map.lv[cur] === WALL) { u.y -= 4; cur = map.cellOf(u.x, u.y); }
    const goal = map.walkableGoal(gx, gy);
    const field = map.fieldTo(goal, u.cls === "titan");
    let tx, ty;
    if (cur === goal || hypot(gx - u.x, gy - u.y) < 14) {
      tx = gx; ty = gy;
      if ((u.order === "hold" || u.order === "overwatch" || u.order === "siege" || u.carrying) && hypot(gx - u.x, gy - u.y) < 10) { tx = u.x; ty = u.y; }
    } else {
      let best = -1, bk = null, bd = 1e9;
      for (const [b, kind, w] of map.nb[cur]) {
        if ((kind === "jet1" || kind === "jet2") && u.cls === "titan") continue;
        const d = field[b] + w + EDGE_EXTRA[kind];
        if (d < bd) { best = b; bk = kind; bd = d; }
      }
      const lowJet = (bk === "jet1" || bk === "jet2") && u.energy < (bk === "jet1" ? 30 : 60);
      if (best < 0 || bd >= 1e8) { tx = gx; ty = gy; }
      else if (lowJet) {
        // wait at the foot of the jump for the tank to refill instead of wandering off
        [tx, ty] = map.center(cur);
      }
      else {
        [tx, ty] = map.center(best);
        if (bk === "walk" || bk === "drop") {
          // look ahead down the path and aim at the farthest cell we can reach in a straight, clear line
          let c = best;
          for (let k = 0; k < 4; k++) {
            let nb2 = -1, nd = 1e18;
            for (const [b, kind, w] of map.nb[c]) {
              if (kind !== "walk" && kind !== "drop") continue;
              const dd = field[b] + w;
              if (dd < nd) { nd = dd; nb2 = b; }
            }
            if (nb2 < 0 || field[nb2] >= field[c]) break;
            const [cx2, cy2] = map.center(nb2);
            if (!map.clearLine(u.x, u.y, cx2, cy2, u.rad * 1.0)) break;
            c = nb2; tx = cx2; ty = cy2;
          }
        }
        if (bk === "jet1" || bk === "jet2" || bk === "vent") {
          const need = bk === "jet1" ? 30 : bk === "jet2" ? 60 : 0;
          const [cx, cy] = map.center(cur);
          if (hypot(tx - u.x, ty - u.y) < 13 || (bk === "vent" && hypot(cx - u.x, cy - u.y) < 10)) {
            u.energy -= need;
            u.x = tx; u.y = ty;
            if (bk === "vent") {
              u.vx = 0; u.vy = -Math.max(u.base, 60);
              this.emit("vent", { unit: u.uid, team: u.team, x: u.x, y: u.y });
            } else this.emit("jet", { unit: u.uid, team: u.team, x: u.x, y: u.y });
            cur = best;
          }
        }
      }
    }
    const dx = tx - u.x, dy = ty - u.y;
    const d = hypot(dx, dy);
    let sp = u.speed();
    const base = u.base;
    let hx, hy;
    if (d > 0.5) {
      const ux = dx / d, uy = dy / d;
      if (sp < 1) { u.vx = ux; u.vy = uy; sp = 1; }
      hx = u.vx / sp; hy = u.vy / sp;
      const ang = Math.atan2(hx * uy - hy * ux, hx * ux + hy * uy);
      // corners: brake into sharp turns so the turn is tight instead of a wide loop
      const sharp = Math.abs(ang) > 0.75;
      if (sharp) sp = Math.max(base * 0.45, sp - (Math.abs(ang) > 1.7 ? 420 : 300) * DT);
      const turn = (sharp ? 11 : 7.5) * Math.min(1.5, base / Math.max(sp, base)) * DT;
      let a2 = ang;
      if (Math.abs(ang) > turn) a2 = Math.sign(ang) * turn;
      const ca = Math.cos(a2), sa = Math.sin(a2);
      [hx, hy] = [hx * ca - hy * sa, hx * sa + hy * ca];
      const dGoal = hypot(gx - u.x, gy - u.y);
      if (dGoal < 70 && sp > base * 0.7) sp = Math.max(base * 0.7, Math.min(sp, dGoal * 3 + base * 0.5));
      if (sp < base) sp = Math.min(base, sp + 160 * DT);
      else {
        const fr = u.weight === "light" ? CFG.glideFriction : CFG.friction;
        sp = base + (sp - base) * (1 - fr * DT);
      }
    } else {
      hx = sp > 0 ? u.vx / sp : 0; hy = sp > 0 ? u.vy / sp : 0;
      sp = Math.max(0, sp - 200 * DT);
    }
    const lvl = map.levelAt(u.x, u.y);
    if (map.isRamp(cur)) {
      const lx = map.levelAt(u.x + hx * 10, u.y + hy * 10);
      if (lx !== WALL && lx < lvl - 0.01) sp += CFG.slopeAcc * DT * 1.6;
      else if (lx !== WALL && lx > lvl + 0.01) sp = Math.max(base * 0.6, sp - CFG.slopeAcc * DT);
    }
    u.vx = hx * sp; u.vy = hy * sp;
    for (const f of this.fields) {
      const dd = hypot(u.x - f.x, u.y - f.y);
      if (f.team === u.team || dd > f.r) continue;
      const s = u.speed();
      if (f.kind === "stasis") {
        if (s > base) {
          const s2 = Math.max(base * 0.6, base + (s - base) * (1 - 0.7 * DT * 3));
          u.vx *= s2 / s; u.vy *= s2 / s;
        }
      } else if (f.kind === "tar") {
        const lim = base * 1.1;
        if (s > lim) { const s2 = Math.max(lim, s - 220 * DT); u.vx *= s2 / s; u.vy *= s2 / s; }
      } else if (f.kind === "well") {
        const pull = 140 * DT;
        u.vx += ((f.x - u.x) / Math.max(dd, 1)) * pull;
        u.vy += ((f.y - u.y) / Math.max(dd, 1)) * pull;
      }
    }
    if (u.tether) {
      const src = u.tether.src;
      if (!src.alive || t > u.tether.until) u.tether = null;
      else {
        const dd = hypot(u.x - src.x, u.y - src.y);
        if (dd > 140) {
          u.vx *= 0.5; u.vy *= 0.5; u.tether = null;
          this.emit("tether_snap", { unit: u.uid, team: u.team, x: u.x, y: u.y });
        } else if (dd > 60) {
          const k = 200 * DT;
          u.vx += ((src.x - u.x) / dd) * k; u.vy += ((src.y - u.y) / dd) * k;
        }
        const s = u.speed();
        if (s > base) {
          const s2 = Math.max(base * 0.6, base + (s - base) * (1 - 0.6 * DT * 3));
          u.vx *= s2 / s; u.vy *= s2 / s;
        }
      }
    }
    this.clampCap(u);
    let onPad = false;
    for (let i = 0; i < this.pads.length; i++) {
      const [px, py, dirx] = this.pads[i];
      if (Math.abs(u.x - px) < 30 && Math.abs(u.y - py) < 16) {
        onPad = true;
        if (u.lastPad !== i && u.vx * dirx > 0) {
          let boost = CFG.padBoost;
          if (this.tactics[u.team] === "slipstream" && (px < MW / 2) === (u.team === "red")) boost *= 1.5;
          u.vx += dirx * boost;
          u.lastPad = i;
          this.clampCap(u);
          this.emit("pad", { unit: u.uid, team: u.team, x: px, y: py });
        }
        break;
      }
    }
    if (!onPad) u.lastPad = -1;
    if (Math.abs(u.x - 520) < 26 && Math.abs(u.y - 285) < 18) {
      if (!u.ringUsed) {
        const s = u.speed() || 1;
        u.vx += (u.vx / s) * CFG.padBoost; u.vy += (u.vy / s) * CFG.padBoost;
        u.ringUsed = true;
        this.clampCap(u);
        this.emit("pad", { unit: u.uid, team: u.team, x: 520, y: 285 });
      }
    } else u.ringUsed = false;
    // integrate with terrain collision
    let nx = u.x + u.vx * DT, ny = u.y + u.vy * DT;
    const a = map.cellOf(u.x, u.y), b = map.cellOf(nx, ny);
    if (a !== b) {
      const kind = map.edgeOk(a, b, false);
      if (!kind) {
        this.bumps = (this.bumps || 0) + 1; // wall-bump counter for path checks
        const b1 = map.cellOf(nx, u.y), b2 = map.cellOf(u.x, ny);
        if (b1 === a || map.edgeOk(a, b1, false)) { ny = u.y; u.vy *= -0.2; }
        else if (b2 === a || map.edgeOk(a, b2, false)) { nx = u.x; u.vx *= -0.2; }
        else { nx = u.x; ny = u.y; u.vx *= -0.2; u.vy *= -0.2; }
      } else if (kind === "drop") {
        const la = map.lv[a], lb = map.lv[b];
        if (la !== WALL && lb !== WALL) {
          const s = u.speed() || 1;
          const bonus = CFG.dropBonusPerLevel * (la - lb);
          u.vx += (u.vx / s) * bonus; u.vy += (u.vy / s) * bonus;
        }
      }
    }
    u.x = Math.min(MW - 4, Math.max(4, nx)); u.y = Math.min(MH - 4, Math.max(4, ny));
    // keep the body off walls and cliff faces: ease away from any blocked cell the body overlaps
    const here = map.cellOf(u.x, u.y), rr = u.rad * 0.8;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c2 = map.cellOf(u.x + ox * rr, u.y + oy * rr);
      if (c2 !== here && !map.edgeOk(here, c2, false)) this.nudge(u, -ox * 40 * DT, -oy * 40 * DT);
    }
    const fuel = this.units.some((v) => v.alive && v.team === u.team && v.ab === "jet_fuel" && v !== u && hypot(v.x - u.x, v.y - u.y) < 80) ? 3 : 1;
    u.energy = Math.min(this.tactics[u.team] === "overclock" ? 150 : 100, u.energy + 20 * fuel * DT);
    if (u.speed() > 2) u.face = Math.atan2(u.vy, u.vx);
    u.stats.top = Math.max(u.stats.top, u.speed() / u.base);
    if (u.ab === "blast_jump" && (u.order === "raid" || u.order === "flank") && t > u.sigCd && u.speed() < u.base * 1.6 && d > 60) {
      const s = u.speed() || 1;
      u.vx += (u.vx / s) * 90; u.vy += (u.vy / s) * 90;
      u.sigCd = t + 6;
      this.emit("blast_jump", { unit: u.uid, team: u.team, x: u.x, y: u.y });
    }
  }

  clampCap(u) {
    const s = u.speed(), c = u.cap();
    if (s > c) { u.vx *= c / s; u.vy *= c / s; }
  }

  /** Move a unit by (dx, dy) only if that doesn't push it into a wall or up a cliff. */
  nudge(u, dx, dy) {
    const a = this.map.cellOf(u.x, u.y), b = this.map.cellOf(u.x + dx, u.y + dy);
    if (a === b || this.map.edgeOk(a, b, false)) { u.x += dx; u.y += dy; }
  }

  collide() {
    const al = this.units.filter((u) => u.alive);
    for (let i = 0; i < al.length; i++) {
      for (let j = i + 1; j < al.length; j++) {
        const a = al[i], b = al[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = hypot(dx, dy);
        const rr = a.rad + b.rad;
        if (d >= rr || d === 0) continue;
        const nx = dx / d, ny = dy / d, ov = rr - d;
        if (a.isStatic || b.isStatic) {
          if (a.isStatic && b.isStatic) continue;
          const m = a.isStatic ? b : a;
          const sg = m === b ? 1 : -1;
          this.nudge(m, sg * nx * ov, sg * ny * ov);
          continue;
        }
        // a carrier inside its grab shield slips through enemy bodies
        if (a.team !== b.team && (this.steady(a) || this.steady(b))) continue;
        const ma = a.mass, mb = b.mass;
        if (a.team === b.team) {
          // teammates give way: a carrier is never shoved by its own side, and friendlies only half-resolve overlap
          if (a.carrying || b.carrying) {
            const m = a.carrying ? b : a, sg = m === b ? 1 : -1;
            this.nudge(m, sg * nx * ov, sg * ny * ov);
          } else {
            this.nudge(a, (-nx * ov * 0.5 * mb) / (ma + mb), (-ny * ov * 0.5 * mb) / (ma + mb));
            this.nudge(b, (nx * ov * 0.5 * ma) / (ma + mb), (ny * ov * 0.5 * ma) / (ma + mb));
          }
          continue;
        }
        this.nudge(a, (-nx * ov * mb) / (ma + mb), (-ny * ov * mb) / (ma + mb));
        this.nudge(b, (nx * ov * ma) / (ma + mb), (ny * ov * ma) / (ma + mb));
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;
        const jimp = (1.3 * rel) / (1 / ma + 1 / mb);
        a.vx -= (jimp / ma) * nx; a.vy -= (jimp / ma) * ny;
        b.vx += (jimp / mb) * nx; b.vy += (jimp / mb) * ny;
        if (rel >= 60) {
          this.emit("body_check", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          for (const [v, w] of [[a, b], [b, a]]) {
            const dv = jimp / v.mass;
            this.damage(v, 8 * (w.mass / 2), w, 0);
            if (v.carrying && dv >= CFG.pushDrop * 0.75 && !this.steady(v)) this.dropFlag(v, true, w);
          }
        }
      }
    }
  }

  pickTarget(u, rng) {
    let best = null, bs = -1e9;
    const of = this.flags[u.team];
    for (const v of this.units) {
      if (v.team === u.team || !v.alive) continue;
      const d = hypot(v.x - u.x, v.y - u.y);
      if (d > rng) continue;
      let sc = -d;
      if (v.isStatic) sc -= 40;
      if (v.carrying) sc += 400;
      if (hypot(v.x - of.stand[0], v.y - of.stand[1]) < 120) sc += 150;
      if (sc > bs) { best = v; bs = sc; }
    }
    return best;
  }

  combat(u) {
    const t = this.t;
    const ud = UNITS[u.cls];
    if (u.carrying) return;
    if (t >= u.sigCd) this.signature(u);
    if (t < u.cd) return;
    if (u.cls === "rigger") {
      const hurt = this.friends(u).filter((v) => v.hp < v.maxhp * 0.7 && hypot(v.x - u.x, v.y - u.y) < ud.range);
      if (hurt.length) {
        hurt.sort((a, b) => a.hp / a.maxhp - b.hp / b.maxhp);
        this.fire(u, hurt[0], "canister", true);
        u.cd = t + ud.interval * u.m.healInt;
        return;
      }
    }
    const tgt = this.pickTarget(u, ud.range * u.m.rng);
    if (!tgt) return;
    const lobbed = WEAPONS[ud.weapon][5];
    let alt = Math.max(this.map.levelAt(u.x, u.y), this.map.levelAt(tgt.x, tgt.y));
    alt = (alt !== WALL ? alt : 1) + 0.5;
    if (!lobbed && !this.los(u.x, u.y, tgt.x, tgt.y, alt)) return;
    this.fire(u, tgt, ud.weapon);
    u.cd = t + ud.interval * u.m.int;
  }

  runCallins() {
    const t = this.t;
    for (const [team, c] of Object.entries(this.callins)) {
      if (c === "lane_strike") {
        for (const st of CFG.strikeTimes) {
          if (st <= t && t < st + DT) {
            const foes = this.units.filter((v) => v.team !== team && v.alive && !v.isStatic);
            if (!foes.length) continue;
            const stand = this.flags[team].stand;
            let tgt = foes.find((v) => v.carrying);
            if (!tgt) {
              tgt = foes[0];
              for (const v of foes) if (hypot(v.x - stand[0], v.y - stand[1]) < hypot(tgt.x - stand[0], tgt.y - stand[1])) tgt = v;
            }
            const lead = CFG.strikeWarn;
            this.strikes.push({ team, x: tgt.x + tgt.vx * lead, y: tgt.y + tgt.vy * lead, at: t + CFG.strikeWarn, tgt: tgt.uid });
            this.emit("strike_mark", { team, target: tgt.uid, carrier: tgt.carrying, x: tgt.x, y: tgt.y });
          }
        }
      } else if (c === "supply_drop" && CFG.supplyT <= t && t < CFG.supplyT + DT) {
        for (const u of this.units) if (u.team === team && u.alive && !u.isStatic) { u.hp = Math.min(u.maxhp, u.hp + 0.5 * u.maxhp); u.energy = 100; }
        this.emit("supply", { team, x: mirror([200, 285], team)[0], y: 285 });
      }
    }
    const keep = [];
    for (const s of this.strikes) {
      if (t >= s.at) {
        const before = this.units.filter((v) => v.alive).length;
        this.splash({ team: s.team, owner: this.orb[s.team], x: s.x, y: s.y, dmg: CFG.strikeDmg, push: CFG.strikePush, splash: CFG.strikeR, special: "" });
        const kills = before - this.units.filter((v) => v.alive).length;
        this.emit("strike", { team: s.team, target: s.tgt, kills, x: s.x, y: s.y });
      } else keep.push(s);
    }
    this.strikes = keep;
  }

  signature(u) {
    const t = this.t;
    if (u.cls === "titan") {
      const near = this.enemies(u).filter((v) => !v.isStatic && hypot(v.x - u.x, v.y - u.y) < 46);
      if (near.length) {
        for (const w of near) {
          const dw = hypot(w.x - u.x, w.y - u.y);
          this.damage(w, 12, u, 170, (w.x - u.x) / Math.max(dw, 1), (w.y - u.y) / Math.max(dw, 1));
        }
        u.sigCd = t + 5;
        this.emit("stomp", { unit: u.uid, team: u.team, x: u.x, y: u.y });
      }
    } else if (u.ab === "shockwave") {
      const near = this.enemies(u).filter((v) => !v.isStatic && hypot(v.x - u.x, v.y - u.y) < 50);
      if (near.length) {
        for (const v of near) {
          const d = hypot(v.x - u.x, v.y - u.y);
          this.damage(v, 8, u, 160, (v.x - u.x) / Math.max(d, 1), (v.y - u.y) / Math.max(d, 1));
        }
        this.emit("stomp", { unit: u.uid, team: u.team, x: u.x, y: u.y });
        u.sigCd = t + 9;
      }
    } else if (u.ab === "repulsor_bash") {
      for (const v of this.enemies(u)) {
        const d = hypot(v.x - u.x, v.y - u.y);
        if (d < 40) {
          this.emit("bash", { unit: u.uid, team: u.team, target: v.uid, carrier: v.carrying, x: v.x, y: v.y });
          this.damage(v, 10, u, 180, (v.x - u.x) / Math.max(d, 1), (v.y - u.y) / Math.max(d, 1));
          u.sigCd = t + 6;
          return;
        }
      }
    } else if (u.cls === "warden" && u.ab !== "shard_storm") {
      const c = this.enemies(u).filter((v) => hypot(v.x - u.x, v.y - u.y) < 130 && (v.carrying || v.order === "raid" || v.order === "flank"));
      if (c.length) {
        c.sort((a, b) => (b.carrying * 1000 + b.speed()) - (a.carrying * 1000 + a.speed()));
        const v = c[0];
        const [kind, r, dur, cd] = u.ab === "stasis_field" ? ["stasis", 56, 6, 10] : u.ab === "quick_wells" ? ["well", 36, 3, 6] : ["well", 48, 5, 12];
        this.fields.push({ kind, x: v.x + v.vx * 0.6, y: v.y + v.vy * 0.6, r, until: t + dur, team: u.team });
        u.sigCd = t + cd;
        this.emit("well", { unit: u.uid, team: u.team, x: v.x, y: v.y });
      }
    } else if (u.ab === "tether" || u.ab === "long_leash") {
      const reach = u.ab === "long_leash" ? 170 : 120;
      const c = this.enemies(u).filter((v) => hypot(v.x - u.x, v.y - u.y) < reach && (v.carrying || v.speed() > v.base * 1.3));
      if (c.length) {
        const v = c.find((x) => x.carrying) || c[0];
        this.fire(u, v, "tether");
        u.sigCd = t + (u.ab === "long_leash" ? 12 : 9);
      }
    }
  }

  fire(u, tgt, wpn, heal = false) {
    const [spd, , dmg, splash, push, lobbed, pellets] = WEAPONS[wpn];
    const ud = UNITS[u.cls];
    const mult = STAR[u.star] * (1 + 0.15 * u.gear) * (heal ? u.m.heal : u.m.dmg);
    u.face = Math.atan2(tgt.y - u.y, tgt.x - u.x);
    if (lobbed) {
      let tf = Math.max(0.3, hypot(tgt.x - u.x, tgt.y - u.y) / spd);
      let px = tgt.x, py = tgt.y;
      for (let k = 0; k < 3; k++) {
        px = tgt.x + tgt.vx * tf; py = tgt.y + tgt.vy * tf;
        tf = Math.max(0.3, hypot(px - u.x, py - u.y) / spd);
      }
      const err = (0.06 * hypot(px - u.x, py - u.y) * ud.aim) / 5;
      px += this.rng.gauss(0, err); py += this.rng.gauss(0, err);
      u.shots++;
      let special = "", p = push;
      if (u.ab === "concussion_shell" && u.shots % 3 === 0) { special = "concussion"; p = 160; }
      if (u.ab === "tar_shell" && u.shots % 3 === 0) special = "tar";
      this.shots.push({ team: u.team, fam: wpn, owner: u, x: u.x, y: u.y, sx: u.x, sy: u.y, vx: (px - u.x) / tf, vy: (py - u.y) / tf, alt: 1, t: 0, tmax: tf, lobbed: true, tx: px, ty: py, dmg: (heal ? -20 : dmg) * mult, push: p * u.m.push, splash: splash * u.m.splash, special });
      this.emit("unit_attack", { unit: u.uid, team: u.team, cls: u.cls, x: u.x, y: u.y, wpn });
      return;
    }
    const rx = tgt.x - u.x, ry = tgt.y - u.y;
    const a = tgt.vx ** 2 + tgt.vy ** 2 - spd ** 2, b = 2 * (rx * tgt.vx + ry * tgt.vy), c = rx * rx + ry * ry;
    let tt = null;
    if (Math.abs(a) < 1e-6) tt = b ? -c / b : null;
    else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const r1 = (-b - Math.sqrt(disc)) / (2 * a), r2 = (-b + Math.sqrt(disc)) / (2 * a);
        const cands = [r1, r2].filter((r) => r > 0);
        tt = cands.length ? Math.min(...cands) : null;
      }
    }
    if (tt == null || tt < 0) tt = hypot(rx, ry) / spd;
    const ax = tgt.x + tgt.vx * tt, ay = tgt.y + tgt.vy * tt;
    const ang = Math.atan2(ay - u.y, ax - u.x);
    u.shots++;
    const tl = this.map.levelAt(tgt.x, tgt.y), ul = this.map.levelAt(u.x, u.y);
    const alt = Math.max(ul !== WALL ? ul : 1, tl !== WALL ? tl : 1) + 0.5;
    const nPel = pellets + (u.ab === "shard_storm" ? 2 : 0);
    for (let k = 0; k < nPel; k++) {
      const a2 = ang + ((this.rng.gauss(0, ud.aim) + (k - (nPel - 1) / 2) * (wpn === "shard" ? 6 : 0)) * Math.PI) / 180;
      let spec = "";
      if (wpn === "tether") spec = "tether";
      else if (u.ab === "drag_round" && u.shots % 3 === 0) spec = "drag";
      else if (u.ab === "spotter") spec = "mark";
      else if (u.ab === "snare_darts") spec = "snare";
      const back = wpn === "needle" ? k * 4 : 0;
      this.shots.push({
        team: u.team, fam: wpn, owner: u, x: u.x - Math.cos(a2) * back, y: u.y - Math.sin(a2) * back,
        vx: Math.cos(a2) * spd, vy: Math.sin(a2) * spd, alt, t: 0, tmax: (wpn !== "tether" ? ud.range * u.m.rng * 1.25 : u.ab === "long_leash" ? 190 : 140) / spd,
        lobbed: false, dmg: dmg * mult, push: push * u.m.push, splash: splash * u.m.splash, special: spec,
      });
    }
    this.emit("unit_attack", { unit: u.uid, team: u.team, cls: u.cls, x: u.x, y: u.y, wpn });
  }

  moveShots() {
    const keep = [];
    for (const s of this.shots) {
      s.t += DT;
      s.x += s.vx * DT; s.y += s.vy * DT;
      if (s.lobbed) {
        if (s.t >= s.tmax) {
          if (s.special === "tar") this.fields.push({ kind: "tar", x: s.x, y: s.y, r: 30, until: this.t + 5, team: s.team });
          this.splash(s);
          this.emit("explode", { x: s.x, y: s.y, r: s.splash, team: s.team, fam: s.fam, heal: s.dmg < 0 });
          continue;
        }
        keep.push(s);
        continue;
      }
      const l = this.map.levelAt(s.x, s.y);
      if ((l === WALL && s.alt < 2) || (l !== WALL && l > s.alt) || s.t > s.tmax) continue;
      let hit = null;
      for (const v of this.units) {
        if (v.team === s.team || !v.alive) continue;
        if (hypot(v.x - s.x, v.y - s.y) <= v.rad + 2) { hit = v; break; }
      }
      if (hit) {
        if (s.special === "tether") {
          hit.tether = { src: s.owner, until: this.t + (s.owner.ab === "long_leash" ? 4 : 2.5) };
          this.emit("tether", { unit: s.owner.uid, team: s.team, target: hit.uid, carrier: hit.carrying, x: hit.x, y: hit.y });
          this.damage(hit, s.dmg, s.owner, 0);
          continue;
        }
        const sp = hypot(s.vx, s.vy);
        this.damage(hit, s.dmg, s.owner, s.push, s.vx / sp, s.vy / sp);
        if (s.special === "mark") hit.markedUntil = this.t + 3;
        if (s.special === "snare") { hit.vx *= 0.85; hit.vy *= 0.85; }
        if (s.special === "drag") {
          hit.vx *= 0.6; hit.vy *= 0.6;
          this.emit("drag", { unit: s.owner.uid, team: s.team, target: hit.uid, x: hit.x, y: hit.y });
        }
        if (s.splash) {
          this.splash(s, hit);
          this.emit("explode", { x: s.x, y: s.y, r: s.splash, team: s.team, fam: s.fam });
        }
        continue;
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  splash(s, exclude = null) {
    for (const v of this.units) {
      if (!v.alive || v === exclude) continue;
      const d = hypot(v.x - s.x, v.y - s.y);
      if (d > s.splash + v.rad) continue;
      const f = d < s.splash * 0.4 ? 1 : 0.5;
      if (s.dmg < 0) {
        if (v.team === s.team) v.hp = Math.min(v.maxhp, v.hp - s.dmg);
        continue;
      }
      if (v.team === s.team) continue;
      if (s.special === "concussion") this.emit("concussion", { unit: s.owner.uid, team: s.team, target: v.uid, carrier: v.carrying, x: v.x, y: v.y });
      this.damage(v, s.dmg * f, s.owner, s.push * f, (v.x - s.x) / Math.max(d, 1), (v.y - s.y) / Math.max(d, 1));
    }
  }

  /** Counter bonus. Against raiders it is anti-swarm: it grows with how many raiders run together
   *  (a lone raider takes +10%, a pack of 4 takes the full bonus). Other counters are flat. */
  counterMult(v) {
    if (v.cls !== "dasher" && v.cls !== "breacher") return CFG.counterMult;
    // the bonus grows with the local pack, and also with how many raiders the team fields in all (a spread-out swarm)
    const local = CFG.raiderCounterLone + (this.pack(v) - 1) * 0.3;
    const wide = (this.raiderCount(v.team) - CFG.swarmFrom) * CFG.swarmStep;
    return 1 + (CFG.raiderCounterMult - 1) * Math.min(1, Math.max(local, wide));
  }
  raiderCount(team) {
    this.raiders ??= {};
    return (this.raiders[team] ??= this.units.filter((w) => w.team === team && (w.cls === "dasher" || w.cls === "breacher")).length);
  }
  /** Raiders running together within 110 px of v (v included). */
  pack(v) {
    let n = 0;
    for (const w of this.units) if (w.alive && w.team === v.team && (w.cls === "dasher" || w.cls === "breacher") && hypot(w.x - v.x, w.y - v.y) < 110) n++;
    return n;
  }
  /** Carrier perks (armor, keeping pace when hit, the grab shield's slip-through) are for small raids:
   *  a carrier running inside a big raider pack doesn't get them, like the anti-pack counter bonus. */
  carrierPerks(v) { return v.carrying && this.pack(v) <= CFG.perkPackMax; }

  damage(v, dmg, src, push = 0, px = 0, py = 0) {
    if (!v.alive) return;
    if (v.isStatic) push = 0;
    if (v.carrying && v.ab === "phase_skin" && !v.phaseUsed && dmg > 0) {
      v.phaseUsed = true;
      this.emit("phase", { unit: v.uid, team: v.team, x: v.x, y: v.y });
      return;
    }
    if (this.t < v.shieldUntil) dmg *= 0.5;
    if (this.carrierPerks(v)) dmg *= CFG.carrierArmor;
    if (this.t < v.markedUntil) dmg *= 1.2;
    if (src.ab === "demolition" && v.isStatic) dmg *= 1.6;
    if (STRONG_VS[src.cls]?.includes(v.cls)) dmg *= this.counterMult(v);
    if (src.ab === "hunter" && v.carrying) dmg *= 1.4;
    if (!v.isStatic && this.units.some((w) => w.alive && w.team === v.team && w.ab === "bodyguard" && w !== v && hypot(w.x - v.x, w.y - v.y) < 50)) dmg *= 0.75;
    push *= v.m.pushIn;
    v.hp -= dmg;
    v.hurtT = this.t;
    src.stats.dmg += dmg;
    const s = src.isStatic ? 0 : v.speed();
    if (s > 0) {
      // a hit staggers: speed drops to 60% of base (a flag carrier keeps more of its pace)
      const floor = v.base * (this.carrierPerks(v) ? CFG.carrierHitFloor : 0.6);
      const ns = Math.max(s > floor ? floor : s, s - 1.5 * dmg);
      v.vx *= ns / s; v.vy *= ns / s;
    }
    this.emit("unit_hit", { unit: v.uid, team: v.team, x: v.x, y: v.y, dmg, crit: dmg >= 25 });
    if (push) {
      v.vx += (px * push) / v.mass; v.vy += (py * push) / v.mass;
      if (v.carrying && push >= CFG.pushDrop && !this.steady(v)) this.dropFlag(v, true, src);
    }
    if (v.hp <= 0) this.kill(v, src);
  }

  kill(v, src) {
    v.alive = false;
    v.stats.deaths++;
    src.stats.kills++;
    this.emit("unit_death", { unit: src.uid, team: v.team, target: v.uid, carrier: v.carrying, x: v.x, y: v.y, cls: v.cls });
    if (v.carrying) this.dropFlag(v, false, src);
    v.respawnAt = this.t + CFG.respawnBase + CFG.respawnPerCap * this.matchCaps[enemyOf(v.team)] + (v.order === "flank" ? CFG.podRedeployExtra : 0) + v.m.resp;
    if (v.cls === "titan") v.respawnAt = this.t + CFG.titanRespawn;
    if (this.duel) v.respawnAt = 1e9;
    if (v.isStatic) v.respawnAt = 1e9;
    v.tether = null;
  }

  /** A carrier still inside its grab shield keeps hold of the flag when shoved. */
  steady(v) { return CFG.grabSteady && this.t < v.shieldUntil && this.carrierPerks(v); }

  dropFlag(v, forced, by = null) {
    const f = this.flags[enemyOf(v.team)];
    v.carrying = false;
    f.state = "loose"; f.carrier = null;
    f.x = v.x; f.y = v.y; f.vx = v.vx; f.vy = v.vy;
    f.looseT = this.t;
    f.noPick.set(v.uid, this.t + 1);
    this.emit("flag_drop", { unit: v.uid, team: v.team, flagTeam: f.team, forced, by: by ? by.uid : null, x: v.x, y: v.y, returnIn: CFG.flagReturn });
  }

  flagLogic() {
    for (const [team, f] of Object.entries(this.flags)) {
      const enemy = enemyOf(team);
      if (f.state === "carried") {
        const c = f.carrier;
        f.x = c.x; f.y = c.y;
        const stand = this.flags[enemy].stand;
        if (this.flags[enemy].state === "home" && hypot(c.x - stand[0], c.y - stand[1]) < 16) {
          this.caps[enemy]++; this.matchCaps[enemy]++;
          c.stats.caps++;
          c.carrying = false;
          f.state = "home"; f.carrier = null; [f.x, f.y] = f.stand;
          this.emit("flag_capture", { unit: c.uid, team: enemy, flagTeam: team, x: stand[0], y: stand[1] });
        }
        continue;
      }
      if (f.state === "loose") {
        const s = hypot(f.vx, f.vy);
        if (s > 0) { const ns = Math.max(0, s - 120 * DT); f.vx *= ns / s; f.vy *= ns / s; }
        const nx = f.x + f.vx * DT, ny = f.y + f.vy * DT;
        const a = this.map.cellOf(f.x, f.y), b = this.map.cellOf(nx, ny);
        if (a === b || this.map.edgeOk(a, b, false)) { f.x = nx; f.y = ny; }
        else { f.vx = f.vy = 0; }
        if (this.t - f.looseT > CFG.flagReturn) {
          f.state = "home"; [f.x, f.y] = f.stand;
          this.emit("flag_return", { team, flagTeam: team, how: "timer", x: f.x, y: f.y });
          continue;
        }
      }
      for (const u of this.units) {
        if (!u.alive || this.t < u.unfoldUntil || NOCARRY.has(u.cls)) continue;
        if (hypot(u.x - f.x, u.y - f.y) > u.rad + 6) continue;
        if (u.team === team) {
          if (f.state === "loose") {
            f.state = "home"; [f.x, f.y] = f.stand;
            u.stats.returns++;
            this.emit("flag_return", { team, flagTeam: team, how: u.uid, x: f.x, y: f.y });
            break;
          }
        } else {
          if ((f.noPick.get(u.uid) || 0) > this.t || u.carrying) continue;
          // the grab shield and patch-up only come with lifting the flag off its stand, not a loose pickup
          const perks = (f.state === "home" || !CFG.perksFromStandOnly) && this.pack(u) <= CFG.perkPackMax;
          f.state = "carried"; f.carrier = u;
          u.carrying = true; u.phaseUsed = false;
          u.stats.grabs++;
          const [hx] = this.stand(u.team);
          u.vx += (hx > u.x ? 1 : -1) * CFG.grabSurge;
          // raiders usually reach the flag half dead: lifting it patches them up so the run home has a chance
          if (perks) { u.shieldUntil = this.t + CFG.grabShield; u.hp = Math.max(u.hp, u.maxhp * CFG.grabHealTo); }
          else u.shieldUntil = this.t + 1;
          u.escape = false; u.escapeWp = 0;
          const near = this.enemies(u).filter((v) => !v.isStatic && hypot(v.x - u.x, v.y - u.y) < 170);
          // escape through the Gulch only if nobody is guarding it
          u.escape = near.length >= 2 && !this.enemies(u).some((v) => v.order === "hold" && v.route === "gulch" && hypot(v.x - v.home[0], v.y - v.home[1]) < 200);
          if (u.ab === "slick") this.fields.push({ kind: "stasis", x: u.x, y: u.y, r: 34, until: this.t + 3, team: u.team });
          this.emit("flag_pickup", { unit: u.uid, team: u.team, flagTeam: team, speed: Math.round((u.speed() / u.base) * 100) / 100, x: u.x, y: u.y, escape: u.escape });
          break;
        }
      }
    }
  }
}
