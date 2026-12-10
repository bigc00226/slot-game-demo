import { SITE_CONFIG, type AdapterKind } from "@/config/site.config";
import { HttpAdapter } from "./http";
import { LocalMockAdapter } from "./local-mock";
import type { SlotAdapter } from "./types";

export function createAdapter(kind: AdapterKind = SITE_CONFIG.adapter): SlotAdapter {
  if (kind === "local") return new LocalMockAdapter();
  return new HttpAdapter(SITE_CONFIG.apiBaseUrl, SITE_CONFIG.requestTimeoutMs);
}

export * from "./types";
