// Banner Rush playtest build: you (red) against an AI drafter (blue) on Cinder Ridge v2.2.
// Flow per round: Plan (shop, squad, orders, gold sinks, call-in, tactic) -> Reveal -> Battle -> Recap.

import { AudioManager } from "./audio/AudioManager.js";
import { AUDIO_MANIFEST } from "./audio/manifest.js";
import audioFiles from "virtual:audio-files";
import { synth } from "./audio/synth.js";
import { DT, UNITS, CFG, MW, ROUTES, mirror, GameMap, BASE_PADS } from "./game/sim.js";
import { Match, SINKS, CALLINS, TACTICS, ORDERS, ROUTE_NAMES, AI_STYLES, BOARD_MAX, canOverwatch, TURRET_SLOTS, PAD_SLOTS, MORTAR_SPOT, TITAN_SPOT } from "./game/match.js";
import { Renderer, TEAM, PAL, GLYPH, drawPad, hexA } from "./render/renderer.js";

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
  titan: { name: "Titan", role: "Siege", sig: "Long lobbed cannon and a stomp. Can't carry the flag." },
  turret: { name: "Turret", role: "Map", sig: "" }, mortar: { name: "Mortar", role: "Map", sig: "" }, sentry: { name: "Sentry", role: "Map", sig: "" },
};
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
const R = new Renderer(canvas);
let match = null;
let phase = "title"; // title | plan | reveal | battle | recap | over
let battle = null;
let previewBattle = null;
let speed = 1, paused = false, acc = 0;
let feed = [];
let selected = null; // squad entry id highlighted on the map

window.addEventListener("resize", () => { R.resize(); });

// ── flow ─────────────────────────────────────────────────────
function newMatch(aiStyle) {
  const style = aiStyle === "random" ? AI_STYLES[Math.floor(Math.random() * AI_STYLES.length)] : aiStyle;
  match = new Match({ aiStyle: style });
  startPlan();
}

function startPlan() {
  match.nextRound();
  phase = "plan";
  battle = null;
  R.clearFx();
  refreshPreview();
  closeModal();
  $("battle-bar").hidden = true;
  if (match.sudden) banner("Sudden Flag: next capture wins. Only call-ins are for sale.", 5000);
  else banner(`Round ${match.round}: plan your squad`, 2500);
  renderSide();
  renderTop();
}

function refreshPreview() {
  previewBattle = match.makeBattle(() => {});
  R.bake(previewBattle.map, previewBattle.pads, { pools: match.layout.pools });
}

function startReveal() {
  sound("ui_click");
  phase = "reveal";
  refreshPreview();
  renderSide();
  renderTop();
  banner("Reveal: both builds are locked", 2500);
}

function startBattle() {
  sound("match_start");
  phase = "battle";
  feed = [];
  battle = match.makeBattle(onEvent);
  R.bake(battle.map, battle.pads, { pools: match.layout.pools });
  R.clearFx();
  acc = 0; paused = false;
  setSpeed(speed);
  $("battle-bar").hidden = false;
  $("pause").textContent = "Pause";
  renderSide();
  renderTop();
}

