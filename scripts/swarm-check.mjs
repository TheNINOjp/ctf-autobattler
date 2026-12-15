// Headless check: an all-in Dasher swarm (red) vs each AI style (blue). Prints win rates.
// node scripts/swarm-check.mjs [matchesPerStyle] [seedOffset] [styles, comma-separated]
import { Match } from "../src/game/match.js";
import { CFG, UNITS } from "../src/game/sim.js";
// experiments: BAL='{"cfg":{...},"units":{...}}' overrides tuning values, as in balance-check.mjs
if (process.env.BAL) {
  const x = JSON.parse(process.env.BAL);
  Object.assign(CFG, x.cfg ?? {});
  for (const [k, v] of Object.entries(x.units ?? {})) Object.assign(UNITS[k], v);
}
const N = Number(process.argv[2] || 10);
const OFF = Number(process.argv[3] || 0);
const STYLES = (process.argv[4] || "speed,control,balanced").split(",");
const out = {};
for (const blue of STYLES) {
  const res = { swarm: 0, [blue]: 0, draw: 0, caps: 0, rounds: 0, dasherDeaths: 0, dashers: 0 };
  for (let i = 0; i < N; i++) {
    const m = new Match({ seed: 9100 + OFF + i * 3 + blue.length, aiStyle: blue });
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
