// Banner Rush playtest build: you (red) against an AI drafter (blue) on Cinder Ridge v2.2.
// One screen: the map on top, a bar along the bottom. Each round: pick a free card -> buy units from the bar and
// drag them into lanes or the flank teleporter -> Ready -> Reveal -> Battle -> Recap.

import { AudioManager } from "./audio/AudioManager.js";
import { AUDIO_MANIFEST } from "./audio/manifest.js";
import audioFiles from "virtual:audio-files";
import { synth } from "./audio/synth.js";
import { DT, UNITS, CFG, MW, ROUTES, POD, mirror, GameMap, BASE_PADS, RADIUS, STATIC, ABILITIES, SHOP_UNITS, Battle, Unit, STRONG_VS, COUNTER_MULT, MH } from "./game/sim.js";
import { Match, AI_STYLES, BOARD_MAX, BUILD_SPOTS, UNLOCK_COST, START_TYPES, upgradeCost, ZONES, roleFor, CARDS, TYPE_NAME, SET_NAME, isRaider } from "./game/match.js";
import { Renderer, TEAM, PAL, hexA, drawPlanUnit } from "./render/renderer.js";
import { portrait, bodyHeight, ROLE, ROLE_NAME } from "./render/sprites.js";

// ── static info ──────────────────────────────────────────────
const INFO = {
  dasher: { name: "Dasher", role: "Raider", sig: "Phase skin: the first hit while carrying passes through. Glide boots keep speed." },
  breacher: { name: "Breacher", role: "Raider", sig: "Blast jump: a +90 px/s burst every 6 s. Pulse disc knocks targets back." },
  bulwark: { name: "Bulwark", role: "Guard", sig: "Repulsor bash: a 180 push that strips speed and knocks the flag loose." },
  warden: { name: "Warden", role: "Guard", sig: "Gravity well: pulls raiders in for 5 s." },
  interceptor: { name: "Interceptor", role: "Guard", sig: "Tether: leashes a fast target for 2.5 s and bleeds its speed." },
  lancer: { name: "Lancer", role: "Sniper", sig: "Drag round: every 3rd bolt cuts the target's speed by 40%. 240 px range." },
  arcwright: { name: "Arcwright", role: "Artillery", sig: "Concussion shell: every 3rd shell knocks the flag loose. 280 px range." },
  rigger: { name: "Rigger", role: "Support", sig: "Drops a boost pad on its route and lobs heal canisters." },
  titan: { name: "Titan", role: "Siege", sig: "Walks to the enemy base: long lobbed cannon and a stomp. Can't carry the flag." },
  turret: { name: "Turret", role: "Building", sig: "" }, mortar: { name: "Mortar", role: "Building", sig: "" }, sentry: { name: "Sentry", role: "Map", sig: "" },
};
const ICON = { pass: "+2", overclock: "⚡", slipstream: "»", early_drop: "⤓", static_ground: "◎", lane_strike: "✶", supply_drop: "✚", speed_field: "➚", turret: "⌖", mortar: "◉", pad: "⏩", bridge: "⌒" };
const STAR = (n) => "★".repeat(n);
const $ = (id) => document.getElementById(id);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

// ── audio ────────────────────────────────────────────────────
const audio = new AudioManager({ manifest: AUDIO_MANIFEST, available: audioFiles, debugBeeps: false });
audio.unlockOnFirstGesture();
audio.load();
function sound(key, data = {}) {
  const pan = data.x != null ? (data.x / MW) * 1.2 - 0.6 : 0;
  if (audio.isReady?.(key)) audio.play(key, { pan });
  else synth(audio, key, { pan });
}

// ── state ────────────────────────────────────────────────────
const canvas = $("game");
const stage = $("stage");
const R = new Renderer(canvas);
let match = null;
let phase = "title"; // title | plan | reveal | battle | ending | recap | over
let battle = null;
let previewBattle = null;
let speed = 1, paused = false, acc = 0;
let feed = [];
let sel = null; // board id with the popover open
let drag = null; // {kind: shop|unit, i, id, cls, sx, sy, moved, zone, sell, overMap}

new ResizeObserver(() => R.resize()).observe(stage);
window.addEventListener("resize", () => R.resize());

const me = () => match.players.red;
const ai = () => match.players.blue;

// ── flow ─────────────────────────────────────────────────────
function newMatch(aiStyle) {
  const style = aiStyle === "random" ? AI_STYLES[Math.floor(Math.random() * AI_STYLES.length)] : aiStyle;
  match = new Match({ aiStyle: style });
  phase = "setup";
  renderBar();
  updateHud();
  showSetup();
}

const abilityOf = (team, cls) => {
  const k = match.players[team].abilities[cls];
  const a = ABILITIES[cls]?.find(([key]) => key === k);
  return a ? { key: a[0], name: a[1], text: a[2] } : null;
};

const strongText = (cls) => (STRONG_VS[cls] ?? []).map((k) => INFO[k]?.name ?? k).join(", ") || "nothing in particular";

// ── pre-match setup: one ability out of four for each unit type ──
let lineup = ["dasher", "bulwark", "lancer"];
function showSetup() {
  const p = me();
  const toggle = (cls) => {
    if (lineup.includes(cls)) lineup = lineup.filter((k) => k !== cls);
    else if (lineup.length < START_TYPES) lineup = [...lineup, cls];
    else { banner(`Your lineup is full (${START_TYPES}). Tap one to take it out first.`, 2000); return; }
    sound("ui_click"); showSetup();
  };
  const rows = SHOP_UNITS.map((cls) => {
    const sel = p.abilities[cls];
    const cur = ABILITIES[cls].find(([k]) => k === sel);
    const inL = lineup.includes(cls);
    return h("div", { class: `abrow ${inL ? "inline" : ""}` },
      h("div", { class: "who" }, h("canvas", { "data-cls": cls }), h("div", {}, h("b", {}, INFO[cls].name), h("small", {}, `${ROLE_NAME[ROLE[cls]]} · ${UNITS[cls].cost}g`)),
        h("button", { class: `lu ${inL ? "on" : ""}`, onclick: () => toggle(cls) }, inL ? "✓ Lineup" : "+ Lineup")),
      h("div", { class: "abs" },
        h("div", { class: "opts" }, ABILITIES[cls].map(([k, name, text]) => h("button", { class: k === sel ? "on" : "", title: text, onclick: () => { p.setAbility(cls, k); sound("ui_click"); showSetup(); } }, name))),
        h("div", { class: "abtx" }, cur[2], h("span", { class: "vs" }, ` Strong vs ${strongText(cls)}.`))));
  });
  modal("setup",
    h("h2", {}, "Squad setup"),
    h("p", { class: "lead" }, h("b", { class: lineup.length === START_TYPES ? "" : "gold" }, `Starting lineup ${lineup.length}/${START_TYPES}`), ` · Pick ${START_TYPES} unit types to start with for free: one of each starts on the field and they stay unlocked. Other types cost ${UNLOCK_COST} gold to unlock later.`),
    h("p", { class: "note" }, `Also pick one ability per unit type. It applies to every copy you field this match. The ${ai().style} drafter is choosing too.`),
    h("div", { class: "abgrid" }, rows),
    h("div", { class: "row" },
      h("button", { onclick: () => { sound("ui_click"); showDuelPicker(); } }, "⚔ Duel arena"),
      h("button", { onclick: () => { for (const cls of SHOP_UNITS) { const l = ABILITIES[cls]; p.setAbility(cls, l[Math.floor(Math.random() * l.length)][0]); } showSetup(); } }, "Randomize"),
      h("button", { class: "primary", disabled: lineup.length !== START_TYPES, onclick: () => { sound("ui_click"); me().setLineup(lineup); startPlan(); } }, lineup.length === START_TYPES ? "Start match" : `Pick ${START_TYPES - lineup.length} more for your lineup`)));
  requestAnimationFrame(() => { for (const c of $("modal").querySelectorAll("canvas[data-cls]")) portrait(c, c.dataset.cls); });
}