function endBattle() {
  const rec = match.endRound();
  phase = match.winner ? "over" : "recap";
  $("battle-bar").hidden = true;
  renderTop();
  renderSide();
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
  const add = (text, big = false, team = tcls) => { feed.unshift({ t: e.t, text, cls: team + (big ? " big" : "") }); if (feed.length > 60) feed.pop(); };
  switch (kind) {
    case "flag_pickup": add(`${NAME(e.unit)} grabbed the flag${e.speed >= 1.8 ? ` at ${e.speed.toFixed(1)}× speed` : ""}${e.escape ? ", escaping through the Gulch" : ""}`, true); sound("flag_pickup", e); break;
    case "flag_capture": add(`${e.team === "red" ? "YOU SCORE" : "ENEMY SCORES"}: ${NAME(e.unit)} captured`, true); sound("flag_capture", e); break;
    case "flag_drop": add(`${NAME(e.unit)} ${e.forced ? `was knocked off the flag by ${NAME(e.by)}` : "dropped the flag"}`, true); sound("flag_drop", e); break;
    case "flag_return": add(`${e.team === "red" ? "Your" : "Enemy"} flag returned`); sound("flag_return", e); break;
    case "unit_death": add(`${NAME(e.unit)} took down ${NAME(e.target)}${e.carrier ? " (the carrier!)" : ""}`, e.carrier, e.team === "red" ? "b" : "r"); sound("unit_death", e); break;
    case "strike_mark": add(`${e.team === "red" ? "Your" : "Enemy"} lane strike marked ${NAME(e.target)}`); sound("strike_mark", e); break;
    case "strike": sound("strike", e); if (e.kills) add(`Lane strike took down ${e.kills}`); break;
    case "supply": add(`${e.team === "red" ? "Your" : "Enemy"} supply drop healed the team`); break;
    case "pod_land": add(`${NAME(e.unit)} drop pod landed`); sound("explode", e); break;
    case "phase": add(`${NAME(e.unit)}'s phase skin absorbed a hit`); break;
    case "tether": add(`${NAME(e.unit)} tethered ${NAME(e.target)}`); break;
    case "bash": if (e.carrier) add(`${NAME(e.unit)} bashed the carrier`); break;
    case "stomp": sound("stomp", e); break;
    case "unit_attack": sound("unit_attack", e); break;
    case "unit_hit": sound("unit_hit", e); break;
    case "explode": if (!e.heal) sound("explode", e); break;
    case "pad": sound("pad", e); break;
    case "overdrive": add("Overdrive: everyone runs 30% faster until someone scores", true, ""); banner("Overdrive! Everyone runs 30% faster", 3000); break;
    case "battle_end": break;
    default: break;
  }
  if (["flag_pickup", "flag_capture", "flag_drop", "unit_death", "strike_mark", "supply", "pod_land"].includes(kind)) renderFeed();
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
    updateClock();
  }
  const shown = battle || (phase === "plan" || phase === "reveal" ? previewBattle : null);
  R.draw(shown && (phase === "plan" ? hideEnemy(shown) : shown), alpha, phase === "plan" || phase === "reveal" ? drawPlanOverlay : null);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function hideEnemy(b) {
  // during Plan you only see your own squad and the public map pieces
  return { ...b, units: b.units.filter((u) => u.team === "red" || u.cls === "sentry"), shots: [], fields: b.fields, strikes: [], flags: b.flags, t: 0, pads: b.pads };
}

function drawPlanOverlay(g) {
  const teams = phase === "reveal" ? ["red", "blue"] : ["red"];
  for (const team of teams) {
    const p = match.players[team];
    const T = TEAM[team];
    for (const b of p.board) {
      const hl = selected === b.id && team === "red";
      g.save();
      g.strokeStyle = hexA(T.g, hl ? 1 : 0.6); g.lineWidth = hl ? 4 : 2.5; g.setLineDash(b.order === "flank" ? [3, 6] : b.order === "raid" ? [] : [6, 5]);
      g.lineCap = "round"; g.lineJoin = "round";
      if (b.order === "raid") {
        const pts = [mirror(CFG.spawn, team), ...ROUTES[b.route].map((q) => mirror(q, team)), mirror([MW - CFG.standX, 280], team)];
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      } else if (b.order === "flank") {
        const pts = [team === "red" ? [740, 480] : [300, 480], ...ROUTES.flank.map((q) => mirror(q, team)), mirror([MW - CFG.standX, 280], team)];
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      }
      g.restore();
    }
    if (p.titan) {
      g.save(); g.strokeStyle = hexA(PAL.amber, 0.7); g.lineWidth = 2; g.setLineDash([4, 4]);
      const a = mirror([150, 285], team), z = mirror(TITAN_SPOT, team);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.stroke(); g.restore();
    }
  }
  // empty slots for map buys (yours)
  if (phase === "plan" && !match.sudden) {
    const me = match.players.red;
    g.save(); g.globalAlpha = 0.5; g.setLineDash([4, 4]); g.strokeStyle = TEAM.red.l; g.lineWidth = 1.5;
    TURRET_SLOTS.slice(me.turrets.length).forEach(([x, y]) => { g.strokeRect(x - 9, y - 9, 18, 16); });
    if (!me.mortar) { g.beginPath(); g.arc(MORTAR_SPOT[0], MORTAR_SPOT[1], 10, 0, Math.PI * 2); g.stroke(); }
    if (!me.bridge) g.strokeRect(352, 416, 48, 46);
    g.restore();
    PAD_SLOTS.slice(me.pads.length).forEach(([x, y, d]) => drawPad(g, x, y, d, 0.3));
  }
}

