// Flat vector troopers, ported from the art-direction mock (vector.py body()).
// Each sprite is drawn once into an offscreen canvas (per team, class, pose, facing, flash) and then blitted.
// Body space: facing right, feet at (0,0), about 100 units tall.

export const TC = {
  red: { m: "#e8383d", d: "#a8202c", l: "#ff7a6e", g: "#ff5a4a", core: "#fff1ea", dk: "#4a1016" },
  blue: { m: "#2f7bff", d: "#1b4fbf", l: "#7fb3ff", g: "#4aa0ff", core: "#eef7ff", dk: "#0f2350" },
};
const N = { white: "#eef0f4", whiteD: "#c3c7d1", dark: "#2a2d38", dark2: "#1f2129", grey: "#596070", grey2: "#474d5b", ink: "#15131d" };

const BULK = { dasher: 0.9, breacher: 1.0, bulwark: 1.25, warden: 1.1, interceptor: 1.0, lancer: 0.95, arcwright: 1.05, rigger: 1.0, titan: 1.45 };
const GUN = { dasher: 30, breacher: 34, bulwark: 36, rigger: 30, interceptor: 50, warden: 34, lancer: 74, arcwright: 40, titan: 56 };

function parts(cls, team, pose) {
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
    else { g.beginPath(); g.arc(it[1], it[2], it[3], 0, Math.PI * 2); }
    if (outline) { g.fillStyle = N.ink; g.strokeStyle = N.ink; g.lineWidth = 7; g.lineJoin = "round"; g.fill(); g.stroke(); }
    else { g.fillStyle = fill; g.fill(); }
  }
}

/** Draw a trooper in body space (feet at origin, facing right). */
export function paintTrooper(g, cls, team, pose = "idle", flash = false) {
  const p = parts(cls, team, pose);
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
    g.beginPath(); g.moveTo(-p.tw - 12, p.by - 2); g.lineTo(-p.tw - 6, p.by + 18); g.lineTo(-p.tw, p.by - 2); g.closePath(); g.fill();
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
