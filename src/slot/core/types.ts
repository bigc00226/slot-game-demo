/**
 * ゲーム本体 ⇔ 導入先サーバー の通信で使うデータ型（API 契約）。
 *
 * 抽選・残高管理はサーバー側の責任。フロントは SpinResponse に入っている
 * 「1スピン分の全工程（初期盤面・連鎖の各段・倍率・フリースピン）」を
 * そのまま順番に再生するだけで、結果を自分で計算し直すことはしない。
 */

export type SymbolId = string;

/** 盤面の1マス。倍率オーブ（MX）のときだけ mult が入る。 */
export interface Cell {
  id: SymbolId;
  mult?: number;
}

/** grid[col][row]。row 0 が一番上。 */
export type Grid = Cell[][];

/** [col, row] */
export type Pos = [number, number];

export interface WinGroup {
  symbol: SymbolId;
  count: number;
  positions: Pos[];
  /** この組み合わせの配当（コイン） */
  payout: number;
}

/** 連鎖（タンブル）1段分 */
export interface TumbleStep {
  wins: WinGroup[];
  /** この段の配当合計（倍率適用前） */
  stepWin: number;
  /** 消えたマス（wins の positions の和集合） */
  removed: Pos[];
  /** 列ごとに上から補充される図柄（上 → 下の順） */
  refill: Cell[][];
  /** 補充後の盤面（検証用） */
  grid: Grid;
}

/** 1回の落下と、それに続く連鎖の全工程 */
export interface SpinOutcome {
  grid: Grid;
  steps: TumbleStep[];
  /** 連鎖で得た配当の合計（倍率適用前） */
  tumbleWin: number;
  /** 連鎖が止まった時点の盤面にある倍率オーブ */
  multipliers: { pos: Pos; value: number }[];
  /** オーブの合計倍率。tumbleWin が 0 のときは適用されない */
  multiplierTotal: number;
  scatterCount: number;
  scatterWin: number;
  /** この落下の獲得合計 = tumbleWin × (multiplierTotal || 1) + scatterWin */
  win: number;
  /** フリースピンの付与回数（突入・再突入。なければ 0） */
  freeSpinsAwarded: number;
}

export interface FreeSpin extends SpinOutcome {
  /** 1 始まり */
  index: number;
  /** このスピンを終えた時点の残り回数 */
  remainingAfter: number;
  /** このスピンまでのフリースピン獲得合計 */
  totalSoFar: number;
}

export interface FreeSpinsResult {
  awarded: number;
  spins: FreeSpin[];
  totalWin: number;
}

/** 演出確認用（モックサーバーのみが解釈する） */
export type ScenarioId =
  | "lose"
  | "win"
  | "chain"
  | "multiplier"
  | "big"
  | "mega"
  | "super"
  | "freespins"
  | "retrigger";

export interface SpinRequest {
  /** 冪等キー。再送時は同じ値を送るので二重に引き落とされない */
  requestId: string;
  bet: number;
  /** 当選確率アップ（アンティ） */
  ante: boolean;
  /** フリースピン購入 */
  buy: boolean;
  /** 盤面サイズ（デモ用の切り替え） */
  gridPreset: string;
  debug?: { scenario?: ScenarioId };
}

export interface SpinResponse {
  roundId: string;
  requestId: string;
  bet: number;
  /** 実際に引き落とされた額（アンティ・購入を含む） */
  cost: number;
  balanceBefore: number;
  balanceAfter: number;
  base: SpinOutcome;
  freeSpins: FreeSpinsResult | null;
  totalWin: number;
  /** 同じ requestId の再送に対する応答なら true */
  replayed: boolean;
  serverTime: string;
}

export interface SessionInfo {
  sessionId: string;
  balance: number;
  currency: string;
  betLevels: number[];
  defaultBet: number;
}

export interface GridPreset {
  id: string;
  label: string;
  cols: number;
  rows: number;
  /** 何個以上そろえば当たりか */
  minCount: number;
}