function updateClock() {
  if (!battle) { $("clock").textContent = ""; return; }
  const left = battle.sudden ? battle.t : Math.max(0, CFG.battleLen - battle.t);
  $("clock").textContent = battle.sudden ? `${left.toFixed(0)} s` : `${Math.ceil(left)} s left`;
  const c = Object.values(battle.flags).filter((f) => f.state === "carried").map((f) => `${f.carrier.team === "red" ? "You have" : "Enemy has"} the ${f.team === "red" ? "your" : "enemy"} flag`.replace("the your", "your").replace("the enemy flag", "the enemy flag"));
  $("carrier-status").textContent = c.join(" · ");
}

// ── top bar, banner, modal ──────────────────────────────────
function renderTop() {
  $("score-red").textContent = match ? match.score.red + (battle && phase !== "recap" && phase !== "over" ? battle.caps.red : 0) : 0;
  $("score-blue").textContent = match ? match.score.blue + (battle && phase !== "recap" && phase !== "over" ? battle.caps.blue : 0) : 0;
  $("round-label").textContent = match ? (match.sudden ? "Sudden Flag" : `Round ${match.round} of 4`) : "";
  $("phase-label").textContent = { title: "", plan: "Plan", reveal: "Reveal", battle: "Battle", ending: "Battle", recap: "Round over", over: "Match over" }[phase];
  if (phase !== "battle") $("clock").textContent = "";
}
let bannerTimer = 0;
function banner(text, ms = 2500) {
  const b = $("banner");
  b.textContent = text; b.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.hidden = true; }, ms);
}
function modal(...kids) {
  const m = $("modal");
  m.replaceChildren(h("div", { class: "card-modal" }, ...kids));
  m.hidden = false;
}
function closeModal() { $("modal").hidden = true; }

// ── side panel ───────────────────────────────────────────────
function renderSide() {
  const side = $("side");
  side.replaceChildren();
  if (!match) return;
  if (phase === "plan") side.append(...planPanel());
  else if (phase === "reveal") side.append(...revealPanel());
  else side.append(...battlePanel());
}

function glyph(cls, team = "red") {
  const T = TEAM[team];
  return h("div", { class: "glyph", style: `background:${T.m};border-color:${T.dk}` }, GLYPH[cls]);
}

