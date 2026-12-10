/**
 * 仮素材（プレースホルダー）を SVG で描いて PNG / JPG に書き出す。
 *   node scripts/generate-placeholders.mjs          … まだ無いファイルだけ作る
 *   node scripts/generate-placeholders.mjs --force  … すべて作り直す（差し替え済みの画像も上書きするので注意）
 *
 * ChatGPT で作った本番用の画像に差し替えたあとは --force を付けずに実行すること。
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "src/config/asset-manifest.json"), "utf8"));
const OUT = path.join(ROOT, "public", manifest.base);
const FORCE = process.argv.includes("--force");

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(c) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hex(a),
    B = hex(b);
  const r = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `#${r.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
const pts = (arr) => arr.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
const svg = (w, h, body, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;

function regular(n, r, cx, cy, rot = -90, sx = 1, sy = 1) {
  const a = [];
  for (let i = 0; i < n; i++) {
    const t = ((rot + (360 / n) * i) * Math.PI) / 180;
    a.push([cx + Math.cos(t) * r * sx, cy + Math.sin(t) * r * sy]);
  }
  return a;
}
function star(n, R, r, cx, cy, rot = -90) {
  const a = [];
  for (let i = 0; i < n * 2; i++) {
    const t = ((rot + (180 / n) * i) * Math.PI) / 180;
    const rr = i % 2 === 0 ? R : r;
    a.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]);
  }
  return a;
}
function centroid(p) {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}
function scaleAbout(p, c, k, off = [0, 0]) {
  return p.map((q) => [c[0] + (q[0] - c[0]) * k + off[0], c[1] + (q[1] - c[1]) * k + off[1]]);
}

const SHADOW = `<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="7"/><feOffset dy="8" result="b"/><feComponentTransfer><feFuncA type="linear" slope="0.45"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="blur6"><feGaussianBlur stdDeviation="6"/></filter><filter id="blur3"><feGaussianBlur stdDeviation="3"/></filter>`;

function sparkleShape(cx, cy, r, op = 1) {
  const p = star(4, r, r * 0.22, cx, cy, -90);
  return `<polygon points="${pts(p)}" fill="#fff" opacity="${op}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.28}" fill="#fff" opacity="${op}" filter="url(#blur3)"/>`;
}

/* ------------------------------------------------------------------ */
/* 図柄：宝石                                                           */
/* ------------------------------------------------------------------ */

