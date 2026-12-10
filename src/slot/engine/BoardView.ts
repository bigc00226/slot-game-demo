/**
 * 盤面の描画（PixiJS）。サーバーの結果を受け取って、落下・当たり・消滅・補充を順に再生する。
 * 座標は論理単位（1マス = CELL）で扱い、画面サイズへの合わせ込みは親の scale で行うので、
 * 画面の回転やリサイズがアニメーション中に起きても崩れない。
 */
import { Assets, Container, Sprite, Text, type Texture } from "pixi.js";
import gsap from "gsap";
import { GAME_CONFIG, getSymbol, orbAsset } from "@/config/game.config";
import type { Cell, Grid, Pos, TumbleStep } from "@/slot/core/types";
import { formatCoins } from "@/slot/core/util";

export const CELL = 120;
const SYMBOL_FILL = 0.9;

export interface BoardHooks {
  onLand?: (col: number, hasScatter: boolean) => void;
}

function tex(key: string): Texture {
  return Assets.get<Texture>(key);
}

class SymbolView extends Container {
  readonly cell: Cell;
  readonly glow: Sprite;
  readonly sprite: Sprite;
  readonly multLabel: Text | null = null;

  constructor(cell: Cell, font: string) {
    super();
    this.cell = cell;
    const def = getSymbol(cell.id);
    const isOrb = cell.id === GAME_CONFIG.multiplierId;
    const key = isOrb ? orbAsset(cell.mult ?? 2) : (def?.asset ?? "sym_ruby");

    this.glow = new Sprite(tex("fx_sparkle"));
    this.glow.anchor.set(0.5);
    this.glow.blendMode = "add";
    this.glow.tint = def?.color ?? "#ffffff";
    this.glow.alpha = 0;
    this.glow.width = this.glow.height = CELL * 1.5;

    this.sprite = new Sprite(tex(key));
    this.sprite.anchor.set(0.5);
    const t = this.sprite.texture;
    this.sprite.scale.set((CELL * SYMBOL_FILL) / Math.max(t.width, t.height));

    this.addChild(this.glow, this.sprite);
    if (isOrb) {
      this.multLabel = new Text({
        text: `×${cell.mult}`,
        resolution: 2,
        style: {
          fontFamily: [font, "Arial Black", "sans-serif"],
          fontSize: 44,
          fill: "#ffffff",
          stroke: { color: "#1f0640", width: 8, join: "round" },
          dropShadow: { color: "#000000", alpha: 0.55, blur: 3, distance: 3, angle: Math.PI / 2 },
        },
      });
      this.multLabel.anchor.set(0.5);
      this.multLabel.y = 4;
      this.addChild(this.multLabel);
    }
  }
}

export class BoardView extends Container {
  readonly cols: number;
  readonly rows: number;
  private symbols: (SymbolView | null)[][] = [];
  private symbolLayer = new Container();
  private fxLayer = new Container();
  private idleTimer: gsap.core.Tween | null = null;

  constructor(
    cols: number,
    rows: number,
    private font: string,
    private hooks: BoardHooks = {},
  ) {
    super();
    this.cols = cols;
    this.rows = rows;
    this.addChild(this.symbolLayer, this.fxLayer);
  }

  get logicalWidth() {
    return this.cols * CELL;
  }
  get logicalHeight() {
    return this.rows * CELL;
  }

  private cx(c: number) {
    return c * CELL + CELL / 2;
  }
  private cy(r: number) {
    return r * CELL + CELL / 2;
  }

  private make(cell: Cell, c: number, r: number, y?: number) {
    const sv = new SymbolView(cell, this.font);
    sv.x = this.cx(c);
    sv.y = y ?? this.cy(r);
    this.symbolLayer.addChild(sv);
    return sv;
  }

  private clear() {
    for (const col of this.symbols) for (const sv of col) if (sv) gsap.killTweensOf([sv, sv.scale, sv.glow]);
    this.symbolLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.symbols = [];
  }

  /** 現在の盤面をアニメーションなしで置く */
  setGrid(grid: Grid) {
    this.clear();
    this.symbols = grid.map((col, c) => col.map((cell, r) => this.make(cell, c, r)));
  }

  /** 今の図柄を下へ落として消す（スピン開始） */
  dropOut(): Promise<void> {
    this.stopIdle();
    const tl = gsap.timeline();
    const dist = this.rows * CELL + CELL;
    this.symbols.forEach((col, c) =>
      col.forEach((sv, r) => {
        if (!sv) return;
        tl.to(sv, { y: sv.y + dist, duration: 0.3, ease: "power2.in" }, c * 0.035 + (this.rows - 1 - r) * 0.018);
      }),
    );
    return new Promise((resolve) => {
      tl.eventCallback("onComplete", () => {
        this.clear();
        resolve();
      });
      if (tl.duration() === 0) tl.progress(1);
    });
  }

