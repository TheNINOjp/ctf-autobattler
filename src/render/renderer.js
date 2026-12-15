// Flat vector renderer for Banner Rush: draws the map, units, shots and effects on a 2D canvas in world units
// (1040 x 560), scaled to fit. The terrain is baked once per battle into an offscreen canvas.

import { MW, MH, GW, GH, TILE, WALL, UNITS, STATIC, mirror, CFG, makeRng, RADIUS } from "../game/sim.js";
import { TC, drawTrooper, bodyHeight, drawRoleIcon } from "./sprites.js";

export const PAL = {
  bg: "#101015", gulch: "#1b1824", gulch2: "#221e2d", valley: "#2e2733", valley2: "#342c39", anvil: "#40364a",
  base: "#3f4658", base2: "#465063", high: "#4a3f4c", walk: "#5a6272", face: "#1f1a24", faceHi: "#57495a",
  ramp: "#4b4256", ramp2: "#5a5066", wall: "#2b303c", wallTop: "#56607a",
  lava: "#ff7a2a", lava2: "#ffc15a", teal: "#3ff5cf", tealbg: "#14262b", amber: "#ffb347", gold: "#ffd25a",
  text: "#f2eef7", dim: "#a69fb3", purple: "#b98cff", ink: "#15131d",
};
export const TEAM = {
  red: { m: "#e8383d", d: "#a8202c", l: "#ff7a6e", g: "#ff5a4a", dk: "#4a1016" },
  blue: { m: "#2f7bff", d: "#1b4fbf", l: "#7fb3ff", g: "#4aa0ff", dk: "#0f2350" },
};
export const GLYPH = { dasher: "D", breacher: "Br", bulwark: "Bw", warden: "W", interceptor: "I", lancer: "L", arcwright: "A", rigger: "R", titan: "T", turret: "+", mortar: "M", sentry: "s" };

