import manifest from "@/config/asset-manifest.json";
import { GAME_CONFIG, type VideoKey } from "@/config/game.config";

type Item = { file: string; w: number; h: number; group: "symbol" | "dom" };
const items = manifest.items as Record<string, Item>;

export function assetUrl(key: string): string {
  const it = items[key];
  if (!it) throw new Error(`asset not found: ${key}`);
  return manifest.base + it.file;
}

/** 先読みした映像（Blob URL）。読み込めなかった映像は入らない */
const videoUrls = new Map<VideoKey, string>();

export function videoUrl(key: VideoKey): string | null {
  return videoUrls.get(key) ?? null;
}

/** 映像キーから、実際に再生する映像（fallback を含む）を決める */
export function resolveVideo(key: VideoKey): string | null {
  const own = videoUrl(key);
  if (own) return own;
  const fb = GAME_CONFIG.videos[key].fallback;
  return fb ? videoUrl(fb) : null;
}

function loadImage(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      img
        .decode?.()
        .catch(() => undefined)
        .finally(() => resolve());
    };
    img.onerror = () => resolve();
    img.src = url;
  });
}

async function loadVideo(key: VideoKey, src: string) {
  try {
    const res = await fetch(src);
    if (!res.ok) return;
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("video/") && !type.includes("octet-stream")) return;
    const blob = await res.blob();
    videoUrls.set(key, URL.createObjectURL(blob));
  } catch {
    /* 映像がなくてもゲームは動かす */
  }
}

/** 図柄（PixiJS のテクスチャ）・画面用の画像・映像をまとめて先読みする */
export async function loadAllAssets(onProgress: (p: number) => void): Promise<void> {
  const { Assets } = await import("pixi.js");
  const entries = Object.entries(items);
  const pixi = entries.filter(([, v]) => v.group === "symbol");
  const dom = entries.filter(([, v]) => v.group === "dom");
  const videos = (Object.entries(GAME_CONFIG.videos) as [VideoKey, { src: string | null }][]).filter(([, v]) => v.src);

  const total = pixi.length + dom.length + videos.length * 3;
  let done = 0;
  let pixiProgress = 0;
  const report = () => onProgress(Math.min(1, (done + pixiProgress * pixi.length) / total));

  const pPixi = Assets.load(
    pixi.map(([alias]) => ({ alias, src: assetUrl(alias) })),
    (p: number) => {
      pixiProgress = p;
      report();
    },
  );
  const pDom = dom.map(([key]) =>
    loadImage(assetUrl(key)).then(() => {
      done++;
      report();
    }),
  );
  const pVid = videos.map(([key, v]) =>
    loadVideo(key, v.src!).then(() => {
      done += 3;
      report();
    }),
  );
  await Promise.all([pPixi, ...pDom, ...pVid]);
  onProgress(1);
}
