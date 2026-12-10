/**
 * ChatGPT などで作った画像を public/assets に置いたあとに実行する。
 *   npm run assets:optimize
 *
 * - asset-manifest.json のサイズより大きい画像を縮小する（縦横比は保つ）
 * - 拡張子に合わせて形式を変換する（.jpg なのに中身が PNG、などを直す）
 * - 透過画像の周りの余白を切り落とす（trim: true の画像。ChatGPT の出力ごとの余白の差をそろえる）
 * - PNG は透過を保ったまま、256色に減色して圧縮する（ディザあり。見た目はほぼ変わらず、容量は 1/5 程度になる）
 * 元の画像は scripts/.originals/ に退避する（初回のみ）。
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "src/config/asset-manifest.json"), "utf8"));
const OUT = path.join(ROOT, "public", manifest.base);
const BACKUP = path.join(ROOT, "scripts", ".originals");

const kb = (n) => `${Math.round(n / 1024)}KB`;
let changed = 0;

for (const [key, item] of Object.entries(manifest.items)) {
  const file = path.join(OUT, item.file);
  if (!fs.existsSync(file)) {
    console.warn(`見つかりません: ${item.file}（${key}）`);
    continue;
  }
  const input = fs.readFileSync(file);
  const meta = await sharp(input).metadata();
  const wantJpg = file.endsWith(".jpg");
  const formatOk = wantJpg ? meta.format === "jpeg" : meta.format === "png";
  const tooBig = (meta.width ?? 0) > item.w || (meta.height ?? 0) > item.h;
  if (formatOk && !tooBig && input.length < (wantJpg ? 450 : 300) * 1024) continue;

  const backup = path.join(BACKUP, item.file);
  if (!fs.existsSync(backup)) {
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.writeFileSync(backup, input);
  }

  let img = sharp(input);
  if (item.trim && !wantJpg && meta.hasAlpha) {
    img = sharp(await img.trim({ threshold: 8 }).toBuffer());
  }
  img = img.resize(item.w, item.h, { fit: "inside", withoutEnlargement: true });
  img = wantJpg
    ? img.flatten({ background: "#000" }).jpeg({ quality: 84, mozjpeg: true })
    : img.png({ compressionLevel: 9, palette: true, quality: 90, effort: 10, dither: 1 });
  const out = await img.toBuffer();
  fs.writeFileSync(file, out);
  const m2 = await sharp(out).metadata();
  changed++;
  console.log(`${item.file}: ${meta.width}x${meta.height} ${meta.format} ${kb(input.length)} → ${m2.width}x${m2.height} ${m2.format} ${kb(out.length)}`);
}
console.log(changed ? `${changed} 件を最適化しました（元の画像は scripts/.originals/ に保存）` : "最適化が必要な画像はありませんでした");
