/**
 * ゲームの進行役。サーバー（アダプター）から受け取った SpinResponse を、
 * 盤面（BoardView）・画面の表示（store）・効果音・映像に順番に流していく。
 * 結果の計算はしない（すべてサーバーの値をそのまま使う）。
 */
import gsap from "gsap";
import {
  GAME_CONFIG,
  getGridPreset,
  getSymbol,
  orbAsset,
  spinCost,
  winTierFor,
  type VideoKey,
  type WinTierId,
} from "@/config/game.config";
import type { AdapterKind } from "@/config/site.config";
import { createAdapter, devNetwork, SlotApiError, type SlotAdapter } from "@/slot/adapters";
import { SCENARIO_LABELS } from "@/slot/core/scenarios";
import type { Cell, FreeSpinsResult, Grid, ScenarioId, SpinOutcome, SpinRequest, SpinResponse } from "@/slot/core/types";
import { formatCoins, randomId } from "@/slot/core/util";
import { pushLog, setDev, showToast, useGame, type GameState, type OverlayState } from "@/slot/store";
import { assetUrl, resolveVideo } from "./assets";
import type { BoardView } from "./BoardView";
import { SoundManager } from "./SoundManager";
import { setGlobalSpeed } from "./speed";

type OverlayInput = OverlayState extends infer T ? (T extends unknown ? Omit<T, "id"> : never) : never;

export class GameController {
  adapter: SlotAdapter;
  readonly sound = new SoundManager();
  private board: BoardView | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private busy = false;
  private hurrying = false;
  private spaceHeld = false;
  private seq = 0;
  private destroyed = false;
  private currentGrid: Grid | null = null;
  private overlayWaiter: { id: number; resolve: () => void } | null = null;
  private videoWaiter: { id: number; resolve: () => void } | null = null;
  private errorWaiter: { id: number; resolve: (retry: boolean) => void } | null = null;
  private skipHandlers = new Set<() => void>();

  constructor() {
    this.adapter = createAdapter(useGame.getState().dev.adapter);
  }

  private get s() {
    return useGame.getState();
  }
  private set(p: Partial<GameState>) {
    useGame.setState(p);
  }

  private wait(sec: number) {
    return new Promise<void>((r) => gsap.delayedCall(sec, r));
  }

  /* ---------------- 盤面 ---------------- */

  attachBoard(board: BoardView, canvas: HTMLCanvasElement) {
    this.board = board;
    this.canvas = canvas;
    const g = this.currentGrid;
    if (g && g.length === board.cols && g[0]?.length === board.rows) board.setGrid(g);
    else {
      this.currentGrid = this.decorativeGrid(board.cols, board.rows);
      board.setGrid(this.currentGrid);
    }
    if (this.s.phase === "idle") board.startIdle();
  }

  detachBoard(board: BoardView) {
    if (this.board === board) this.board = null;
  }

  /** 起動直後に並べておく飾りの盤面（当たりにならない並び） */
  private decorativeGrid(cols: number, rows: number): Grid {
    const preset = getGridPreset(this.s.gridPreset);
    const regular = GAME_CONFIG.symbols.filter((s) => s.kind === "high" || s.kind === "low");
    const counts = new Map<string, number>();
    const grid: Grid = [];
    for (let c = 0; c < cols; c++) {
      const col: Cell[] = [];
      for (let r = 0; r < rows; r++) {
        let id = regular[Math.floor(Math.random() * regular.length)].id;
        for (let guard = 0; guard < 20 && (counts.get(id) ?? 0) >= preset.minCount - 2; guard++) {
          id = regular[Math.floor(Math.random() * regular.length)].id;
        }
        counts.set(id, (counts.get(id) ?? 0) + 1);
        col.push({ id });
      }
      grid.push(col);
    }
    if (cols > 3 && rows > 2) grid[cols - 2][1] = { id: GAME_CONFIG.scatterId };
    return grid;
  }

