import { NextResponse, type NextRequest } from "next/server";
import { createSession, sessionInfo } from "@/slot/mock-server/engine";
import { readState, writeState } from "../_state";

/** GET /api/mock/session — セッション開始（残高・ベット額の一覧） */
export async function GET(req: NextRequest) {
  const state = readState(req);
  const res = NextResponse.json(sessionInfo(state), { headers: { "Cache-Control": "no-store" } });
  writeState(res, state);
  return res;
}

/** POST /api/mock/session {"reset":true} — デモ用：残高を初期状態に戻す */
export async function POST(req: NextRequest) {
  let body: { reset?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body */
  }
  const state = body.reset ? createSession() : readState(req);
  const res = NextResponse.json(sessionInfo(state), { headers: { "Cache-Control": "no-store" } });
  writeState(res, state);
  return res;
}