  /** 新しい盤面を上から落とす */
  dropIn(grid: Grid): Promise<void> {
    this.clear();
    const tl = gsap.timeline();
    const fall = this.rows * CELL + CELL * 0.6;
    const DUR = 0.36;
    this.symbols = grid.map((col, c) => {
      const views = col.map((cell, r) => this.make(cell, c, r, this.cy(r) - fall));
      for (let r = this.rows - 1; r >= 0; r--) {
        const sv = views[r];
        const at = c * 0.07 + (this.rows - 1 - r) * 0.04;
        tl.to(sv, { y: this.cy(r), duration: DUR, ease: "power2.in" }, at);
        tl.call(() => this.squash(sv), [], at + DUR);
      }
      const hasScatter = col.some((cell) => cell.id === GAME_CONFIG.scatterId);
      tl.call(() => this.hooks.onLand?.(c, hasScatter), [], c * 0.07 + DUR);
      return views;
    });
    return new Promise((resolve) => {
      tl.eventCallback("onComplete", () => resolve());
    });
  }

  private squash(sv: SymbolView) {
    gsap.fromTo(sv.scale, { x: 1.12, y: 0.86 }, { x: 1, y: 1, duration: 0.32, ease: "elastic.out(1, 0.45)" });
  }

  private at(p: Pos) {
    return this.symbols[p[0]]?.[p[1]] ?? null;
  }

  /** 当たり図柄を光らせ、配当をポップアップで出す */
  async showWins(step: TumbleStep): Promise<void> {
    const win = new Set(step.removed.map((p) => `${p[0]},${p[1]}`));
    this.symbols.forEach((col, c) =>
      col.forEach((sv, r) => {
        if (!sv) return;
        if (win.has(`${c},${r}`)) {
          gsap.to(sv.glow, { alpha: 0.95, duration: 0.15 });
          gsap.to(sv.scale, { x: 1.14, y: 1.14, duration: 0.15, yoyo: true, repeat: 3, ease: "sine.inOut" });
        } else {
          gsap.to(sv, { alpha: 0.38, duration: 0.15 });
        }
      }),
    );
    for (const w of step.wins) {
      const mx = w.positions.reduce((s, p) => s + this.cx(p[0]), 0) / w.positions.length;
      const my = w.positions.reduce((s, p) => s + this.cy(p[1]), 0) / w.positions.length;
      this.popup(`+${formatCoins(w.payout)}`, mx, my, getSymbol(w.symbol)?.color ?? "#fff");
    }
    await gsap.to({}, { duration: 0.72 });
  }

