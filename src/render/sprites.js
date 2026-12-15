// Flat vector troopers, ported from the art-direction mock (vector.py body()).
// Each sprite is drawn once into an offscreen canvas (per team, class, pose, facing, flash) and then blitted.
// Body space: facing right, feet at (0,0), about 100 units tall.

export const TC = {
  red: { m: "#e8383d", d: "#a8202c", l: "#ff7a6e", g: "#ff5a4a", core: "#fff1ea", dk: "#4a1016" },
  blue: { m: "#2f7bff", d: "#1b4fbf", l: "#7fb3ff", g: "#4aa0ff", core: "#eef7ff", dk: "#0f2350" },
};
const N = { white: "#eef0f4", whiteD: "#c3c7d1", dark: "#2a2d38", dark2: "#1f2129", grey: "#596070", grey2: "#474d5b", ink: "#15131d" };

const BULK = { dasher: 0.9, breacher: 1.0, bulwark: 1.25, warden: 1.1, interceptor: 1.0, lancer: 0.95, arcwright: 1.05, rigger: 1.0, titan: 1.45 };
const GUN = { dasher: 24, breacher: 30, bulwark: 36, rigger: 24, interceptor: 40, warden: 28, lancer: 62, arcwright: 34, titan: 56 };

function mechParts(cls, team, pose) {
  const t = TC[team];
  const bulk = BULK[cls] ?? 1;
  const lower = [], upper = [];
  const P = (...a) => lower.push(a), U = (...a) => upper.push(a);
  const tw = 20 * bulk;
  const crouch = pose === "carrier" ? 8 : 0;
  // legs
  if (pose === "run") {
    P("r", -16, -34, 11, 26, 5, N.dark); P("r", -24, -10, 20, 10, 4, N.dark2);
    P("r", 6, -34, 11, 22, 5, N.dark); P("r", 10, -16, 12, 14, 4, t.d); P("r", 8, -6, 24, 10, 4, N.dark2);
  } else if (pose === "carrier") {
    P("r", -14, -30, 11, 26, 5, t.d); P("r", 4, -30, 11, 26, 5, t.m);
    P("r", -24, -6, 54, 7, 3.5, t.g);
  } else {
    P("r", -15 * bulk, -34, 11 * bulk, 30, 5, N.dark); P("r", 4, -34, 11 * bulk, 30, 5, N.dark);
    P("r", -15 * bulk, -20, 11 * bulk, 10, 3, t.d); P("r", 4, -20, 11 * bulk, 10, 3, t.d);
    P("r", -18 * bulk, -6, 17 * bulk, 9, 4, N.dark2); P("r", 3, -6, 20 * bulk, 9, 4, N.dark2);
  }
  const by = -36 + crouch;
  // jetpack
  U("r", -tw - 14, by - 32, 16, 30, 5, N.grey);
  U("r", -tw - 14, by - 6, 12, 8, 3, N.grey2);
  // torso
  U("r", -tw, by - 36, tw * 2, 38, 11, t.m);
  U("r", -tw, by - 8, tw * 2, 10, 5, t.d);
  U("r", 2, by - 32, tw - 2, 16, 6, N.white);
  U("r", 8, by - 28, tw - 12, 4, 2, t.core);
  // shoulders
  const sr = 11 * (cls === "bulwark" || cls === "titan" ? 1.3 : 1);
  U("c", -tw + 2, by - 32, sr, cls === "titan" ? "#ffb347" : t.l);
  U("c", tw - 2, by - 32, sr, cls === "titan" ? "#ffb347" : t.l);
  // head
  const hw = 13 * (cls === "bulwark" ? 1.1 : cls === "titan" ? 1.2 : 1);
  U("r", -hw + 2, by - 64, hw * 2 + 2, 28, 11, cls === "bulwark" || cls === "titan" ? N.white : t.m);
  U("r", 3, by - 56, hw + 4, 9, 4.5, t.core);
  if (cls === "dasher") U("r", -hw - 6, by - 70, hw + 6, 7, 3.5, N.white);
  if (cls === "rigger") { U("r", -hw - 6, by - 86, 4, 30, 2, N.white); U("r", -tw - 18, by - 30, 8, 22, 4, "#5dff8a"); }
  if (cls === "warden") U("c", -tw - 8, by - 42, 9, t.g);
  if (cls === "interceptor") U("r", -hw, by - 72, 10, 12, 4, t.g);
  if (cls === "arcwright") { U("r", -tw - 20, by - 58, 14, 34, 6, N.grey); U("r", -tw - 20, by - 62, 14, 7, 3, t.g); }
  // weapon
  if (pose === "carrier") U("r", -tw - 6, by - 26, 10, 22, 5, N.dark);
  else {
    const gl = GUN[cls] ?? 34;
    U("r", 0, by - 22, tw + 10, 10, 5, N.dark);
    U("r", tw - 2, by - 26, gl, cls === "titan" ? 14 : 10, 4, N.dark2);
    U("r", tw - 2 + gl - 6, by - 26, 7, cls === "titan" ? 14 : 10, 3, t.g);
    if (cls === "breacher") { U("r", -tw + 2, by - 50, tw * 2 + 24, 14, 7, N.dark2); U("r", tw + 18, by - 50, 8, 14, 4, t.g); }
  }
  const lean = pose === "carrier" ? 14 : pose === "run" ? 8 : 0;
  return { lower, upper, lean, by, tw, crouch };
}