  /* ---------------- セッション ---------------- */

  async initSession(): Promise<boolean> {
    for (;;) {
      try {
        const info = await this.adapter.init();
        const bet = info.betLevels.includes(this.s.bet) ? this.s.bet : info.defaultBet;
        this.set({ balance: info.balance, betLevels: info.betLevels, bet });
        pushLog("net", `セッション開始：${this.adapter.label}／残高 ${formatCoins(info.balance)}`);
        return true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushLog("warn", `セッション開始に失敗：${msg}`);
        const retry = await this.askError("サーバーに接続できません", msg, true);
        if (!retry || this.destroyed) return false;
      }
    }
  }

  start() {
    this.sound.unlock();
    this.sound.setEnabled(this.s.sound);
    this.sound.play("click");
    this.set({ phase: "idle" });
    this.board?.startIdle();
  }

  /* ---------------- 操作 ---------------- */

  private updateSpeed() {
    const base = this.s.turbo || this.spaceHeld ? 2.2 : 1;
    setGlobalSpeed(this.hurrying ? Math.max(4, base * 2) : base);
  }

  /** プレイ中にスピンボタンや盤面を押したら、残りの演出を早送りする */
  hurry() {
    if (!this.busy || this.s.overlay || this.s.video || this.s.error) return;
    if (!this.hurrying) {
      this.hurrying = true;
      this.updateSpeed();
    }
  }

  onSkip(fn: () => void) {
    this.skipHandlers.add(fn);
    return () => this.skipHandlers.delete(fn);
  }

  private skip() {
    this.skipHandlers.forEach((fn) => fn());
  }

  pressSpin() {
    if (this.s.overlay || this.s.video) return this.skip();
    if (this.s.autoplay) {
      this.stopAutoplay();
      return;
    }
    if (this.busy) return this.hurry();
    void this.spin();
  }

  spaceDown() {
    if (this.spaceHeld) return;
    this.spaceHeld = true;
    this.updateSpeed();
    if (this.s.overlay || this.s.video) return this.skip();
    if (this.s.phase === "idle" && !this.s.modal && !this.s.error) void this.spin();
    else this.hurry();
  }

  spaceUp() {
    this.spaceHeld = false;
    this.updateSpeed();
  }

  setTurbo(on: boolean) {
    this.set({ turbo: on });
    this.updateSpeed();
    this.sound.play("click");
  }

  changeBet(dir: 1 | -1) {
    if (this.s.phase !== "idle") return;
    const lv = this.s.betLevels;
    const i = Math.max(0, lv.indexOf(this.s.bet));
    const next = lv[Math.min(lv.length - 1, Math.max(0, i + dir))];
    if (next !== this.s.bet) {
      this.set({ bet: next });
      this.sound.play("click");
    }
  }

  toggleAnte() {
    if (this.s.phase !== "idle") return;
    this.set({ ante: !this.s.ante });
    this.sound.play("click");
  }

  toggleSound() {
    const on = !this.s.sound;
    this.sound.unlock();
    this.sound.setEnabled(on);
    this.set({ sound: on });
  }

  openBuy() {
    if (this.s.phase !== "idle") return;
    if (this.s.ante) {
      showToast("当選確率アップがONの間はフリースピンを購入できません");
      return;
    }
    this.sound.play("click");
    this.set({ modal: "buy" });
  }

  confirmBuy() {
    this.set({ modal: null });
    void this.spin({ buy: true });
  }

  startAutoplay(count: number, stopOnFeature: boolean) {
    this.set({ autoplay: { remaining: count, stopOnFeature }, modal: null });
    pushLog("info", `自動スピン開始（${count}回）`);
    this.autoStep();
  }

  stopAutoplay() {
    if (this.s.autoplay) {
      this.set({ autoplay: null });
      pushLog("info", "自動スピン停止");
    }
  }