function gem(outer, pal, opt = {}) {
  const S = 256;
  const c = centroid(outer);
  const rings = opt.step ? [0.78, 0.56] : [opt.inner ?? 0.52];
  const off = opt.offset ?? [0, -6];
  const L = [-0.55, -0.83];
  let facets = "";
  let prev = outer;
  rings.forEach((k, ri) => {
    const inner = scaleAbout(outer, c, k, [off[0] * (ri + 1) * 0.6, off[1] * (ri + 1) * 0.6]);
    for (let i = 0; i < prev.length; i++) {
      const j = (i + 1) % prev.length;
      const mx = (prev[i][0] + prev[j][0]) / 2 - c[0];
      const my = (prev[i][1] + prev[j][1]) / 2 - c[1];
      const len = Math.hypot(mx, my) || 1;
      const d = (mx / len) * L[0] + (my / len) * L[1]; // -1..1
      const t = (d + 1) / 2;
      const base = t > 0.5 ? mix(pal.mid, pal.light, (t - 0.5) * 2) : mix(pal.dark, pal.mid, t * 2);
      const alt = mix(base, ri === 0 ? pal.dark : pal.light, 0.22);
      facets += `<polygon points="${pts([prev[i], prev[j], inner[j]])}" fill="${base}"/>`;
      facets += `<polygon points="${pts([prev[i], inner[j], inner[i]])}" fill="${alt}"/>`;
      facets += `<line x1="${prev[i][0]}" y1="${prev[i][1]}" x2="${inner[i][0]}" y2="${inner[i][1]}" stroke="${pal.hi}" stroke-opacity="0.35" stroke-width="1.5"/>`;
    }
    prev = inner;
  });
  const table = prev;
  const tc = centroid(table);
  let tableStar = "";
  for (let i = 0; i < table.length; i++) {
    const j = (i + 1) % table.length;
    tableStar += `<polygon points="${pts([table[i], table[j], tc])}" fill="#fff" opacity="${i % 2 ? 0.06 : 0.16}"/>`;
  }
  const minY = Math.min(...outer.map((p) => p[1]));
  const minX = Math.min(...outer.map((p) => p[0]));
  const maxX = Math.max(...outer.map((p) => p[0]));
  const defs = `${SHADOW}
  <linearGradient id="tb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.hi}"/><stop offset="0.45" stop-color="${pal.light}"/><stop offset="1" stop-color="${pal.mid}"/></linearGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${pal.mid}" stop-opacity="0.55"/><stop offset="1" stop-color="${pal.mid}" stop-opacity="0"/></radialGradient>`;
  const body = `
  <circle cx="${c[0]}" cy="${c[1]}" r="124" fill="url(#glow)"/>
  <g filter="url(#sh)">
    <polygon points="${pts(outer)}" fill="${pal.deep}" stroke="${pal.deep}" stroke-width="10" stroke-linejoin="round"/>
    ${facets}
    <polygon points="${pts(table)}" fill="url(#tb)"/>
    ${tableStar}
    <polygon points="${pts(table)}" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="2"/>
    <polygon points="${pts(outer)}" fill="none" stroke="${pal.hi}" stroke-opacity="0.5" stroke-width="2.5" stroke-linejoin="round"/>
  </g>
  <ellipse cx="${minX + (tc[0] - minX) * 0.7}" cy="${minY + (tc[1] - minY) * 0.55}" rx="26" ry="12" transform="rotate(-30 ${minX + (tc[0] - minX) * 0.7} ${minY + (tc[1] - minY) * 0.55})" fill="#fff" opacity="0.55" filter="url(#blur3)"/>
  ${sparkleShape(maxX - 24, minY + 26, 22, 0.95)}`;
  return svg(S, S, body, defs);
}

const PAL = {
  diamond: { hi: "#ffffff", light: "#e8fbff", mid: "#9fdcff", dark: "#4a93c8", deep: "#173e66" },
  ruby: { hi: "#fff0f3", light: "#ff8fa6", mid: "#ff2d55", dark: "#a8002a", deep: "#45000f" },
  sapphire: { hi: "#eef4ff", light: "#9cc2ff", mid: "#2f6bff", dark: "#1734a6", deep: "#08154d" },
  emerald: { hi: "#efffef", light: "#8dffc4", mid: "#19c46f", dark: "#0a7a45", deep: "#033520" },
  amethyst: { hi: "#fbf0ff", light: "#e3b0ff", mid: "#a53cf0", dark: "#6418a3", deep: "#28064a" },
  topaz: { hi: "#fffbe8", light: "#ffe08a", mid: "#ff9d1c", dark: "#c25e00", deep: "#4f2100" },
  aquamarine: { hi: "#f0ffff", light: "#b3faff", mid: "#22d3ee", dark: "#0b8aa6", deep: "#033d4a" },
};

function trillion() {
  const tri = [
    [128, 30],
    [228, 204],
    [28, 204],
  ];
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = tri[i],
      b = tri[(i + 1) % 3],
      p = tri[(i + 2) % 3];
    const k = 0.17;
    out.push([a[0] + (p[0] - a[0]) * k, a[1] + (p[1] - a[1]) * k]);
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
  }
  return out;
}