const levelColor = (l) => {
  if (l >= 3) return PAL.high;
  if (l >= 2) return PAL.base;
  if (l >= 1) return PAL.anvil;
  if (l >= 0) return PAL.valley;
  return PAL.gulch;
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.bg = null;
    this.particles = [];
    this.texts = [];
    this.trails = new Map();
    this.shake = 0;
    this.time = 0;
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.fit();
  }

  fit() {
    const v = this.view ?? { x: 0, y: 0, w: MW, h: MH };
    this.scale = Math.min(this.canvas.width / v.w, this.canvas.height / v.h);
    this.ox = (this.canvas.width - v.w * this.scale) / 2 - v.x * this.scale;
    this.oy = (this.canvas.height - v.h * this.scale) / 2 - v.y * this.scale;
  }

  /** Zoom the camera onto a world rect (the duel arena), or back to the whole map with null. */
  setView(v) { this.view = v; this.fit(); }

  /** Screen (CSS px) -> world coordinates. */
  toWorld(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / r.width;
    return [((cx - r.left) * dpr - this.ox) / this.scale, ((cy - r.top) * dpr - this.oy) / this.scale];
  }

  /** World -> CSS px relative to the canvas box. */
  toScreen(x, y) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / (r.width || 1);
    return [(this.ox + x * this.scale) / dpr, (this.oy + y * this.scale) / dpr];
  }

  // ── terrain ────────────────────────────────────────────────
  bake(map, pads = [], extras = {}) {
    const S = 2;
    const c = document.createElement("canvas");
    c.width = MW * S; c.height = MH * S;
    const g = c.getContext("2d");
    g.scale(S, S);
    g.fillStyle = PAL.gulch;
    g.fillRect(0, 0, MW, MH);
    // cells
    for (let r = 0; r < GH; r++) {
      for (let col = 0; col < GW; col++) {
        const i = r * GW + col, l = map.lv[i];
        if (l === WALL) continue;
        const x0 = col * TILE, y0 = r * TILE;
        if (map.ramp[i]) {
          g.fillStyle = PAL.ramp; g.fillRect(x0, y0, TILE + 0.5, TILE + 0.5);
          g.fillStyle = PAL.ramp2; g.fillRect(x0, y0 + ((r + col) % 2 ? 3 : 9), TILE + 0.5, 3);
        } else if (l >= 1.5 && l < 2.5) {
          // base deck: rounded floor tiles like the mock
          g.fillStyle = "#323849"; g.fillRect(x0, y0, TILE + 0.5, TILE + 0.5);
          g.fillStyle = (r + col) % 2 ? PAL.base2 : "#434c5f"; roundRect(g, x0 + 1, y0 + 1, TILE - 2, TILE - 2, 2.5); g.fill();
          g.fillStyle = "#56627a"; g.fillRect(x0 + 2, y0 + 1, TILE - 4, 1.2);
        } else {
          g.fillStyle = levelColor(l);
          if (l >= -0.5 && l < 0.5 && (Math.floor(col / 4) + Math.floor(r / 4)) % 2) g.fillStyle = PAL.valley2;
          g.fillRect(x0, y0, TILE + 0.5, TILE + 0.5);
        }
      }
    }
    // gulch lanes + lava river
    for (let i = 0; i < 5; i++) { g.fillStyle = PAL.gulch2; g.fillRect(0, 462 + i * 18, MW, 3); }
    g.save();
    g.shadowColor = PAL.lava; g.shadowBlur = 14;
    g.strokeStyle = PAL.lava; g.lineWidth = 9; g.lineCap = "round";
    g.beginPath();
    for (let x = 0; x <= MW; x += 10) { const y = 528 + Math.sin(x / 55) * 6 + Math.sin(x / 23) * 2; x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    g.strokeStyle = PAL.lava2; g.lineWidth = 3; g.stroke();
    g.restore();
    this.decor(g, map, pads);
    // cliff faces: darker band on the south edge of any drop, highlight on the north edge of a rise
    for (let r = 0; r < GH - 1; r++) {
      for (let col = 0; col < GW; col++) {
        const a = map.lv[r * GW + col], b = map.lv[(r + 1) * GW + col];
        if (a === WALL || b === WALL) continue;
        if (a - b >= 0.99 && !map.ramp[r * GW + col] && !map.ramp[(r + 1) * GW + col]) {
          const fh = Math.min(12, 5 + (a - b) * 3);
          g.fillStyle = PAL.face; g.fillRect(col * TILE, (r + 1) * TILE, TILE + 0.5, fh);
          g.fillStyle = "#2a2230"; for (let k = 2; k < TILE; k += 6) g.fillRect(col * TILE + k, (r + 1) * TILE + 1, 2, fh - 2);
          g.fillStyle = PAL.faceHi; g.fillRect(col * TILE, (r + 1) * TILE - 2, TILE + 0.5, 2);
        }
      }
    }
    for (let r = 0; r < GH; r++) {
      for (let col = 0; col < GW - 1; col++) {
        const a = map.lv[r * GW + col], b = map.lv[r * GW + col + 1];
        if (a === WALL || b === WALL || map.ramp[r * GW + col] || map.ramp[r * GW + col + 1]) continue;
        if (Math.abs(a - b) >= 0.99) { g.fillStyle = PAL.face; g.fillRect((col + 1) * TILE - 2, r * TILE, 4, TILE + 0.5); }
      }
    }
    // walls (the gulch wall row + random cover walls)
    for (let r = 0; r < GH; r++) {
      for (let col = 0; col < GW; col++) {
        if (map.lv[r * GW + col] !== WALL) continue;
        const cover = r !== 27;
        g.fillStyle = cover ? "#2b303c" : "#17141e";
        g.fillRect(col * TILE, r * TILE, TILE, TILE);
        g.fillStyle = cover ? PAL.wallTop : "#2c2533";
        g.fillRect(col * TILE, r * TILE, TILE, cover ? 5 : 3);
      }
    }
    // high road walkway
    g.fillStyle = PAL.walk; g.fillRect(20, 45, 1000, 40);
    g.fillStyle = "#3a4050";
    for (let x = 20; x < 1020; x += 40) g.fillRect(x, 45, 1.5, 40);
    g.fillStyle = PAL.amber;
    for (let x = 40; x < 1020; x += 46) g.fillRect(x, 80, 12, 3);
    // anvil pillars
    for (const [x, y] of [[440, 260], [600, 260], [440, 318], [600, 318]]) {
      g.fillStyle = "#2b303c"; roundRect(g, x - 8, y - 10, 16, 14, 3); g.fill();
      g.fillStyle = PAL.wallTop; roundRect(g, x - 8, y - 12, 16, 6, 3); g.fill();
    }
    // anvil ring
    g.strokeStyle = PAL.teal; g.globalAlpha = 0.8; g.lineWidth = 3;
    g.beginPath(); g.ellipse(520, 285, 26, 18, 0, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
    drawArrow(g, 520, 285, 1, PAL.teal, 0.8);
    drawArrow(g, 520, 285, -1, PAL.teal, 0.8);
    // pools
    for (const [x, y, rr] of extras.pools || []) {
      g.fillStyle = "rgba(185,140,255,0.14)"; g.strokeStyle = "rgba(185,140,255,0.6)"; g.lineWidth = 2; g.setLineDash([6, 4]);
      g.beginPath(); g.ellipse(x, y, rr, rr, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]);
    }
    // pads
    for (const [x, y, d] of pads) drawPad(g, x, y, d);
    // crossovers
    for (const x of [200, 840]) marker(g, x, 124, "▲", PAL.teal);
    for (const x of [330, 710]) marker(g, x, 104, "▼", PAL.gold);
    for (const x of [220, 820]) marker(g, x, 462, "⇑", PAL.teal);
    for (const x of [96, 944]) marker(g, x, 440, "⌄", PAL.teal);
    // pod pads + stands + spawns
    for (const team of ["red", "blue"]) {
      const T = TEAM[team];
      const pod = team === "red" ? [300, 480] : [740, 480]; // enemy pods land on your side; drawn in the lander's color
      const lander = team === "red" ? "blue" : "red";
      g.strokeStyle = TEAM[lander].g; g.lineWidth = 2.5; g.fillStyle = "#1b1f2a";
      g.beginPath(); g.ellipse(pod[0], pod[1], 16, 11, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = TEAM[lander].m; g.beginPath(); g.ellipse(pod[0], pod[1], 6, 4, 0, 0, Math.PI * 2); g.fill();
      const [sx, sy] = mirror(CFG.spawn, team);
      g.fillStyle = "#23272f"; g.strokeStyle = T.g; g.lineWidth = 2;
      g.beginPath(); g.ellipse(sx, sy, 14, 10, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = T.l; g.font = "bold 10px Fredoka, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("S", sx, sy + 1);
      const st = mirror([CFG.standX, 280], team);
      g.strokeStyle = T.g; g.lineWidth = 3; g.fillStyle = T.dk;
      hex(g, st[0], st[1], 13); g.fill(); g.stroke();
    }
    // labels
    g.font = "600 9px Fredoka, sans-serif"; g.textAlign = "center"; g.fillStyle = "rgba(242,238,247,0.35)";
    g.fillText("HIGH ROAD", 520, 30); g.fillText("NORTH LANE", 520, 134); g.fillText("THE ANVIL", 520, 252);
    g.fillText("SOUTH LANE", 520, 424); g.fillText("THE GULCH", 520, 552);
    this.bg = c;
  }

  decor(g, map, pads) {
    const rng = makeRng(4242);
    const lvAt = (x, y) => { const c = Math.floor(x / TILE), r = Math.floor(y / TILE); return c < 0 || r < 0 || c >= GW || r >= GH ? WALL : map.lv[r * GW + c]; };
    const rampAt = (x, y) => map.ramp[Math.floor(y / TILE) * GW + Math.floor(x / TILE)];
    const clear = (x, y) => pads.every(([px, py]) => Math.hypot(px - x, py - y) > 38 && Math.hypot(MW - px - x, py - y) > 38) && Math.hypot(x - 520, y - 285) > 60;
    const both = (fn, x, y, ...a) => { fn(x, y, ...a); fn(MW - x, y, ...a, true); };
    // soft blotches on the valley floor
    for (let i = 0; i < 18; i++) {
      const x = 120 + rng() * 400, y = 130 + rng() * 330;
      if (lvAt(x, y) !== 0) continue;
      both((px, py) => { g.fillStyle = "rgba(61,52,65,0.55)"; g.beginPath(); g.ellipse(px, py, 30 + (i % 4) * 9, 14 + (i % 3) * 6, 0, 0, Math.PI * 2); g.fill(); }, x, y);
    }
    // lava cracks
    const crack = (x, y, pts, flip) => {
      g.save(); g.shadowColor = PAL.lava; g.shadowBlur = 6; g.strokeStyle = PAL.lava; g.lineWidth = 1.6; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); g.moveTo(x, y);
      for (const [dx, dy] of pts) g.lineTo(x + (flip ? -dx : dx), y + dy);
      g.stroke(); g.restore();
    };
    for (let i = 0; i < 26; i++) {
      const x = 110 + rng() * 400, y = 120 + rng() * 360;
      const pts = []; let cx = 0, cy = 0;
      for (let k = 0; k < 4; k++) { cx += (rng() - 0.3) * 16; cy += (rng() - 0.5) * 14; pts.push([cx, cy]); }
      if (lvAt(x, y) !== 0 || lvAt(x + cx, y + cy) !== 0 || rampAt(x, y) || !clear(x, y)) continue;
      both(crack, x, y, pts);
    }
    // rocks
    const rock = (x, y, sz, flip) => {
      const k = flip ? -1 : 1;
      const p = [[-1, 0.2], [-0.7, -0.55], [0.1, -0.8], [0.85, -0.4], [1, 0.25], [0.3, 0.55], [-0.6, 0.5]];
      g.fillStyle = "rgba(0,0,0,0.3)"; g.beginPath(); g.ellipse(x + 1, y + sz * 0.5, sz * 1.05, sz * 0.35, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#352c35"; g.beginPath(); p.forEach(([a, b], j) => (j ? g.lineTo(x + a * sz * k, y + b * sz) : g.moveTo(x + a * sz * k, y + b * sz))); g.closePath(); g.fill();
      g.fillStyle = "#4a3e47"; g.beginPath(); p.slice(0, 5).forEach(([a, b], j) => (j ? g.lineTo(x + a * sz * k, y + b * sz * 0.85 - 1) : g.moveTo(x + a * sz * k, y + b * sz * 0.85 - 1))); g.closePath(); g.fill();
      g.fillStyle = "#5e4f58"; g.beginPath(); g.moveTo(x - 0.6 * sz * k, y - 0.5 * sz); g.lineTo(x + 0.1 * sz * k, y - 0.78 * sz); g.lineTo(x + 0.7 * sz * k, y - 0.4 * sz); g.lineTo(x, y - 0.25 * sz); g.closePath(); g.fill();
    };
    for (let i = 0; i < 120; i++) {
      const x = 20 + rng() * 495, y = 100 + rng() * 440;
      const l = lvAt(x, y), sz = 3 + rng() * (l === -1 ? 8 : 6);
      if (!(l === 0 || l === -1 || l === 3) || rampAt(x, y) || !clear(x, y)) continue;
      if (l === -1 && y > 515) continue;
      if (lvAt(x - sz, y) !== l || lvAt(x + sz, y) !== l || lvAt(x, y - sz) !== l || lvAt(x, y + sz) !== l) continue;
      both(rock, x, y, sz);
    }
  }

  // ── frame ──────────────────────────────────────────────────
  draw(battle, alpha = 1, overlay = null) {
    const g = this.ctx;
    this.time += 1 / 60;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PAL.bg;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    let sx = 0, sy = 0;
    if (this.shake > 0.1) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake *= 0.9; }
    g.setTransform(this.scale, 0, 0, this.scale, this.ox + sx * this.scale, this.oy + sy * this.scale);
    if (this.bg) g.drawImage(this.bg, 0, 0, MW, MH);
    if (overlay) overlay(g);
    if (!battle) return;
    const lerp = (u, k) => (u[`p${k}`] != null ? u[`p${k}`] + (u[k] - u[`p${k}`]) * alpha : u[k]);

    // pod beacons
    for (const u of battle.units) {
      if (u.order === "flank" && !u.alive && battle.t < u.respawnAt && u.respawnAt - battle.t < 2.5 && u.respawnAt < 1e8) {
        const [px, py] = u.team === "red" ? [740, 480] : [300, 480];
        const T = TEAM[u.team];
        g.save(); g.globalAlpha = 0.35 + 0.25 * Math.sin(this.time * 12);
        const grd = g.createLinearGradient(px, py - 120, px, py);
        grd.addColorStop(0, "rgba(255,255,255,0)"); grd.addColorStop(1, T.g);
        g.fillStyle = grd; g.fillRect(px - 8, py - 120, 16, 120); g.restore();
      }
    }
    // fields
    for (const f of battle.fields) {
      if (f.kind === "tar") continue;
      const T = TEAM[f.team];
      g.save();
      g.fillStyle = f.kind === "well" ? "rgba(185,140,255,0.16)" : hexA(T.m, 0.16);
      g.strokeStyle = f.kind === "well" ? PAL.purple : T.l; g.lineWidth = 1.5;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill(); g.stroke();
      if (f.kind === "well") {
        g.globalAlpha = 0.6;
        for (let k = 0; k < 3; k++) { const rr = ((this.time * 30 + k * 16) % 48); g.beginPath(); g.arc(f.x, f.y, f.r - rr, 0, Math.PI * 2); g.stroke(); }
      }
      g.restore();
    }
    // strikes
    for (const s of battle.strikes) {
      const left = s.at - battle.t, k = Math.max(0, 1 - left / CFG.strikeWarn);
      g.save();
      g.strokeStyle = PAL.gold; g.lineWidth = 2.5; g.setLineDash([6, 4]);
      g.beginPath(); g.arc(s.x, s.y, CFG.strikeR, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = `rgba(255,180,60,${0.15 + 0.3 * k})`;
      g.beginPath(); g.arc(s.x, s.y, CFG.strikeR * k, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(255,210,90,0.5)"; g.lineWidth = 3;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 200 * (1 - k)); g.stroke();
      g.restore();
    }
    // lobbed shot landing rings
    for (const s of battle.shots) {
      if (!s.lobbed || !["shell", "cannon", "mortar"].includes(s.fam)) continue;
      const T = TEAM[s.team];
      const k = s.t / s.tmax;
      g.strokeStyle = hexA(T.l, 0.35 + 0.4 * k); g.lineWidth = 1.5;
      g.beginPath(); g.ellipse(s.tx, s.ty, s.splash * (1.4 - 0.4 * k), s.splash * (1.4 - 0.4 * k) * 0.7, 0, 0, Math.PI * 2); g.stroke();
    }
    // loose / home flags
    for (const f of Object.values(battle.flags)) {
      if (f.state === "carried") continue;
      drawFlag(g, f.x, f.y, f.team, f.state === "loose", this.time);
      if (f.state === "loose") {
        const left = CFG.flagReturn - (battle.t - f.looseT);
        g.strokeStyle = TEAM[f.team].l; g.lineWidth = 2;
        g.beginPath(); g.arc(f.x, f.y, 12, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * left) / CFG.flagReturn); g.stroke();
      }
    }
    // tethers
    for (const u of battle.units) {
      if (!u.alive || !u.tether) continue;
      g.strokeStyle = PAL.amber; g.lineWidth = 1.5; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(lerp(u, "x"), lerp(u, "y")); g.lineTo(lerp(u.tether.src, "x"), lerp(u.tether.src, "y")); g.stroke(); g.setLineDash([]);
    }
    // trails
    for (const u of battle.units) {
      if (!u.alive || u.isStatic) { this.trails.delete(u.uid); continue; }
      let tr = this.trails.get(u.uid);
      if (!tr) { tr = []; this.trails.set(u.uid, tr); }
      const ratio = u.speed() / (u.base || 1);
      tr.push([lerp(u, "x"), lerp(u, "y"), ratio]);
      if (tr.length > 14) tr.shift();
      if (tr.length > 2) {
        const T = TEAM[u.team];
        for (let i = 1; i < tr.length; i++) {
          const [x0, y0, r0] = tr[i - 1], [x1, y1] = tr[i];
          if (r0 < 1.25 || Math.hypot(x1 - x0, y1 - y0) > 30) continue;
          g.strokeStyle = r0 > 2 ? hexA(PAL.gold, (i / tr.length) * 0.7) : hexA(T.l, (i / tr.length) * 0.55);
          g.lineWidth = u.rad * 2.2 * (i / tr.length);
          g.lineCap = "round";
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        }
      }
    }
    // units (statics first, then by y)
    const us = battle.units.filter((u) => u.alive).sort((a, b) => (b.isStatic - a.isStatic) || a.y - b.y);
    for (const u of us) drawUnit(g, u, lerp(u, "x"), lerp(u, "y"), battle, this.time);
    // shots
    for (const s of battle.shots) drawShot(g, s, alpha);
    // particles
    this.particles = this.particles.filter((p) => (p.t += 1 / 60) < p.life);
    for (const p of this.particles) p.draw(g, p.t / p.life, p);
    this.texts = this.texts.filter((p) => (p.t += 1 / 60) < p.life);
    for (const p of this.texts) {
      const k = p.t / p.life;
      g.save();
      g.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2;
      g.font = `700 ${p.size}px Fredoka, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 3; g.strokeStyle = "rgba(10,8,14,0.9)"; g.strokeText(p.text, p.x, p.y - k * 18);
      g.fillStyle = p.color; g.fillText(p.text, p.x, p.y - k * 18);
      g.restore();
    }
  }

  // ── effects from sim events ─────────────────────────────────
  event(kind, e) {
    const T = TEAM[e.team] || { l: "#fff", m: "#fff", g: "#fff" };
    switch (kind) {
      case "explode":
        if (e.heal) this.ring(e.x, e.y, e.r || 18, "#7ee84c", 0.4);
        else { this.ring(e.x, e.y, (e.r || 10) * 1.2, PAL.amber, 0.35); this.sparks(e.x, e.y, PAL.lava2, 8, 70); if (e.r > 25) this.shake = Math.max(this.shake, 3); }
        break;
      case "unit_hit": this.sparks(e.x, e.y, "#fff", e.crit ? 6 : 3, 50); break;
      case "unit_death": this.ring(e.x, e.y, 22, T.l, 0.45); this.sparks(e.x, e.y, T.l, 14, 90); if (e.carrier) this.say(e.x, e.y - 16, "CARRIER DOWN", PAL.gold, 13); break;
      case "flag_pickup": this.ring(e.x, e.y, 26, PAL.gold, 0.5); this.say(e.x, e.y - 18, e.speed >= 2 ? `SNATCH ${e.speed.toFixed(1)}×` : "GRAB", PAL.gold, 13); break;
      case "flag_drop": this.say(e.x, e.y - 18, e.forced ? "KNOCKED LOOSE" : "DROPPED", "#fff", 11); break;
      case "flag_return": this.ring(e.x, e.y, 20, T.l, 0.4); this.say(e.x, e.y - 18, "RETURNED", T.l, 11); break;
      case "flag_capture": this.ring(e.x, e.y, 60, T.l, 0.9); this.ring(e.x, e.y, 30, PAL.gold, 0.6); this.sparks(e.x, e.y, PAL.gold, 30, 160); this.say(e.x, e.y - 26, "CAPTURE!", T.l, 20); this.shake = 6; break;
      case "pad": this.ring(e.x, e.y, 16, PAL.teal, 0.25); break;
      case "bash": this.ring(e.x, e.y, 20, "#fff", 0.25); this.say(e.x, e.y - 14, "BASH", "#fff", 10); break;
      case "stomp": this.ring(e.x, e.y, 46, PAL.amber, 0.4); this.shake = 4; this.say(e.x, e.y - 22, "STOMP", PAL.amber, 12); break;
      case "phase": this.ring(e.x, e.y, 14, PAL.teal, 0.3); this.say(e.x, e.y - 16, "PHASED", PAL.teal, 11); break;
      case "strike": this.ring(e.x, e.y, CFG.strikeR * 1.3, PAL.gold, 0.5); this.sparks(e.x, e.y, PAL.gold, 20, 140); this.shake = 7; break;
      case "strike_mark": this.say(e.x, e.y - 20, "STRIKE INBOUND", PAL.gold, 11); break;
      case "supply": this.say(e.x, e.y, "SUPPLY DROP", "#7ee84c", 14); break;
      case "pod_land": this.ring(e.x, e.y, 24, T.l, 0.4); this.shake = 3; break;
      case "tether": this.say(e.x, e.y - 14, "TETHERED", PAL.amber, 10); break;
      case "vent": this.ring(e.x, e.y, 14, PAL.teal, 0.3); break;
      case "blast_jump": this.ring(e.x, e.y, 14, PAL.lava2, 0.25); break;
      case "concussion": if (e.carrier) this.say(e.x, e.y - 14, "CONCUSSION", PAL.amber, 11); break;
      case "drag": this.say(e.x, e.y - 14, "DRAG", T.l, 9); break;
      default: break;
    }
  }
  ring(x, y, r, color, life) {
    this.particles.push({ x, y, t: 0, life, draw: (g, k) => { g.strokeStyle = hexA(color, 1 - k); g.lineWidth = 3 * (1 - k) + 0.5; g.beginPath(); g.arc(x, y, r * (0.3 + 0.7 * easeOut(k)), 0, Math.PI * 2); g.stroke(); } });
  }
  sparks(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
      this.particles.push({ x, y, t: 0, life: 0.25 + Math.random() * 0.25, draw: (g, k) => { const d = v * k * 0.5; g.fillStyle = hexA(color, 1 - k); g.fillRect(x + Math.cos(a) * d - 1, y + Math.sin(a) * d - 1, 2, 2); } });
    }
  }
  say(x, y, text, color, size = 12) {
    this.texts.push({ x, y, text, color, size, t: 0, life: 1.3 });
  }
  clearFx() { this.particles = []; this.texts = []; this.trails.clear(); }
}

// ── drawing helpers ──────────────────────────────────────────
function easeOut(k) { return 1 - (1 - k) * (1 - k); }
export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function hex(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; i ? g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8) : g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8); }
  g.closePath();
}
function marker(g, x, y, glyph, color) {
  g.fillStyle = PAL.tealbg; g.strokeStyle = color; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(x, y, 10, 7, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = color; g.font = "bold 9px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(glyph, x, y + 0.5);
}
function drawArrow(g, x, y, d, color, a) {
  g.strokeStyle = hexA(color, a); g.lineWidth = 2;
  g.beginPath(); g.moveTo(x + d * 4, y - 5); g.lineTo(x + d * 10, y); g.lineTo(x + d * 4, y + 5); g.stroke();
}
export function drawPad(g, x, y, d, alpha = 1) {
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = PAL.tealbg; g.strokeStyle = hexA(PAL.teal, 0.75); g.lineWidth = 1.5;
  roundRect(g, x - 26, y - 11, 52, 22, 5); g.fill(); g.stroke();
  g.strokeStyle = PAL.teal; g.lineWidth = 2.2; g.lineCap = "round"; g.lineJoin = "round";
  for (let k = -1; k <= 1; k++) {
    const ox = x + k * 11 * d;
    g.beginPath(); g.moveTo(ox - 4 * d, y - 6); g.lineTo(ox + 3 * d, y); g.lineTo(ox - 4 * d, y + 6); g.stroke();
  }
  g.restore();
}
function drawFlag(g, x0, y0, team, loose, time) {
  g.save(); g.translate(x0, y0); g.scale(1.4, 1.4);
  const x = 0, y = 0;
  const T = TEAM[team];
  g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(x, y + 2, 7, 3, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#e6e3ee"; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x, y - 20); g.stroke();
  const w = Math.sin(time * 8) * 1.5;
  g.fillStyle = T.m; g.strokeStyle = T.dk; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x, y - 20); g.quadraticCurveTo(x + 7, y - 19 + w, x + 14, y - 16); g.lineTo(x, y - 11); g.closePath(); g.fill(); g.stroke();
  if (!loose) {
    g.save(); g.globalAlpha = 0.18 + 0.08 * Math.sin(time * 3);
    const grd = g.createLinearGradient(x, y - 70, x, y);
    grd.addColorStop(0, "rgba(255,255,255,0)"); grd.addColorStop(1, T.g);
    g.fillStyle = grd; g.fillRect(x - 6, y - 70, 12, 70); g.restore();
  }
  g.restore();
}
function drawStatic(g, cls, team, x, y, face, hurt) {
  const C = TC[team], ink = "#15131d";
  g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(x, y + 7, 14, 5, 0, 0, Math.PI * 2); g.fill();
  g.lineJoin = "round";
  const base = () => {
    if (cls === "sentry") { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 13, y + 1); g.lineTo(x, y + 10); g.lineTo(x - 13, y + 1); g.closePath(); }
    else if (cls === "mortar") { g.beginPath(); g.ellipse(x, y + 2, 13, 9, 0, 0, Math.PI * 2); }
    else roundRect(g, x - 12, y - 7, 24, 16, 4);
  };
  base(); g.strokeStyle = ink; g.lineWidth = 4; g.stroke();
  g.fillStyle = hurt ? "#fff" : "#2a2d38"; g.fill();
  g.fillStyle = C.d; g.fillRect(x - 9, y + 4, 18, 2.5);
  // barrel
  g.save(); g.translate(x, y - 3); g.rotate(face);
  const len = cls === "mortar" ? 8 : cls === "sentry" ? 12 : 15, th = cls === "mortar" ? 7 : 4;
  g.fillStyle = ink; roundRect(g, -1, -th / 2 - 1.5, len + 3, th + 3, 2); g.fill();
  g.fillStyle = "#1f2129"; roundRect(g, 0, -th / 2, len, th, 1.5); g.fill();
  g.fillStyle = C.g; g.fillRect(len - 2.5, -th / 2, 2.5, th);
  g.restore();
  // head
  g.fillStyle = ink; g.beginPath(); g.arc(x, y - 3, cls === "mortar" ? 7 : 8, 0, Math.PI * 2); g.fill();
  g.fillStyle = hurt ? "#fff" : C.m; g.beginPath(); g.arc(x, y - 3, cls === "mortar" ? 5.5 : 6.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = C.core; g.beginPath(); g.arc(x + Math.cos(face) * 2.5, y - 3 + Math.sin(face) * 2.5, 2, 0, Math.PI * 2); g.fill();
}

function drawUnit(g, u, x, y, battle, time) {
  const T = TEAM[u.team];
  const hurt = battle.t - u.hurtT < 0.12;
  if (u.isStatic) {
    drawStatic(g, u.cls, u.team, x, y, u.face, hurt);
    hpBar(g, x, y - 16, 22, u.hp / u.maxhp, T.l);
    return;
  }
  const H = bodyHeight(u.rad);
  const fy = y + u.rad * 0.7;
  const v = Math.hypot(u.vx || 0, u.vy || 0);
  const moving = v > 20;
  const flip = moving && Math.abs(u.vx) > 6 ? u.vx < 0 : Math.cos(u.face) < 0;
  const pose = u.carrying ? "carrier" : moving ? "run" : "idle";
  const bob = moving ? Math.abs(Math.sin(time * 13 + (u.uid.length * 1.7))) * H * 0.035 : 0;
  // shadow + team ring
  g.fillStyle = "rgba(0,0,0,0.38)"; g.beginPath(); g.ellipse(x, fy, u.rad * 1.35, u.rad * 0.5, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = hexA(T.g, 0.85); g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, fy, u.rad * 1.35, u.rad * 0.5, 0, 0, Math.PI); g.stroke();
  // carrier beam
  if (u.carrying) {
    const o = TEAM[u.team === "red" ? "blue" : "red"];
    g.save(); g.globalAlpha = 0.3;
    const grd = g.createLinearGradient(x, fy - 110, x, fy);
    grd.addColorStop(0, "rgba(255,255,255,0)"); grd.addColorStop(1, o.g);
    g.fillStyle = grd; g.fillRect(x - 6, fy - 110, 12, 110); g.restore();
  }
  const cy = fy - H * 0.45;
  if (battle.t < u.shieldUntil) { g.strokeStyle = hexA(PAL.teal, 0.8); g.lineWidth = 2; g.beginPath(); g.arc(x, cy, H * 0.55, 0, Math.PI * 2); g.stroke(); }
  if (u.cls === "titan") { g.strokeStyle = hexA(PAL.amber, 0.7); g.lineWidth = 2; g.beginPath(); g.ellipse(x, fy, u.rad * 1.7, u.rad * 0.65, 0, 0, Math.PI * 2); g.stroke(); }
  // flag on the carrier's back
  if (u.carrying) {
    const o = u.team === "red" ? "blue" : "red";
    const bx = x + (flip ? 1 : -1) * H * 0.22, top = fy - H * 1.25;
    g.strokeStyle = "#15131d"; g.lineWidth = 3; g.beginPath(); g.moveTo(bx, fy - H * 0.35); g.lineTo(bx, top); g.stroke();
    g.strokeStyle = "#e6e3ee"; g.lineWidth = 1.5; g.stroke();
    const d = flip ? 1 : -1, w = Math.sin(time * 10) * 1.5;
    g.fillStyle = TEAM[o].m; g.strokeStyle = TEAM[o].dk; g.lineWidth = 1;
    g.beginPath(); g.moveTo(bx, top); g.quadraticCurveTo(bx + d * 9, top + 1 + w, bx + d * 17, top + 4); g.lineTo(bx, top + 10); g.closePath(); g.fill(); g.stroke();
  }
  drawTrooper(g, u.cls, u.team, x, fy - bob, H, { pose, flip, flash: hurt });
  if (battle.t < u.unfoldUntil) { g.strokeStyle = hexA("#ffffff", 0.7); g.setLineDash([2, 2]); g.beginPath(); g.arc(x, cy, H * 0.6, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
  const bw = Math.max(16, u.rad * 2.4);
  hpBar(g, x + 4, fy - H - 5, bw, u.hp / u.maxhp, T.l);
  drawRoleIcon(g, u.cls, x - bw / 2 - 1, fy - H - 4, u.cls === "titan" ? 5.5 : 4.4, u.team);
  if (u.star > 1) { g.fillStyle = PAL.gold; g.font = "700 7px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("★".repeat(u.star), x + 4, fy - H - 9); }
}

/** A board unit drawn on the plan screen (no battle state). */
export function drawPlanUnit(g, cls, team, x, y, { star = 1, alpha = 1, ring = null } = {}) {
  const rad = RADIUS[UNITS[cls]?.weight] ?? 8;
  const H = bodyHeight(rad), fy = y + rad * 0.7;
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = "rgba(0,0,0,0.38)"; g.beginPath(); g.ellipse(x, fy, rad * 1.35, rad * 0.5, 0, 0, Math.PI * 2); g.fill();
  if (ring) { g.strokeStyle = ring; g.lineWidth = 2; g.beginPath(); g.ellipse(x, fy, rad * 1.8, rad * 0.75, 0, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  drawTrooper(g, cls, team, x, fy, H, { flip: team === "blue", alpha });
  g.save(); g.globalAlpha = alpha; drawRoleIcon(g, cls, x, fy - H - 6, cls === "titan" ? 6.5 : 5.5, team); g.restore();
  if (star > 1) { g.fillStyle = PAL.gold; g.font = "700 8px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("★".repeat(star), x, fy - H - 15); }
  return H;
}
export { drawStatic };

function hpBar(g, x, y, w, f, color) {
  g.fillStyle = "rgba(10,8,14,0.8)"; g.fillRect(x - w / 2 - 0.5, y - 0.5, w + 1, 3);
  g.fillStyle = f > 0.35 ? color : "#ff4a3a"; g.fillRect(x - w / 2, y, w * Math.max(0, f), 2);
}
function drawShot(g, s) {
  g.save(); g.translate(s.x, s.y); g.scale(1.4, 1.4); g.translate(-s.x, -s.y);
  drawShot0(g, s);
  g.restore();
}
function drawShot0(g, s) {
  const T = TEAM[s.team];
  if (s.lobbed) {
    const k = s.t / s.tmax;
    const h = Math.sin(k * Math.PI) * Math.min(60, 14 + s.tmax * 18);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(s.x, s.y, 3, 1.5, 0, 0, Math.PI * 2); g.fill();
    const big = s.fam === "cannon" || s.fam === "mortar" || s.fam === "shell";
    g.fillStyle = s.dmg < 0 ? "#7ee84c" : big ? PAL.lava2 : T.l;
    g.beginPath(); g.arc(s.x, s.y - h, big ? 3.6 : 2.6, 0, Math.PI * 2); g.fill();
    if (s.special === "concussion") { g.strokeStyle = PAL.amber; g.lineWidth = 1; g.beginPath(); g.arc(s.x, s.y - h, 5.5, 0, Math.PI * 2); g.stroke(); }
    return;
  }
  const sp = Math.hypot(s.vx, s.vy) || 1, dx = s.vx / sp, dy = s.vy / sp;
  switch (s.fam) {
    case "ricochet": case "pulse": {
      const r = s.fam === "pulse" ? 4 : 2.6;
      g.strokeStyle = T.l; g.lineWidth = s.fam === "pulse" ? 2 : 1.4; g.beginPath(); g.arc(s.x, s.y, r, 0, Math.PI * 2); g.stroke();
      if (s.fam === "pulse") { g.fillStyle = "#fff"; g.beginPath(); g.arc(s.x, s.y, 1.5, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case "lance":
      g.strokeStyle = s.special === "drag" ? PAL.amber : T.l; g.lineWidth = 2; g.lineCap = "round";
      g.beginPath(); g.moveTo(s.x - dx * 18, s.y - dy * 18); g.lineTo(s.x, s.y); g.stroke();
      g.fillStyle = "#fff"; g.fillRect(s.x - 1, s.y - 1, 2, 2);
      break;
    case "tether":
      g.strokeStyle = PAL.amber; g.lineWidth = 2; g.beginPath(); g.moveTo(s.x - dx * 8, s.y - dy * 8); g.lineTo(s.x, s.y); g.stroke();
      break;
    default:
      g.strokeStyle = T.l; g.lineWidth = 1.4; g.lineCap = "round";
      g.beginPath(); g.moveTo(s.x - dx * 6, s.y - dy * 6); g.lineTo(s.x, s.y); g.stroke();
  }
}
