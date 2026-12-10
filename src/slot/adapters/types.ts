import type { SessionInfo, SpinRequest, SpinResponse } from "@/slot/core/types";

/**
 * ゲーム本体が導入先サーバーとやり取りする窓口。
 * ゲーム本体はこのインターフェースだけを使い、通信方式やAPIの形の違いは
 * 実装クラス（HttpAdapter など）の中で吸収する。別サイトへ展開するときは
 * ここに新しい実装を足して、site.config.ts で切り替える。
 */
export interface SlotAdapter {
  readonly kind: string;
  readonly label: string;
  /** セッション開始（残高・ベット額の一覧を受け取る） */
  init(): Promise<SessionInfo>;
  /** 1スピン分の全工程をまとめて受け取る */
  spin(req: SpinRequest): Promise<SpinResponse>;
  /** デモ用：残高を初期状態に戻す */
  reset(): Promise<SessionInfo>;
}

export type SlotErrorCode = "NETWORK" | "TIMEOUT" | "INSUFFICIENT_FUNDS" | "BAD_REQUEST" | "SERVER";

export class SlotApiError extends Error {
  constructor(
    public code: SlotErrorCode,
    message: string,
    /** 同じ requestId で再送してよいか */
    public retryable: boolean,
  ) {
    super(message);
    this.name = "SlotApiError";
  }
}

/** 開発ツールから操作する通信のシミュレーション設定 */
export const devNetwork = {
  /** 応答を返すまでに足す待ち時間（ミリ秒） */
  latencyMs: 0,
  /** 次の1回だけ「サーバーは処理したが応答が届かない」状態にする */
  loseNextResponse: false,
};

export function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/** loseNextResponse が立っていれば消費して true を返す */
export function consumeLoss(): boolean {
  if (!devNetwork.loseNextResponse) return false;
  devNetwork.loseNextResponse = false;
  return true;
}