const GEMS = {
  sym_diamond: () =>
    gem(
      [
        [50, 98],
        [86, 56],
        [170, 56],
        [206, 98],
        [128, 222],
      ],
      PAL.diamond,
      { inner: 0.5, offset: [0, -22] },
    ),
  sym_ruby: () => gem(regular(8, 102, 128, 128, -112.5), PAL.ruby),
  sym_sapphire: () => gem(regular(16, 100, 128, 128, -90, 0.78, 1), PAL.sapphire, { inner: 0.55 }),
  sym_emerald: () =>
    gem(
      [
        [82, 30],
        [174, 30],
        [204, 60],
        [204, 196],
        [174, 226],
        [82, 226],
        [52, 196],
        [52, 60],
      ],
      PAL.emerald,
      { step: true, offset: [0, -2] },
    ),
  sym_amethyst: () => gem(trillion(), PAL.amethyst, { inner: 0.5, offset: [0, 4] }),
  sym_topaz: () =>
    gem(
      [
        [128, 22],
        [216, 116],
        [128, 234],
        [40, 116],
      ],
      PAL.topaz,
      { inner: 0.5, offset: [0, -8] },
    ),
  sym_aquamarine: () => gem(regular(6, 106, 128, 128, -90), PAL.aquamarine, { inner: 0.55 }),
};

/* ------------------------------------------------------------------ */
/* 図柄：王冠・スキャッター・倍率オーブ                                  */
/* ------------------------------------------------------------------ */

function crown() {
  const defs = `${SHADOW}
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c4"/><stop offset="0.4" stop-color="#ffd23f"/><stop offset="1" stop-color="#c47400"/></linearGradient>
  <linearGradient id="gold2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe680"/><stop offset="1" stop-color="#a85a00"/></linearGradient>
  <radialGradient id="pearl" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d7c9ff"/></radialGradient>
  <radialGradient id="rb" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffc2cf"/><stop offset="0.5" stop-color="#ff2d55"/><stop offset="1" stop-color="#7a0020"/></radialGradient>
  <radialGradient id="sp" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#cfe0ff"/><stop offset="0.5" stop-color="#2f6bff"/><stop offset="1" stop-color="#0a1a66"/></radialGradient>
  <radialGradient id="em" cx="0.35" cy="0.35" r="0.7"><stop offset="0" stop-color="#c9ffe4"/><stop offset="0.5" stop-color="#19c46f"/><stop offset="1" stop-color="#034d2a"/></radialGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffd23f" stop-opacity="0.6"/><stop offset="1" stop-color="#ffd23f" stop-opacity="0"/></radialGradient>`;
  const body = `
  <circle cx="128" cy="138" r="124" fill="url(#glow)"/>
  <g filter="url(#sh)" stroke="#5a2e00" stroke-width="6" stroke-linejoin="round">
    <path d="M46 176 L34 80 L88 126 L128 52 L168 126 L222 80 L210 176 Z" fill="url(#gold)"/>
    <path d="M44 172 L212 172 L206 212 Q128 228 50 212 Z" fill="url(#gold2)"/>
  </g>
  <path d="M60 160 L52 104 L88 138" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>
  <path d="M58 186 Q128 196 198 186" fill="none" stroke="#fff3b0" stroke-opacity="0.7" stroke-width="3"/>
  <g stroke="#5a2e00" stroke-width="4">
    <circle cx="34" cy="78" r="14" fill="url(#pearl)"/>
    <circle cx="128" cy="48" r="16" fill="url(#pearl)"/>
    <circle cx="222" cy="78" r="14" fill="url(#pearl)"/>
    <circle cx="128" cy="196" r="15" fill="url(#rb)"/>
    <circle cx="84" cy="198" r="10" fill="url(#sp)"/>
    <circle cx="172" cy="198" r="10" fill="url(#em)"/>
    <polygon points="128,112 146,136 128,160 110,136" fill="url(#sp)"/>
  </g>
  ${sparkleShape(196, 40, 20, 0.95)}`;
  return svg(256, 256, body, defs);
}

