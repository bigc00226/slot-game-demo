import type { SessionInfo, SpinRequest, SpinResponse } from "@/slot/core/types";
import { cloneJson } from "@/slot/core/util";
import {
  createSession,
  handleSpin,
  MockServerError,
  sessionInfo,
  type MockState,
} from "@/slot/mock-server/engine";
import { consumeLoss, devNetwork, sleep, SlotApiError, type SlotAdapter } from "./types";

const STORAGE_KEY = "slot-game-demo:local-mock:v1";

/** 通信せず、ブラウザの中でモックサーバーを動かす接続方式 */
export class LocalMockAdapter implements SlotAdapter {
  readonly kind = "local";
  readonly label = "ブラウザ内モック（通信なし）";
  private state: MockState | null = null;

  private load(): MockState {
    if (this.state) return this.state;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as MockState;
        if (typeof s.balance === "number" && s.sessionId) return (this.state = s);
      }
    } catch {
      /* ignore */
    }
    return (this.state = createSession());
  }

  private save(s: MockState) {
    this.state = s;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
  }

  async init(): Promise<SessionInfo> {
    await sleep(120);
    const s = this.load();
    this.save(s);
    return sessionInfo(s);
  }

  async reset(): Promise<SessionInfo> {
    const s = createSession();
    this.save(s);
    return sessionInfo(s);
  }

  async spin(req: SpinRequest): Promise<SpinResponse> {
    await sleep(80 + devNetwork.latencyMs);
    try {
      const { state, response } = handleSpin(this.load(), cloneJson(req));
      this.save(state);
      if (consumeLoss()) {
        throw new SlotApiError("NETWORK", "サーバーからの応答が届きませんでした", true);
      }
      // 実際の通信と同じく、JSON に変換できるデータだけを渡す
      return cloneJson(response);
    } catch (e) {
      if (e instanceof MockServerError) {
        throw new SlotApiError(e.code === "INSUFFICIENT_FUNDS" ? "INSUFFICIENT_FUNDS" : "BAD_REQUEST", e.message, false);
      }
      throw e;
    }
  }
}