function planPanel() {
  const me = match.players.red;
  const sudden = match.sudden;
  const out = [];
  const rerender = () => { refreshPreview(); renderSide(); };
  out.push(h("div", { class: "sec goldbar" },
    h("span", { class: "gold-amt" }, `${me.gold} gold`),
    !sudden && h("button", { onclick: () => { if (me.reroll(match.pool)) { sound("ui_click"); rerender(); } }, disabled: me.gold < 1, title: "New shop for 1 gold" }, "Reroll (1)"),
    !sudden && h("button", { class: me.locked ? "on" : "", onclick: () => { me.locked = !me.locked; rerender(); }, title: "Keep this shop for next round" }, me.locked ? "Locked" : "Lock shop"),
  ));
  if (!sudden) {
    out.push(h("div", { class: "sec" }, h("h4", {}, "Shop", h("span", {}, `squad ${me.board.length}/${BOARD_MAX}`)),
      h("div", { class: "shop" }, me.shop.map((k, i) => {
        if (!k) return h("div", { class: "ucard empty" }, h("div", { class: "nm" }, "sold"));
        const merge = me.board.some((b) => b.cls === k && b.star === 1);
        const can = me.canBuy(i);
        const u = UNITS[k];
        return h("div", {
          class: `ucard ${can ? "" : "cant"} ${merge ? "merge" : ""}`,
          title: `${INFO[k].name} (${INFO[k].role}), ${u.cost} gold\nHP ${u.hp} · speed ${Math.round(u.speed * CFG.speedScale)} · ${u.weight}\nRange ${u.range} px, fires every ${u.interval} s\n${INFO[k].sig}`,
          onclick: () => { if (me.buy(i)) { sound("ui_click"); rerender(); } },
        }, h("span", { class: "cost" }, u.cost), glyph(k), h("div", { class: "nm" }, INFO[k].name), h("div", { class: "role" }, INFO[k].role));
      })),
      h("div", { class: "note" }, "Hover a card for stats. 3 copies merge into ★★ (+60% HP and damage).")));
  }
  // squad
  const flankCount = me.board.filter((b) => b.order === "flank").length;
  out.push(h("div", { class: "sec" }, h("h4", {}, "Your squad and orders"),
    h("div", { class: "squad" }, me.board.map((b) => {
      const orderSel = h("select", { onchange: (ev) => { b.order = ev.target.value; rerender(); }, title: ORDERS[b.order] },
        Object.keys(ORDERS).filter((o) => (o !== "overwatch" || canOverwatch(b.cls)) && (o !== "flank" || b.order === "flank" || flankCount < 2)).map((o) => h("option", { value: o, selected: b.order === o }, o[0].toUpperCase() + o.slice(1))));
      const routeSel = b.order === "raid" && h("select", { onchange: (ev) => { b.route = ev.target.value; rerender(); } },
        Object.entries(ROUTE_NAMES).map(([k, n]) => h("option", { value: k, selected: b.route === k }, n)));
      const gearCost = 2 + me.gearBought;
      return h("div", { class: "sq", onmouseenter: () => { selected = b.id; }, onmouseleave: () => { selected = null; } },
        glyph(b.cls),
        h("div", {},
          h("div", { class: "nm" }, INFO[b.cls].name, " ", h("span", { class: "stars" }, STAR(b.star)), b.gear ? h("span", { class: "gear" }, ` +${b.gear} gear`) : null,
            b.star === 1 ? h("span", { class: "copies" }, ` ${b.copies}/3`) : null),
          h("div", { class: "ctrl" }, orderSel, routeSel)),
        h("div", { class: "acts" },
          !sudden && b.gear < 2 && match.round >= 2 && h("button", { disabled: me.gold < gearCost, title: `+25% HP, +15% damage (${gearCost} gold)`, onclick: () => { me.buySink("gear", match.round, b.id); sound("ui_click"); rerender(); } }, `Gear ${gearCost}`),
          !sudden && b.star === 2 && h("button", { disabled: me.gold < SINKS.promote.cost, title: "Promote to ★★★ (6 gold)", onclick: () => { me.buySink("promote", match.round, b.id); sound("ui_click"); rerender(); } }, "★★★ 6"),
          !sudden && h("button", { title: "Refund its full cost", onclick: () => { me.sell(b.id, match.pool); rerender(); } }, "Sell")));
    })),
    h("div", { class: "note" }, "Raiders follow the route line on the map. Flankers arrive by drop pod in the enemy Gulch at 6 s.")));
  // gold sinks
  if (!sudden) {
    const sinkBtn = (k) => {
      const s = SINKS[k];
      const owned = k === "titan" ? me.titan : k === "mortar" ? me.mortar : k === "bridge" ? me.bridge : false;
      const count = k === "turret" ? `${me.turrets.length}/2` : k === "pad" ? `${me.pads.length}/2` : "";
      const can = me.canSink(k, match.round);
      const why = k === "titan" && match.round < 3 ? " (from round 3)" : "";
      return h("button", { class: owned ? "owned" : "", disabled: !can, onclick: () => { if (me.buySink(k, match.round)) { sound("ui_click"); rerender(); } } },
        h("span", { class: "c" }, owned ? "owned" : s.cost), `${s.name} ${count}`, h("small", {}, s.text + why));
    };
    out.push(h("div", { class: "sec" }, h("h4", {}, "Late-game buys", h("span", {}, "stay all match")),
      h("div", { class: "sinks" }, ["titan", "mortar", "turret", "pad", "bridge"].map(sinkBtn))));
  }
  // call-in
  out.push(h("div", { class: "sec" }, h("h4", {}, "Call-in", h("span", {}, "one round only")),
    h("div", { class: "callins" }, Object.entries(CALLINS).map(([k, c]) => {
      const on = me.callin === k;
      return h("button", {
        class: on ? "on" : "", disabled: !on && !me.canSink(k, match.round, sudden),
        onclick: () => {
          if (on) { me.callin = null; me.gold += c.cost; me.spent[k] -= c.cost; }
          else me.buySink(k, match.round, null, sudden);
          sound("ui_click"); rerender();
        },
      }, h("span", { class: "c" }, on ? "✓" : c.cost), c.name, h("small", {}, c.text));
    }))));
  if (!sudden) {
    out.push(h("div", { class: "sec" }, h("h4", {}, "Tactic card", h("span", {}, "free")),
      h("div", { class: "tactics" }, me.tacticChoices.map((k) => h("button", { class: me.tactic === k ? "on" : "", onclick: () => { me.tactic = k; renderSide(); } }, TACTICS[k].name, h("small", {}, TACTICS[k].text))))));
  }
  out.push(h("div", { class: "ready" }, h("button", { class: "primary", disabled: !me.board.length, onclick: startReveal }, "Lock in and reveal")));
  return out;
}