function scatter() {
  const P = star(8, 112, 50, 128, 128, -90);
  const Q = star(8, 50, 24, 128, 128, -67.5);
  let facets = "";
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    facets += `<polygon points="${pts([P[i], P[j], [128, 128]])}" fill="#fff" opacity="${i % 2 ? 0.05 : 0.22}"/>`;
  }
  const defs = `${SHADOW}
  <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.4" stop-color="#ff9cf5" stop-opacity="0.5"/><stop offset="1" stop-color="#7a5bff" stop-opacity="0"/></radialGradient>
  <radialGradient id="st" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#ffd1fb"/><stop offset="0.7" stop-color="#b36bff"/><stop offset="1" stop-color="#3f55ff"/></radialGradient>`;
  const body = `
  <circle cx="128" cy="128" r="126" fill="url(#halo)"/>
  <g filter="url(#sh)">
    <polygon points="${pts(P)}" fill="url(#st)" stroke="#3b1a86" stroke-width="9" stroke-linejoin="round" paint-order="stroke"/>
    ${facets}
    <polygon points="${pts(P)}" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" opacity="0.9"/>
    <polygon points="${pts(Q)}" fill="#fff" opacity="0.92"/>
  </g>
  <circle cx="128" cy="128" r="20" fill="#fff" filter="url(#blur6)"/>
  ${sparkleShape(40, 46, 16, 0.9)}${sparkleShape(214, 206, 13, 0.8)}${sparkleShape(220, 52, 10, 0.7)}`;
  return svg(256, 256, body, defs);
}

function orb(pal) {
  const defs = `${SHADOW}
  <radialGradient id="og" cx="0.5" cy="0.5" r="0.5"><stop offset="0.55" stop-color="${pal.mid}" stop-opacity="0.65"/><stop offset="1" stop-color="${pal.mid}" stop-opacity="0"/></radialGradient>
  <radialGradient id="sph" cx="0.36" cy="0.3" r="0.75"><stop offset="0" stop-color="#ffffff"/><stop offset="0.25" stop-color="${pal.light}"/><stop offset="0.65" stop-color="${pal.mid}"/><stop offset="1" stop-color="${pal.dark}"/></radialGradient>
  <clipPath id="clip"><circle cx="128" cy="128" r="90"/></clipPath>`;
  const body = `
  <circle cx="128" cy="128" r="127" fill="url(#og)"/>
  <ellipse cx="128" cy="128" rx="122" ry="30" transform="rotate(-20 128 128)" fill="none" stroke="${pal.light}" stroke-width="7" opacity="0.55"/>
  <g filter="url(#sh)">
    <circle cx="128" cy="128" r="90" fill="url(#sph)" stroke="${pal.deep}" stroke-width="6"/>
    <g clip-path="url(#clip)" opacity="0.35" fill="none" stroke="#fff" stroke-width="5">
      <path d="M30 110 Q128 70 226 120"/><path d="M30 150 Q128 112 226 160"/><path d="M40 188 Q128 156 220 196"/>
    </g>
  </g>
  <path d="M10 150 A122 30 -20 0 0 246 106" transform="rotate(0)" fill="none" stroke="${pal.light}" stroke-width="7" opacity="0.95" stroke-linecap="round"/>
  <ellipse cx="98" cy="86" rx="34" ry="18" transform="rotate(-28 98 86)" fill="#fff" opacity="0.75" filter="url(#blur3)"/>
  ${sparkleShape(200, 52, 16, 0.9)}`;
  return svg(256, 256, body, defs);
}

const ORBS = {
  sym_orb_blue: { light: "#bfe6ff", mid: "#2f9bff", dark: "#0b3a99", deep: "#061a4d" },
  sym_orb_purple: { light: "#f0c8ff", mid: "#b04dff", dark: "#4b0f99", deep: "#22054a" },
  sym_orb_gold: { light: "#fff1b3", mid: "#ffbb1f", dark: "#a35a00", deep: "#4a2400" },
};