  private autoStep() {
    const ap = this.s.autoplay;
    if (!ap || this.s.phase !== "idle" || this.destroyed) return;
    if (ap.remaining <= 0) return this.stopAutoplay();
    this.set({ autoplay: { ...ap, remaining: ap.remaining - 1 } });
    void this.spin();
  }

  /* ---------------- 開発ツール ---------------- */

  runScenario(id: ScenarioId) {
    if (this.s.phase === "idle") void this.spin({ scenario: id });
    else {
      setDev({ pendingScenario: id });
      showToast(`次のスピンで「${SCENARIO_LABELS[id]}」を確認します`);
    }
  }

  async setAdapter(kind: AdapterKind) {
    if (this.s.phase !== "idle") return;
    setDev({ adapter: kind });
    this.adapter = createAdapter(kind);
    await this.initSession();
  }

  async resetBalance() {
    if (this.s.phase !== "idle") return;
    try {
      const info = await this.adapter.reset();
      this.set({ balance: info.balance });
      pushLog("ok", `残高を初期状態に戻しました：${formatCoins(info.balance)}`);
    } catch (e) {
      showToast(`残高を戻せませんでした：${e instanceof Error ? e.message : e}`);
    }
  }

  setLatency(ms: number) {
    devNetwork.latencyMs = ms;
    setDev({ latencyMs: ms });
  }

  loseNextResponse() {
    devNetwork.loseNextResponse = true;
    pushLog("info", "次のスピンで「サーバーは処理済み・応答だけ届かない」状態を再現します");
    showToast("次のスピンで通信エラーを再現します");
  }

  setGridPreset(id: string) {
    if (this.s.phase !== "idle" || id === this.s.gridPreset) return;
    this.currentGrid = null;
    this.set({ gridPreset: id, win: null });
    pushLog("info", `盤面サイズを ${getGridPreset(id).label} に変更`);
  }

  /* ---------------- ダイアログ・オーバーレイ ---------------- */

  private askError(title: string, message: string, retryable: boolean, note?: string): Promise<boolean> {
    const id = ++this.seq;
    this.set({ error: { id, title, message, retryable, note } });
    return new Promise((resolve) => {
      this.errorWaiter = {
        id,
        resolve: (retry) => {
          this.set({ error: null });
          resolve(retry);
        },
      };
    });
  }

  resolveError(id: number, retry: boolean) {
    if (this.errorWaiter?.id === id) {
      const w = this.errorWaiter;
      this.errorWaiter = null;
      w.resolve(retry);
    }
  }

  private showOverlay(o: OverlayInput): Promise<void> {
    const id = ++this.seq;
    this.hurrying = false;
    this.updateSpeed();
    this.set({ overlay: { ...o, id } as OverlayState });
    return new Promise((resolve) => {
      this.overlayWaiter = {
        id,
        resolve: () => {
          this.set({ overlay: null });
          resolve();
        },
      };
    });
  }

  overlayDone(id: number) {
    if (this.overlayWaiter?.id === id) {
      const w = this.overlayWaiter;
      this.overlayWaiter = null;
      w.resolve();
    }
  }

  private async playVideo(key: VideoKey) {
    const src = resolveVideo(key);
    if (!src && !this.s.dev.showVideoSlots) return;
    const id = ++this.seq;
    this.hurrying = false;
    this.updateSpeed();
    pushLog("info", src ? `映像を再生：${key}` : `映像の差し込み位置（映像は未設定）：${key}`);
    this.set({ video: { id, key, label: GAME_CONFIG.videos[key].label, src } });
    await new Promise<void>((resolve) => {
      this.videoWaiter = { id, resolve };
    });
    this.set({ video: null });
  }

  videoDone(id: number) {
    if (this.videoWaiter?.id === id) {
      const w = this.videoWaiter;
      this.videoWaiter = null;
      w.resolve();
    }
  }

  /* ---------------- スピン ---------------- */

