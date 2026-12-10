/**
 * モックサーバーの出玉バランス確認用（npx tsx scripts/simulate.ts [回数]）
 */
import { getGridPreset } from "../src/config/game.config";
import { __sim } from "../src/slot/mock-server/engine";
import { createRng } from "../src/slot/mock-server/rng";
import type { ScenarioId, SpinRequest } from "../src/slot/core/types";

const N = Number(process.argv[2] ?? 200000);
const bet = 100;

for (const presetId of ["6x5", "5x5", "7x6"]) {
  for (const mode of ["normal", "ante", "buy"] as const) {
    if (presetId !== "6x5" && mode !== "normal") continue;
    const preset = getGridPreset(presetId);
    const rng = createRng(`sim-${presetId}-${mode}`);
    let paid = 0,
      won = 0,
      hits = 0,
      fs = 0,
      fsWin = 0,
      maxX = 0,
      big = 0;
    const runs = mode === "buy" ? Math.floor(N / 20) : N;
    for (let i = 0; i < runs; i++) {
      const req: SpinRequest = {
        requestId: `sim-${i}`,
        bet,
        ante: mode === "ante",
        buy: mode === "buy",
        gridPreset: presetId,
      };
      const r = __sim.simulateOnce(rng, preset, req);
      paid += mode === "buy" ? bet * 100 : mode === "ante" ? bet * 1.25 : bet;
      won += r.totalWin;
      if (r.base.win > 0) hits++;
      if (r.freeSpins) {
        fs++;
        fsWin += r.freeSpins.totalWin;
      }
      if (r.totalWin / bet >= 15) big++;
      maxX = Math.max(maxX, r.totalWin / bet);
    }
    console.log(
      `${presetId} ${mode.padEnd(6)} RTP ${((won / paid) * 100).toFixed(1)}%  hit ${((hits / runs) * 100).toFixed(1)}%  ` +
        `FS 1/${fs ? Math.round(runs / fs) : "-"}  FSavg ${fs ? (fsWin / fs / bet).toFixed(1) : "-"}x  big 1/${big ? Math.round(runs / big) : "-"}  max ${maxX.toFixed(0)}x`,
    );
  }
}

const scenarios: ScenarioId[] = ["lose", "win", "chain", "multiplier", "big", "mega", "super", "freespins", "retrigger"];
for (const s of scenarios) {
  let ok = 0;
  const t0 = Date.now();
  const trials = 30;
  for (let i = 0; i < trials; i++) {
    const req: SpinRequest = { requestId: `scn-${s}-${i}`, bet, ante: false, buy: false, gridPreset: "6x5", debug: { scenario: s } };
    const { result } = __sim.computeRound(`seed-${s}-${i}`, req, getGridPreset("6x5"));
    const x = result.totalWin / bet;
    const pass =
      s === "lose" ? result.totalWin === 0
      : s === "win" ? result.base.steps.length > 0 && x < 15
      : s === "chain" ? result.base.steps.length >= 3
      : s === "multiplier" ? result.base.multipliers.length > 0 && result.base.tumbleWin > 0
      : s === "big" ? x >= 15 && x < 40
      : s === "mega" ? x >= 40 && x < 100
      : s === "super" ? x >= 100
      : s === "freespins" ? !!result.freeSpins
      : !!result.freeSpins?.spins.some((sp) => sp.freeSpinsAwarded > 0);
    if (pass) ok++;
  }
  console.log(`scenario ${s.padEnd(10)} ${ok}/${trials}  avg ${((Date.now() - t0) / trials).toFixed(1)}ms`);
}
