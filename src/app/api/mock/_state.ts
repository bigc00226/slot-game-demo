import type { NextRequest, NextResponse } from "next/server";
import { createSession, type MockState } from "@/slot/mock-server/engine";

/**
 * モックAPIのセッション状態（残高と直前の requestId）を Cookie に持つ。
 * サーバーレス環境でもDBなしで動かすためのデモ用の仕組みで、
 * 本番では導入先サーバーが残高を管理する。
 */
const COOKIE = "sgd_mock";

export function readState(req: NextRequest): MockState {
  const raw = req.cookies.get(COOKIE)?.value;
  if (raw) {
    try {
      const s = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as MockState;
      if (typeof s.balance === "number" && typeof s.sessionId === "string") return s;
    } catch {
      /* fall through */
    }
  }
  return createSession();
}

export function writeState(res: NextResponse, state: MockState) {
  res.cookies.set(COOKIE, Buffer.from(JSON.stringify(state), "utf8").toString("base64url"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/mock",
    maxAge: 60 * 60 * 24 * 30,
  });
}