function startPlan() {
  match.nextRound();
  phase = "plan";
  battle = null;
  sel = null;
  feed = [];
  renderFeed();
  closePop();
  R.clearFx();
  refreshPreview();
  renderBar();
  updateHud();
  showCards();
}

function refreshPreview() {
  previewBattle = match.makeBattle(() => {});
  R.bake(previewBattle.map, previewBattle.pads, { pools: match.layout.pools });
}

function pickCard(k) {
  if (!me().pick(k)) return;
  sound("ui_click");
  if (CARDS[k].type === "building" || CARDS[k].type === "unit") refreshPreview();
  closeModal();
  if (CARDS[k].type === "unit") { const b = me().board.find((v) => v.id === me().freeUnit); banner(`${CARDS[k].name} → ${ZONES[b.zone].label}. Drag it to move it this round.`, 2800); }
  else if (me().pendingBuild) banner(`Tap a glowing spot to place your ${CARDS[k].name}`, 3000);
  else banner(`${CARDS[k].name}: ${CARDS[k].type === "building" ? "built" : "ready for this round"}`, 2200);
  renderBar();
}

function startReveal() {
  if (!me().card || me().pendingBuild || !me().board.length) return;
  sound("ui_click");
  phase = "reveal";
  closePop();
  sel = null;
  refreshPreview();
  renderBar();
  updateHud();
  const c = ai().card;
  banner(`Enemy picked ${c ? CARDS[c].name : "nothing"}`, 3200);
}

function startBattle() {
  sound("match_start");
  phase = "battle";
  feed = [];
  renderFeed();
  battle = match.makeBattle(onEvent);
  R.bake(battle.map, battle.pads, { pools: match.layout.pools });
  R.clearFx();
  acc = 0; paused = false;
  renderBar();
  setSpeed(speed);
  updateHud();
}

function endBattle() {
  const rec = match.endRound();
  phase = match.winner ? "over" : "recap";
  renderBar();
  updateHud();
  if (match.winner) {
    sound(match.winner === "red" ? "victory" : "defeat");
    showOver();
  } else showRecap(rec);
}

// ── sim events -> feed, effects, sound ──────────────────────
const NAME = (uid) => {
  if (!uid) return "";
  if (uid.endsWith("orbital")) return "Lane strike";
  const team = uid[0] === "r" ? "Your" : "Enemy";
  const cls = uid.slice(2).replace(/\d+$/, "");
  return `${team} ${INFO[cls]?.name ?? cls}`;
};
function onEvent(kind, e) {
  R.event(kind, e);
  const tcls = e.team === "red" ? "r" : e.team === "blue" ? "b" : "";
  const add = (text, big = false, team = tcls) => { feed.unshift({ t: e.t, text, cls: team + (big ? " big" : "") }); if (feed.length > 30) feed.pop(); renderFeed(); };
  switch (kind) {
    case "flag_pickup": add(`${NAME(e.unit)} grabbed the flag${e.speed >= 1.8 ? ` at ${e.speed.toFixed(1)}× speed` : ""}`, true); sound("flag_pickup", e); break;
    case "flag_capture": add(`${e.team === "red" ? "YOU SCORE" : "ENEMY SCORES"}: ${NAME(e.unit)} captured`, true); sound("flag_capture", e); break;
    case "flag_drop": add(`${NAME(e.unit)} ${e.forced ? `was knocked off the flag by ${NAME(e.by)}` : "dropped the flag"}`, true); sound("flag_drop", e); break;
    case "flag_return": add(`${e.team === "red" ? "Your" : "Enemy"} flag returned`); sound("flag_return", e); break;
    case "unit_death": add(`${NAME(e.unit)} took down ${NAME(e.target)}${e.carrier ? " (the carrier!)" : ""}`, e.carrier, e.team === "red" ? "r" : "b"); sound("unit_death", e); break;
    case "strike_mark": add(`${e.team === "red" ? "Your" : "Enemy"} lane strike marked ${NAME(e.target)}`); sound("strike_mark", e); break;
    case "strike": sound("strike", e); if (e.kills) add(`Lane strike took down ${e.kills}`); break;
    case "supply": add(`${e.team === "red" ? "Your" : "Enemy"} supply drop healed the team`); break;
    case "pod_land": add(`${NAME(e.unit)} landed by drop pod`); sound("explode", e); break;
    case "tether": add(`${NAME(e.unit)} tethered ${NAME(e.target)}`); break;
    case "stomp": sound("stomp", e); break;
    case "unit_attack": sound("unit_attack", e); break;
    case "unit_hit": sound("unit_hit", e); break;
    case "explode": if (!e.heal) sound("explode", e); break;
    case "pad": sound("pad", e); break;
    case "overdrive": add("Overdrive: everyone runs 30% faster until someone scores", true, ""); banner("Overdrive! Everyone runs 30% faster", 3000); break;
    default: break;
  }
}
function renderFeed() {
  const el = $("feed");
  el.replaceChildren(...feed.slice(0, 4).map((f, i) => h("div", { class: `${f.cls}${i >= 2 ? " old" : ""}` }, f.text)));
}