  private popup(text: string, x: number, y: number, color: string) {
    const t = new Text({
      text,
      resolution: 2,
      style: {
        fontFamily: [this.font, "Arial Black", "sans-serif"],
        fontSize: 46,
        fill: "#fff6b0",
        stroke: { color: "#2a0650", width: 9, join: "round" },
        dropShadow: { color, alpha: 0.9, blur: 10, distance: 0, angle: 0 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(Math.min(Math.max(x, 90), this.logicalWidth - 90), Math.min(Math.max(y, 40), this.logicalHeight - 40));
    t.scale.set(0.3);
    this.fxLayer.addChild(t);
    gsap
      .timeline({ onComplete: () => t.destroy() })
      .to(t.scale, { x: 1, y: 1, duration: 0.25, ease: "back.out(2.5)" })
      .to(t, { y: t.y - 36, duration: 0.9, ease: "power1.out" }, 0)
      .to(t, { alpha: 0, duration: 0.3 }, 0.95);
  }

  /** 当たり図柄を消す */
  async popWins(step: TumbleStep): Promise<void> {
    const tl = gsap.timeline();
    const removed: SymbolView[] = [];
    for (const p of step.removed) {
      const sv = this.at(p);
      if (!sv) continue;
      removed.push(sv);
      tl.to(sv.scale, { x: 1.4, y: 1.4, duration: 0.2, ease: "back.in(2)" }, 0);
      tl.to(sv, { alpha: 0, duration: 0.18 }, 0.06);
      this.burst(sv.x, sv.y, getSymbol(sv.cell.id)?.color ?? "#ffffff", 7);
      this.symbols[p[0]][p[1]] = null;
    }
    this.symbols.forEach((col) => col.forEach((sv) => sv && gsap.to(sv, { alpha: 1, duration: 0.15 })));
    if (tl.duration() > 0) await tl;
    removed.forEach((sv) => {
      gsap.killTweensOf([sv, sv.scale, sv.glow]);
      sv.destroy({ children: true });
    });
  }

  /** 残った図柄を下に詰め、上から補充する */
  async collapse(step: TumbleStep): Promise<void> {
    const tl = gsap.timeline();
    const next: SymbolView[][] = [];
    for (let c = 0; c < this.cols; c++) {
      const survivors = (this.symbols[c] ?? []).filter((sv): sv is SymbolView => !!sv);
      const fresh = step.refill[c] ?? [];
      const k = fresh.length;
      const col: SymbolView[] = [];
      fresh.forEach((cell, j) => {
        col.push(this.make(cell, c, j, this.cy(j) - k * CELL - CELL * 0.4));
      });
      survivors.forEach((sv) => col.push(sv));
      let landed = false;
      col.forEach((sv, r) => {
        const ty = this.cy(r);
        const dist = (ty - sv.y) / CELL;
        if (dist < 0.01) return;
        const dur = 0.24 + Math.min(dist, 6) * 0.035;
        const atT = c * 0.03 + (r < k ? 0.05 : 0);
        tl.to(sv, { y: ty, duration: dur, ease: "power2.in" }, atT);
        tl.call(() => this.squash(sv), [], atT + dur);
        if (!landed && r >= k) {
          landed = true;
          tl.call(() => this.hooks.onLand?.(c, fresh.some((f) => f.id === GAME_CONFIG.scatterId)), [], atT + dur);
        }
      });
      next.push(col);
    }
    this.symbols = next;
    if (tl.duration() > 0) await tl;
  }

  /** 倍率オーブを順に光らせる。各オーブの画面上の位置（キャンバス内の座標）を返す */
  async activateMultipliers(onEach: (x: number, y: number, value: number, index: number) => Promise<void> | void) {
    const orbs: SymbolView[] = [];
    this.symbols.forEach((col) => col.forEach((sv) => sv?.cell.id === GAME_CONFIG.multiplierId && orbs.push(sv)));
    let i = 0;
    for (const sv of orbs) {
      gsap.to(sv.glow, { alpha: 1, duration: 0.15 });
      gsap.fromTo(sv.scale, { x: 1, y: 1 }, { x: 1.45, y: 1.45, duration: 0.18, yoyo: true, repeat: 1, ease: "sine.out" });
      this.burst(sv.x, sv.y, "#ffe38a", 10);
      const g = sv.getGlobalPosition();
      await onEach(g.x, g.y, sv.cell.mult ?? 1, i++);
    }
  }

  async highlightScatters(): Promise<void> {
    const tl = gsap.timeline();
    this.symbols.forEach((col) =>
      col.forEach((sv) => {
        if (sv?.cell.id !== GAME_CONFIG.scatterId) return;
        tl.to(sv.glow, { alpha: 1, duration: 0.2 }, 0);
        tl.to(sv.scale, { x: 1.3, y: 1.3, duration: 0.22, yoyo: true, repeat: 3, ease: "sine.inOut" }, 0);
        tl.to(sv, { rotation: 0.25, duration: 0.11, yoyo: true, repeat: 7, ease: "sine.inOut" }, 0);
        this.burst(sv.x, sv.y, "#ffd1fb", 12);
      }),
    );
    if (tl.duration() > 0) await tl;
    this.symbols.forEach((col) => col.forEach((sv) => sv && gsap.to(sv.glow, { alpha: 0, duration: 0.3 })));
  }

  burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const p = new Sprite(tex("fx_sparkle"));
      p.anchor.set(0.5);
      p.blendMode = "add";
      p.tint = color;
      p.position.set(x, y);
      const s = 0.12 + Math.random() * 0.22;
      p.scale.set(s);
      this.fxLayer.addChild(p);
      const a = Math.random() * Math.PI * 2;
      const d = 40 + Math.random() * 70;
      gsap.to(p, {
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        alpha: 0,
        rotation: Math.random() * 3,
        duration: 0.45 + Math.random() * 0.3,
        ease: "power2.out",
        onComplete: () => p.destroy(),
      });
    }
  }

  /** 待機中にときどき図柄をきらめかせる */
  startIdle() {
    this.stopIdle();
    const tick = () => {
      const col = this.symbols[Math.floor(Math.random() * this.cols)];
      const sv = col?.[Math.floor(Math.random() * this.rows)];
      if (sv) {
        gsap.fromTo(sv.glow, { alpha: 0 }, { alpha: 0.7, duration: 0.35, yoyo: true, repeat: 1 });
        const p = new Sprite(tex("fx_sparkle"));
        p.anchor.set(0.5);
        p.blendMode = "add";
        p.position.set(sv.x + (Math.random() - 0.5) * 50, sv.y - 20 - Math.random() * 20);
        p.scale.set(0);
        this.fxLayer.addChild(p);
        gsap
          .timeline({ onComplete: () => p.destroy() })
          .to(p.scale, { x: 0.35, y: 0.35, duration: 0.3, ease: "back.out(2)" })
          .to(p, { rotation: 1.2, duration: 0.7 }, 0)
          .to(p, { alpha: 0, duration: 0.3 }, 0.4);
      }
      this.idleTimer = gsap.delayedCall(0.9 + Math.random() * 1.2, tick);
    };
    this.idleTimer = gsap.delayedCall(1, tick);
  }

  stopIdle() {
    this.idleTimer?.kill();
    this.idleTimer = null;
  }

  override destroy() {
    this.stopIdle();
    this.clear();
    super.destroy({ children: true });
  }
}
