import { NextResponse, type NextRequest } from "next/server";
import type { SpinRequest } from "@/slot/core/types";
import { handleSpin, MockServerError } from "@/slot/mock-server/engine";
import { readState, writeState } from "../_state";

/**
 * POST /api/mock/spin — 1スピン分の抽選結果（連鎖・倍率・フリースピンを含む全工程）を返す。
 * Idempotency-Key（= requestId）が直前と同じなら、残高を動かさずに同じ結果を返す。
 */
export async function POST(req: NextRequest) {
  let body: SpinRequest;
  try {
    body = (await req.json()) as SpinRequest;
  } catch {
    return NextResponse.json({ error: { code: "BAD_REQUEST", message: "JSON を読み取れません" } }, { status: 400 });
  }
  const key = req.headers.get("idempotency-key");
  if (key && key !== body.requestId) {
    return NextResponse.json(
      { error: { code: "BAD_REQUEST", message: "Idempotency-Key と requestId が一致しません" } },
      { status: 400 },
    );
  }
  try {
    const { state, response } = handleSpin(readState(req), body);
    const res = NextResponse.json(response, { headers: { "Cache-Control": "no-store" } });
    writeState(res, state);
    return res;
  } catch (e) {
    if (e instanceof MockServerError) {
      return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: e.status });
    }
    console.error(e);
    return NextResponse.json({ error: { code: "SERVER", message: "サーバーエラー" } }, { status: 500 });
  }
}