function sparkle() {
  const defs = `<radialGradient id="g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.35" stop-color="#fff" stop-opacity="0.45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
  const body = `<circle cx="64" cy="64" r="62" fill="url(#g)"/><polygon points="${pts(star(4, 62, 9, 64, 64, -90))}" fill="#fff"/>`;
  return svg(128, 128, body, defs);
}

/* ------------------------------------------------------------------ */
/* 背景                                                                */
/* ------------------------------------------------------------------ */

function background(W, H, fs) {
  const r = rng(fs ? 77 : 7 + W);
  const pal = fs
    ? { top: "#14030f", mid: "#3d0a28", bot: "#5c1420", blobs: ["#ff3b5c", "#ffb347", "#b03cff", "#ff7a1f"], c1: "#ffcf6b", c2: "#a3122e", rim: "#ffe9a8" }
    : { top: "#070420", mid: "#170a44", bot: "#2a0f55", blobs: ["#7a3cff", "#ff3fb4", "#2fd0ff", "#5b6bff"], c1: "#8f7bff", c2: "#2a1670", rim: "#d8ccff" };
  const portrait = H > W;
  let blobs = "";
  const blobPos = portrait
    ? [
        [0.2, 0.15, 0.7],
        [0.85, 0.3, 0.6],
        [0.4, 0.62, 0.65],
        [0.8, 0.85, 0.55],
      ]
    : [
        [0.2, 0.25, 0.45],
        [0.8, 0.2, 0.4],
        [0.55, 0.7, 0.45],
        [0.1, 0.85, 0.35],
      ];
  blobPos.forEach(([x, y, s], i) => {
    blobs += `<ellipse cx="${x * W}" cy="${y * H}" rx="${s * Math.max(W, H) * 0.55}" ry="${s * Math.max(W, H) * 0.32}" transform="rotate(${-20 + i * 25} ${x * W} ${y * H})" fill="url(#b${i})"/>`;
  });
  let blobDefs = "";
  pal.blobs.forEach((c, i) => {
    blobDefs += `<radialGradient id="b${i}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c}" stop-opacity="0.42"/><stop offset="0.6" stop-color="${c}" stop-opacity="0.12"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
  });
  let stars = "";
  const n = Math.round((W * H) / 5200);
  for (let i = 0; i < n; i++) {
    const x = r() * W,
      y = r() * H * 0.92;
    const rr = 0.5 + r() * r() * 2.4;
    stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(2)}" fill="#fff" opacity="${(0.25 + r() * 0.75).toFixed(2)}"/>`;
  }
  let flares = "";
  for (let i = 0; i < 16; i++) {
    const x = r() * W,
      y = r() * H * 0.75,
      s = 8 + r() * 18;
    flares += sparkleShape(x, y, s, 0.6 + r() * 0.4);
  }
  // 手前の水晶のシルエット（奥・手前の2層）
  let crystals = "";
  for (const layer of [0, 1]) {
    const count = (portrait ? 9 : 15) + layer * 4;
    let x = -W * 0.03;
    while (x < W * 1.03) {
      const t = x / W;
      const edge = Math.min(1, Math.abs(t - 0.5) * 2);
      const cluster = 1 + Math.floor(r() * 3);
      for (let k = 0; k < cluster; k++) {
        const w = (W / count) * (0.35 + r() * 0.5);
        const hBase = layer === 0 ? 0.1 + edge * edge * 0.42 : 0.04 + edge * edge * 0.26;
        const h = (hBase + r() * 0.08) * H * (portrait ? 0.55 : 1) * (k === 1 ? 1.25 : 0.85);
        const cx = x + (k - 1) * w * 0.45;
        const lean = (r() - 0.5) * w * 0.9;
        const baseY = H + 10;
        const P = [
          [cx - w / 2, baseY],
          [cx - w / 2 + w * 0.1, baseY - h * 0.78],
          [cx + lean, baseY - h],
          [cx + w / 2 - w * 0.1, baseY - h * 0.78],
          [cx + w / 2, baseY],
        ];
        crystals += `<polygon points="${pts(P)}" fill="url(#cr${layer})" stroke="${pal.rim}" stroke-opacity="${layer ? 0.45 : 0.2}" stroke-width="2"/>`;
        crystals += `<polygon points="${pts([P[1], P[2], [cx + lean * 0.4, baseY]])}" fill="#fff" opacity="${layer ? 0.1 : 0.05}"/>`;
      }
      x += (W / count) * (0.9 + r() * 1.6) * (1.6 - edge);
    }
  }
  const defs = `${SHADOW}${blobDefs}
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.top}"/><stop offset="0.55" stop-color="${pal.mid}"/><stop offset="1" stop-color="${pal.bot}"/></linearGradient>
  <linearGradient id="cr0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.c1}" stop-opacity="0.35"/><stop offset="1" stop-color="${pal.c2}" stop-opacity="0.7"/></linearGradient>
  <linearGradient id="cr1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal.c1}" stop-opacity="0.75"/><stop offset="0.6" stop-color="${pal.c2}" stop-opacity="0.95"/><stop offset="1" stop-color="${pal.top}" stop-opacity="1"/></linearGradient>
  <radialGradient id="floor" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${pal.blobs[1]}" stop-opacity="0.45"/><stop offset="1" stop-color="${pal.blobs[1]}" stop-opacity="0"/></radialGradient>`;
  const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${blobs}${stars}${flares}
  <ellipse cx="${W / 2}" cy="${H}" rx="${W * 0.6}" ry="${H * 0.22}" fill="url(#floor)"/>${crystals}`;
  return svg(W, H, body, defs);
}

/* ------------------------------------------------------------------ */
/* ロゴ・バナー                                                         */
/* ------------------------------------------------------------------ */

const FONT = `font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900"`;