// ── main loop ────────────────────────────────────────────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  let alpha = 1;
  if (phase === "battle" && battle && !paused) {
    acc += dt * speed;
    let n = 0;
    while (acc >= DT && !battle.over && n < 40) {
      for (const u of battle.units) { u.px = u.x; u.py = u.y; }
      battle.step();
      acc -= DT; n++;
    }
    alpha = Math.min(1, acc / DT);
    if (battle.over) { battle.units.forEach((u) => { u.px = u.py = null; }); setTimeout(endBattle, 900); phase = "ending"; }
  }
  if (phase === "duel" && duel && !paused) {
    const b = duel.battle;
    acc += dt * speed;
    let n = 0;
    while (acc >= DT && !b.over && n < 40) {
      for (const u of b.units) { u.px = u.x; u.py = u.y; }
      b.step();
      acc -= DT; n++;
    }
    alpha = Math.min(1, acc / DT);
    if (b.over && !duel.done) { duel.done = true; setTimeout(showDuelResult, 700); }
  }
  if (phase === "battle" || phase === "ending") updateHud();
  if (phase === "duel" && duel) {
    const al = duel.battle.units.filter((u) => u.alive);
    if (al.length) {
      const mx = al.reduce((a, u) => a + u.x, 0) / al.length, my = al.reduce((a, u) => a + u.y, 0) / al.length;
      const v = R.view, W = 600, H = 340;
      const tx = Math.max(0, Math.min(MW - W, mx - W / 2)), ty = Math.max(0, Math.min(MH - H, my - H / 2));
      R.setView({ x: v.x + (tx - v.x) * 0.06, y: v.y + (ty - v.y) * 0.06, w: W, h: H });
    }
    R.draw(duel.battle, alpha);
  }
  else if (battle) R.draw(battle, alpha);
  else if (previewBattle && (phase === "plan" || phase === "reveal")) R.draw(staticsOnly(previewBattle), 1, drawPlanOverlay);
  else R.draw(null);
  if (sel != null) placePop();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function staticsOnly(b) {
  return { ...b, units: b.units.filter((u) => STATIC.has(u.cls) && (phase === "reveal" || u.team === "red" || u.cls === "sentry")), shots: [], strikes: [], fields: [], t: 0 };
}

