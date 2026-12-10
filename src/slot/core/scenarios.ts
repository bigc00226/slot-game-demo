import type { ScenarioId } from "./types";

/** 演出確認ボタンの並びと表示名 */
export const SCENARIOS: { id: ScenarioId; label: string; note: string }[] = [
  { id: "lose", label: "ハズレ", note: "図柄が落ちて止まるだけ" },
  { id: "win", label: "小当たり", note: "1〜2段の連鎖" },
  { id: "chain", label: "連鎖（3段以上）", note: "消える→補充をくり返す" },
  { id: "multiplier", label: "倍率オーブ", note: "連鎖後に倍率を掛け算" },
  { id: "big", label: "BIG WIN", note: "ベットの15倍以上" },
  { id: "mega", label: "MEGA WIN", note: "ベットの40倍以上" },
  { id: "super", label: "SUPER WIN", note: "ベットの100倍以上" },
  { id: "freespins", label: "フリースピン突入", note: "スキャッター4個以上" },
  { id: "retrigger", label: "フリースピン再突入", note: "フリースピン中に+5回" },
];

export const SCENARIO_LABELS = Object.fromEntries(SCENARIOS.map((s) => [s.id, s.label])) as Record<ScenarioId, string>;