function logo() {
  const defs = `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe0"/><stop offset="0.45" stop-color="#ffd84a"/><stop offset="1" stop-color="#ff8a1f"/></linearGradient>
  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4e6ff"/><stop offset="0.5" stop-color="#c98bff"/><stop offset="1" stop-color="#6b4dff"/></linearGradient>
  <filter id="glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="14"/></filter><filter id="blur3"><feGaussianBlur stdDeviation="3"/></filter>`;
  const t = (y, size, txt, fill) => `
    <text x="600" y="${y}" text-anchor="middle" ${FONT} font-size="${size}" fill="#ff4fd8" stroke="#ff4fd8" stroke-width="30" opacity="0.55" filter="url(#glow)">${txt}</text>
    <text x="600" y="${y}" text-anchor="middle" ${FONT} font-size="${size}" fill="${fill}" stroke="#25074f" stroke-width="22" stroke-linejoin="round" paint-order="stroke">${txt}</text>`;
  const body = `${t(190, 180, "JEWEL", "url(#g)")}${t(372, 150, "NEBULA", "url(#g2)")}
  ${sparkleShape(905, 70, 34, 1)}${sparkleShape(290, 250, 20, 0.85)}`;
  return svg(1200, 420, body, defs);
}

function banner(text, c1, c2, c3, ray) {
  let rays = "";
  for (let i = 0; i < 24; i++) {
    const a0 = (i * 15 * Math.PI) / 180,
      a1 = ((i * 15 + 7) * Math.PI) / 180;
    rays += `<polygon points="600,240 ${600 + Math.cos(a0) * 700},${240 + Math.sin(a0) * 700} ${600 + Math.cos(a1) * 700},${240 + Math.sin(a1) * 700}" fill="${ray}" opacity="0.18"/>`;
  }
  const size = text.length > 8 ? 150 : 180;
  const defs = `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="0.5" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient>
  <radialGradient id="fade" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <mask id="m"><rect width="1200" height="480" fill="url(#fade)"/></mask>
  <filter id="glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="16"/></filter><filter id="blur3"><feGaussianBlur stdDeviation="3"/></filter>`;
  const body = `<g mask="url(#m)">${rays}</g>
  <text x="600" y="${240 + size * 0.35}" text-anchor="middle" ${FONT} font-size="${size}" fill="${ray}" stroke="${ray}" stroke-width="34" opacity="0.6" filter="url(#glow)">${text}</text>
  <text x="600" y="${240 + size * 0.35}" text-anchor="middle" ${FONT} font-size="${size}" fill="url(#g)" stroke="#22063f" stroke-width="24" stroke-linejoin="round" paint-order="stroke">${text}</text>
  ${sparkleShape(1010, 120, 36, 1)}${sparkleShape(170, 340, 26, 0.9)}${sparkleShape(240, 110, 16, 0.8)}`;
  return svg(1200, 480, body, defs);
}