// ── plan overlay: zones, routes and your squad on the field ──
function zoneAt(wx, wy, loose = false) {
  let best = null, bd = 1e9;
  for (const [k, z] of Object.entries(ZONES)) {
    const d = Math.hypot(wx - z.x, wy - z.y);
    const lim = z.r + (loose ? 26 : 8);
    if (d < lim && d - z.r < bd) { bd = d - z.r; best = k; }
  }
  return best;
}
function planPositions(team) {
  return match.players[team].layoutPositions();
}
function unitHit(wx, wy) {
  const p = me();
  const pos = planPositions("red");
  let best = null, bd = 1e9;
  for (const b of p.board) {
    const [x, y] = pos.get(b.id);
    const rad = RADIUS[UNITS[b.cls].weight];
    const H = bodyHeight(rad);
    const cy = y + rad * 0.7 - H * 0.45;
    const d = Math.hypot(wx - x, (wy - cy) * 0.75);
    if (d < Math.max(15, H * 0.55) && d < bd) { bd = d; best = b; }
  }
  return best;
}
function drawRoute(g, pts, color, dash) {
  g.save(); g.strokeStyle = color; g.lineWidth = 2.5; g.setLineDash(dash); g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  const [ax, ay] = pts[pts.length - 2], [bx, by] = pts[pts.length - 1];
  const a = Math.atan2(by - ay, bx - ax);
  g.setLineDash([]); g.beginPath(); g.moveTo(bx - Math.cos(a - 0.5) * 9, by - Math.sin(a - 0.5) * 9); g.lineTo(bx, by); g.lineTo(bx - Math.cos(a + 0.5) * 9, by - Math.sin(a + 0.5) * 9); g.stroke();
  g.restore();
}
function drawPlanOverlay(g) {
  const showZones = phase === "plan";
  const dragging = drag && drag.moved;
  const time = performance.now() / 1000;
  if (showZones) {
    const p = me();
    for (const [k, z] of Object.entries(ZONES)) {
      const hot = dragging && drag.zone === k;
      g.save();
      if (z.kind === "flank") {
        // teleporter pad
        g.fillStyle = hexA(PAL.teal, hot ? 0.35 : 0.12); g.strokeStyle = hexA(PAL.teal, dragging ? 1 : 0.75); g.lineWidth = hot ? 3.5 : 2.5;
        g.beginPath(); g.ellipse(z.x, z.y, z.r, z.r * 0.72, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.lineWidth = 2; g.strokeStyle = hexA(PAL.teal, 0.6);
        for (let i = 0; i < 3; i++) { const a = time * 2 + (i * Math.PI * 2) / 3; g.beginPath(); g.ellipse(z.x, z.y, z.r * 0.6, z.r * 0.43, 0, a, a + 1.2); g.stroke(); }
        const n = p.board.filter((b) => b.zone === "flank").length;
        label(g, z.x, z.y + z.r * 0.72 + 8, `FLANK ${n}/2`, hexA(PAL.teal, 0.95));
      } else {
        const col = z.kind === "defend" ? PAL.gold : TEAM.red.g;
        g.fillStyle = hexA(col, hot ? 0.3 : dragging ? 0.1 : 0.05);
        g.strokeStyle = hexA(col, hot ? 1 : dragging ? 0.8 : 0.35); g.lineWidth = hot ? 3 : 2; g.setLineDash(hot ? [] : [7, 6]);
        g.beginPath(); g.arc(z.x, z.y, z.r, 0, Math.PI * 2); g.fill(); g.stroke();
        label(g, z.x, z.y - z.r - 6, z.label.toUpperCase(), hexA(col, dragging ? 1 : 0.7));
      }
      g.restore();
    }
  }
  if (phase === "plan" && me().pendingBuild) {
    const kind = me().pendingBuild;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (const i of me().freeSpots(kind)) {
      const [x, y] = BUILD_SPOTS[kind][i];
      g.save();
      g.fillStyle = hexA(PAL.purple, 0.18 + 0.15 * pulse); g.strokeStyle = PAL.purple; g.lineWidth = 2.5; g.setLineDash([5, 4]);
      g.beginPath(); g.arc(x, y, 16 + 3 * pulse, 0, Math.PI * 2); g.fill(); g.stroke();
      g.restore();
      label(g, x, y + 1, kind === "pad" ? "»" : kind === "mortar" ? "◉" : "⌖", "#fff", 12);
    }
  }
  const teams = phase === "reveal" ? ["red", "blue"] : ["red"];
  for (const team of teams) {
    const p = match.players[team];
    const T = TEAM[team];
    const pos = planPositions(team);
    for (const b of p.board) {
      const role = roleFor(b.cls, b.zone);
      const lift = drag && drag.moved && drag.kind === "unit" && drag.id === b.id;
      if (lift) continue;
      if (role.order === "raid") drawRoute(g, [pos.get(b.id), ...ROUTES[b.zone].map((q) => mirror(q, team)), mirror([CFG.standX, 280], team === "red" ? "blue" : "red")], hexA(T.g, 0.55), []);
      else if (role.order === "flank") drawRoute(g, [POD[team], ...ROUTES.flank.map((q) => mirror(q, team)), mirror([CFG.standX, 280], team === "red" ? "blue" : "red")], hexA(PAL.teal, 0.6), [3, 6]);
    }
    const list = [...p.board].sort((a, b) => pos.get(a.id)[1] - pos.get(b.id)[1]);
    for (const b of list) {
      const [x, y] = pos.get(b.id);
      const lift = drag && drag.moved && drag.kind === "unit" && drag.id === b.id;
      const H = drawPlanUnit(g, b.cls, team, x, y, { star: b.star, alpha: lift ? 0.25 : 1, ring: sel === b.id ? "#ffffff" : null });
      const rad = RADIUS[UNITS[b.cls].weight];
      if (team === "red" && phase === "plan" && !match.sudden && me().canUpgrade(b)) label(g, x + 9, y + rad * 0.7 - H - 6, "▲", PAL.gold, 9);
      if (team === "red" && phase === "plan" && !b.fixed && p.board.some((v) => v.fixed)) label(g, x, y + rad + 8, "NEW", PAL.teal, 8);
      void H;
    }
  }
  // drop preview for a shop drag
  if (dragging && drag.zone && drag.kind === "shop") {
    const z = ZONES[drag.zone];
    drawPlanUnit(g, drag.cls, "red", z.x, z.y, { alpha: 0.5 });
  }
}
function label(g, x, y, text, color, size = 9) {
  g.save();
  g.font = `700 ${size}px Fredoka, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 3; g.strokeStyle = "rgba(15,13,20,0.85)"; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y);
  g.restore();
}

// ── HUD ──────────────────────────────────────────────────────
function pips(el, n) {
  const key = String(n);
  if (el.dataset.n === key) return;
  el.dataset.n = key;
  el.replaceChildren(...[0, 1, 2].map((i) => h("i", { class: i < n ? "f" : "" })));
}
function updateHud() {
  const live = battle && (phase === "battle" || phase === "ending");
  const sr = match ? match.score.red + (live ? battle.caps.red : 0) : 0;
  const sb = match ? match.score.blue + (live ? battle.caps.blue : 0) : 0;
  pips($("pips-red"), sr); pips($("pips-blue"), sb);
  setText($("round-label"), match && match.round ? (match.sudden ? "SUDDEN FLAG" : `ROUND ${match.round}`) : "BANNER RUSH");
  let clock = "";
  if (live) {
    const t = battle.sudden ? battle.t : Math.max(0, CFG.battleLen - battle.t);
    clock = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  } else clock = { title: "", setup: "SETUP", plan: "PLAN", reveal: "REVEAL", recap: "DONE", over: "FINAL" }[phase] ?? "";
  setText($("clock"), clock);
  const fr = $("flag-red"), fb = $("flag-blue");
  if (live) {
    const st = (f) => (f.state === "home" ? "HOME" : f.state === "carried" ? "TAKEN" : "DROPPED");
    setText(fr, `YOUR FLAG · ${st(battle.flags.red)}`); fr.className = "chip r";
    setText(fb, `ENEMY FLAG · ${st(battle.flags.blue)}`); fb.className = "chip b";
  } else { setText(fr, ""); setText(fb, ""); }
  let hint = "";
  if (phase === "plan") {
    if (!me().card) hint = "Pick your free card first";
    else if (me().pendingBuild) hint = `Tap a glowing spot to place your ${CARDS[me().pendingBuild].name}`;
    else if (match.sudden) hint = "Sudden Flag: next capture wins. Drag units to set up, then Ready.";
    else if (match.round === 1) hint = "Drag a unit from the bar into a lane. Tap a placed unit for upgrades.";
    else hint = "Drag units between lanes, the teleporter and Defend. Drag one onto the bar to sell it.";
  } else if (phase === "reveal") hint = "Both squads revealed. Lines show each raider's route.";
  setText($("hint"), hint);
}

let bannerTimer = 0;
function banner(text, ms = 2500) {
  const b = $("banner");
  b.textContent = text; b.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
}
function modal(cls, ...kids) {
  const m = $("modal");
  m.replaceChildren(h("div", { class: `card-modal ${cls}` }, ...kids));
  m.hidden = false;
}
function closeModal() { $("modal").hidden = true; }

// ── duel arena: pick two units and watch them fight in the Anvil ──
let duel = null; // { battle, back, done }
const duelCfg = { red: { cls: "dasher", ab: null, star: 1 }, blue: { cls: "bulwark", ab: null, star: 1 } };
function showDuelPicker() {
  const side = (team) => {
    const c = duelCfg[team];
    const abs = ABILITIES[c.cls];
    const ab = c.ab && abs.some(([k]) => k === c.ab) ? c.ab : abs[0][0];
    const cur = abs.find(([k]) => k === ab);
    return h("div", { class: `dside ${team}` },
      h("h3", {}, team === "red" ? "Red" : "Blue"),
      h("div", { class: "dunits" }, SHOP_UNITS.map((k) => h("button", { class: `du ${k === c.cls ? "on" : ""}`, title: `${INFO[k].name}: strong vs ${strongText(k)}`, onclick: () => { c.cls = k; c.ab = null; sound("ui_click"); showDuelPicker(); } },
        h("canvas", { "data-cls": k, "data-team": team }), h("span", {}, INFO[k].name)))),
      h("div", { class: "opts" }, abs.map(([k, name, text]) => h("button", { class: k === ab ? "on" : "", title: text, onclick: () => { c.ab = k; sound("ui_click"); showDuelPicker(); } }, name))),
      h("div", { class: "abtx" }, cur[2]),
      h("div", { class: "stars-pick" }, [1, 2, 3].map((n) => h("button", { class: n === c.star ? "on" : "", onclick: () => { c.star = n; showDuelPicker(); } }, STAR(n)))),
      h("div", { class: "vs" }, `Strong vs ${strongText(c.cls)}`));
  };
  const r = duelCfg.red.cls, b = duelCfg.blue.cls;
  const note = STRONG_VS[r]?.includes(b) && STRONG_VS[b]?.includes(r) ? "They counter each other."
    : STRONG_VS[r]?.includes(b) ? `${INFO[r].name} counters ${INFO[b].name}: +${Math.round((COUNTER_MULT - 1) * 100)}% damage.`
    : STRONG_VS[b]?.includes(r) ? `${INFO[b].name} counters ${INFO[r].name}: +${Math.round((COUNTER_MULT - 1) * 100)}% damage.`
    : "Neither one counters the other.";
  modal("duel",
    h("h2", {}, "Duel arena"),
    h("p", { class: "note" }, "Pick two units and watch them fight one on one in the Anvil. No respawns, first one down loses."),
    h("div", { class: "dsides" }, side("red"), h("div", { class: "dvs" }, "VS"), side("blue")),
    h("p", { class: "lead dnote" }, note),
    h("div", { class: "row" },
      h("button", { onclick: leaveDuel }, phase === "duel" ? "Leave arena" : "Close"),
      h("button", { class: "primary", onclick: startDuel }, "Fight!")));
  requestAnimationFrame(() => { for (const c of $("modal").querySelectorAll("canvas[data-cls]")) portrait(c, c.dataset.cls, c.dataset.team || "red"); });
}
function startDuel() {
  sound("match_start");
  const cx = MW / 2, cy = 285;
  const mk = (team, x) => {
    const c = duelCfg[team];
    const ab = c.ab && ABILITIES[c.cls].some(([k]) => k === c.ab) ? c.ab : ABILITIES[c.cls][0][0];
    return new Unit({ team, cls: c.cls, order: "duel", star: c.star, ab, home: [x, cy], uid: `${team[0]}_${c.cls}1` });
  };
  const back = duel ? duel.back : phase;
  const b = new Battle({ units: [mk("red", cx - 80), mk("blue", cx + 80)], map: new GameMap(), seed: (Math.random() * 1e6) | 0, duel: true, emit: onEvent });
  duel = { battle: b, back, done: false };
  phase = "duel";
  closeModal(); closePop(); sel = null;
  feed = []; renderFeed();
  R.bake(b.map, b.pads, { pools: [] });
  R.clearFx();
  R.setView({ x: cx - 300, y: cy - 170, w: 600, h: 340 });
  acc = 0; paused = false;
  renderBar();
}
function showDuelResult() {
  if (!duel) return;
  const b = duel.battle;
  const [ru, bu] = b.units;
  const won = b.winnerTeam;
  const line = (u) => h("li", {}, h("b", { class: u.team === "red" ? "r" : "b" }, `${INFO[u.cls].name} ${STAR(u.star)}`), ` · ${Math.round(u.stats.dmg)} damage dealt · ${u.alive ? `${Math.max(0, Math.round(u.hp))}/${Math.round(u.maxhp)} HP left` : "down"}`);
  modal("duel-res",
    h("h2", {}, won ? `${won === "red" ? "Red" : "Blue"} ${INFO[(won === "red" ? ru : bu).cls].name} wins` : "Time: no winner"),
    h("p", { class: "note" }, `Lasted ${b.t.toFixed(1)} s.`),
    h("ul", {}, line(ru), line(bu)),
    h("div", { class: "row" },
      h("button", { onclick: leaveDuel }, "Leave arena"),
      h("button", { onclick: showDuelPicker }, "Change units"),
      h("button", { class: "primary", onclick: startDuel }, "Rematch")));
}
function leaveDuel() {
  closeModal();
  if (!duel) return;
  phase = duel.back;
  duel = null;
  if (speed < 1) setSpeed(1);
  feed = []; renderFeed();
  R.setView(null);
  R.clearFx();
  if (match) refreshPreview();
  renderBar();
  updateHud();
  if (phase === "setup") showSetup();
  else if (phase === "plan" && !me().card) showCards();
}
function duelBar() {
  const r = duelCfg.red, bl = duelCfg.blue;
  return [
    h("div", { class: "duel-title" }, h("b", { class: "r" }, `${INFO[r.cls].name} ${STAR(r.star)}`), " vs ", h("b", { class: "b" }, `${INFO[bl.cls].name} ${STAR(bl.star)}`)),
    h("div", { class: "grow" }),
    h("div", { class: "speed" },
      ...[[0.5, "½×"], [1, "1×"], [2, "2×"]].map(([s, t]) => h("button", { "data-speed": s, class: speed === s ? "on" : "", onclick: () => { setSpeed(s); renderBar(); } }, t))),
    h("button", { onclick: showDuelPicker }, "Change units"),
    h("button", { class: "primary", onclick: leaveDuel }, "Leave arena"),
  ];
}

// ── bottom bar ───────────────────────────────────────────────
function renderBar() {
  const bar = $("bar");
  bar.replaceChildren();
  if (!match || phase === "setup") return;
  if (phase === "duel") bar.append(...duelBar());
  else if (phase === "plan") bar.append(...planBar());
  else if (phase === "reveal") bar.append(...revealBar());
  else bar.append(...battleBar());
  updateHud();
  requestAnimationFrame(() => { for (const c of bar.querySelectorAll("canvas[data-cls]")) portrait(c, c.dataset.cls, c.dataset.team || "red"); });
}

function cardChip(team) {
  const p = match.players[team];
  if (!p.card) return null;
  const c = CARDS[p.card];
  return h("div", { class: `c ${c.type} ${team === "blue" ? "b" : ""}`, title: c.text, onclick: () => banner(`${c.name}: ${c.text}`, 4000) }, team === "red" ? "" : h("small", {}, "Enemy: "), `${ICON[p.card] ?? (c.type === "unit" ? "✚" : "")} ${c.name}`.trim());
}

function planBar() {
  const p = me();
  const out = [];
  const sudden = match.sudden;
  if (!sudden) {
    out.push(h("div", { class: "grp shop" }, SHOP_UNITS.map((k) => {
      const u = UNITS[k];
      const open = p.unlocked.has(k);
      const have = p.countOf(k);
      const ab = abilityOf("red", k);
      const tip = `${INFO[k].name} (${INFO[k].role}), ${u.cost} gold${open ? "" : `, unlock ${UNLOCK_COST}`}\nHP ${u.hp} · speed ${Math.round(u.speed * CFG.speedScale)} · ${u.weight} · range ${u.range}\n${ab.name}: ${ab.text}`;
      if (!open) {
        const can = p.canUnlock(k);
        return h("div", { class: `ucard locked ${can ? "" : "cant"}`, title: tip, onclick: () => tryUnlock(k) },
          h("span", { class: "cost lock" }, `🔒${UNLOCK_COST}`),
          h("canvas", { "data-cls": k }),
          h("div", { class: "nm" }, INFO[k].name), h("div", { class: "role" }, "Tap to unlock"));
      }
      const can = p.canBuy(k);
      const el = h("div", { class: `ucard ${can ? "" : "cant"}`, title: tip },
        h("span", { class: "cost" }, u.cost),
        have > 0 && h("span", { class: "tag" }, `×${have}`),
        h("canvas", { "data-cls": k }),
        h("div", { class: "nm" }, INFO[k].name), h("div", { class: "role" }, INFO[k].role));
      el.addEventListener("pointerdown", (e) => beginDrag(e, el, { kind: "shop", cls: k, ok: can }));
      return el;
    })));
  }
  out.push(h("div", { class: "mycard" },
    p.pendingBuild ? h("div", { class: "c pickme building" }, `Place your ${CARDS[p.pendingBuild].name}`) : p.card ? cardChip("red") : h("div", { class: "c pickme", onclick: showCards }, "★ Pick a free card")));
  out.push(h("div", { class: "grow" }));
  const sub = sudden ? "Next capture wins" : `Squad ${p.board.length}/${BOARD_MAX}`;
  out.push(h("div", { class: "wallet" },
    h("div", { class: "gold-box" }, h("div", { class: "gold-amt" }, h("i"), p.gold), h("div", { class: "gold-sub" }, sub)),
    h("button", { class: "primary", id: "ready", disabled: !p.card || !!p.pendingBuild || !p.board.length, title: !p.card ? "Pick a card first" : p.pendingBuild ? "Place your building first" : "Lock in (Enter)", onclick: startReveal }, "Ready")));
  return out;
}

function showEnemyAbilities() {
  const used = [...new Set(ai().board.map((b) => b.cls))];
  modal("",
    h("h2", {}, "Enemy abilities"),
    h("ul", {}, used.map((cls) => { const a = abilityOf("blue", cls); return h("li", {}, h("b", {}, `${INFO[cls].name}: ${a.name}`), `. ${a.text}`); })),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: closeModal }, "OK")));
}
function revealBar() {
  return [
    h("div", { class: "mycard vs" }, cardChip("red"), cardChip("blue")),
    h("div", { class: "mycard" }, h("div", { class: "c", onclick: showEnemyAbilities }, "Enemy abilities")),
    h("div", { class: "grow" }),
    h("div", { class: "wallet" }, h("div", { class: "gold-box" }, h("div", { class: "gold-amt" }, h("i"), me().gold), h("div", { class: "gold-sub" }, `vs ${ai().style} drafter`)),
      h("button", { class: "primary", onclick: startBattle }, "Start battle")),
  ];
}

function battleBar() {
  return [
    h("div", { class: "mycard vs" }, cardChip("red"), cardChip("blue")),
    h("div", { class: "grow" }),
    h("div", { class: "speed" },
      h("button", { id: "pause", onclick: togglePause, title: "Pause (Space)" }, paused ? "▶" : "❚❚"),
      ...[[1, "1×"], [2, "2×"], [4, "4×"]].map(([s, t]) => h("button", { "data-speed": s, class: speed === s ? "on" : "", onclick: () => setSpeed(s) }, t)),
      h("button", { onclick: skip, title: "Finish the battle instantly" }, "⏭")),
  ];
}

// ── card pick ────────────────────────────────────────────────
function showCards() {
  const p = me();
  if (p.card) return;
  modal("wide",
    h("div", { class: "pick-title" }, match.sudden ? "Sudden Flag: pick a power-up" : `Round ${match.round}: pick a free ${{ unit: "unit", building: "building", power: "power-up" }[match.set]}`),
    h("div", { class: "pick-sub" }, `Both teams choose from the same set. Sets rotate each round: free units, then buildings, then power-ups. You'll see the enemy's pick at the reveal.`),
    h("div", { class: "cards" }, [...match.cards, ...(match.cards.some((k) => p.canPick(k)) ? [] : ["pass"])].map((k) => {
      const c = CARDS[k];
      const ok = p.canPick(k);
      return h("button", { class: `rcard ${c.type}`, disabled: !ok, onclick: () => pickCard(k) },
        h("div", { class: "ty" }, TYPE_NAME[c.type]), h("div", { class: "ic" }, c.type === "unit" ? h("canvas", { "data-cls": c.cls }) : ICON[k]), h("div", { class: "nm" }, c.name),
        h("div", { class: "tx" }, c.type === "unit" ? `${INFO[c.cls].role}. ${abilityOf("red", c.cls)?.name}: ${abilityOf("red", c.cls)?.text} Strong vs ${strongText(c.cls)}.${me().unlocked.has(c.cls) ? "" : " Not in your shop: this is a free trial."}` : c.text),
        h("div", { class: "go" }, ok ? "Take it" : c.type === "unit" ? "Squad is full" : "Already maxed"));
    })),
    h("div", { class: "pick-foot" }, h("button", { onclick: closeModal }, "Look at the map first")));
  requestAnimationFrame(() => { for (const c of $("modal").querySelectorAll(".rcard canvas[data-cls]")) portrait(c, c.dataset.cls); });
}

// ── dragging (mouse and touch) ───────────────────────────────
const ghost = $("ghost");
function beginDrag(e, el, d) {
  if (e.button > 0) return;
  e.preventDefault();
  drag = { ...d, el, sx: e.clientX, sy: e.clientY, moved: false, pid: e.pointerId, zone: null, sell: false, overMap: false };
  try { (el || canvas).setPointerCapture(e.pointerId); } catch { /* ignore */ }
}
function showGhost(cls) {
  ghost.hidden = false;
  portrait(ghost.querySelector("canvas"), cls);
  drag.el?.classList.add("dragging");
}
function moveDrag(x, y) {
  ghost.style.left = `${x}px`; ghost.style.top = `${y}px`;
  const rc = canvas.getBoundingClientRect(), rb = $("bar").getBoundingClientRect();
  drag.overMap = x >= rc.left && x <= rc.right && y >= rc.top && y <= rc.bottom;
  drag.sell = drag.kind === "unit" && y >= rb.top;
  $("bar").classList.toggle("sellzone", drag.sell);
  drag.zone = null;
  let text = "";
  if (drag.overMap) {
    const [wx, wy] = R.toWorld(x, y);
    drag.zone = zoneAt(wx, wy, true);
    if (drag.zone) text = roleFor(drag.cls, drag.zone).text;
  }
  if (drag.sell) {
    const b = me().board.find((v) => v.id === drag.id);
    text = `Sell for ${b.spent} gold`;
  }
  const sp = ghost.querySelector("span");
  sp.textContent = text; sp.className = drag.sell ? "sell" : "";
}
function endDrag(e, cancel = false) {
  const d = drag;
  drag = null;
  ghost.hidden = true;
  $("bar").classList.remove("sellzone");
  d.el?.classList.remove("dragging");
  if (cancel) return;
  const p = me();
  if (!d.moved) {
    // taps
    if (d.kind === "shop") tryBuy(d, null);
    else if (d.kind === "unit") openPop(d.id);
    return;
  }
  if (d.kind === "shop") {
    if (d.zone) tryBuy(d, d.zone);
  } else if (d.kind === "unit") {
    if (d.sell) { const g = p.sell(d.id); sound("ui_click"); banner(`Sold for ${g} gold`, 1500); sel = null; closePop(); renderBar(); }
    else if (d.zone) {
      const b = p.board.find((v) => v.id === d.id);
      if (b.zone === d.zone) return;
      if (!p.zoneOk(d.zone)) { banner(zoneFullText(d.zone), 2000); return; }
      p.move(d.id, d.zone);
      sound("ui_click");
      banner(roleFor(b.cls, b.zone).text, 1400);
    }
  }
}
function zoneFullText(zone) {
  return zone === "defend" ? `Defend holds ${CFG.defendMax} units. Put more guards in a lane or the Gulch.` : "The flank teleporter holds 2 units";
}
function tryUnlock(k) {
  const p = me();
  if (!p.unlock(k)) { banner(`Unlocking a new unit type costs ${UNLOCK_COST} gold`, 2000); return; }
  sound("ui_click");
  banner(`${INFO[k].name} unlocked: drag one onto the field for ${UNITS[k].cost} gold`, 2400);
  renderBar();
}
function tryBuy(d, zone) {
  const p = me();
  if (!d.ok) {
    const k = d.cls;
    banner(UNITS[k].cost > p.gold ? "Not enough gold" : `Squad is full (${BOARD_MAX}). Sell a unit, or upgrade the ones you have.`, 2000);
    return;
  }
  if (zone && !p.zoneOk(zone)) { banner(zoneFullText(zone), 2000); return; }
  const r = p.buy(d.cls, zone);
  if (!r) return;
  sound("ui_click");
  if (!zone) banner(`${INFO[d.cls].name} → ${ZONES[r.added.zone].label}. Drag it to move.`, 2000);
  renderBar();
}

window.addEventListener("pointermove", (e) => {
  if (drag && e.pointerId === drag.pid) {
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 7) {
      if (!drag.ok) {
        if (drag.kind === "unit" && !drag.warned) { drag.warned = true; banner("Locked in: units from earlier rounds stay where they are. Only new units can move.", 2400); }
        return;
      }
      drag.moved = true; closePop(); showGhost(drag.cls);
    }
    if (drag.moved) moveDrag(e.clientX, e.clientY);
  } else if (!drag && phase === "plan" && e.target === canvas && e.pointerType === "mouse") {
    const [wx, wy] = R.toWorld(e.clientX, e.clientY);
    canvas.style.cursor = unitHit(wx, wy) ? "grab" : "default";
  }
});
window.addEventListener("pointerup", (e) => { if (drag && e.pointerId === drag.pid) endDrag(e); });
window.addEventListener("pointercancel", (e) => { if (drag && e.pointerId === drag.pid) endDrag(e, true); });
canvas.addEventListener("pointerdown", (e) => {
  if (phase !== "plan" || !match) return;
  const [wx, wy] = R.toWorld(e.clientX, e.clientY);
  const p = me();
  if (p.pendingBuild) {
    const kind = p.pendingBuild;
    const i = p.freeSpots(kind).find((j) => Math.hypot(BUILD_SPOTS[kind][j][0] - wx, BUILD_SPOTS[kind][j][1] - wy) < 28);
    if (i != null && p.placeBuilding(i)) { sound("ui_click"); banner(`${CARDS[kind].name} built`, 1600); refreshPreview(); renderBar(); return; }
  }
  const b = unitHit(wx, wy);
  if (b) beginDrag(e, null, { kind: "unit", id: b.id, cls: b.cls, ok: !b.fixed });
  else closePop();
});

// ── unit popover ─────────────────────────────────────────────
function openPop(id) {
  sel = id;
  const p = me();
  const b = p.board.find((v) => v.id === id);
  if (!b) return closePop();
  const pop = $("pop");
  const sudden = match.sudden;
  const refund = b.spent;
  const uc = upgradeCost(b);
  const ab = abilityOf("red", b.cls);
  pop.replaceChildren(
    h("button", { class: "x", onclick: closePop }, "×"),
    h("div", { class: "nm" }, INFO[b.cls].name, h("span", { class: "stars" }, STAR(b.star))),
    h("div", { class: "role" }, roleFor(b.cls, b.zone).text, b.fixed ? " · 🔒 locked in" : ""),
    ab && h("div", { class: "sig" }, h("b", {}, ab.name), ": ", ab.text),
    h("div", { class: "acts" },
      !sudden && uc != null && h("button", { class: "up", disabled: !p.canUpgrade(b), title: "+60% HP and damage at ★★, +130% at ★★★", onclick: () => { p.upgrade(b.id); sound("ui_click"); openPop(id); renderBar(); } }, `Upgrade to ${STAR(b.star + 1)} · ${uc}g`),
      !sudden && !b.fixed && h("button", { onclick: () => { p.sell(b.id); sound("ui_click"); closePop(); renderBar(); } }, `Sell +${refund}g`)),
  );
  pop.hidden = false;
  placePop();
}
function placePop() {
  const pop = $("pop");
  if (pop.hidden || !match || phase !== "plan") return closePop();
  const pos = planPositions("red").get(sel);
  if (!pos) return closePop();
  const b = me().board.find((v) => v.id === sel);
  const rad = RADIUS[UNITS[b.cls].weight];
  const [sx, sy] = R.toScreen(pos[0], pos[1] + rad * 0.7 - bodyHeight(rad) - 6);
  const W = stage.clientWidth;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  const left = Math.max(pw / 2 + 4, Math.min(W - pw / 2 - 4, sx));
  const below = sy - ph < 4;
  pop.style.left = `${left}px`;
  pop.style.top = `${below ? R.toScreen(pos[0], pos[1] + rad * 2)[1] + ph : sy}px`;
}
function closePop() { sel = null; $("pop").hidden = true; }

// ── recap / over / title / help ─────────────────────────────
function unitTable(team) {
  const us = battle.units.filter((u) => u.team === team && !STATIC.has(u.cls));
  return h("table", { class: "stats" },
    h("tr", {}, h("th", {}, team === "red" ? "Your unit" : "Enemy unit"), h("th", {}, "Kills"), h("th", {}, "Deaths"), h("th", {}, "Grabs"), h("th", {}, "Caps"), h("th", {}, "Top speed")),
    us.map((u) => h("tr", {}, h("td", {}, `${INFO[u.cls].name} ${STAR(u.star)}`), h("td", {}, u.stats.kills), h("td", {}, u.stats.deaths), h("td", {}, u.stats.grabs), h("td", {}, u.stats.caps), h("td", {}, `${u.stats.top.toFixed(1)}×`))));
}
function showRecap(rec) {
  const income = 5 + 2 * rec.caps.red + (match.score.red < match.score.blue ? 1 : 0);
  const next = match.round === 4 ? "Sudden Flag" : `Round ${match.round + 1}`;
  modal("",
    h("h2", {}, rec.caps.red > rec.caps.blue ? "Round won" : rec.caps.red < rec.caps.blue ? "Round lost" : "Round drawn"),
    h("p", {}, `This round: you ${rec.caps.red}, enemy ${rec.caps.blue}. Match score ${match.score.red} : ${match.score.blue}.`),
    rec.mvp && h("p", {}, `MVP: ${NAME(rec.mvp.uid)} (${rec.mvp.stats.caps} caps, ${rec.mvp.stats.grabs} grabs, ${rec.mvp.stats.kills} kills).`),
    h("h3", {}, "Units"), unitTable("red"), unitTable("blue"),
    h("p", { class: "note" }, `Next round you get ${income} gold (you have ${me().gold} banked). Your squad stays on the field.`),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: () => { sound("ui_click"); startPlan(); } }, `Plan ${next}`)),
  );
}
function showOver() {
  const w = match.winner;
  modal("",
    h("h2", { class: w === "red" ? "red" : w === "blue" ? "blue" : "" }, w === "red" ? "Victory!" : w === "blue" ? "Defeat" : "Draw"),
    h("p", {}, `Final score ${match.score.red} : ${match.score.blue} against the ${ai().style} drafter.`),
    h("p", { class: "note" }, `Your cards: ${me().picks.map((k) => CARDS[k].name).join(", ")}. Theirs: ${ai().picks.map((k) => CARDS[k].name).join(", ")}.`),
    h("h3", {}, "Last battle"), unitTable("red"), unitTable("blue"),
    h("h3", {}, "Play again"),
    h("div", { class: "choice" }, ...styleButtons()),
  );
}
function styleButtons() {
  return [
    ["random", "Random opponent", "Any of the three drafters"],
    ["speed", "Speed drafter", "Many raiders, pads and speed cards"],
    ["control", "Control drafter", "Guards, buildings, strikes, upgrades"],
    ["balanced", "Balanced drafter", "A bit of everything"],
  ].map(([k, n, d]) => h("button", { onclick: () => { sound("ui_click"); newMatch(k); } }, n, h("small", {}, d)));
}
function showTitle() {
  phase = "title";
  previewBattle = null;
  R.bake(new GameMap(), BASE_PADS);
  renderBar();
  updateHud();
  modal("",
    h("h2", {}, "Banner Rush"),
    h("p", {}, "Capture the flag, auto-battler style. Buy troopers from the bar, drag them into lanes, pick a free card each round, then watch them race for the enemy flag. First to 3 captures wins."),
    h("h3", {}, "Pick an opponent"),
    h("div", { class: "choice" }, ...styleButtons()),
    h("p", { class: "note" }, "Playtest build on Cinder Ridge v2.2. Every match rolls new mirrored random defenses. Tap ? for the rules."),
  );
}
function showHelp() {
  modal("",
    h("h2", {}, "How to play"),
    h("h3", {}, "Each round"),
    h("ul", {},
      h("li", {}, "Pick one free card. Both teams choose from the same set of three, and the set rotates each round: free units, then buildings (they stay all match), then power-ups (one round)."),
      h("li", {}, `Before the match, pick a free starting lineup of ${START_TYPES} unit types (one of each starts on the field) and one of four abilities for each unit type.`),
      h("li", {}, `The shop always shows all 8 unit types. Types in your lineup cost their base price. Any other type costs ${UNLOCK_COST} gold to unlock once, then its base price.`),
      h("li", {}, `Counters: each unit deals +${Math.round((COUNTER_MULT - 1) * 100)}% damage to the types it is strong against. Against raiders the bonus tops out at +${Math.round((CFG.raiderCounterMult - 1) * 100)}%, and only for packs or rushes: guards and Arcwrights punish raiders that run together, and a squad that is mostly raiders (3 or more) takes the bonus everywhere and loses its flag-carrier perks. A lone raider in a mixed squad takes none. Try match-ups in the Duel arena (⚔).`),
      h("li", {}, `Drag units from the bar onto the map, up to ${BOARD_MAX}. Tap a card to drop it in a sensible spot. Go wide with lots of cheap units, or upgrade a few into ★★ and ★★★ (+60% / +130% HP and damage).`),
      h("li", {}, `Where you drop a unit is its job. Raiders (Dasher, Breacher) in a lane raid down it. Anyone else in a lane escorts raiders there. The flank teleporter (max 2) sends a unit by drop pod into the enemy Gulch. Defend holds your flag (max ${CFG.defendMax} units); Lancer and Arcwright overwatch from Defend or the High road.`),
      h("li", {}, "Units stay on the field between rounds and are locked in once a round is played: they can't move or be sold, only upgraded. Units you add this round (marked NEW) can be dragged to another zone or onto the bar to sell (full refund)."),
      h("li", {}, "Building cards (Turret, Mortar, Boost Pad) let you choose the spot: tap one of the glowing spots on your half."),
      h("li", {}, "Ready, then Reveal shows the enemy squad and card. The battle plays itself for 60 seconds."),
    ),
    h("h3", {}, "Scoring"),
    h("ul", {},
      h("li", {}, "Carry the enemy flag to your own stand while your flag is home. First to 3 captures wins; after round 4 comes Sudden Flag."),
      h("li", {}, `Grabbing the flag patches the carrier up to full HP and raises a ${CFG.grabShield} s grab shield: half damage, no knock-loose, and it slips through enemy bodies. After that, carriers take ${Math.round((1 - CFG.carrierArmor) * 100)}% less damage but can't shoot, and a big push knocks the flag loose.`),
      h("li", {}, "Income: 6 gold a round, +2 per capture last round, +1 if you're behind."),
    ),
    h("h3", {}, "Controls"),
    h("p", {}, h("kbd", {}, "Space"), " pause · ", h("kbd", {}, "1"), " ", h("kbd", {}, "2"), " ", h("kbd", {}, "3"), " speed · ", h("kbd", {}, "Enter"), " ready · ", h("kbd", {}, "M"), " mute"),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: () => (match ? (phase === "setup" ? showSetup() : phase === "plan" && !me().card ? showCards() : closeModal()) : showTitle()) }, "Got it")),
  );
}