function revealPanel() {
  const ai = match.players.blue;
  const bits = [];
  if (ai.titan) bits.push("Titan");
  if (ai.mortar) bits.push("base mortar");
  if (ai.turrets.length) bits.push(`${ai.turrets.length} turret${ai.turrets.length > 1 ? "s" : ""}`);
  if (ai.pads.length) bits.push(`${ai.pads.length} extra pad${ai.pads.length > 1 ? "s" : ""}`);
  if (ai.bridge) bits.push("Gulch bridge");
  return [
    h("div", { class: "sec" }, h("h4", {}, `Enemy build (${ai.style} drafter)`),
      h("div", { class: "enemy-list" }, ai.board.map((b) => h("div", {}, h("b", {}, `${INFO[b.cls].name} ${STAR(b.star)}`), b.gear ? ` +${b.gear} gear` : "", ` · ${b.order}${b.order === "raid" ? ` (${ROUTE_NAMES[b.route]})` : ""}`))),
      h("p", { class: "note" }, `Map buys: ${bits.join(", ") || "none"}.`),
      h("p", { class: "note" }, `Call-in: ${ai.callin ? CALLINS[ai.callin].name : "none"}. Tactic: ${ai.tactic ? TACTICS[ai.tactic].name : "none"}.`)),
    h("div", { class: "sec" }, h("h4", {}, "Your build"),
      h("p", { class: "note" }, `Call-in: ${match.players.red.callin ? CALLINS[match.players.red.callin].name : "none"}. Tactic: ${match.players.red.tactic ? TACTICS[match.players.red.tactic].name : "none"}.`),
      h("p", { class: "note" }, "Both teams' routes are on the map: solid lines are raids, dotted lines are flanks, amber is the Titan's walk.")),
    h("div", { class: "ready" }, h("button", { class: "primary", onclick: startBattle }, "Start battle")),
  ];
}

