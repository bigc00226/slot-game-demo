import type { SessionInfo, SpinRequest, SpinResponse } from "@/slot/core/types";
import { consumeLoss, devNetwork, sleep, SlotApiError, type SlotAdapter } from "./types";

/**
 * REST API で導入先サーバーとやり取りする接続方式。
 * 既定の接続先は同梱の Next.js モックAPI（/api/mock）。
 * 導入先のAPIの形が違う場合は、このクラスで変換して SpinResponse の形にそろえる。
 */
export class HttpAdapter implements SlotAdapter {
  readonly kind = "http";
  readonly label: string;

  constructor(
    private baseUrl: string,
    private timeoutMs = 10000,
  ) {
    this.label = `API通信（${baseUrl}）`;
  }

  private async request<T>(path: string, init: RequestInit & { idempotencyKey?: string } = {}): Promise<T> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const timeout = e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new SlotApiError(
        timeout ? "TIMEOUT" : "NETWORK",
        timeout ? "サーバーの応答がありません" : "通信できませんでした",
        true,
      );
    }
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* not json */
    }
    if (!res.ok) {
      const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
      if (res.status === 402) throw new SlotApiError("INSUFFICIENT_FUNDS", err?.message ?? "コインが不足しています", false);
      if (res.status >= 500) throw new SlotApiError("SERVER", err?.message ?? "サーバーエラーが発生しました", true);
      throw new SlotApiError("BAD_REQUEST", err?.message ?? `要求が受け付けられませんでした（${res.status}）`, false);
    }
    return body as T;
  }

  init(): Promise<SessionInfo> {
    return this.request<SessionInfo>("/session", { method: "GET" });
  }

  reset(): Promise<SessionInfo> {
    return this.request<SessionInfo>("/session", { method: "POST", body: JSON.stringify({ reset: true }) });
  }

  async spin(req: SpinRequest): Promise<SpinResponse> {
    const res = await this.request<SpinResponse>("/spin", {
      method: "POST",
      body: JSON.stringify(req),
      idempotencyKey: req.requestId,
    });
    if (devNetwork.latencyMs) await sleep(devNetwork.latencyMs);
    if (consumeLoss()) {
      // サーバーは処理済み・応答だけが失われた状態を再現する
      throw new SlotApiError("NETWORK", "サーバーからの応答が届きませんでした", true);
    }
    return res;
  }
}
