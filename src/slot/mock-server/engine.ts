/**
 * モックサーバー（導入先サーバーの代わり）。
 *
 * 本番では抽選・残高管理は導入先のサーバーが行う。このファイルはプロトタイプ用に
 * 同じ形の応答（SpinResponse）を作るためのもので、ブラウザ内モック（local）と
 * Next.js のモックAPI（/api/mock）の両方から使う。
 */
import {
  GAME_CONFIG,
  getGridPreset,
  getSymbol,
  scatterPayX,
  spinCost,
  tierIndex,
} from "@/config/game.config";
import type {
  Cell,
  FreeSpin,
  FreeSpinsResult,
  Grid,
  GridPreset,
  Pos,
  ScenarioId,
  SessionInfo,
  SpinOutcome,
  SpinRequest,
  SpinResponse,
  TumbleStep,
  WinGroup,
} from "@/slot/core/types";
import { randomId } from "@/slot/core/util";
import { createRng, pickWeighted, type Rng } from "./rng";

export const INITIAL_BALANCE = 100000;

export interface MockState {
  sessionId: string;
  balance: number;
  last?: { requestId: string; balanceBefore: number; fp: string };
}

export class MockServerError extends Error {
  constructor(
    public code: "INSUFFICIENT_FUNDS" | "BAD_REQUEST",
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* 抽選の重み（サーバー側だけが持つ値。6×5 = 30マス基準）              */
/* ------------------------------------------------------------------ */

const REG_WEIGHTS: Record<string, number> = {
  H1: 6,
  H2: 8,
  H3: 10,
  H4: 11,
  L1: 13,
  L2: 14,
  L3: 16,
  L4: 18,
};
/** フリースピン中は低配当図柄が少し出やすく、連鎖が続きやすい */
const FS_REG_MUL: Record<string, number> = { L1: 1.25, L2: 1.3, L3: 1.4, L4: 1.5 };
const SCATTER_W = { base: 1.8, ante: 2.2, fs: 1.8 };
const ORB_W = { base: 0.35, fs: 9 };
const ORB_VALUE_W: { value: number; weight: number }[] = [
  { value: 2, weight: 30 },
  { value: 3, weight: 25 },
  { value: 4, weight: 18 },
  { value: 5, weight: 14 },
  { value: 6, weight: 10 },
  { value: 8, weight: 8 },
  { value: 10, weight: 7 },
  { value: 12, weight: 5 },
  { value: 15, weight: 4 },
  { value: 20, weight: 3 },
  { value: 25, weight: 2.2 },
  { value: 50, weight: 1 },
  { value: 100, weight: 0.4 },
];
/** フリースピン中は高い倍率が出やすい */
const ORB_VALUE_W_FS: { value: number; weight: number }[] = [
  { value: 2, weight: 20 },
  { value: 3, weight: 18 },
  { value: 4, weight: 15 },
  { value: 5, weight: 13 },
  { value: 6, weight: 10 },
  { value: 8, weight: 9 },
  { value: 10, weight: 8 },
  { value: 12, weight: 6 },
  { value: 15, weight: 5 },
  { value: 20, weight: 4 },
  { value: 25, weight: 3 },
  { value: 50, weight: 1.6 },
  { value: 100, weight: 0.7 },
];

interface WeightTweak {
  reg?: Partial<Record<string, number>>; // 倍率で上書き
  scatter?: number; // 倍率
  orb?: number; // 倍率
  fsScatter?: number; // フリースピン中のスキャッター倍率
  fsOrb?: number;
}

interface Ctx {
  rng: Rng;
  preset: GridPreset;
  bet: number;
  mode: "base" | "fs";
  items: { value: string; weight: number }[];
}

function makeCtx(
  rng: Rng,
  preset: GridPreset,
  bet: number,
  mode: "base" | "fs",
  ante: boolean,
  tweak: WeightTweak = {},
): Ctx {
  const cells = preset.cols * preset.rows;
  const sizeScale = 30 / cells; // 盤面が大きくてもスキャッター・オーブの出現数が極端に変わらないように
  const items: { value: string; weight: number }[] = [];
  for (const [id, w] of Object.entries(REG_WEIGHTS)) {
    items.push({ value: id, weight: w * (tweak.reg?.[id] ?? 1) * (mode === "fs" ? (FS_REG_MUL[id] ?? 1) : 1) });
  }
  const scBase = mode === "fs" ? SCATTER_W.fs : ante ? SCATTER_W.ante : SCATTER_W.base;
  const scTweak = mode === "fs" ? (tweak.fsScatter ?? 1) : (tweak.scatter ?? 1);
  const orbBase = mode === "fs" ? ORB_W.fs : ORB_W.base;
  const orbTweak = mode === "fs" ? (tweak.fsOrb ?? 1) : (tweak.orb ?? 1);
  items.push({ value: GAME_CONFIG.scatterId, weight: scBase * scTweak * sizeScale });
  items.push({ value: GAME_CONFIG.multiplierId, weight: orbBase * orbTweak * sizeScale });
  return { rng, preset, bet, mode, items };
}

function genCell(ctx: Ctx): Cell {
  const id = pickWeighted(ctx.rng, ctx.items);
  if (id === GAME_CONFIG.multiplierId) {
    return { id, mult: pickWeighted(ctx.rng, ctx.mode === "fs" ? ORB_VALUE_W_FS : ORB_VALUE_W) };
  }
  return { id };
}

function evaluate(grid: Grid, ctx: Ctx): WinGroup[] {
  const map = new Map<string, Pos[]>();
  grid.forEach((col, c) =>
    col.forEach((cell, r) => {
      const def = getSymbol(cell.id);
      if (!def || (def.kind !== "high" && def.kind !== "low")) return;
      const list = map.get(cell.id) ?? [];
      list.push([c, r]);
      map.set(cell.id, list);
    }),
  );
  const wins: WinGroup[] = [];
  for (const [symbol, positions] of map) {
    if (positions.length < ctx.preset.minCount) continue;
    const def = getSymbol(symbol)!;
    const x = def.pays![tierIndex(positions.length, ctx.preset.minCount)];
    wins.push({ symbol, count: positions.length, positions, payout: Math.round(ctx.bet * x) });
  }
  return wins.sort((a, b) => b.payout - a.payout);
}

function placeScatters(grid: Grid, ctx: Ctx, n: number) {
  const all: Pos[] = [];
  for (let c = 0; c < ctx.preset.cols; c++) for (let r = 0; r < ctx.preset.rows; r++) all.push([c, r]);
  // 同じ列に偏りすぎないよう、まず列をシャッフルして選ぶ
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.rng() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  let placed = grid.flat().filter((cell) => cell.id === GAME_CONFIG.scatterId).length;
  for (const [c, r] of all) {
    if (placed >= n) break;
    if (grid[c][r].id === GAME_CONFIG.scatterId) continue;
    grid[c][r] = { id: GAME_CONFIG.scatterId };
    placed++;
  }
}

function genOutcome(ctx: Ctx, forceScatters?: number): SpinOutcome {
  const { cols, rows } = ctx.preset;
  const initial: Grid = [];
  for (let c = 0; c < cols; c++) {
    const col: Cell[] = [];
    for (let r = 0; r < rows; r++) col.push(genCell(ctx));
    initial.push(col);
  }
  if (forceScatters) placeScatters(initial, ctx, forceScatters);

  const steps: TumbleStep[] = [];
  let grid = initial;
  for (let guard = 0; guard < 60; guard++) {
    const wins = evaluate(grid, ctx);
    if (wins.length === 0) break;
    const removedKey = new Set<string>();
    const removed: Pos[] = [];
    for (const w of wins)
      for (const p of w.positions) {
        const k = `${p[0]},${p[1]}`;
        if (!removedKey.has(k)) {
          removedKey.add(k);
          removed.push(p);
        }
      }
    const refill: Cell[][] = [];
    const next: Grid = [];
    for (let c = 0; c < cols; c++) {
      const survivors = grid[c].filter((_, r) => !removedKey.has(`${c},${r}`));
      const fresh: Cell[] = [];
      for (let i = 0; i < rows - survivors.length; i++) fresh.push(genCell(ctx));
      refill.push(fresh);
      next.push([...fresh, ...survivors]);
    }
    steps.push({
      wins,
      stepWin: wins.reduce((s, w) => s + w.payout, 0),
      removed,
      refill,
      grid: next,
    });
    grid = next;
  }

  let scatterCount = 0;
  const multipliers: { pos: Pos; value: number }[] = [];
  grid.forEach((col, c) =>
    col.forEach((cell, r) => {
      if (cell.id === GAME_CONFIG.scatterId) scatterCount++;
      if (cell.id === GAME_CONFIG.multiplierId) multipliers.push({ pos: [c, r], value: cell.mult ?? 1 });
    }),
  );
  const multiplierTotal = multipliers.reduce((s, m) => s + m.value, 0);
  const tumbleWin = steps.reduce((s, st) => s + st.stepWin, 0);
  const scatterWin = Math.round(ctx.bet * scatterPayX(scatterCount));
  const win = (tumbleWin > 0 && multiplierTotal > 0 ? tumbleWin * multiplierTotal : tumbleWin) + scatterWin;
  const fsCfg = GAME_CONFIG.freeSpins;
  const freeSpinsAwarded =
    ctx.mode === "base"
      ? scatterCount >= fsCfg.triggerCount
        ? fsCfg.awarded
        : 0
      : scatterCount >= fsCfg.retriggerCount
        ? fsCfg.retriggerAwarded
        : 0;

  return {
    grid: initial,
    steps,
    tumbleWin,
    multipliers,
    multiplierTotal,
    scatterCount,
    scatterWin,
    win,
    freeSpinsAwarded,
  };
}

function runFreeSpins(ctx: Ctx, awarded: number): FreeSpinsResult {
  const spins: FreeSpin[] = [];
  let remaining = awarded;
  let total = 0;
  while (remaining > 0 && spins.length < 100) {
    remaining--;
    const o = genOutcome(ctx);
    remaining += o.freeSpinsAwarded;
    total += o.win;
    spins.push({ ...o, index: spins.length + 1, remainingAfter: remaining, totalSoFar: total });
  }
  return { awarded, spins, totalWin: total };
}

interface RoundResult {
  base: SpinOutcome;
  freeSpins: FreeSpinsResult | null;
  totalWin: number;
}

function scatterCountForBuy(rng: Rng): number {
  const r = rng();
  return r < 0.02 ? 6 : r < 0.15 ? 5 : 4;
}

function simulateOnce(
  rng: Rng,
  preset: GridPreset,
  req: SpinRequest,
  tweak: WeightTweak = {},
  forceScatter = false,
): RoundResult {
  const baseCtx = makeCtx(rng, preset, req.bet, "base", req.ante, tweak);
  const base = genOutcome(baseCtx, req.buy || forceScatter ? scatterCountForBuy(rng) : undefined);
  let freeSpins: FreeSpinsResult | null = null;
  if (base.freeSpinsAwarded > 0) {
    const fsCtx = makeCtx(rng, preset, req.bet, "fs", false, tweak);
    freeSpins = runFreeSpins(fsCtx, base.freeSpinsAwarded);
  }
  const cap = req.bet * GAME_CONFIG.maxWinX;
  const totalWin = Math.min(cap, base.win + (freeSpins?.totalWin ?? 0));
  return { base, freeSpins, totalWin };
}

/* ------------------------------------------------------------------ */
/* 演出確認（デバッグ用）のシナリオ                                      */
/* ------------------------------------------------------------------ */

interface ScenarioDef {
  tweak?: WeightTweak;
  forceScatter?: boolean;
  tries: number;
  accept: (r: RoundResult, bet: number) => boolean;
  score: (r: RoundResult, bet: number) => number;
}

const tierX = (id: string) => GAME_CONFIG.winTiers.find((t) => t.id === id)!.minX;
const xOf = (r: RoundResult, bet: number) => r.totalWin / bet;

const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  lose: {
    tries: 400,
    accept: (r) => r.totalWin === 0 && !r.freeSpins,
    score: (r) => -r.totalWin,
  },
  win: {
    tries: 600,
    accept: (r, b) => r.base.steps.length >= 1 && xOf(r, b) < tierX("big") && !r.freeSpins,
    score: (r) => r.base.steps.length,
  },
  chain: {
    tweak: { reg: { L3: 1.3, L4: 1.3 } },
    tries: 4000,
    accept: (r, b) => r.base.steps.length >= 3 && xOf(r, b) < tierX("big") && !r.freeSpins,
    score: (r) => r.base.steps.length,
  },
  multiplier: {
    tweak: { orb: 9 },
    tries: 4000,
    accept: (r, b) =>
      r.base.multipliers.length > 0 && r.base.tumbleWin > 0 && xOf(r, b) < tierX("big") && !r.freeSpins,
    score: (r) => (r.base.tumbleWin > 0 ? r.base.multipliers.length : 0),
  },
  big: {
    tweak: { reg: { H1: 2, H2: 1.8, H3: 1.5 }, orb: 4 },
    tries: 6000,
    accept: (r, b) => xOf(r, b) >= tierX("big") && xOf(r, b) < tierX("mega") && !r.freeSpins,
    score: (r, b) => (xOf(r, b) < tierX("mega") ? xOf(r, b) : 0),
  },
  mega: {
    tweak: { reg: { H1: 2.6, H2: 2, H3: 1.6 }, orb: 6 },
    tries: 8000,
    accept: (r, b) => xOf(r, b) >= tierX("mega") && xOf(r, b) < tierX("super") && !r.freeSpins,
    score: (r, b) => (xOf(r, b) < tierX("super") ? xOf(r, b) : 0),
  },
  super: {
    tweak: { reg: { H1: 3.2, H2: 2.4, H3: 1.8 }, orb: 9 },
    tries: 10000,
    accept: (r, b) => xOf(r, b) >= tierX("super") && !r.freeSpins,
    score: (r, b) => (r.freeSpins ? 0 : xOf(r, b)),
  },
  freespins: {
    forceScatter: true,
    tries: 1,
    accept: () => true,
    score: () => 0,
  },
  retrigger: {
    forceScatter: true,
    tweak: { fsScatter: 4 },
    tries: 300,
    accept: (r) => !!r.freeSpins?.spins.some((s) => s.freeSpinsAwarded > 0),
    score: (r) => r.freeSpins?.spins.length ?? 0,
  },
};


function computeRound(seed: string, req: SpinRequest, preset: GridPreset): { roundId: string; result: RoundResult } {
  const rng = createRng(seed);
  const roundId = `R${Math.floor(rng() * 36 ** 8)
    .toString(36)
    .toUpperCase()
    .padStart(8, "0")}`;
  const scenario = req.debug?.scenario ? SCENARIOS[req.debug.scenario] : undefined;
  if (!scenario || req.buy) {
    return { roundId, result: simulateOnce(rng, preset, req) };
  }
  let best: RoundResult | null = null;
  let bestScore = -Infinity;
  for (let i = 0; i < scenario.tries; i++) {
    const r = simulateOnce(rng, preset, req, scenario.tweak, scenario.forceScatter);
    if (scenario.accept(r, req.bet)) return { roundId, result: r };
    const s = scenario.score(r, req.bet);
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return { roundId, result: best ?? simulateOnce(rng, preset, req) };
}

function fingerprint(req: SpinRequest): string {
  return JSON.stringify([req.bet, req.ante, req.buy, req.gridPreset, req.debug?.scenario ?? null]);
}

function validate(req: SpinRequest): GridPreset {
  if (!req || typeof req.requestId !== "string" || req.requestId.length < 8) {
    throw new MockServerError("BAD_REQUEST", "requestId がありません", 400);
  }
  if (!(GAME_CONFIG.betLevels as readonly number[]).includes(req.bet)) {
    throw new MockServerError("BAD_REQUEST", "ベット額が不正です", 400);
  }
  if (req.ante && req.buy) {
    throw new MockServerError("BAD_REQUEST", "当選確率アップ中はフリースピンを購入できません", 400);
  }
  if (!GAME_CONFIG.gridPresets[req.gridPreset]) {
    throw new MockServerError("BAD_REQUEST", "盤面サイズが不正です", 400);
  }
  if (req.debug?.scenario && !SCENARIOS[req.debug.scenario]) {
    throw new MockServerError("BAD_REQUEST", "シナリオが不正です", 400);
  }
  return getGridPreset(req.gridPreset);
}

export function createSession(): MockState {
  return { sessionId: randomId("S-"), balance: INITIAL_BALANCE };
}

export function sessionInfo(state: MockState): SessionInfo {
  return {
    sessionId: state.sessionId,
    balance: state.balance,
    currency: "COIN",
    betLevels: [...GAME_CONFIG.betLevels],
    defaultBet: GAME_CONFIG.defaultBet,
  };
}

/** スピン要求を処理する。同じ requestId の再送には、残高を動かさず同じ結果を返す。 */
export function handleSpin(state: MockState, req: SpinRequest): { state: MockState; response: SpinResponse } {
  const preset = validate(req);
  const fp = fingerprint(req);
  const seed = `${state.sessionId}:${req.requestId}`;
  const cost = spinCost(req.bet, req.ante, req.buy);

  if (state.last && state.last.requestId === req.requestId) {
    if (state.last.fp !== fp) {
      throw new MockServerError("BAD_REQUEST", "同じ requestId で内容の違う要求が送られました", 409);
    }
    const { roundId, result } = computeRound(seed, req, preset);
    const before = state.last.balanceBefore;
    return {
      state,
      response: buildResponse(req, roundId, result, cost, before, true),
    };
  }

  if (state.balance < cost) {
    throw new MockServerError("INSUFFICIENT_FUNDS", "コインが不足しています", 402);
  }
  const { roundId, result } = computeRound(seed, req, preset);
  const before = state.balance;
  const response = buildResponse(req, roundId, result, cost, before, false);
  return {
    state: {
      ...state,
      balance: response.balanceAfter,
      last: { requestId: req.requestId, balanceBefore: before, fp },
    },
    response,
  };
}

function buildResponse(
  req: SpinRequest,
  roundId: string,
  result: RoundResult,
  cost: number,
  before: number,
  replayed: boolean,
): SpinResponse {
  return {
    roundId,
    requestId: req.requestId,
    bet: req.bet,
    cost,
    balanceBefore: before,
    balanceAfter: before - cost + result.totalWin,
    base: result.base,
    freeSpins: result.freeSpins,
    totalWin: result.totalWin,
    replayed,
    serverTime: new Date().toISOString(),
  };
}

/** シミュレーション用（scripts/simulate.ts） */
export const __sim = { simulateOnce, computeRound };