/* ------------------------------------------------------------------ */
/* UI ボタン・アイコン                                                   */
/* ------------------------------------------------------------------ */

function roundButton(size, inner, base = ["#9a6bff", "#3a1aa6"]) {
  const c = size / 2,
    R = size / 2 - 6;
  const defs = `${SHADOW}
  <linearGradient id="ring" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#cbbcff"/><stop offset="1" stop-color="#6d58c9"/></linearGradient>
  <radialGradient id="face" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stop-color="${base[0]}"/><stop offset="1" stop-color="${base[1]}"/></radialGradient>`;
  const body = `<g filter="url(#sh)"><circle cx="${c}" cy="${c}" r="${R}" fill="url(#ring)"/><circle cx="${c}" cy="${c}" r="${R * 0.86}" fill="url(#face)" stroke="#1d0a5c" stroke-width="3"/></g>
  <ellipse cx="${c}" cy="${c - R * 0.45}" rx="${R * 0.55}" ry="${R * 0.25}" fill="#fff" opacity="0.22"/>${inner(c, R)}`;
  return svg(size, size, body, defs);
}

function arcArrow(cx, cy, r, a0, a1, w) {
  const rad = (d) => (d * Math.PI) / 180;
  const p0 = [cx + Math.cos(rad(a0)) * r, cy + Math.sin(rad(a0)) * r];
  const p1 = [cx + Math.cos(rad(a1)) * r, cy + Math.sin(rad(a1)) * r];
  const large = a1 - a0 > 180 ? 1 : 0;
  const tan = rad(a1 + 90);
  const nx = Math.cos(rad(a1)),
    ny = Math.sin(rad(a1));
  const tip = [p1[0] + Math.cos(tan) * w * 1.3, p1[1] + Math.sin(tan) * w * 1.3];
  const b1 = [p1[0] + nx * w * 1.1, p1[1] + ny * w * 1.1];
  const b2 = [p1[0] - nx * w * 1.1, p1[1] - ny * w * 1.1];
  return `<path d="M${p0[0]} ${p0[1]} A${r} ${r} 0 ${large} 1 ${p1[0]} ${p1[1]}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round"/><polygon points="${pts([tip, b1, b2])}" fill="#fff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>`;
}

const UI = {
  ui_spin: () =>
    roundButton(320, (c, R) => `<g filter="url(#sh)">${arcArrow(c, c, R * 0.48, 200, 320, 22)}${arcArrow(c, c, R * 0.48, 20, 140, 22)}</g>`),
  ui_plus: () =>
    roundButton(160, (c, R) => `<g fill="#fff"><rect x="${c - R * 0.45}" y="${c - 8}" width="${R * 0.9}" height="16" rx="8"/><rect x="${c - 8}" y="${c - R * 0.45}" width="16" height="${R * 0.9}" rx="8"/></g>`),
  ui_minus: () =>
    roundButton(160, (c, R) => `<rect x="${c - R * 0.45}" y="${c - 8}" width="${R * 0.9}" height="16" rx="8" fill="#fff"/>`),
  ui_auto: () =>
    roundButton(
      160,
      (c, R) => `${arcArrow(c, c, R * 0.5, -60, 230, 10)}<polygon points="${c - 10},${c - 16} ${c + 16},${c} ${c - 10},${c + 16}" fill="#fff"/>`,
      ["#5b8bff", "#1a2f9e"],
    ),
  ui_turbo: () =>
    roundButton(
      160,
      (c) => `<polygon points="${c + 8},${c - 44} ${c - 26},${c + 6} ${c - 2},${c + 6} ${c - 10},${c + 44} ${c + 26},${c - 8} ${c + 2},${c - 8}" fill="#ffe34d" stroke="#7a4a00" stroke-width="4" stroke-linejoin="round"/>`,
      ["#ff8a5b", "#a3201a"],
    ),
};