  async spin(opts: { buy?: boolean; scenario?: ScenarioId } = {}) {
    if (this.s.phase !== "idle" || !this.board || this.busy) {
      this.hurry();
      return;
    }
    const s = this.s;
    const buy = !!opts.buy;
    const ante = s.ante && !buy;
    const cost = spinCost(s.bet, ante, buy);
    if (s.balance < cost) {
      this.sound.play("error");
      showToast("コインが足りません（開発ツールの「残高を初期状態に戻す」で戻せます）");
      this.stopAutoplay();
      return;
    }
    const scenario = opts.scenario ?? s.dev.pendingScenario ?? undefined;
    if (s.dev.pendingScenario) setDev({ pendingScenario: null });

    this.busy = true;
    this.hurrying = false;
    this.updateSpeed();
    this.board.stopIdle();
    const prevBalance = s.balance;
    this.set({ phase: "busy", spinning: true, win: null, lastWin: 0, balance: s.balance - cost, modal: null });
    this.sound.play("spin");

    const req: SpinRequest = {
      requestId: randomId("Q-"),
      bet: s.bet,
      ante,
      buy,
      gridPreset: s.gridPreset,
      ...(scenario && !buy ? { debug: { scenario } } : {}),
    };
    if (scenario && !buy) pushLog("info", `演出確認：${SCENARIO_LABELS[scenario]}`);
    if (buy) pushLog("info", `フリースピン購入（${formatCoins(cost)}）`);

    const prevGrid = this.currentGrid;
    const out = this.board.dropOut();
    const res = await this.requestSpin(req);
    await out;
    if (this.destroyed) return;

    if (!res) {
      if (prevGrid && this.board) await this.board.dropIn(prevGrid);
      await this.resyncBalance(prevBalance);
      this.finish(false);
      return;
    }
    try {
      await this.playRound(res);
    } catch (e) {
      console.error(e);
      pushLog("warn", `再生中にエラー：${e instanceof Error ? e.message : e}`);
      this.set({ balance: res.balanceAfter, overlay: null, video: null, fs: null });
    }
    this.finish(!!res.freeSpins);
  }

  private async requestSpin(req: SpinRequest): Promise<SpinResponse | null> {
    setDev({ lastRequest: req });
    for (let attempt = 1; ; attempt++) {
      const timer = setTimeout(() => this.set({ waiting: true }), 700);
      const t0 = performance.now();
      try {
        const res = await this.adapter.spin(req);
        clearTimeout(timer);
        this.set({ waiting: false });
        setDev({ lastResponse: res });
        const ms = Math.round(performance.now() - t0);
        pushLog(
          "net",
          `${res.replayed ? "再送への応答（同じ結果・二重の引き落としなし）" : "結果を受信"} ${res.roundId}／${ms}ms／連鎖${res.base.steps.length}段` +
            `${res.freeSpins ? `／フリースピン${res.freeSpins.spins.length}回` : ""}／獲得 ${formatCoins(res.totalWin)}`,
        );
        return res;
      } catch (e) {
        clearTimeout(timer);
        this.set({ waiting: false });
        const err = e instanceof SlotApiError ? e : new SlotApiError("NETWORK", String(e), true);
        pushLog("warn", `通信エラー（${err.code}）：${err.message}`);
        this.sound.play("error");
        this.stopAutoplay();
        if (!err.retryable) {
          await this.askError("スピンできませんでした", err.message, false);
          return null;
        }
        const retry = await this.askError(
          "通信が途切れました",
          `${err.message}。電波の良い場所で「再接続する」を押してください。`,
          true,
          `再送では同じ requestId（${req.requestId.slice(0, 12)}…）を送るため、サーバーが処理済みでも二重に引き落とされず、同じ結果が返ります。`,
        );
        if (!retry || this.destroyed) return null;
        pushLog("net", `同じ requestId で再送（${attempt + 1}回目）`);
      }
    }
  }

