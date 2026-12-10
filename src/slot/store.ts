import { create } from "zustand";
import { GAME_CONFIG, type VideoKey } from "@/config/game.config";
import { SITE_CONFIG, type AdapterKind } from "@/config/site.config";
import type { ScenarioId, SpinRequest, SpinResponse } from "@/slot/core/types";

export type Phase = "loading" | "start" | "idle" | "busy";

export type OverlayState =
  | { kind: "bigwin"; id: number; amount: number; bet: number }
  | { kind: "fsIntro"; id: number; count: number }
  | { kind: "fsRetrigger"; id: number; count: number }
  | { kind: "fsSummary"; id: number; amount: number; spins: number };

export interface VideoState {
  id: number;
  key: VideoKey;
  label: string;
  /** null のときは「支給映像の差し込み位置」の仮表示 */
  src: string | null;
}

export interface WinDisplay {
  amount: number;
  /** 倍率表示中: base × mult */
  base?: number;
  mult?: number;
  label?: string;
}

export interface LogEntry {
  t: string;
  kind: "info" | "net" | "warn" | "ok";
  msg: string;
}

export interface GameState {
  phase: Phase;
  loadProgress: number;
  loadError: string | null;

  balance: number;
  betLevels: number[];
  bet: number;
  ante: boolean;
  turbo: boolean;
  sound: boolean;
  gridPreset: string;

  spinning: boolean;
  waiting: boolean;
  win: WinDisplay | null;
  lastWin: number;
  fs: { awarded: number; remaining: number; played: number; total: number } | null;
  autoplay: { remaining: number; stopOnFeature: boolean } | null;

  overlay: OverlayState | null;
  video: VideoState | null;
  modal: "info" | "buy" | "autoplay" | "menu" | null;
  devOpen: boolean;
  error: { id: number; title: string; message: string; retryable: boolean; note?: string } | null;
  toast: { id: number; text: string } | null;

  dev: {
    adapter: AdapterKind;
    latencyMs: number;
    showVideoSlots: boolean;
    lastRequest: SpinRequest | null;
    lastResponse: SpinResponse | null;
    lastCheck: { ok: boolean; text: string } | null;
    log: LogEntry[];
    pendingScenario: ScenarioId | null;
  };
}

export const useGame = create<GameState>(() => ({
  phase: "loading",
  loadProgress: 0,
  loadError: null,

  balance: 0,
  betLevels: [...GAME_CONFIG.betLevels],
  bet: GAME_CONFIG.defaultBet,
  ante: false,
  turbo: false,
  sound: true,
  gridPreset: GAME_CONFIG.defaultGridPreset,

  spinning: false,
  waiting: false,
  win: null,
  lastWin: 0,
  fs: null,
  autoplay: null,

  overlay: null,
  video: null,
  modal: null,
  devOpen: false,
  error: null,
  toast: null,

  dev: {
    adapter: SITE_CONFIG.adapter,
    latencyMs: 0,
    showVideoSlots: false,
    lastRequest: null,
    lastResponse: null,
    lastCheck: null,
    log: [],
    pendingScenario: null,
  },
}));

export function setDev(p: Partial<GameState["dev"]>) {
  useGame.setState((s) => ({ dev: { ...s.dev, ...p } }));
}

export function pushLog(kind: LogEntry["kind"], msg: string) {
  const d = new Date();
  const t = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  useGame.setState((s) => ({ dev: { ...s.dev, log: [{ t, kind, msg }, ...s.dev.log].slice(0, 80) } }));
}

let toastSeq = 0;
export function showToast(text: string) {
  const id = ++toastSeq;
  useGame.setState({ toast: { id, text } });
  setTimeout(() => {
    if (useGame.getState().toast?.id === id) useGame.setState({ toast: null });
  }, 2600);
}
