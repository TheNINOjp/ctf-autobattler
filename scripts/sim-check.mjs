// Headless check: plays AI-vs-AI matches with the real game code and prints scoring stats.
// node scripts/sim-check.mjs [matches]
import { Match } from "../src/game/match.js";
const N = Number(process.argv[2] || 20);
let rounds = 0, caps = 0, zero = 0, kills = 0;
const wins = {}, picks = {};
const styles = ["speed", "control", "balanced"];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const red = styles[i % 3], blue = styles[(i + 1 + Math.floor(i / 3)) % 3];
  const m = new Match({ seed: 5000 + i, aiStyle: blue });
  m.players.red.human = false; m.players.red.style = red;
  while (!m.winner) {
    m.nextRound();
    if (m.round === 1) m.players.red.aiSetup();
    if (!m.sudden) m.players.red.aiPlan(m.pool, m.round); else m.players.red.aiZones();
    m.players.red.aiPickCard(m.cards);
    const b = m.makeBattle(() => {});
    while (!b.over) b.step();
    kills += b.units.reduce((a, u) => a + u.stats.kills, 0);
    const r = m.endRound();
    rounds++; caps += r.caps.red + r.caps.blue; if (!(r.caps.red + r.caps.blue)) zero++;
  }
  for (const p of Object.values(m.players)) for (const c of p.picks) picks[c] = (picks[c] || 0) + 1;
  const w = m.winner === "red" ? red : m.winner === "blue" ? blue : "draw";
  wins[w] = (wins[w] || 0) + 1;
}
console.log({ matches: N, rounds, capsPerRound: +(caps / rounds).toFixed(2), zeroRounds: +(zero / rounds).toFixed(2), killsPerRound: +(kills / rounds).toFixed(1), wins, picks, secs: (Date.now() - t0) / 1000 });
