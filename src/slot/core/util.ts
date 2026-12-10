/** 安全でない接続（LAN の http など）でも動くID生成 */
export function randomId(prefix = ""): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") {
    try {
      return prefix + c.randomUUID();
    } catch {
      /* insecure context */
    }
  }
  let s = "";
  for (let i = 0; i < 4; i++) s += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
  return `${prefix}${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

const nf = new Intl.NumberFormat("ja-JP");

export function formatCoins(n: number): string {
  return nf.format(Math.round(n));
}

export function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