  private async resyncBalance(fallback: number) {
    try {
      const info = await this.adapter.init();
      this.set({ balance: info.balance });
      pushLog("net", `残高をサーバーと同期：${formatCoins(info.balance)}`);
    } catch {
      this.set({ balance: fallback });
    }
  }

  private async playRound(res: SpinResponse) {
    this.set({ balance: res.balanceBefore - res.cost });
    await this.playOutcome(res.base, res.bet, false);
    if (res.base.win > 0) this.set({ balance: this.s.balance + res.base.win });
    if (res.freeSpins) await this.playFreeSpins(res.freeSpins, res);

    // 表示している残高とサーバーの残高を突き合わせる
    const shown = this.s.balance;
    if (shown !== res.balanceAfter) {
      pushLog("warn", `表示残高 ${formatCoins(shown)} とサーバー残高 ${formatCoins(res.balanceAfter)} が不一致 → サーバーの値に合わせました`);
      setDev({ lastCheck: { ok: false, text: `不一致を検出し、サーバーの残高 ${formatCoins(res.balanceAfter)} に補正` } });
      this.set({ balance: res.balanceAfter });
    } else {
      setDev({ lastCheck: { ok: true, text: `表示残高とサーバー残高が一致（${formatCoins(shown)}）` } });
    }
    this.set({
      lastWin: res.totalWin,
      win: res.totalWin > 0 ? { amount: res.totalWin, label: res.freeSpins ? "TOTAL WIN" : undefined } : null,
    });
  }

  private async playOutcome(o: SpinOutcome, bet: number, inFs: boolean) {
    const board = this.board;
    if (!board) return;
    this.currentGrid = o.grid;
    await board.dropIn(o.grid);

    let running = 0;
    for (let i = 0; i < o.steps.length; i++) {
      const step = o.steps[i];
      this.sound.play("win", i);
      await board.showWins(step);
      running += step.stepWin;
      this.set({ win: { amount: running } });
      this.sound.play("pop");
      await board.popWins(step);
      this.sound.play("tumble");
      await board.collapse(step);
      this.currentGrid = step.grid;
    }

    if (o.tumbleWin > 0 && o.multiplierTotal > 0) {
      let acc = 0;
      await this.wait(0.2);
      await board.activateMultipliers(async (x, y, value, idx) => {
        this.sound.play("orb", idx);
        await this.flyOrb(x, y, value);
        acc += value;
        this.set({ win: { amount: running, base: running, mult: acc } });
      });
      await this.wait(0.4);
      this.sound.play("orbApply");
      this.set({ win: { amount: o.tumbleWin * o.multiplierTotal, base: running, mult: o.multiplierTotal, label: "x" } });
      await this.wait(0.8);
    }

    const fsCfg = GAME_CONFIG.freeSpins;
    if (o.freeSpinsAwarded > 0 || o.scatterWin > 0 || o.scatterCount >= (inFs ? fsCfg.retriggerCount : fsCfg.triggerCount)) {
      this.sound.play("scatterLand");
      await board.highlightScatters();
    }
    if (o.win > 0) this.set({ win: { amount: o.win, label: o.scatterWin > 0 ? "スキャッター配当込み" : undefined } });

    const tier = winTierFor(o.win, bet);
    if (tier) await this.bigWin(o.win, bet, tier.id);
    else if (o.win > 0) await this.wait(0.35);
  }

  private flyOrb(x: number, y: number, value: number): Promise<void> {
    const layer = document.getElementById("fly-layer");
    const target = document.getElementById("win-display");
    if (!layer || !target || !this.canvas) return this.wait(0.25);
    const cr = this.canvas.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    const el = document.createElement("div");
    el.className = "fly-orb";
    el.innerHTML = `<img src="${assetUrl(orbAsset(value))}" alt=""><span>×${value}</span>`;
    layer.appendChild(el);
    gsap.set(el, { x: cr.left + x, y: cr.top + y, xPercent: -50, yPercent: -50, scale: 1 });
    return new Promise((resolve) => {
      gsap
        .timeline({
          onComplete: () => {
            el.remove();
            resolve();
          },
        })
        .to(el, { x: tr.left + tr.width / 2, duration: 0.55, ease: "power1.inOut" }, 0)
        .to(el, { y: tr.top + tr.height / 2, duration: 0.55, ease: "back.in(1.3)" }, 0)
        .to(el, { scale: 0.45, opacity: 0.3, duration: 0.15 }, 0.42);
    });
  }