function battlePanel() {
  const out = [];
  out.push(h("div", { class: "sec" }, h("h4", {}, "Play-by-play"), h("div", { class: "feed", id: "feed" })));
  if (phase === "recap" || phase === "over") {
    out.push(h("div", { class: "sec" }, h("h4", {}, "Rounds"),
      h("table", { class: "stats" }, h("tr", {}, h("th", {}, "Round"), h("th", {}, "You"), h("th", {}, "Enemy"), h("th", {}, "MVP")),
        match.history.map((r) => h("tr", {}, h("td", {}, r.round === 5 ? "Sudden" : r.round), h("td", { class: "red" }, r.caps.red), h("td", { class: "blue" }, r.caps.blue), h("td", {}, r.mvp ? NAME(r.mvp.uid) : "-"))))));
  }
  setTimeout(renderFeed, 0);
  return out;
}

function renderFeed() {
  const el = $("feed");
  if (!el) return;
  el.replaceChildren(...feed.slice(0, 40).map((f) => h("div", { class: f.cls }, h("span", { class: "t" }, `${f.t.toFixed(1)}s`), f.text)));
  renderTop();
}

// ── recap / over / title ────────────────────────────────────
function unitTable(team) {
  const us = battle.units.filter((u) => u.team === team && !["sentry", "turret", "mortar"].includes(u.cls));
  return h("table", { class: "stats" },
    h("tr", {}, h("th", {}, team === "red" ? "Your unit" : "Enemy unit"), h("th", {}, "Kills"), h("th", {}, "Deaths"), h("th", {}, "Grabs"), h("th", {}, "Caps"), h("th", {}, "Top speed")),
    us.map((u) => h("tr", {}, h("td", {}, `${INFO[u.cls].name} ${STAR(u.star)}`), h("td", {}, u.stats.kills), h("td", {}, u.stats.deaths), h("td", {}, u.stats.grabs), h("td", {}, u.stats.caps), h("td", {}, `${u.stats.top.toFixed(1)}×`))));
}
function showRecap(rec) {
  const me = match.players.red;
  const income = 5 + 2 * rec.caps.red + (match.score.red < match.score.blue ? 1 : 0);
  const next = match.round === 4 ? "Sudden Flag" : `Round ${match.round + 1}`;
  modal(
    h("h2", {}, rec.caps.red > rec.caps.blue ? "Round won" : rec.caps.red < rec.caps.blue ? "Round lost" : "Round drawn"),
    h("p", {}, `This round: you ${rec.caps.red}, enemy ${rec.caps.blue}. Match score ${match.score.red} : ${match.score.blue}.`),
    rec.mvp && h("p", {}, `MVP: ${NAME(rec.mvp.uid)} (${rec.mvp.stats.caps} caps, ${rec.mvp.stats.grabs} grabs, ${rec.mvp.stats.kills} kills).`),
    h("h3", {}, "Units"), unitTable("red"), unitTable("blue"),
    h("p", { class: "note" }, `Next round you get ${income} gold (you have ${me.gold} banked).`),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: () => { sound("ui_click"); startPlan(); } }, `Plan ${next}`)),
  );
}
function showOver() {
  const w = match.winner;
  modal(
    h("h2", { class: w === "red" ? "red" : w === "blue" ? "blue" : "" }, w === "red" ? "Victory!" : w === "blue" ? "Defeat" : "Draw"),
    h("p", {}, `Final score ${match.score.red} : ${match.score.blue} against the ${match.players.blue.style} drafter.`),
    h("h3", {}, "Last battle"), unitTable("red"), unitTable("blue"),
    h("h3", {}, "Play again"),
    h("div", { class: "choice" }, ...styleButtons()),
  );
}
function styleButtons() {
  return [
    ["random", "Random opponent", "Any of the three drafters"],
    ["speed", "Speed drafter", "Many raiders, pads and speed fields"],
    ["control", "Control drafter", "Guards, mortar, Titan and strikes"],
    ["balanced", "Balanced drafter", "A bit of everything"],
  ].map(([k, n, d]) => h("button", { onclick: () => { sound("ui_click"); newMatch(k); } }, n, h("small", {}, d)));
}
function showTitle() {
  phase = "title";
  previewBattle = null;
  R.bake(new GameMap(), BASE_PADS);
  modal(
    h("h2", {}, "Banner Rush"),
    h("p", {}, "Capture the flag, auto-battler style. Draft a squad, give each unit an order and a route, then watch them play. First to 3 captures wins. A match is up to 4 rounds, then Sudden Flag."),
    h("h3", {}, "Pick an opponent"),
    h("div", { class: "choice" }, ...styleButtons()),
    h("p", { class: "note" }, "Playtest build on Cinder Ridge v2.2. Every match rolls a new set of mirrored random defenses. Press How to play for the rules."),
  );
  renderSide();
}
function showHelp() {
  modal(
    h("h2", {}, "How to play"),
    h("h3", {}, "Each round"),
    h("ul", {},
      h("li", {}, "Plan: buy units from the shop (5 random cards; reroll costs 1). Up to 5 units. 3 copies merge into ★★."),
      h("li", {}, "Give each unit an order. Raid follows a route to the enemy flag. Flank drops by pod into the enemy Gulch at 6 s. Escort follows your raiders. Hold guards your flag. Overwatch (Lancer, Arcwright) shoots from high ground."),
      h("li", {}, "Spend leftover gold on late-game buys (Titan, mortar, turrets, pads, bridge), gear and promotions, or one call-in for the round. Pick a free tactic card."),
      h("li", {}, "Reveal shows the enemy build. Then the battle plays itself for 60 seconds."),
    ),
    h("h3", {}, "Scoring"),
    h("ul", {},
      h("li", {}, "Carry the enemy flag to your own stand while your flag is home. First to 3 captures wins."),
      h("li", {}, "Carriers can't shoot. A big push (bash, concussion shell, strike, body check) knocks the flag loose. A loose flag goes home after 10 s or when its team touches it."),
      h("li", {}, "Speed is armor: shots have travel time, so fast carriers are hard to hit. Pads, slopes and drops add speed; hits, wells and tethers take it away."),
      h("li", {}, "Income: 5 gold a round, +2 per capture last round, +1 if you're behind."),
    ),
    h("h3", {}, "Controls"),
    h("p", {}, h("kbd", {}, "Space"), " pause · ", h("kbd", {}, "1"), " ", h("kbd", {}, "2"), " ", h("kbd", {}, "3"), " speed · ", h("kbd", {}, "M"), " mute"),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: () => (match ? closeModal() : showTitle()) }, "Got it")),
  );
}

