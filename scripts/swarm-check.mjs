// Headless check: an all-in Dasher swarm (red) vs each AI style (blue). Prints win rates.
// node scripts/swarm-check.mjs [matchesPerStyle]
import { Match } from "../src/game/match.js";
const N = Number(process.argv[2] || 10);
const out = {};
for (const blue of ["speed", "control", "balanced"]) {
  const res = { swarm: 0, [blue]: 0, draw: 0, caps: 0, rounds: 0, dasherDeaths: 0, dashers: 0 };
  for (let i = 0; i < N; i++) {
    const m = new Match({ seed: 9100 + i * 3 + blue.length, aiStyle: blue });
    const red = m.players.red; red.human = false; red.style = "swarm";
    while (!m.winner) {
      m.nextRound();
      if (m.round === 1) red.aiSetup();
      if (!m.sudden) red.aiPlan(null, m.round); else red.aiZones();
      red.aiPickCard(m.cards);
      const b = m.makeBattle(() => {});
      while (!b.over) b.step();
      for (const u of b.units) if (u.team === "red" && u.cls === "dasher") { res.dashers++; res.dasherDeaths += u.stats.deaths || 0; }
      const r = m.endRound();
      res.rounds++; res.caps += r.caps.red;
    }
    res[m.winner === "red" ? "swarm" : m.winner === "blue" ? blue : "draw"]++;
  }
  res.swarmCapsPerRound = +(res.caps / res.rounds).toFixed(2);
  res.deathsPerDasher = +(res.dasherDeaths / res.dashers).toFixed(2);
  delete res.caps; delete res.dasherDeaths; delete res.dashers;
  out[blue] = res;
}
console.log(out);