// ── characters (everyone but the Titan, which stays a mech) ──
const LOOK = {
  dasher: { skin: "#f1c27d", hair: "#ffd25a" },
  breacher: { skin: "#8d5524", hair: "#ff7a2a" },
  bulwark: { skin: "#c68642", hair: "#4a2f1c" },
  warden: { skin: "#e0ac69", hair: "#2a2d38" },
  interceptor: { skin: "#ffdbac", hair: "#3a2a20" },
  lancer: { skin: "#a1665e", hair: "#1f2129" },
  arcwright: { skin: "#d8a47f", hair: "#6b4a2f" },
  rigger: { skin: "#f5d0b0", hair: "#c0392b" },
};
function charParts(cls, team, pose) {
  const t = TC[team], L = LOOK[cls];
  const bulk = BULK[cls] ?? 1;
  const lower = [], upper = [];
  const P = (...a) => lower.push(a), U = (...a) => upper.push(a);
  const tw = 15 * bulk;
  const crouch = pose === "carrier" ? 5 : 0;
  const pants = "#2f3240", boot = N.dark2;
  // legs
  if (pose === "run" || pose === "carrier") {
    P("p", [[-6, -34], [2, -34], [-6, -8], [-14, -8]], pants); P("r", -24, -10, 18, 9, 4, boot);
    P("p", [[0, -34], [9, -34], [16, -10], [8, -8]], pants); P("r", 8, -10, 18, 9, 4, boot);
  } else {
    P("r", -11 * bulk, -34, 10 * bulk, 28, 4, pants); P("r", 2, -34, 10 * bulk, 28, 4, pants);
    P("r", -14 * bulk, -8, 15 * bulk, 9, 4, boot); P("r", 1, -8, 17 * bulk, 9, 4, boot);
  }
  const by = -34 + crouch; // waist
  // small jetpack
  U("r", -tw - 9, by - 30, 11, 24, 4, N.grey);
  U("r", -tw - 8, by - 8, 9, 6, 2, N.grey2);
  // back extras
  if (cls === "arcwright") U("p", [[-tw - 16, by - 20], [-tw - 6, by - 26], [-tw + 6, by - 60], [-tw - 4, by - 64]], N.grey);
  if (cls === "rigger") { U("r", -tw - 14, by - 32, 14, 26, 5, "#3fbf6a"); U("r", -tw - 10, by - 58, 3, 28, 1.5, N.white); U("c", -tw - 8.5, by - 60, 3.5, "#5dff8a"); }
  if (cls === "warden") U("c", -tw - 12, by - 46, 8, "#b98cff");
  if (cls === "dasher") U("p", [[-6, by - 34], [-tw - 22, by - 26], [-tw - 18, by - 20], [-4, by - 28]], t.g); // scarf
  // torso: jacket
  U("r", -tw, by - 34, tw * 2, 36, 10, t.m);
  U("r", -tw, by - 6, tw * 2, 8, 4, t.d);
  U("d", 2, by - 30, 5, 22, 2, t.l); // jacket zip/trim
  U("c", -tw + 3, by - 30, 7 * bulk, t.l); // shoulder
  // head
  const hx = 3, hy = by - 46, hr = 12.5 * (cls === "bulwark" ? 1.1 : 1);
  if (cls === "warden") U("c", hx - 2, hy, hr + 5, t.d); // hood
  U("c", hx, hy, hr, L.skin);
  // hair and hats
  if (cls === "dasher") { U("p", [[hx - hr, hy - 2], [hx - hr - 6, hy - 12], [hx - 6, hy - 10], [hx - 4, hy - 20], [hx + 2, hy - 11], [hx + 9, hy - 16], [hx + hr, hy - 4], [hx - 2, hy - 6]], L.hair); U("r", hx - hr, hy - 8, hr * 2, 5, 2, t.g); }
  if (cls === "breacher") U("p", [[hx - 8, hy - 9], [hx - 4, hy - 22], [hx + 2, hy - 23], [hx + 6, hy - 10]], L.hair);
  if (cls === "bulwark") { U("p", [[hx - hr + 2, hy + 1], [hx + hr, hy + 1], [hx + hr - 2, hy + hr - 1], [hx + 2, hy + hr + 4], [hx - hr + 4, hy + hr - 2]], L.hair); U("r", hx - hr, hy - 8, hr * 2, 5, 2, t.d); }
  if (cls === "warden") U("p", [[hx - hr - 6, hy + 6], [hx - hr - 2, hy - hr - 4], [hx + 2, hy - hr - 6], [hx + hr + 2, hy - hr + 2], [hx + hr - 4, hy - 6], [hx - 6, hy - 8], [hx - 8, hy + 8]], t.d);
  if (cls === "interceptor") { U("p", [[hx - hr + 1, hy - 3], [hx - hr - 4, hy + 10], [hx - hr + 2, hy + 12], [hx - 4, hy - 2]], L.hair); U("p", [[hx - hr, hy - 4], [hx - hr + 2, hy - hr], [hx + hr - 2, hy - hr], [hx + hr, hy - 5], [hx + hr + 9, hy - 4], [hx + hr + 8, hy - 1], [hx - hr, hy - 1]], t.g); }
  if (cls === "lancer") U("p", [[hx - hr - 2, hy - 3], [hx - hr + 2, hy - hr - 2], [hx + 6, hy - hr - 4], [hx + hr + 4, hy - 8], [hx + hr, hy - 4]], t.d);
  if (cls === "arcwright") { U("p", [[hx - hr, hy - 3], [hx - hr + 2, hy - hr - 2], [hx + hr - 2, hy - hr - 2], [hx + hr, hy - 3]], "#ffd25a"); U("r", hx - hr - 3, hy - 5, hr * 2 + 8, 4, 2, "#e0b13a"); }
  if (cls === "rigger") { U("p", [[hx - hr, hy - 3], [hx - hr + 2, hy - hr], [hx + hr - 2, hy - hr], [hx + hr, hy - 4]], t.m); U("r", hx - hr - 8, hy - 6, 10, 4, 2, t.m); }
  // face: eye, brow, mouth
  U("d", hx + 4, hy - 3, 3.2, 5, 1.5, N.ink);
  U("d", hx + 2, hy - 7, 7, 2, 1, cls === "warden" ? t.d : L.hair);
  U("d", hx + 6, hy + 5, 5, 1.8, 1, "#7a3a2a");
  if (cls === "lancer") U("d", hx + 2, hy - 5, 9, 9, 4.5, "#3ff5cf"); // scope lens
  if (cls === "rigger" || cls === "arcwright") U("d", hx - 6, hy - 9, hr * 2 - 2, 4, 2, "#7fd4ff"); // goggles up
  // weapon + arm
  if (pose === "carrier") { U("r", -tw - 4, by - 26, 8, 20, 4, N.dark); U("c", tw - 2, by - 14, 4.5, L.skin); }
  else {
    const gl = GUN[cls] ?? 34;
    const gy = by - 22;
    if (cls === "bulwark") {
      U("r", tw - 2, by - 44, 14, 46, 6, N.grey); // tower shield
      U("d", tw + 1, by - 40, 4, 38, 2, t.l);
      U("c", tw - 6, gy + 6, 5, L.skin);
    } else {
      U("r", 0, gy, tw + 4, 9, 4.5, t.d); // sleeve
      U("r", tw - 4, gy - 3, gl, 9, 3.5, N.dark2);
      U("r", tw - 4 + gl - 6, gy - 3, 6, 9, 2.5, t.g);
      U("c", tw + 2, gy + 5, 4.5, L.skin);
      if (cls === "breacher") { U("r", -tw - 8, by - 36, tw * 2 + 28, 11, 5.5, N.dark2); U("r", tw + 14, by - 36, 7, 11, 3, t.g); }
      if (cls === "interceptor") U("c", -tw + 6, by - 4, 6, "#ffb347");
    }
  }
  const lean = pose === "carrier" ? 12 : pose === "run" ? 8 : 0;
  return { lower, upper, lean, by, tw, crouch, jx: -tw - 4, jy: by - 4 };
}

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function emit(g, items, outline, flash) {
  for (const it of items) {
    const fill = flash ? "#ffffff" : it[it.length - 1];
    if (it[0] === "r") rr(g, it[1], it[2], it[3], it[4], it[5]);
    else if (it[0] === "p") { g.beginPath(); it[1].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
    else if (it[0] === "e") { g.beginPath(); g.ellipse(it[1], it[2], it[3], it[4], 0, 0, Math.PI * 2); }
    else if (it[0] === "d") { if (outline) continue; rr(g, it[1], it[2], it[3], it[4], it[5]); }
    else { g.beginPath(); g.arc(it[1], it[2], it[3], 0, Math.PI * 2); }
    if (outline) { g.fillStyle = N.ink; g.strokeStyle = N.ink; g.lineWidth = 7; g.lineJoin = "round"; g.fill(); g.stroke(); }
    else { g.fillStyle = fill; g.fill(); }
  }
}

/** Draw a trooper in body space (feet at origin, facing right). */
export function paintTrooper(g, cls, team, pose = "idle", flash = false) {
  const p = cls === "titan" ? mechParts(cls, team, pose) : charParts(cls, team, pose);
  const lean = (p.lean * Math.PI) / 180;
  for (const outline of [true, false]) {
    emit(g, p.lower, outline, flash);
    g.save(); g.translate(0, -36 + p.crouch); g.rotate(lean); g.translate(0, 36 - p.crouch);
    emit(g, p.upper, outline, flash);
    g.restore();
  }
  if (pose === "run" || pose === "carrier") {
    g.save(); g.translate(0, -36 + p.crouch); g.rotate(lean); g.translate(0, 36 - p.crouch);
    g.fillStyle = TC[team].core; g.shadowColor = TC[team].g; g.shadowBlur = 10;
    const jx = p.jx ?? -p.tw - 6, jy = p.jy ?? p.by - 2;
    g.beginPath(); g.moveTo(jx - 6, jy); g.lineTo(jx, jy + 20); g.lineTo(jx + 6, jy); g.closePath(); g.fill();
    g.restore();
  }
}

// body-space box that fits every class and pose
const BX0 = -72, BX1 = 116, BY0 = -132, BY1 = 16;
const cache = new Map();
/** A cached sprite canvas. k = pixels per body unit. Returns {c, ax, ay, k} where (ax, ay) is the feet anchor in canvas px. */
export function sprite(cls, team, pose = "idle", flip = false, flash = false, k = 1) {
  const key = `${cls}|${team}|${pose}|${flip ? 1 : 0}|${flash ? 1 : 0}|${k}`;
  let s = cache.get(key);
  if (s) return s;
  const w = Math.ceil((BX1 - BX0) * k), h = Math.ceil((BY1 - BY0) * k);
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = c.getContext("2d");
  g.scale(k, k);
  if (flip) { g.translate(BX1, -BY0); g.scale(-1, 1); } else g.translate(-BX0, -BY0);
  paintTrooper(g, cls, team, pose, flash);
  s = { c, ax: (flip ? BX1 : -BX0) * k, ay: -BY0 * k, k };
  cache.set(key, s);
  return s;
}

/** World height of a trooper, from its physics radius. */
export const bodyHeight = (rad) => rad * 5;

/** Blit a trooper with its feet at (x, y) in the current transform, `height` world units tall. */
export function drawTrooper(g, cls, team, x, y, height, { pose = "idle", flip = false, flash = false, alpha = 1 } = {}) {
  const s = sprite(cls, team, pose, flip, flash, 1.1);
  const scale = height / (100 * s.k);
  g.save();
  if (alpha < 1) g.globalAlpha = alpha;
  g.drawImage(s.c, x - s.ax * scale, y - s.ay * scale, s.c.width * scale, s.c.height * scale);
  g.restore();
}

/** Paint a trooper portrait into a small DOM canvas (shop cards, drag ghost). */
export function portrait(canvas, cls, team = "red") {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  const W = (canvas.width = Math.round((r.width || 48) * dpr)), H = (canvas.height = Math.round((r.height || 48) * dpr));
  const g = canvas.getContext("2d");
  const s = sprite(cls, team, "idle", false, false, 1.1);
  const scale = Math.min(W / (150 * s.k), (H * 0.95) / (112 * s.k));
  g.clearRect(0, 0, W, H);
  g.drawImage(s.c, W * 0.46 - s.ax * scale, H * 0.97 - s.ay * scale, s.c.width * scale, s.c.height * scale);
}

// ── role badges ─────────────────────────────────────────────
export const ROLE = { dasher: "raider", breacher: "raider", bulwark: "guard", warden: "guard", interceptor: "guard", lancer: "sniper", arcwright: "artillery", rigger: "support", titan: "siege" };
export const ROLE_NAME = { raider: "Raider", guard: "Guard", sniper: "Sniper", artillery: "Artillery", support: "Support", siege: "Siege" };
const ROLE_COL = { raider: "#ffd25a", guard: "#7fb3ff", sniper: "#3ff5cf", artillery: "#ffb347", support: "#5dff8a", siege: "#ff7a6e" };
/** A round role badge centred at (x, y), radius r, in the current transform. */
export function drawRoleIcon(g, cls, x, y, r, team = "red") {
  const role = ROLE[cls];
  if (!role) return;
  const T = TC[team];
  g.save();
  g.translate(x, y);
  g.beginPath(); g.arc(0, 0, r + 1.2, 0, Math.PI * 2); g.fillStyle = N.ink; g.fill();
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = T.dk; g.fill();
  g.lineWidth = r * 0.22; g.strokeStyle = T.g; g.stroke();
  const k = r / 10;
  g.scale(k, k);
  g.fillStyle = ROLE_COL[role]; g.strokeStyle = ROLE_COL[role]; g.lineWidth = 2.2; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  switch (role) {
    case "raider": g.moveTo(1.5, -6.5); g.lineTo(-4, 1); g.lineTo(0, 1); g.lineTo(-1.5, 6.5); g.lineTo(4.5, -1.5); g.lineTo(0.5, -1.5); g.closePath(); g.fill(); break;
    case "guard": g.moveTo(0, -6); g.lineTo(5.5, -4); g.lineTo(5, 1); g.quadraticCurveTo(4, 5, 0, 7); g.quadraticCurveTo(-4, 5, -5, 1); g.lineTo(-5.5, -4); g.closePath(); g.fill(); break;
    case "sniper": g.arc(0, 0, 4.2, 0, Math.PI * 2); g.moveTo(0, -7); g.lineTo(0, -2); g.moveTo(0, 2); g.lineTo(0, 7); g.moveTo(-7, 0); g.lineTo(-2, 0); g.moveTo(2, 0); g.lineTo(7, 0); g.stroke(); break;
    case "artillery": g.moveTo(-6, 5); g.quadraticCurveTo(-1, -9, 5, 2); g.stroke(); g.beginPath(); g.arc(5, 3.5, 2.6, 0, Math.PI * 2); g.fill(); break;
    case "support": g.lineWidth = 3.2; g.moveTo(0, -5.5); g.lineTo(0, 5.5); g.moveTo(-5.5, 0); g.lineTo(5.5, 0); g.stroke(); break;
    case "siege": g.moveTo(-6, 6); g.lineTo(-6, -5); g.lineTo(-3.5, -5); g.lineTo(-3.5, -2.5); g.lineTo(-1.2, -2.5); g.lineTo(-1.2, -5); g.lineTo(1.2, -5); g.lineTo(1.2, -2.5); g.lineTo(3.5, -2.5); g.lineTo(3.5, -5); g.lineTo(6, -5); g.lineTo(6, 6); g.closePath(); g.fill(); break;
  }
  g.restore();
}