// ── controls ─────────────────────────────────────────────────
function setSpeed(s) {
  speed = s;
  for (const b of document.querySelectorAll("[data-speed]")) b.classList.toggle("on", Number(b.dataset.speed) === s);
}
for (const b of document.querySelectorAll("[data-speed]")) b.addEventListener("click", () => setSpeed(Number(b.dataset.speed)));
$("pause").addEventListener("click", () => { paused = !paused; $("pause").textContent = paused ? "Resume" : "Pause"; });
$("skip").addEventListener("click", () => {
  if (phase !== "battle" || !battle) return;
  const quiet = battle.emitFn;
  battle.emitFn = (k, e) => { if (["flag_capture", "flag_pickup", "unit_death", "flag_drop"].includes(k)) onEvent(k, e); };
  let n = 0;
  while (!battle.over && n++ < 20000) battle.step();
  battle.emitFn = quiet;
});
$("help-btn").addEventListener("click", showHelp);
$("mute").addEventListener("click", toggleMute);
function toggleMute() { audio.setMuted(!audio.muted); $("mute").textContent = audio.muted ? "Sound off" : "Sound on"; }
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "SELECT") return;
  if (e.code === "Space" && phase === "battle") { e.preventDefault(); $("pause").click(); }
  if (e.key === "1") setSpeed(1);
  if (e.key === "2") setSpeed(2);
  if (e.key === "3") setSpeed(4);
  if (e.key === "m" || e.key === "M") toggleMute();
});

// dev hook for automated playtests
window.__game = { get match() { return match; }, get phase() { return phase; }, get battle() { return battle; }, newMatch, startReveal, startBattle, setSpeed };

R.resize();
showTitle();