  private async bigWin(amount: number, bet: number, tierId: WinTierId) {
    this.sound.play("bigwin");
    const key: VideoKey = tierId === "super" ? "super_win" : tierId === "mega" ? "mega_win" : "big_win";
    await this.playVideo(key);
    await this.showOverlay({ kind: "bigwin", amount, bet });
  }

  private async playFreeSpins(fs: FreeSpinsResult, res: SpinResponse) {
    await this.wait(0.2);
    this.sound.play("fsIntro");
    await this.playVideo("fs_intro");
    await this.showOverlay({ kind: "fsIntro", count: fs.awarded });
    let remaining = fs.awarded;
    this.set({ fs: { awarded: fs.awarded, remaining, played: 0, total: 0 }, win: null });
    pushLog("info", `フリースピン開始（${fs.awarded}回）`);

    for (const spin of fs.spins) {
      if (this.destroyed) return;
      remaining -= 1;
      this.set({ fs: { ...this.s.fs!, remaining, played: spin.index }, win: null });
      this.sound.play("spin");
      await this.board?.dropOut();
      await this.playOutcome(spin, res.bet, true);
      this.set({ fs: { ...this.s.fs!, total: spin.totalSoFar } });
      if (spin.freeSpinsAwarded > 0) {
        this.sound.play("retrigger");
        await this.showOverlay({ kind: "fsRetrigger", count: spin.freeSpinsAwarded });
        this.set({ fs: { ...this.s.fs!, remaining: spin.remainingAfter, awarded: this.s.fs!.awarded + spin.freeSpinsAwarded } });
        pushLog("info", `フリースピン +${spin.freeSpinsAwarded}回`);
      }
      remaining = spin.remainingAfter;
      await this.wait(0.35);
    }

    await this.playVideo("fs_total");
    this.sound.play("bigwin");
    await this.showOverlay({ kind: "fsSummary", amount: fs.totalWin, spins: fs.spins.length });
    this.set({ balance: this.s.balance + fs.totalWin, fs: null });
    pushLog("ok", `フリースピン終了：${fs.spins.length}回／獲得 ${formatCoins(fs.totalWin)}`);
  }

  private finish(hadFeature: boolean) {
    this.busy = false;
    this.hurrying = false;
    this.updateSpeed();
    this.set({ phase: "idle", spinning: false, waiting: false });
    this.board?.startIdle();
    if (this.destroyed) return;

    const ap = this.s.autoplay;
    if (ap) {
      if (ap.stopOnFeature && hadFeature) {
        this.stopAutoplay();
        showToast("フリースピンに当選したため自動スピンを止めました");
      } else if (ap.remaining <= 0) {
        this.stopAutoplay();
      } else {
        gsap.delayedCall(0.35, () => this.autoStep());
        return;
      }
    }
    if (this.spaceHeld) gsap.delayedCall(0.12, () => this.spaceHeld && this.s.phase === "idle" && void this.spin());
  }

  destroy() {
    this.destroyed = true;
    this.overlayWaiter?.resolve();
    this.videoWaiter?.resolve();
    this.errorWaiter?.resolve(false);
    this.skipHandlers.clear();
    setGlobalSpeed(1);
  }
}

/** ゲーム画面に1つだけある進行役（React の各部品から参照する） */
export const gameRef: { current: GameController | null } = { current: null };

export function symbolName(id: string) {
  return getSymbol(id)?.name ?? id;
}