// ── controls ─────────────────────────────────────────────────
function setSpeed(s) {
  speed = s;
  for (const b of document.querySelectorAll("[data-speed]")) b.classList.toggle("on", Number(b.dataset.speed) === s);
}
function togglePause() { paused = !paused; const b = $("pause"); if (b) b.textContent = paused ? "▶" : "❚❚"; }
function skip() {
  if (phase !== "battle" || !battle) return;
  const quiet = battle.emitFn;
  battle.emitFn = (k, e) => { if (["flag_capture", "flag_pickup", "unit_death", "flag_drop"].includes(k)) onEvent(k, e); };
  let n = 0;
  while (!battle.over && n++ < 20000) battle.step();
  battle.emitFn = quiet;
}
$("help-btn").addEventListener("click", showHelp);
$("duel-btn").addEventListener("click", () => {
  if (phase === "duel") return showDuelPicker();
  if (!match || !["setup", "plan", "recap", "over"].includes(phase)) { banner("Open the duel arena between battles", 2000); return; }
  showDuelPicker();
});
$("mute").addEventListener("click", toggleMute);
function toggleMute() { audio.setMuted(!audio.muted); $("mute").textContent = audio.muted ? "×" : "♪"; }
const fullBtn = $("full");
if (!document.fullscreenEnabled) fullBtn.hidden = true;
fullBtn.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else { await document.documentElement.requestFullscreen(); await screen.orientation?.lock?.("landscape").catch(() => {}); }
  } catch { /* not allowed here */ }
});
$("rotate-ok").addEventListener("click", () => document.body.classList.add("portrait-ok"));
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && phase === "battle") { e.preventDefault(); togglePause(); }
  if (e.key === "1") setSpeed(1);
  if (e.key === "2") setSpeed(2);
  if (e.key === "3") setSpeed(4);
  if (e.key === "Enter" && phase === "plan") startReveal();
  if (e.key === "Escape") closePop();
  if (e.key === "m" || e.key === "M") toggleMute();
});
document.addEventListener("contextmenu", (e) => { if (e.target === canvas || e.target.closest?.(".ucard")) e.preventDefault(); });

// dev hook for automated playtests
window.__game = {
  get match() { return match; }, get phase() { return phase; }, get battle() { return battle; },
  newMatch, startReveal, startBattle, setSpeed, pickCard, renderBar, R,
  worldToClient(x, y) { const r = canvas.getBoundingClientRect(); const [sx, sy] = R.toScreen(x, y); return [r.left + sx, r.top + sy]; },
  planPositions, BUILD_SPOTS,
};

R.resize();
showTitle();
void isRaider;
