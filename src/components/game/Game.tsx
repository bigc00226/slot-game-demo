"use client";

import { useEffect, useRef, useState } from "react";
import { Application } from "pixi.js";
import { getGridPreset } from "@/config/game.config";
import { SITE_CONFIG } from "@/config/site.config";
import { loadAllAssets } from "@/slot/engine/assets";
import { BoardView, CELL } from "@/slot/engine/BoardView";
import { GameController, gameRef } from "@/slot/engine/GameController";
import { useGame } from "@/slot/store";
import { DevPanel } from "./DevPanel";
import { Background, ControlBar, Header, InfoPanel, SidePanel } from "./Hud";
import { Modals } from "./Modals";
import { ErrorDialog, Overlays, StartScreen, Toast, VideoLayer } from "./Overlays";

async function displayFont(): Promise<string> {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-display");
  const first = v.split(",")[0]?.trim().replace(/^['"]|['"]$/g, "") || "Arial Black";
  try {
    await document.fonts.load(`40px "${first}"`);
  } catch {
    /* ignore */
  }
  return first;
}

export default function Game() {
  const slotRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const boardRef = useRef<BoardView | null>(null);
  const [font, setFont] = useState<string | null>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0, pad: 0 });
  const gridPreset = useGame((s) => s.gridPreset);
  const inFs = useGame((s) => !!s.fs);
  const devOpen = useGame((s) => s.devOpen);
  const modalOpen = useGame((s) => !!s.modal);
  const cols = getGridPreset(gridPreset).cols;

  // 起動：PixiJS・素材・セッション
  useEffect(() => {
    let cancelled = false;
    const controller = new GameController();
    gameRef.current = controller;
    const app = new Application();
    let inited = false;

    (async () => {
      await app.init({
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        width: 8,
        height: 8,
        preference: "webgl",
      });
      inited = true;
      if (cancelled) {
        app.destroy({ removeView: true }, { children: true });
        return;
      }
      appRef.current = app;
      app.canvas.classList.add("board-canvas");
      hostRef.current?.appendChild(app.canvas);
      await loadAllAssets((p) => useGame.setState({ loadProgress: p }));
      const f = await displayFont();
      if (cancelled) return;
      setFont(f);
      await controller.initSession();
      if (cancelled) return;
      useGame.setState({ phase: "start" });
    })().catch((e) => {
      console.error(e);
      useGame.setState({ loadError: e instanceof Error ? e.message : String(e) });
    });

    return () => {
      cancelled = true;
      controller.destroy();
      if (gameRef.current === controller) gameRef.current = null;
      if (inited && appRef.current === app) {
        app.destroy({ removeView: true }, { children: true });
      }
      appRef.current = null;
      useGame.setState({ phase: "loading", overlay: null, video: null, error: null, fs: null, spinning: false });
    };
  }, []);

  // 盤面の作成（盤面サイズを切り替えたら作り直す）と、画面サイズへの合わせ込み
  useEffect(() => {
    const app = appRef.current;
    const controller = gameRef.current;
    const slot = slotRef.current;
    if (!font || !app || !controller || !slot) return;
    const preset = getGridPreset(gridPreset);
    const board = new BoardView(preset.cols, preset.rows, font, {
      onLand: (_c, hasScatter) => controller.sound.play(hasScatter ? "scatterLand" : "land", _c),
    });
    app.stage.addChild(board);
    boardRef.current = board;
    controller.attachBoard(board, app.canvas);

    const layout = () => {
      const w = slot.clientWidth;
      const h = slot.clientHeight;
      if (w < 10 || h < 10) return;
      const pad = Math.round(Math.max(6, Math.min(w, h) * 0.022));
      const cell = Math.max(10, Math.floor(Math.min((w - pad * 2) / preset.cols, (h - pad * 2) / preset.rows)));
      const bw = cell * preset.cols;
      const bh = cell * preset.rows;
      app.renderer.resize(bw, bh);
      board.scale.set(cell / CELL);
      setFrame((f) => (f.w === bw && f.h === bh && f.pad === pad ? f : { w: bw, h: bh, pad }));
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(slot);
    return () => {
      ro.disconnect();
      controller.detachBoard(board);
      app.stage.removeChild(board);
      board.destroy();
      if (boardRef.current === board) boardRef.current = null;
    };
  }, [font, gridPreset]);

  // キーボード：スペースでスピン（長押しでターボ）
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA");
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isField(e.target)) return;
      const s = useGame.getState();
      if (s.phase === "loading") return;
      e.preventDefault();
      if (s.phase === "start") return gameRef.current?.start();
      if (e.repeat) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      gameRef.current?.spaceDown();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isField(e.target)) return;
      e.preventDefault();
      gameRef.current?.spaceUp();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  return (
    <div className={`game ${inFs ? "is-fs" : ""} ${devOpen ? "dev-open" : ""} ${modalOpen ? "modal-open" : ""}`}>
      <Background />
      <Header />
      <SidePanel />
      <div className="board-slot" ref={slotRef}>
        <div
          className="board-frame"
          style={{
            width: frame.w + frame.pad * 2,
            height: frame.h + frame.pad * 2,
            padding: frame.pad,
            ["--cols" as string]: cols,
            opacity: frame.w ? 1 : 0,
          }}
          onPointerDown={() => gameRef.current?.hurry()}
        >
          <div className="board-host" ref={hostRef} style={{ width: frame.w, height: frame.h }} />
        </div>
      </div>
      <InfoPanel />
      <ControlBar />
      <Overlays />
      <VideoLayer />
      <Modals />
      {SITE_CONFIG.showDevTools && <DevPanel />}
      <ErrorDialog />
      <Toast />
      <StartScreen />
      <div id="fly-layer" className="fly-layer" />
    </div>
  );
}
