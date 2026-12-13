// Headless check: plays AI-vs-AI matches with the real game code and prints scoring stats.
// node scripts/sim-check.mjs [matches]
import { Match } from "../src/game/match.js";
const N = Number(process.argv[2] || 20);
let rounds = 0, caps = 0, zero = 0;
const wins = {};
const styles = ["speed", "control", "balanced"];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const red = styles[i % 3], blue = styles[(i + 1 + Math.floor(i / 3)) % 3];
  const m = new Match({ seed: 5000 + i, aiStyle: blue });
  m.players.red.human = false; m.players.red.style = red;
  while (!m.winner) {
    m.nextRound();
    if (!m.sudden) m.players.red.aiPlan(m.pool, m.round); else { m.players.red.aiSinks(m.round, true, true); m.players.red.aiOrders(); }
    const b = m.makeBattle(() => {});
    while (!b.over) b.step();
    const r = m.endRound();
    rounds++; caps += r.caps.red + r.caps.blue; if (!(r.caps.red + r.caps.blue)) zero++;
  }
  const w = m.winner === "red" ? red : m.winner === "blue" ? blue : "draw";
  wins[w] = (wins[w] || 0) + 1;
}
console.log({ matches: N, rounds, capsPerRound: +(caps / rounds).toFixed(2), zeroRounds: +(zero / rounds).toFixed(2), wins, secs: (Date.now() - t0) / 1000 });
