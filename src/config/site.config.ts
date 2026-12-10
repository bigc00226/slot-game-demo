/**
 * 導入先サイトごとの設定。ゲーム本体（game.config.ts）とは分けて持つ。
 * 別サイトへ展開するときは、このファイルと src/slot/adapters の接続処理を差し替える。
 */

export type AdapterKind = "http" | "local";

export const SITE_CONFIG = {
  siteId: "demo-site",
  /** 通貨の表示名（導入先の M's Club に合わせて架空コイン表記） */
  currency: { code: "COIN", label: "コイン" },
  /**
   * 接続方式
   * - http  : API を呼ぶ（既定は同梱の Next.js モックAPI /api/mock）
   * - local : 通信せず、ブラウザ内のモックサーバーで結果を作る
   */
  adapter: (process.env.NEXT_PUBLIC_SLOT_ADAPTER as AdapterKind | undefined) ?? "http",
  apiBaseUrl: process.env.NEXT_PUBLIC_SLOT_API_BASE ?? "/api/mock",
  requestTimeoutMs: 10000,
  /** 演出確認・開発ツールのボタンを出すか（本番では false にする） */
  showDevTools: process.env.NEXT_PUBLIC_SHOW_DEVTOOLS !== "false",
  notice:
    "このプロトタイプは架空のコインで動作します。実際のお金を賭けることはできず、換金・景品交換もできません。",
} as const;