function icon(inner) {
  const defs = `<filter id="ds" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="3"/><feOffset dy="3"/><feComponentTransfer><feFuncA type="linear" slope="0.6"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  return svg(128, 128, `<g filter="url(#ds)">${inner}</g>`, defs);
}
const speaker = `<polygon points="22,50 44,50 70,26 70,102 44,78 22,78" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>`;
const ICONS = {
  ui_sound_on: () =>
    icon(`${speaker}<path d="M84 46 Q96 64 84 82" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="M96 32 Q118 64 96 96" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>`),
  ui_sound_off: () =>
    icon(`${speaker}<path d="M86 46 L114 82 M114 46 L86 82" stroke="#ff6b8b" stroke-width="10" stroke-linecap="round"/>`),
  ui_info: () =>
    icon(`<circle cx="64" cy="64" r="48" fill="none" stroke="#fff" stroke-width="9"/><circle cx="64" cy="40" r="7" fill="#fff"/><rect x="58" y="54" width="12" height="38" rx="6" fill="#fff"/>`),
  ui_menu: () =>
    icon(`<g fill="#fff"><rect x="22" y="30" width="84" height="12" rx="6"/><rect x="22" y="58" width="84" height="12" rx="6"/><rect x="22" y="86" width="84" height="12" rx="6"/></g>`),
};

/* ------------------------------------------------------------------ */

const RENDER = {
  ...GEMS,
  sym_crown: crown,
  sym_scatter: scatter,
  ...Object.fromEntries(Object.entries(ORBS).map(([k, p]) => [k, () => orb(p)])),
  fx_sparkle: sparkle,
  bg_landscape: () => background(1920, 1080, false),
  bg_portrait: () => background(1080, 1920, false),
  bg_fs_landscape: () => background(1920, 1080, true),
  bg_fs_portrait: () => background(1080, 1920, true),
  ui_logo: logo,
  ...UI,
  ...ICONS,
  fx_banner_bigwin: () => banner("BIG WIN", "#fffbe0", "#ffd23f", "#ff8a1f", "#ffcc33"),
  fx_banner_megawin: () => banner("MEGA WIN", "#ffe8fb", "#ff6bd6", "#c21a8f", "#ff4fd8"),
  fx_banner_superwin: () => banner("SUPER WIN", "#e8fbff", "#6be4ff", "#7a4dff", "#4fd8ff"),
  fx_banner_freespins: () => banner("FREE SPINS", "#fffbe0", "#ffd84a", "#ff8a1f", "#b06bff"),
  fx_banner_totalwin: () => banner("TOTAL WIN", "#fffbe0", "#ffd23f", "#ff8a1f", "#ffcc33"),
};

let made = 0,
  skipped = 0;
for (const [key, item] of Object.entries(manifest.items)) {
  const fn = RENDER[key];
  if (!fn) {
    console.warn(`(no renderer) ${key}`);
    continue;
  }
  const file = path.join(OUT, item.file);
  if (!FORCE && fs.existsSync(file)) {
    skipped++;
    continue;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const src = Buffer.from(fn());
  let img = sharp(src, { density: 72 * (item.w / Number(/width="(\d+)"/.exec(src.toString())[1])) }).resize(item.w, item.h, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  });
  img = file.endsWith(".jpg") ? img.flatten({ background: "#000" }).jpeg({ quality: 84, mozjpeg: true }) : img.png({ compressionLevel: 9 });
  await img.toFile(file);
  made++;
  console.log(`made ${item.file}`);
}
console.log(`done: ${made} made, ${skipped} skipped (already exist)`);
