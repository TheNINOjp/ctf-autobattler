// Headless balance report: AI-vs-AI matches with the real game code, spread over worker threads.
// node scripts/balance-check.mjs [matches=200] [seedBase=5000]
// Prints scoring (captures per round, 0-0 rounds, how many flag grabs become captures, Sudden Flag draws),
// win rates by AI style, and per-unit fieldings, deaths, captures and how often each type is in a starting lineup.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { cpus } from "node:os";

const add = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = typeof v === "object" ? add(a[k] ?? {}, v) : (a[k] ?? 0) + v; return a; };

async function run({ from, to, seed }) {
  const { Match, AI_STYLES } = await import("../src/game/match.js");
  // experiments: BAL='{"cfg":{"carrierCap":0.95},"units":{"lancer":{"cost":2}}}' node scripts/balance-check.mjs
  if (process.env.BAL) {
    const { CFG, UNITS } = await import("../src/game/sim.js");
    const x = JSON.parse(process.env.BAL);
    Object.assign(CFG, x.cfg ?? {});
    for (const [k, v] of Object.entries(x.units ?? {})) Object.assign(UNITS[k], v);
  }
  const S = AI_STYLES;
  const o = { matches: 0, rounds: 0, caps: 0, zero: 0, grabs: 0, kills: 0, suddenRounds: 0, suddenDraws: 0, wins: {}, fielded: {}, deaths: {}, capsBy: {}, lineup: {}, owned: {} };
  for (let i = from; i < to; i++) {
    const red = S[i % S.length], blue = S[(i + 1 + Math.floor(i / S.length)) % S.length];
    const m = new Match({ seed: seed + i, aiStyle: blue });
    m.players.red.human = false; m.players.red.style = red;
    m.players.red.aiSetup();
    for (const p of Object.values(m.players)) for (const k of p.unlocked) o.lineup[k] = (o.lineup[k] || 0) + 1;
    while (!m.winner) {
      m.nextRound();
      if (!m.sudden) m.players.red.aiPlan(null, m.round); else m.players.red.aiZones();
      m.players.red.aiPickCard(m.cards);
      const b = m.makeBattle(() => {});
      while (!b.over) b.step();
      for (const u of b.units) {
        if (u.isStatic) continue;
        o.fielded[u.cls] = (o.fielded[u.cls] || 0) + 1;
        o.deaths[u.cls] = (o.deaths[u.cls] || 0) + u.stats.deaths;
        o.capsBy[u.cls] = (o.capsBy[u.cls] || 0) + u.stats.caps;
        o.grabs += u.stats.grabs; o.kills += u.stats.kills;
      }
      const r = m.endRound();
      const c = r.caps.red + r.caps.blue;
      o.rounds++; o.caps += c; if (!c) o.zero++;
      if (m.sudden) { o.suddenRounds++; if (!c) o.suddenDraws++; }
    }
    for (const p of Object.values(m.players)) for (const k of p.unlocked) o.owned[k] = (o.owned[k] || 0) + 1;
    const w = m.winner === "red" ? red : m.winner === "blue" ? blue : "draw";
    const key = red === blue && w !== "draw" ? "mirror" : w;
    o.wins[key] = (o.wins[key] || 0) + 1;
    o.matches++;
  }
  return o;
}

if (isMainThread) {
  const N = Number(process.argv[2] || 200), seed = Number(process.argv[3] || 5000);
  const W = Math.min(cpus().length, N);
  const t0 = Date.now();
  const parts = await Promise.all(Array.from({ length: W }, (_, w) => new Promise((res, rej) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { from: Math.floor((N * w) / W), to: Math.floor((N * (w + 1)) / W), seed } });
    wk.on("message", res); wk.on("error", rej);
  })));
  const o = parts.reduce((a, b) => add(a, b), {});
  console.log({
    matches: o.matches, rounds: o.rounds, capsPerRound: +(o.caps / o.rounds).toFixed(2), zeroRounds: +(o.zero / o.rounds).toFixed(2),
    grabToCap: +(o.caps / Math.max(1, o.grabs)).toFixed(2), killsPerRound: +(o.kills / o.rounds).toFixed(1),
    suddenRounds: o.suddenRounds, suddenDraws: o.suddenDraws, wins: o.wins, secs: (Date.now() - t0) / 1000,
  });
  const unit = {};
  for (const k of Object.keys(o.fielded).sort()) unit[k] = { fielded: o.fielded[k], deathsPerField: +(o.deaths[k] / o.fielded[k]).toFixed(2), caps: o.capsBy[k] || 0, inLineup: o.lineup[k] || 0, unlockedByEnd: o.owned[k] || 0 };
  console.table(unit);
} else {
  parentPort.postMessage(await run(workerData));
}
