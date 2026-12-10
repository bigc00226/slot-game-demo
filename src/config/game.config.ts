import type { GridPreset } from "@/slot/core/types";

/**
 * ゲーム1本分の定義（図柄・配当表・盤面・演出・素材の対応）。
 * 別のゲームを作るときは、このファイルと public/assets の素材を差し替える。
 * サイト固有の設定（API の接続先・通貨名など）は site.config.ts に分けている。
 */

export type SymbolKind = "high" | "low" | "scatter" | "multiplier";

export interface SymbolDef {
  /** サーバーとやり取りする図柄ID */
  id: string;
  /** asset-manifest.json のキー */
  asset: string;
  name: string;
  kind: SymbolKind;
  /** ベットに対する倍率 [最小数〜+1, +2〜+3, +4以上] */
  pays?: [number, number, number];
  /** 当たり時のパーティクルなどに使う色 */
  color: string;
}

export type WinTierId = "big" | "mega" | "super";

export type VideoKey = "fs_intro" | "big_win" | "mega_win" | "super_win" | "fs_total";

const gridPresets: Record<string, GridPreset> = {
  "6x5": { id: "6x5", label: "6×5（標準）", cols: 6, rows: 5, minCount: 8 },
  "5x5": { id: "5x5", label: "5×5", cols: 5, rows: 5, minCount: 7 },
  "7x6": { id: "7x6", label: "7×6", cols: 7, rows: 6, minCount: 11 },
};

export const GAME_CONFIG = {
  id: "jewel-nebula",
  title: "JEWEL NEBULA",
  subtitle: "ジュエル・ネビュラ（仮タイトル）",
  version: "0.1.0-prototype",

  gridPresets,
  defaultGridPreset: "6x5",

  symbols: [
    { id: "H1", asset: "sym_crown", name: "王冠", kind: "high", pays: [5, 12, 40], color: "#ffd34d" },
    { id: "H2", asset: "sym_diamond", name: "ダイヤモンド", kind: "high", pays: [2, 5, 20], color: "#dff6ff" },
    { id: "H3", asset: "sym_ruby", name: "ルビー", kind: "high", pays: [1.25, 3, 12], color: "#ff4d6d" },
    { id: "H4", asset: "sym_sapphire", name: "サファイア", kind: "high", pays: [1, 2, 8], color: "#4d8dff" },
    { id: "L1", asset: "sym_emerald", name: "エメラルド", kind: "low", pays: [0.6, 1.2, 5], color: "#3ee08f" },
    { id: "L2", asset: "sym_amethyst", name: "アメジスト", kind: "low", pays: [0.45, 0.9, 4], color: "#c06bff" },
    { id: "L3", asset: "sym_topaz", name: "トパーズ", kind: "low", pays: [0.3, 0.6, 2.5], color: "#ffa53d" },
    { id: "L4", asset: "sym_aquamarine", name: "アクアマリン", kind: "low", pays: [0.2, 0.5, 2], color: "#45e3ff" },
    { id: "SC", asset: "sym_scatter", name: "スタークリスタル", kind: "scatter", color: "#ffffff" },
    { id: "MX", asset: "sym_orb_blue", name: "倍率オーブ", kind: "multiplier", color: "#9fd0ff" },
  ] satisfies SymbolDef[],

  scatterId: "SC",
  multiplierId: "MX",
  /** スキャッターの配当（個数 → ベット倍率）。6 は 6個以上 */
  scatterPays: { 4: 3, 5: 5, 6: 100 } as Record<number, number>,
  multiplierValues: [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, 100],

  freeSpins: { triggerCount: 4, awarded: 10, retriggerCount: 3, retriggerAwarded: 5 },
  anteCostX: 1.25,
  buyCostX: 100,
  maxWinX: 5000,

  betLevels: [20, 40, 60, 100, 200, 400, 600, 1000, 2000],
  defaultBet: 100,

  winTiers: [
    { id: "big", label: "BIG WIN", minX: 15, asset: "fx_banner_bigwin", seconds: 3.2 },
    { id: "mega", label: "MEGA WIN", minX: 40, asset: "fx_banner_megawin", seconds: 4.2 },
    { id: "super", label: "SUPER WIN", minX: 100, asset: "fx_banner_superwin", seconds: 5.2 },
  ] as { id: WinTierId; label: string; minX: number; asset: string; seconds: number }[],

  /**
   * 支給映像の差し込み位置。src が null のときは再生しない
   * （開発ツールで「未設定の映像の位置を表示」を ON にすると仮の表示が出る）。
   * fallback を指定すると、src がない場合にその映像を使う。
   */
  videos: {
    fs_intro: { label: "フリースピン突入", src: "/videos/fs_intro.mp4" },
    big_win: { label: "BIG WIN", src: "/videos/big_win.mp4" },
    mega_win: { label: "MEGA WIN", src: null, fallback: "big_win" },
    super_win: { label: "SUPER WIN", src: null, fallback: "big_win" },
    fs_total: { label: "フリースピン終了", src: null },
  } as Record<VideoKey, { label: string; src: string | null; fallback?: VideoKey }>,

  /**
   * 効果音。src を指定するとその音声ファイルを使い、null のときは
   * Web Audio で合成した仮の効果音を鳴らす。
   */
  sounds: {
    bgm: null as string | null,
    bgmFreeSpins: null as string | null,
  },
} as const;

export type GameConfig = typeof GAME_CONFIG;

export function getSymbol(id: string): SymbolDef | undefined {
  return GAME_CONFIG.symbols.find((s) => s.id === id);
}

export function getGridPreset(id: string): GridPreset {
  return GAME_CONFIG.gridPresets[id] ?? GAME_CONFIG.gridPresets[GAME_CONFIG.defaultGridPreset];
}

/** 倍率の値に応じたオーブ画像のキー */
export function orbAsset(value: number): string {
  if (value >= 25) return "sym_orb_gold";
  if (value >= 8) return "sym_orb_purple";
  return "sym_orb_blue";
}

export function tierIndex(count: number, minCount: number): 0 | 1 | 2 {
  if (count >= minCount + 4) return 2;
  if (count >= minCount + 2) return 1;
  return 0;
}

export function tierLabels(minCount: number): [string, string, string] {
  return [`${minCount}〜${minCount + 1}個`, `${minCount + 2}〜${minCount + 3}個`, `${minCount + 4}個以上`];
}

export function scatterPayX(count: number): number {
  if (count >= 6) return GAME_CONFIG.scatterPays[6];
  return GAME_CONFIG.scatterPays[count] ?? 0;
}

export function spinCost(bet: number, ante: boolean, buy: boolean): number {
  if (buy) return Math.round(bet * GAME_CONFIG.buyCostX);
  if (ante) return Math.round(bet * GAME_CONFIG.anteCostX);
  return bet;
}

export function winTierFor(win: number, bet: number) {
  const x = win / bet;
  let tier: (typeof GAME_CONFIG.winTiers)[number] | null = null;
  for (const t of GAME_CONFIG.winTiers) if (x >= t.minX) tier = t;
  return tier;
}
