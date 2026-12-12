import { AudioManager } from "./audio/AudioManager.js";
import { AUDIO_MANIFEST } from "./audio/manifest.js";
import audioFiles from "virtual:audio-files";
import { FxLayer } from "./fx/FxLayer.js";
import { Feedback } from "./game/feedback.js";
import { Match, TEAMS, W, H } from "./game/match.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const fx = new FxLayer(W, H);
const audio = new AudioManager({ manifest: AUDIO_MANIFEST, available: audioFiles, debugBeeps: import.meta.env.DEV });
const feedback = new Feedback({ fx, audio, width: W });

audio.unlockOnFirstGesture();
const audioReady = audio.load().then(renderAudioStatus);

// ── match + flag beams ───────────────────────────────────────
let match = null;
const beams = {}; // looping beam on each flag while it sits at home
const glints = {}; // looping glint on each dropped flag

function placeBeam(team) {
  beams[team]?.stop();
  const f = match.flags[team];
  beams[team] = fx.spawn("flag_beam", { x: f.x, y: f.y, team });
}

function newMatch() {
  for (const b of [...Object.values(beams), ...Object.values(glints)]) b?.stop();
  match = new Match({
    seed: (Math.random() * 2 ** 31) | 0,
    emit(event, data) {
      const effect = feedback.emit(event, data);
      if (event === "flag_drop") glints[data.flagTeam] = effect;
      if (event === "flag_pickup" || event === "flag_return") glints[data.flagTeam]?.stop();
      if (event === "flag_pickup") beams[data.flagTeam]?.stop();
      if (event === "flag_return") placeBeam(data.flagTeam);
      if (event === "flag_capture") placeBeam(match.enemyOf(data.team));
      if (event === "match_start") audio.playMusic("music_battle");
      if (event === "victory") audio.playMusic("music_victory");
    },
  });
  for (const team of Object.keys(TEAMS)) placeBeam(team);
}

// ── drawing ──────────────────────────────────────────────────
const BG = "#1b2130";

function drawField() {
  fx.rect(0, 0, W, H, BG);
  for (let x = 0; x < W; x += 32) fx.rect(x, 0, 1, H, "#202838");
  fx.rect(W / 2, 30, 1, H - 50, "#2c3149");
  for (const [team, t] of Object.entries(TEAMS)) {
    fx.rect(t.base.x - 14, t.base.y - 14, 28, 28, t.dark);
    fx.rect(t.base.x - 12, t.base.y - 12, 24, 24, BG);
  }
}

function drawFlag(f) {
  const t = TEAMS[f.team];
  fx.rect(f.x, f.y - 14, 1, 14, "#d6dcef");
  fx.rect(f.x + 1, f.y - 14, 7, 5, t.color);
}

function drawUnit(u) {
  if (!u.alive) return;
  const t = TEAMS[u.team];
  const w = u.cls === "brute" ? 10 : 7, h = u.cls === "brute" ? 12 : 10;
  const body = u.hurt > 0 ? "#ffffff" : t.color;
  fx.rect(u.x - w / 2, u.y - h, w, h, t.dark);
  fx.rect(u.x - w / 2 + 1, u.y - h + 1, w - 2, h - 2, body);
  if (u.cls === "archer") fx.rect(u.x + t.dir * 4, u.y - h + 2, 1, 6, "#c8a060");
  const hpW = Math.max(0, Math.round((u.hp / u.maxHp) * 10));
  fx.rect(u.x - 5, u.y - h - 4, 10, 2, "#000000");
  fx.rect(u.x - 5, u.y - h - 4, hpW, 2, "#7ee84c");
}

function render() {
  fx.begin();
  drawField();
  fx.drawBack();
  const units = [...match.units].sort((a, b) => a.y - b.y);
  for (const u of units) drawUnit(u);
  for (const f of Object.values(match.flags)) drawFlag(f);
  fx.drawFront();
  fx.present(ctx, BG);
  if (match.phase === "countdown") {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 32px monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(Math.max(1, Math.ceil(match.countdown))), W / 2, H / 2);
  }
  if (match.phase === "over") {
    ctx.fillStyle = TEAMS[match.winner].color;
    ctx.font = "bold 28px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${match.winner.toUpperCase()} WINS`, W / 2, H / 2);
  }
  const secs = Math.ceil(match.clock);
  document.getElementById("clock").textContent = match.overtime ? "OT" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  document.getElementById("score-red").textContent = match.score.red;
  document.getElementById("score-blue").textContent = match.score.blue;
}

// ── loop ─────────────────────────────────────────────────────
let last = performance.now();
let running = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (running) match.update(dt);
  fx.update(dt);
  render();
  requestAnimationFrame(frame);
}

newMatch();
requestAnimationFrame(frame);

// ── controls ─────────────────────────────────────────────────
const startBtn = document.getElementById("start");
startBtn.addEventListener("click", async () => {
  startBtn.hidden = true;
  await audioReady;
  audio.play("ui_click");
  running = true;
});
document.getElementById("restart").addEventListener("click", () => {
  audio.play("ui_click");
  audio.stopAll();
  audio.playMusic(null);
  newMatch();
});
const muteBtn = document.getElementById("mute");
muteBtn.addEventListener("click", () => {
  audio.setMuted(!audio.muted);
  muteBtn.textContent = audio.muted ? "Unmute" : "Mute";
});
for (const input of document.querySelectorAll("input[data-bus]")) {
  input.value = audio.volumes[input.dataset.bus];
  input.addEventListener("input", () => audio.setVolume(input.dataset.bus, Number(input.value)));
}
for (const b of document.querySelectorAll("button")) b.addEventListener("pointerenter", () => audio.play("ui_hover"));

function renderAudioStatus({ loaded, missing }) {
  const total = loaded.length + missing.length;
  document.getElementById("audio-summary").textContent = `Audio files (${loaded.length}/${total} found)`;
  const list = document.getElementById("audio-status");
  list.replaceChildren(
    ...Object.entries(AUDIO_MANIFEST).map(([key]) => {
      const li = document.createElement("li");
      li.textContent = key;
      li.className = audio.isReady(key) ? "ok" : "missing";
      li.title = AUDIO_MANIFEST[key].files.join("\n");
      return li;
    }),
  );
}
